"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { API_URL, getHealth, isAbortError, isNetworkError, type Health } from "@/lib/api";

const POLL_NOT_READY_MS = 4000;
const POLL_READY_MS = 30000;

export type HealthState =
  | { kind: "loading" }
  | { kind: "unreachable" }
  | { kind: "ok"; health: Health };

type HealthContextValue = {
  state: HealthState;
  /** Whether the backend is reachable (even if the models are not ready). */
  online: boolean;
  /** Whether the embedding and language models are ready. */
  ready: boolean;
  /** Polls the status again immediately. */
  recheck: () => void;
  /** Polls the status again if an API error is a network error; can be called in every catch block. */
  noteFailure: (err: unknown) => void;
};

const HealthContext = createContext<HealthContextValue | null>(null);

/** Polls the backend and model status; the indicator in the shell and the pages read from here. */
export function HealthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<HealthState>({ kind: "loading" });
  const [epoch, setEpoch] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;

    const tick = async () => {
      let ready = false;
      try {
        const health = await getHealth(controller.signal);
        if (controller.signal.aborted) return;
        setState({ kind: "ok", health });
        ready = health.embed_ready && health.llm_ready;
      } catch (err) {
        if (isAbortError(err) || controller.signal.aborted) return;
        setState({ kind: "unreachable" });
      }
      timer = setTimeout(tick, ready ? POLL_READY_MS : POLL_NOT_READY_MS);
    };
    void tick();

    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [epoch]);

  const recheck = useCallback(() => setEpoch((n) => n + 1), []);
  const noteFailure = useCallback(
    (err: unknown) => {
      if (isNetworkError(err)) recheck();
    },
    [recheck],
  );

  const value = useMemo<HealthContextValue>(() => {
    const online = state.kind === "ok";
    const ready = state.kind === "ok" && state.health.embed_ready && state.health.llm_ready;
    return { state, online, ready, recheck, noteFailure };
  }, [state, recheck, noteFailure]);

  return <HealthContext value={value}>{children}</HealthContext>;
}

export function useHealth(): HealthContextValue {
  const ctx = useContext(HealthContext);
  if (!ctx) throw new Error("useHealth, <HealthProvider> içinde kullanılmalı");
  return ctx;
}

/** Explanation to show the user when the status is not good; null if everything is ready. */
export function healthWarning(state: HealthState): string | null {
  if (state.kind === "loading") return null;
  if (state.kind === "unreachable") {
    return `Sunucuya ulaşılamıyor (${API_URL}). Backend'in çalıştığından emin olun; bağlantı yeniden deneniyor…`;
  }
  const h = state.health;
  if (h.embed_ready && h.llm_ready) return null;
  if (!h.reachable) {
    return "Ollama'ya ulaşılamıyor. Model sunucusu başlatılıyor olabilir; yeniden deneniyor…";
  }
  const missing = [
    !h.embed_ready && `${h.embed_model} (embedding)`,
    !h.llm_ready && `${h.llm_model} (dil modeli)`,
  ].filter(Boolean);
  return `Modeller henüz hazır değil: ${missing.join(", ")}. İndirme sürüyor olabilir; hazır olunca bu uyarı kendiliğinden kalkar.`;
}
