import { getJson, sendJson, sendVoid } from "./client";
import type { ChatDoneEvent, ChatOverrides } from "./chat";
import type { FeedbackRating, MessageFeedback, Source } from "./conversations";

/**
 * Trace endpoints. The trace viewer page (`/traces`) comes in a separate task;
 * only the client functions and the link given from the chat are here.
 */

/** Target of the "iz" link in the chat. */
export const traceHref = (traceId: string) => `/traces/${encodeURIComponent(traceId)}`;

export type TraceSummary = {
  id: string;
  created_at: string;
  conversation_id: string | null;
  message_id: number | null;
  question: string;
  rewritten_query: string | null;
  model: string | null;
  options: Record<string, unknown> | null;
  /** Stage durations: `total_ms`, `search_ms`, `llm_ms`, `queue_ms`, `followups_ms`... */
  timings: Record<string, number> | null;
  hit_count: number;
  error: string | null;
  feedback: FeedbackRating | null;
  no_answer: boolean;
  interrupted: string | null;
  warning_count: number;
  replay_of: string | null;
};

export type TraceDetail = Omit<TraceSummary, "hit_count" | "feedback" | "no_answer" | "interrupted" | "warning_count" | "replay_of"> & {
  hits: Array<Record<string, unknown>>;
  /** `extra.generation`: record of the answer generation; `extra.replay_of`: source of the replay. */
  extra: Record<string, unknown> | null;
  feedback: MessageFeedback | null;
};

export type TraceListParams = {
  limit?: number;
  offset?: number;
  conversation_id?: string;
  /** ISO 8601 (inclusive). */
  date_from?: string;
  date_to?: string;
  model?: string;
  has_error?: boolean;
  feedback?: "up" | "down" | "any" | "none";
  min_total_ms?: number;
  max_total_ms?: number;
  no_answer?: boolean;
  q?: string;
};

export function listTraces(params: TraceListParams = {}, signal?: AbortSignal) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") query.set(key, String(value));
  }
  const text = query.toString();
  return getJson<{ items: TraceSummary[]; total: number; limit: number; offset: number }>(
    `/api/traces${text ? `?${text}` : ""}`,
    { signal },
  );
}

export const listTraceModels = (signal?: AbortSignal) =>
  getJson<Array<{ model: string; count: number }>>("/api/traces/models", { signal });

export const getTrace = (id: string, signal?: AbortSignal) =>
  getJson<TraceDetail>(`/api/traces/${id}`, { signal });

export const deleteTrace = (id: string) => sendVoid(`/api/traces/${id}`, { method: "DELETE" });

export type TraceReplayResult = Omit<ChatDoneEvent, "type"> & {
  replay_of: string;
  answer: string;
  query: string;
  sources: Source[];
  model: string | null;
  options: Record<string, unknown>;
  timings: Record<string, number>;
  followups: string[];
  error: { message: string; code: string | null } | null;
};

/**
 * Re-runs the trace's question with the same or modified options (non-streaming,
 * a single JSON). No message is added to the conversation; a new trace is recorded.
 */
export const replayTrace = (id: string, overrides: ChatOverrides = {}, signal?: AbortSignal) =>
  sendJson<TraceReplayResult>(
    `/api/traces/${id}/replay`,
    { ...overrides, stream: false },
    { signal },
  );
