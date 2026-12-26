"use client";

import { cn } from "@/lib/cn";
import { useHealth, type HealthState } from "./HealthProvider";

type Summary = { tone: "ok" | "warn" | "danger" | "muted"; text: string };

function summarize(state: HealthState): Summary {
  if (state.kind === "loading") return { tone: "muted", text: "Durum yoklanıyor…" };
  if (state.kind === "unreachable") return { tone: "danger", text: "Sunucuya ulaşılamıyor" };
  const h = state.health;
  if (h.embed_ready && h.llm_ready) return { tone: "ok", text: "Hazır" };
  if (!h.reachable) return { tone: "warn", text: "Ollama'ya ulaşılamıyor" };
  return { tone: "warn", text: "Modeller hazırlanıyor" };
}

const DOT: Record<Summary["tone"], string> = {
  ok: "bg-ok",
  warn: "bg-warn",
  danger: "bg-danger",
  muted: "bg-muted",
};

function ModelLine({ label, name, ready }: { label: string; name: string; ready: boolean }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <dt className="text-muted">{label}</dt>
      <dd className="flex min-w-0 items-center gap-1.5">
        <span className="truncate font-mono" title={name}>
          {name}
        </span>
        <span
          aria-label={ready ? "hazır" : "hazır değil"}
          className={cn("size-1.5 shrink-0 rounded-full", ready ? "bg-ok" : "bg-warn")}
        />
      </dd>
    </div>
  );
}

/**
 * Backend and model status. `compact`: only a dot + short text (the top bar
 * on narrow screens); the full form also lists the model names.
 */
export function StatusIndicator({ compact = false }: { compact?: boolean }) {
  const { state } = useHealth();
  const summary = summarize(state);

  const head = (
    <span className="flex min-w-0 items-center gap-2">
      <span
        aria-hidden="true"
        className={cn(
          "size-2 shrink-0 rounded-full",
          DOT[summary.tone],
          summary.tone !== "ok" && "typing-dot",
        )}
      />
      <span className="truncate">{summary.text}</span>
    </span>
  );

  if (compact) {
    return (
      <div role="status" aria-label={`Sistem durumu: ${summary.text}`} className="text-xs text-muted">
        {head}
      </div>
    );
  }

  return (
    <div role="status" aria-label="Sistem durumu" className="text-xs">
      <div className="font-medium">{head}</div>
      {state.kind === "ok" && (
        <dl className="mt-1.5 space-y-0.5">
          <ModelLine
            label="Embedding"
            name={state.health.embed_model}
            ready={state.health.embed_ready}
          />
          <ModelLine label="Dil modeli" name={state.health.llm_model} ready={state.health.llm_ready} />
        </dl>
      )}
    </div>
  );
}
