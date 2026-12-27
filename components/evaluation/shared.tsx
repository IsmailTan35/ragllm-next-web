"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useHealth } from "@/components/shell";
import { Badge, Button, useToast, type BadgeTone } from "@/components/ui";
import {
  downloadEvalExport,
  errorMessage,
  getEvalOptions,
  isAbortError,
  type EvalChange,
  type EvalExportFormat,
  type EvalExportTarget,
  type EvalMetricValue,
  type EvalOptions,
  type EvalRate,
} from "@/lib/api";
import { cn } from "@/lib/cn";

/** Shared pieces of the evaluation screens: formatting, badges, polling, download. */

export const POLL_MS = 2000;

export const runHref = (id: string) => `/evaluation/runs/${encodeURIComponent(id)}`;

export const collator = new Intl.Collator("tr", { numeric: true, sensitivity: "base" });

// ---------------------------------------------------------------- formatting

const decimal = (digits: number) =>
  new Intl.NumberFormat("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
const DECIMALS = [decimal(0), decimal(1), decimal(2), decimal(3), decimal(4)];

export function fmtNum(value: number | null | undefined, digits = 3): string {
  if (value == null || !Number.isFinite(value)) return "–";
  return DECIMALS[Math.min(Math.max(digits, 0), 4)].format(value);
}

export function fmtMs(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "–";
  if (value < 1000) return `${fmtNum(value, value < 100 ? 1 : 0)} ms`;
  if (value < 60_000) return `${fmtNum(value / 1000, 2)} s`;
  const minutes = Math.floor(value / 60_000);
  return `${minutes} min ${Math.round((value % 60_000) / 1000)} s`;
}

export function isRate(value: unknown): value is EvalRate {
  return (
    value != null &&
    typeof value === "object" &&
    typeof (value as EvalRate).rate === "number" &&
    typeof (value as EvalRate).total === "number"
  );
}

/** A single sortable number from a rate or a plain number; null if not measured. */
export function metricNumber(value: EvalMetricValue): number | null {
  if (isRate(value)) return value.rate;
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function fmtPercent(rate: number): string {
  return `${fmtNum(rate * 100, 1)}%`;
}

/** `{rate, count, total}` → "88.5% (46/52)"; plain number → "0.936"; otherwise "–". */
export function fmtMetric(value: EvalMetricValue): string {
  if (isRate(value)) return `${fmtPercent(value.rate)} (${value.count}/${value.total})`;
  if (typeof value === "number") return Number.isInteger(value) ? String(value) : fmtNum(value);
  return "–";
}

/** Shows the rate on two lines: the percentage and the count below it. */
export function MetricCell({ value }: { value: EvalMetricValue }) {
  if (isRate(value)) {
    return (
      <span className="tabular-nums">
        {fmtPercent(value.rate)}{" "}
        <span className="text-xs text-muted">
          ({value.count}/{value.total})
        </span>
      </span>
    );
  }
  if (typeof value === "number") return <span className="tabular-nums">{fmtMetric(value)}</span>;
  return <span className="text-muted">–</span>;
}

/** Converts a JSON value into short text (for option tables). */
export function fmtValue(value: unknown): string {
  if (value === undefined) return "–";
  if (value === null) return "null";
  if (typeof value === "string") return value;
  if (Array.isArray(value) && value.length > 4) {
    return `[${value.length} items] ${JSON.stringify(value.slice(0, 2)).slice(0, -1)}, …]`;
  }
  return JSON.stringify(value);
}

/** Summary in the form "mode=hybrid, top_k=6". */
export function fmtOptions(options: Record<string, unknown> | null | undefined): string {
  const entries = Object.entries(options ?? {});
  if (!entries.length) return "default";
  return entries.map(([key, value]) => `${key}=${fmtValue(value)}`).join(", ");
}

// ---------------------------------------------------------------- labels

export const STATUS_LABELS: Record<string, string> = {
  queued: "Queued",
  running: "Running",
  completed: "Completed",
  failed: "Failed",
  cancelled: "Cancelled",
  skipped: "Skipped",
};

const STATUS_TONES: Record<string, BadgeTone> = {
  queued: "neutral",
  running: "accent",
  completed: "ok",
  failed: "danger",
  cancelled: "warn",
  skipped: "warn",
};

export function RunStatusBadge({ status }: { status: string }) {
  return <Badge tone={STATUS_TONES[status] ?? "neutral"}>{STATUS_LABELS[status] ?? status}</Badge>;
}

export const RETRIEVAL_LABELS: Record<string, string> = {
  hit_at_1: "Hit@1",
  hit_at_3: "Hit@3",
  hit_at_k: "Hit@K",
  mrr: "MRR",
  ndcg: "nDCG@K (document)",
  recall: "Recall@K (expected documents)",
  all_found: "All expected documents found",
  evidence_hit: "Chunk containing the answer in top K",
  evidence_recall: "Evidence recall (chunk level)",
  context_has_answer: "Context contains the full answer",
};

export const ANSWER_LABELS: Record<string, string> = {
  accuracy: "Correctness (final)",
  answerable_accuracy: "Correctness (answerable questions)",
  facts_accuracy: "Rule: key facts present in the answer",
  judge_accuracy: "Judge: correct",
  judge_score: "Judge score (correct=1, partial=0.5)",
  faithfulness: "Judge: faithful to the context",
  faithfulness_score: "Faithfulness score",
  citation_support: "Judge: citations support the answer",
  grounded_numbers: "Rule: numbers present in the context",
  citation_rate: "Answers that cite a source",
  citation_accuracy: "Citation points to the right chunk",
  citation_precision: "Citation precision (mean)",
  invalid_citations: "Answers with invalid citations",
  abstention: "Abstained on unanswerable questions",
  false_abstention: "Unwarranted \"no information\"",
  language_match: "Answer language = question language",
  retrieval_ok: "Questions whose context contains the answer",
  retrieval_ok_answer_wrong: "Context right, answer wrong",
  answerable: "Answerable questions",
  unanswerable: "Unanswerable questions",
};

export const LATENCY_LABELS: Record<string, string> = {
  queue_ms: "LLM queue",
  rewrite_ms: "query rewrite",
  expand_ms: "query expansion",
  embed_ms: "question embedding",
  search_ms: "database search",
  rerank_ms: "reranking",
  first_token_ms: "first token",
  llm_ms: "LLM (full answer)",
  followups_ms: "follow-up questions",
  total_ms: "full pipeline",
  judge_correctness_ms: "judge: correctness",
  judge_faithfulness_ms: "judge: faithfulness",
};

/** Readable label for a flat metric name in the comparison ("retrieval.mrr", "latency.llm_ms.p50"). */
export function metricLabel(metric: string): string {
  const [section, key, stat] = metric.split(".");
  if (section === "retrieval") return RETRIEVAL_LABELS[key] ?? key;
  if (section === "answers") return ANSWER_LABELS[key] ?? key;
  if (section === "latency") return `${LATENCY_LABELS[key] ?? key} ${stat ?? ""}`.trim();
  if (metric === "failed") return "Questions that could not be run";
  return metric;
}

export function labelOf(
  items: { id: string; label: string }[] | undefined,
  id: string | null | undefined,
): string {
  if (!id || id === "untyped") return "untyped";
  return items?.find((item) => item.id === id)?.label ?? id;
}

// ---------------------------------------------------------------- small components

/** Accessible progress bar; the value is also written as text. */
export function ProgressBar({
  done,
  total,
  label,
  active = false,
  className,
}: {
  done: number;
  total: number;
  label: string;
  active?: boolean;
  className?: string;
}) {
  const percent = total > 0 ? Math.min(100, (done * 100) / total) : 0;
  return (
    <div className={cn("flex min-w-28 items-center gap-2", className)}>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={done}
        aria-valuetext={`${done} / ${total}`}
        className="h-2 min-w-12 flex-1 overflow-hidden rounded-full bg-raised"
      >
        <div
          className={cn("h-full rounded-full bg-accent transition-[width]", active && "animate-pulse")}
          style={{ width: `${percent}%` }}
        />
      </div>
      <span className="text-xs whitespace-nowrap text-muted tabular-nums">
        {done}/{total}
      </span>
    </div>
  );
}

/** Improvement / regression marker: color + arrow + text (does not rely on color alone). */
export function ChangeMark({
  change,
  compact = false,
}: {
  change: EvalChange | "better" | "worse";
  compact?: boolean;
}) {
  if (change === "improved" || change === "better") {
    return (
      <span className="inline-flex items-center gap-1 font-medium whitespace-nowrap text-ok">
        <span aria-hidden="true">▲</span>
        {compact ? <span className="sr-only">improved</span> : "improved"}
      </span>
    );
  }
  if (change === "regressed" || change === "worse") {
    return (
      <span className="inline-flex items-center gap-1 font-medium whitespace-nowrap text-danger">
        <span aria-hidden="true">▼</span>
        {compact ? <span className="sr-only">regressed</span> : "regressed"}
      </span>
    );
  }
  if (change === "same") {
    return (
      <span className="inline-flex items-center gap-1 whitespace-nowrap text-muted">
        <span aria-hidden="true">=</span>
        {compact ? <span className="sr-only">same</span> : "same"}
      </span>
    );
  }
  return <span className="text-muted">–</span>;
}

export function Checkbox({
  checked,
  onChange,
  disabled,
  children,
  hint,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  children: ReactNode;
  hint?: ReactNode;
}) {
  return (
    <label className={cn("flex items-start gap-2 text-sm", disabled && "opacity-50")}>
      <input
        type="checkbox"
        className="mt-0.5"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>
        <span className="font-medium">{children}</span>
        {hint && <span className="block text-xs text-muted">{hint}</span>}
      </span>
    </label>
  );
}

/** JSON and Markdown download buttons. */
export function ExportButtons({
  target,
  formats = ["json", "markdown"],
  disabled,
}: {
  target: EvalExportTarget;
  formats?: EvalExportFormat[];
  disabled?: boolean;
}) {
  const toast = useToast();
  const { noteFailure } = useHealth();
  const [busy, setBusy] = useState<EvalExportFormat | null>(null);

  const download = async (format: EvalExportFormat) => {
    setBusy(format);
    try {
      await downloadEvalExport(target, format);
    } catch (err) {
      noteFailure(err);
      toast({ tone: "danger", title: "Download failed", description: errorMessage(err) });
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      {formats.map((format) => (
        <Button
          key={format}
          size="sm"
          icon="file"
          disabled={disabled || busy != null}
          loading={busy === format}
          onClick={() => void download(format)}
        >
          {target.kind === "dataset" ? "Download JSONL" : format === "json" ? "Download JSON" : "Download Markdown"}
        </Button>
      ))}
    </>
  );
}

/** Previous / next page buttons. */
export function Pager({
  offset,
  limit,
  total,
  onChange,
}: {
  offset: number;
  limit: number;
  total: number;
  onChange: (offset: number) => void;
}) {
  const from = total === 0 ? 0 : offset + 1;
  const to = Math.min(offset + limit, total);
  return (
    <nav aria-label="Pagination" className="flex items-center justify-end gap-2 text-sm">
      <span className="text-muted tabular-nums" aria-live="polite">
        {from}–{to} / {total}
      </span>
      <Button size="sm" disabled={offset <= 0} onClick={() => onChange(Math.max(0, offset - limit))}>
        Previous
      </Button>
      <Button size="sm" disabled={offset + limit >= total} onClick={() => onChange(offset + limit)}>
        Next
      </Button>
    </nav>
  );
}

// ---------------------------------------------------------------- hooks

/**
 * Calls `tick` at a regular interval while `enabled`. Stops when the tab is hidden,
 * and on becoming visible again calls it once immediately and resumes.
 */
export function usePolling(tick: () => void, enabled: boolean, intervalMs: number = POLL_MS) {
  const saved = useRef(tick);
  useEffect(() => {
    saved.current = tick;
  }, [tick]);

  useEffect(() => {
    if (!enabled) return;
    let timer: ReturnType<typeof setInterval> | undefined;
    const start = () => {
      if (timer == null) timer = setInterval(() => saved.current(), intervalMs);
    };
    const stop = () => {
      clearInterval(timer);
      timer = undefined;
    };
    const onVisibility = () => {
      if (document.hidden) {
        stop();
      } else {
        saved.current();
        start();
      }
    };
    if (!document.hidden) start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [enabled, intervalMs]);
}

/** `GET /options`: form schema, question types, error labels. Retries when the backend comes back. */
export function useEvalOptions(): { options: EvalOptions | null; error: string | null } {
  const { online, noteFailure } = useHealth();
  const [options, setOptions] = useState<EvalOptions | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    getEvalOptions(controller.signal).then(
      (value) => {
        setOptions(value);
        setError(null);
      },
      (err: unknown) => {
        if (isAbortError(err)) return;
        noteFailure(err);
        setError(errorMessage(err));
      },
    );
    return () => controller.abort();
  }, [online, noteFailure]);

  return { options, error };
}
