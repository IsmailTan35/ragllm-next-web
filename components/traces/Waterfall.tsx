import type { ReactNode } from "react";
import { LATENCY_LABELS, fmtMs } from "@/components/evaluation/shared";
import { cn } from "@/lib/cn";

/**
 * Horizontal waterfall chart of stage durations (CSS only). The trace stores
 * each stage's duration but not its start time; so the stages are laid out
 * one after another in the pipeline's known order. Each row also has the
 * duration written as text; the bars are decoration (aria-hidden).
 */

/** Stage order of the pipeline (see ragllm-api `RETRIEVAL_STAGES` and answer generation). */
const BEFORE_LLM = ["rewrite_ms", "expand_ms", "embed_ms", "search_ms", "rerank_ms"];
const AFTER_RETRIEVAL = ["queue_ms", "llm_ms", "followups_ms"];
/** Keys measured inside another duration or that are totals; they get no separate row. */
const NOT_A_STAGE = ["total_ms", "first_token_ms"];

/** Quarter lines on the bar background (aligned with the axis labels). */
const GRID_LINES = {
  backgroundImage: "linear-gradient(to right, var(--line) 1px, transparent 1px)",
  backgroundSize: "25% 100%",
} as const;

type Span = { key: string; start: number; duration: number };

const TONES: Record<string, string> = {
  queue_ms: "bg-muted",
  llm_ms: "bg-warn",
  followups_ms: "bg-ok",
};

export function buildSpans(timings: Record<string, number | null | undefined>): {
  spans: Span[];
  total: number | null;
  scale: number;
  firstToken: number | null;
} {
  const value = (key: string) => {
    const raw = timings[key];
    return typeof raw === "number" && Number.isFinite(raw) && raw >= 0 ? raw : null;
  };
  const known = new Set([...BEFORE_LLM, ...AFTER_RETRIEVAL, ...NOT_A_STAGE]);
  // Unknown (later-added) stages are placed at the end of the search stages, before the LLM.
  const unknown = Object.keys(timings).filter((key) => key.endsWith("_ms") && !known.has(key));
  const order = [...BEFORE_LLM, ...unknown, ...AFTER_RETRIEVAL];

  const spans: Span[] = [];
  let cursor = 0;
  let firstToken: number | null = null;
  for (const key of order) {
    const duration = value(key);
    if (duration == null) continue;
    spans.push({ key, start: cursor, duration });
    if (key === "llm_ms") {
      const mark = value("first_token_ms");
      if (mark != null) firstToken = cursor + Math.min(mark, duration);
    }
    cursor += duration;
  }
  const total = value("total_ms");
  return { spans, total, scale: Math.max(total ?? 0, cursor, 1), firstToken };
}

export default function Waterfall({
  timings,
  className,
}: {
  timings: Record<string, number | null | undefined> | null | undefined;
  className?: string;
}) {
  const { spans, total, scale, firstToken } = buildSpans(timings ?? {});
  if (!spans.length && total == null) {
    return <p className="text-sm text-muted">No timings recorded.</p>;
  }
  const percent = (ms: number) => `${(ms * 100) / scale}%`;
  const accounted = spans.reduce((sum, span) => sum + span.duration, 0);
  const ticks = [0, 0.25, 0.5, 0.75, 1];

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      {/* Time axis */}
      <div className="grid grid-cols-[minmax(7rem,12rem)_1fr_5.5rem] items-end gap-x-3" aria-hidden="true">
        <span />
        <div className="relative h-4 text-[0.6875rem] text-muted">
          {ticks.map((tick) => (
            <span
              key={tick}
              className={cn(
                "absolute top-0 whitespace-nowrap",
                tick === 0 ? "translate-x-0" : tick === 1 ? "-translate-x-full" : "-translate-x-1/2",
              )}
              style={{ left: `${tick * 100}%` }}
            >
              {fmtMs(scale * tick)}
            </span>
          ))}
        </div>
        <span />
      </div>

      <ol className="flex flex-col gap-1.5" aria-label="Stage timings">
        {total != null && (
          <Row label="full pipeline" code="total_ms" value={fmtMs(total)}>
            <div className="absolute inset-y-1 left-0 rounded-sm bg-fg/25" style={{ width: percent(total) }} />
          </Row>
        )}
        {spans.map((span) => (
          <Row
            key={span.key}
            label={LATENCY_LABELS[span.key] ?? span.key}
            code={span.key}
            value={fmtMs(span.duration)}
            detail={
              span.key === "llm_ms" && firstToken != null
                ? `first token: ${fmtMs(firstToken - span.start)}`
                : undefined
            }
          >
            <div
              className={cn("absolute inset-y-1 min-w-0.5 rounded-sm", TONES[span.key] ?? "bg-accent")}
              style={{ left: percent(span.start), width: percent(span.duration) }}
            />
            {span.key === "llm_ms" && firstToken != null && (
              <div
                className="absolute inset-y-0 w-0.5 bg-fg"
                style={{ left: percent(firstToken) }}
                title="first token"
              />
            )}
          </Row>
        ))}
      </ol>

      <p className="text-xs text-muted">
        Start positions are estimates: the trace stores only durations, so stages are laid out one after
        another in pipeline order. The vertical line in the LLM row marks the first token.
        {total != null && total - accounted > 1 && ` Time not attributed to a stage: ${fmtMs(total - accounted)}.`}
      </p>
    </div>
  );
}

function Row({
  label,
  code,
  value,
  detail,
  children,
}: {
  label: string;
  code: string;
  value: string;
  detail?: string;
  children: ReactNode;
}) {
  return (
    <li className="grid grid-cols-[minmax(7rem,12rem)_1fr_5.5rem] items-center gap-x-3 text-sm">
      <span className="min-w-0 truncate" title={code}>
        {label}
      </span>
      <div
        aria-hidden="true"
        className="relative h-6 rounded-sm bg-panel"
        style={GRID_LINES}
      >
        {children}
      </div>
      <span className="text-right whitespace-nowrap tabular-nums">
        {value}
        {detail && <span className="block text-[0.6875rem] text-muted">{detail}</span>}
      </span>
    </li>
  );
}
