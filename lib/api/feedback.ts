import { getJson, sendJson, sendVoid } from "./client";
import type { AnswerWarning, FeedbackRating } from "./conversations";

export type FeedbackReason = "wrong_info" | "incomplete" | "wrong_source" | "irrelevant" | "other";

export type FeedbackReasonOption = { value: FeedbackReason | (string & {}); label: string };

/** `GET /api/feedback/reasons` cevap vermezse kullanılan yerel liste. */
export const FEEDBACK_REASONS: FeedbackReasonOption[] = [
  { value: "wrong_info", label: "Yanlış bilgi" },
  { value: "incomplete", label: "Eksik" },
  { value: "wrong_source", label: "Kaynak yanlış" },
  { value: "irrelevant", label: "Alakasız" },
  { value: "other", label: "Diğer" },
];

export function feedbackReasonLabel(
  value: string | null | undefined,
  options: FeedbackReasonOption[] = FEEDBACK_REASONS,
): string {
  if (!value || value === "unspecified") return "Belirtilmedi";
  return options.find((o) => o.value === value)?.label ?? value;
}

export type FeedbackInput = {
  rating: FeedbackRating;
  reason?: string | null;
  /** En fazla 2000 karakter. */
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

/** Mesaj başına tek kayıt; yeniden gönderim günceller. Hatalar: 404, 409 (kullanıcı mesajı), 422. */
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
  /** Varsayılan "down". */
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

/** Değerlendirme veri kümesi biçiminde JSONL dosyasının yolu (API_URL'e göreli). */
export const feedbackExportPath = (params: Pick<FeedbackListParams, "rating" | "reason"> = {}) =>
  `/api/feedback/export${toQuery(params)}`;
