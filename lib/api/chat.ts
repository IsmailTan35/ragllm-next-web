import { getJson, streamNdjson } from "./client";
import { listCollections } from "./collections";
import type { AnswerWarning, Interrupted, Source } from "./conversations";

/**
 * Per-request search options (a subset of `RagOptions`). Only the given
 * fields override the conversation's and the settings' values. The full field list
 * is in `GET /api/settings/schema` → the `rag` section; an unknown field returns 422.
 */
export type RagRequestOptions = {
  mode?: "hybrid" | "vector" | "keyword";
  top_k?: number;
  model?: string;
  temperature?: number;
  document_ids?: string[];
  [key: string]: unknown;
};

/** Per-request answer generation options (a subset of `GenerationOptions`). */
export type GenerationRequestOptions = {
  template?: string;
  custom_system_prompt?: string;
  num_ctx?: number;
  max_tokens?: number;
  top_p?: number;
  seed?: number;
  history_messages?: number;
  summarize_history?: boolean;
  language_reminder?: boolean;
  fidelity_reminder?: boolean;
  no_answer_mode?: "llm" | "skip";
  min_vector_score?: number;
  no_answer_text?: string;
  verify_citations?: boolean;
  numeric_check?: boolean;
  followups?: boolean;
  followup_count?: number;
  [key: string]: unknown;
};

export type ChatOverrides = {
  options?: RagRequestOptions | null;
  generation?: GenerationRequestOptions | null;
};

export type ChatRequest = { message: string; conversation_id: string | null } & ChatOverrides;

export type QueueInfo = { position: number; active: number; waiting: number; limit: number };

export type ChatUsage = {
  prompt_tokens?: number | null;
  completion_tokens?: number | null;
  done_reason?: string | null;
};

export type ChatContextInfo = {
  hits_total?: number | null;
  hits_used?: number | null;
  /** Source numbers not given to the model because they did not fit the context budget. */
  dropped?: number[] | null;
  truncated?: unknown;
  summary_used?: boolean | null;
};

/** Known error codes; the backend may add new codes. */
export type ChatErrorCode =
  | "model_not_found"
  | "ollama_unreachable"
  | "timeout"
  | "ollama_error"
  | "internal_error";

export type ChatDoneEvent = {
  type: "done";
  /** On an unexpected server error `done` carries only `trace_id: null`; the other fields are optional. */
  trace_id?: string | null;
  message_id?: number | null;
  used_sources?: number[];
  invalid_citations?: number[];
  warnings?: AnswerWarning[];
  no_answer?: boolean;
  interrupted?: Interrupted;
  usage?: ChatUsage | null;
  context?: ChatContextInfo | null;
};

export type ChatEvent =
  | {
      type: "meta";
      conversation_id: string;
      user_message_id?: number;
      /** On regenerate: the assistant message that was replaced (null if the last message is the user's). */
      regenerated_message_id?: number | null;
      /** On edit. */
      edited?: boolean;
      removed_messages?: number;
    }
  | { type: "sources"; sources: Source[]; query: string }
  | ({ type: "queue" } & QueueInfo)
  | { type: "token"; text: string }
  | { type: "followups"; questions: string[] }
  | { type: "title"; title: string }
  | { type: "error"; message: string; code?: ChatErrorCode | (string & {}) }
  | ChatDoneEvent;

const KNOWN_EVENTS: ReadonlySet<string> = new Set([
  "meta",
  "sources",
  "queue",
  "token",
  "followups",
  "title",
  "error",
  "done",
]);

const ERROR_TEXT: Record<string, string> = {
  model_not_found:
    "The selected model is not downloaded in Ollama. Download it from the Models page or choose another model.",
  ollama_unreachable:
    "The model server (Ollama) cannot be reached. The service may still be starting; try again shortly.",
  timeout:
    "Answer generation timed out. The part written so far was saved; you can regenerate it.",
  ollama_error: "The model server (Ollama) returned an error.",
  internal_error: "An unexpected error occurred on the server.",
};

/** Description for the code of the stream's `error` event; the server's message for an unknown code. */
export function chatErrorText(code: string | null | undefined, message?: string | null): string {
  const known = code ? ERROR_TEXT[code] : undefined;
  if (known) return known;
  return message || "An error occurred while generating the answer.";
}

function streamEvents(
  path: string,
  body: unknown,
  onEvent: (event: ChatEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  return streamNdjson<unknown>(
    path,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal,
    },
    (raw) => {
      // Unrecognized event types (ones the backend adds in the future) are silently ignored.
      if (!raw || typeof raw !== "object") return;
      const type = (raw as { type?: unknown }).type;
      if (typeof type !== "string" || !KNOWN_EVENTS.has(type)) return;
      onEvent(raw as ChatEvent);
    },
  );
}

/** Empty `options`/`generation` are not added to the body at all (stays identical to the old-format request). */
function withOverrides<T extends object>(base: T, overrides?: ChatOverrides): T & ChatOverrides {
  const body: T & ChatOverrides = { ...base };
  if (overrides?.options && Object.keys(overrides.options).length > 0) {
    body.options = overrides.options;
  }
  if (overrides?.generation && Object.keys(overrides.generation).length > 0) {
    body.generation = overrides.generation;
  }
  return body;
}

/**
 * Reads the /api/chat NDJSON stream and passes each event to `onEvent` in order.
 * Returns when the stream ends (or, if aborted via `signal`, by throwing AbortError).
 */
export function streamChat(
  body: ChatRequest,
  onEvent: (event: ChatEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const { options, generation, ...base } = body;
  return streamEvents("/api/chat", withOverrides(base, { options, generation }), onEvent, signal);
}

/** Regenerates the last answer (generates the missing answer if the last message is the user's). Same event stream. */
export function streamRegenerate(
  conversationId: string,
  overrides: ChatOverrides,
  onEvent: (event: ChatEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  return streamEvents(
    `/api/conversations/${conversationId}/regenerate`,
    withOverrides({}, overrides),
    onEvent,
    signal,
  );
}

/** Changes the user message, deletes the following messages and generates an answer to the new text. */
export function streamEditMessage(
  conversationId: string,
  messageId: number,
  body: { message: string } & ChatOverrides,
  onEvent: (event: ChatEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const { options, generation, ...base } = body;
  return streamEvents(
    `/api/conversations/${conversationId}/messages/${messageId}/edit`,
    withOverrides(base, { options, generation }),
    onEvent,
    signal,
  );
}

/**
 * Minimal read helpers for the collection filter in the chat. Collection
 * management (create, move...) is not this file's job; that page brings its
 * own `lib/api/collections.ts` file.
 */
export type ChatCollection = {
  id: string;
  name: string;
  is_default?: boolean;
  document_count?: number;
};

/** Collection list; the single source is the request in `lib/api/collections.ts`. */
export const listChatCollections: (signal?: AbortSignal) => Promise<ChatCollection[]> = listCollections;

/** Ids of the ready documents in the collection (for `options.document_ids`). */
export async function listCollectionDocumentIds(
  collectionId: string,
  signal?: AbortSignal,
): Promise<string[]> {
  const query = new URLSearchParams({ collection_id: collectionId, status: "ready" });
  const data = await getJson<Array<{ id: string }> | { items?: Array<{ id: string }> }>(
    `/api/documents?${query}`,
    { signal },
  );
  const items = Array.isArray(data) ? data : (data.items ?? []);
  return items.map((d) => d.id);
}
