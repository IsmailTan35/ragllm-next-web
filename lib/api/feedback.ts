import { getJson, sendJson, sendVoid } from "./client";
import type { AnswerWarning, FeedbackRating } from "./conversations";

export type FeedbackReason = "wrong_info" | "incomplete" | "wrong_source" | "irrelevant" | "other";

export type FeedbackReasonOption = { value: FeedbackReason | (string & {}); label: string };

/** Local list used if `GET /api/feedback/reasons` does not respond. */
export const FEEDBACK_REASONS: FeedbackReasonOption[] = [
  { value: "wrong_info", label: "Wrong information" },
  { value: "incomplete", label: "Incomplete" },
  { value: "wrong_source", label: "Wrong source" },
  { value: "irrelevant", label: "Irrelevant" },
  { value: "other", label: "Other" },
];

export function feedbackReasonLabel(
  value: string | null | undefined,
  options: FeedbackReasonOption[] = FEEDBACK_REASONS,
): string {
  if (!value || value === "unspecified") return "Not specified";
  return options.find((o) => o.value === value)?.label ?? value;
}

export type FeedbackInput = {
  rating: FeedbackRating;
  reason?: string | null;
  /** At most 2000 characters. */
  comment?: string | null;
};

export type FeedbackRecord = {
  id: number;
  message_id: number;
  trace_id: string | null;
  rating: FeedbackRating;
  reason: string | null;
  comment: string | null;
  created_at: string;
  updated_at: string;
};

/** One record per message; re-submitting updates it. Errors: 404, 409 (user message), 422. */
export const putFeedback = (messageId: number, body: FeedbackInput) =>
  sendJson<FeedbackRecord>(`/api/messages/${messageId}/feedback`, body, { method: "PUT" });

export const getFeedback = (messageId: number, signal?: AbortSignal) =>
  getJson<FeedbackRecord>(`/api/messages/${messageId}/feedback`, { signal });

export const deleteFeedback = (messageId: number) =>
  sendVoid(`/api/messages/${messageId}/feedback`, { method: "DELETE" });

export const getFeedbackReasons = (signal?: AbortSignal) =>
  getJson<FeedbackReasonOption[]>("/api/feedback/reasons", { signal });

export type FeedbackChunk = {
  n: number | null;
  chunk_id: number | null;
  document_id: string | null;
  filename: string | null;
  page: number | null;
  score: number | null;
  used: boolean;
  content: string;
};

export type FeedbackItem = {
  id: number;
  rating: FeedbackRating;
  reason: string | null;
  comment: string | null;
  created_at: string;
  updated_at: string;
  message_id: number;
  conversation_id: string | null;
  trace_id: string | null;
  question: string | null;
  search_query: string | null;
  answer: string;
  model: string | null;
  options: Record<string, unknown> | null;
  warnings: AnswerWarning[];
  chunks: FeedbackChunk[];
};

export type FeedbackListParams = {
  /** Default "down". */
  rating?: FeedbackRating | "all";
  reason?: string;
  limit?: number;
  offset?: number;
};

function toQuery(params: Record<string, string | number | undefined>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") query.set(key, String(value));
  }
  const text = query.toString();
  return text ? `?${text}` : "";
}

export const listFeedback = (params: FeedbackListParams = {}, signal?: AbortSignal) =>
  getJson<{ items: FeedbackItem[]; total: number; limit: number; offset: number }>(
    `/api/feedback${toQuery(params)}`,
    { signal },
  );

/** Path of the JSONL file in evaluation dataset format (relative to API_URL). */
export const feedbackExportPath = (params: Pick<FeedbackListParams, "rating" | "reason"> = {}) =>
  `/api/feedback/export${toQuery(params)}`;
