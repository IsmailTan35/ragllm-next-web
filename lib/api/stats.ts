import { getJson } from "./client";
import type { GenerationQueue } from "./models";

export type StatsCounts = {
  documents: number;
  documents_ready: number;
  chunks: number;
  conversations: number;
  conversations_archived: number;
  messages: number;
  user_messages: number;
  assistant_messages: number;
  traces: number;
  feedback: number;
};

export type StatsDay = { date: string; questions: number; errors: number };

export type StatsLatency = { p50: number | null; p95: number | null; avg: number | null; count: number };

export type StatsModel = {
  model: string | null;
  requests: number;
  errors: number;
  p50_total_ms: number | null;
  p95_total_ms: number | null;
  prompt_tokens: number;
  completion_tokens: number;
  last_used_at: string | null;
};

export type StatsAnswers = {
  total: number;
  answered: number;
  errors: number;
  no_answer: number;
  llm_skipped: number;
  interrupted: number;
  with_warnings: number;
  with_invalid_citations: number;
  checked: number;
  error_rate: number | null;
  interrupted_rate: number | null;
};

export type StatsFeedback = {
  up: number;
  down: number;
  rated: number;
  answers: number;
  /** Share of answers that received feedback. */
  rate: number | null;
  /** Likes / feedback given. */
  satisfaction: number | null;
  down_reasons: Array<{ reason: string; count: number }>;
};

export type StatsDocument = {
  document_id: string | null;
  filename: string | null;
  /** Number of chunks cited in the answer. */
  citations: number;
  /** Number of chunks given to the model. */
  retrieved: number;
  answers: number;
};

/** Sections may be missing depending on the backend version; the UI checks each one separately. */
export type Stats = {
  period_days?: number;
  counts?: Partial<StatsCounts>;
  questions_per_day?: StatsDay[];
  /** Stage name → durations (`rewrite`, `embed`, `search`, `first_token`, `llm`, `total`, `queue`...). */
  latency_ms?: Record<string, StatsLatency>;
  models?: StatsModel[];
  answers?: Partial<StatsAnswers>;
  no_answer?: { count: number; answered: number; rate: number | null };
  feedback?: Partial<StatsFeedback>;
  top_documents?: StatsDocument[];
  generation_queue?: GenerationQueue;
};

/** `days` (1–365) limits the period-based sections; `counts` always counts all data. */
export const getStats = (params: { days?: number; top?: number } = {}, signal?: AbortSignal) => {
  const query = new URLSearchParams();
  if (params.days != null) query.set("days", String(params.days));
  if (params.top != null) query.set("top", String(params.top));
  const text = query.toString();
  return getJson<Stats>(`/api/stats${text ? `?${text}` : ""}`, { signal });
};
