"use client";

import {
  useCallback,
  useEffect,
  useEffectEvent,
  useState,
  useSyncExternalStore,
} from "react";
import { useHealth } from "@/components/shell";
import { isAbortError } from "@/lib/api";

type ResourceState<T> = { key: string | null; data: T | null; error: unknown };

/**
 * `key` değiştikçe (ve backend yeniden erişilebilir olunca) `load` çağrılır.
 *
 * - `data`: yalnızca şu anki anahtarın verisi; yeni anahtar yüklenirken null.
 * - `latest`: en son başarıyla gelen veri (sayfa değiştirirken eski listeyi
 *   ekranda tutmak için).
 * - `reload()`: aynı anahtarı sessizce yeniden yükler (yoklama için uygundur).
 * - `mutate()`: veriyi yerinde günceller (iyimser güncelleme).
 *
 * `key` null ise hiçbir şey yüklenmez.
 */
export function useResource<T>(key: string | null, load: (signal: AbortSignal) => Promise<T>) {
  const { online, noteFailure } = useHealth();
  const [state, setState] = useState<ResourceState<T>>({ key: null, data: null, error: null });
  const [epoch, setEpoch] = useState(0);
  const run = useEffectEvent(load);

  useEffect(() => {
    if (key == null) return;
    const controller = new AbortController();
    run(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setState({ key, data, error: null });
      },
      (error: unknown) => {
        if (controller.signal.aborted || isAbortError(error)) return;
        noteFailure(error);
        // Sessiz yenileme başarısız olursa eldeki veri ekranda kalır.
        setState((prev) => ({ key, data: prev.key === key ? prev.data : null, error }));
      },
    );
    return () => controller.abort();
  }, [key, epoch, online, noteFailure]);

  const reload = useCallback(() => setEpoch((n) => n + 1), []);
  const mutate = useCallback(
    (update: (data: T) => T) =>
      setState((prev) => (prev.data == null ? prev : { ...prev, data: update(prev.data) })),
    [],
  );

  const current = key != null && state.key === key;
  return {
    data: current ? state.data : null,
    latest: state.data,
    error: current ? state.error : null,
    loading: key != null && !current,
    reload,
    mutate,
  };
}

function subscribeVisibility(listener: () => void) {
  document.addEventListener("visibilitychange", listener);
  return () => document.removeEventListener("visibilitychange", listener);
}

/** Tarayıcı sekmesi görünür mü (arka plandaki sekmede false). */
export function useDocumentVisible(): boolean {
  return useSyncExternalStore(
    subscribeVisibility,
    () => document.visibilityState !== "hidden",
    () => true,
  );
}

/**
 * `active` iken ve sekme görünürken `tick` işlevini `intervalMs` aralıkla
 * çağırır. Sekme gizlenince durur; yeniden görünür olunca hemen bir kez çağırır.
 */
export function usePolling(active: boolean, tick: () => void, intervalMs: number) {
  const visible = useDocumentVisible();
  const onTick = useEffectEvent(tick);

  useEffect(() => {
    if (!active || !visible) return;
    const timer = setInterval(() => onTick(), intervalMs);
    return () => clearInterval(timer);
  }, [active, visible, intervalMs]);

  // Sekme yeniden görünür olduğunda bir aralık beklemeden yenile.
  useEffect(() => {
    if (!active) return;
    const onVisible = () => {
      if (document.visibilityState !== "hidden") onTick();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [active]);
}

/** Değer `delayMs` boyunca değişmeden kalınca güncellenen kopya (yazarken istek atmamak için). */
export function useDebounced<T>(value: T, delayMs = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}
