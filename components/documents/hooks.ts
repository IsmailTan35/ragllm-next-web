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
 * `load` is called whenever `key` changes (and when the backend becomes reachable again).
 *
 * - `data`: data of the current key only; null while a new key is loading.
 * - `latest`: the most recent successfully loaded data (to keep the old list
 *   on screen while changing pages).
 * - `reload()`: silently reloads the same key (suitable for polling).
 * - `mutate()`: updates the data in place (optimistic update).
 *
 * Nothing is loaded if `key` is null.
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
        // If a silent refresh fails, the data at hand stays on screen.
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

/** Whether the browser tab is visible (false in a background tab). */
export function useDocumentVisible(): boolean {
  return useSyncExternalStore(
    subscribeVisibility,
    () => document.visibilityState !== "hidden",
    () => true,
  );
}

/**
 * Calls `tick` every `intervalMs` while `active` and the tab is visible.
 * Stops when the tab is hidden; calls once immediately when it becomes visible again.
 */
export function usePolling(active: boolean, tick: () => void, intervalMs: number) {
  const visible = useDocumentVisible();
  const onTick = useEffectEvent(tick);

  useEffect(() => {
    if (!active || !visible) return;
    const timer = setInterval(() => onTick(), intervalMs);
    return () => clearInterval(timer);
  }, [active, visible, intervalMs]);

  // Refresh without waiting for an interval when the tab becomes visible again.
  useEffect(() => {
    if (!active) return;
    const onVisible = () => {
      if (document.visibilityState !== "hidden") onTick();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [active]);
}

/** Copy that updates once the value stays unchanged for `delayMs` (to avoid sending requests while typing). */
export function useDebounced<T>(value: T, delayMs = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}
