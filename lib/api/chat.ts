import { getJson, streamNdjson } from "./client";
import { listCollections } from "./collections";
import type { AnswerWarning, Interrupted, Source } from "./conversations";

/**
 * İstek başına arama seçenekleri (`RagOptions` alt kümesi). Yalnızca verilen
 * alanlar sohbetin ve ayarların değerini ezer. Tam alan listesi
 * `GET /api/settings/schema` → `rag` bölümündedir; bilinmeyen alan 422 döner.
 */
export type RagRequestOptions = {
  mode?: "hybrid" | "vector" | "keyword";
  top_k?: number;
  model?: string;
  temperature?: number;
  document_ids?: string[];
  [key: string]: unknown;
};

/** İstek başına cevap üretimi seçenekleri (`GenerationOptions` alt kümesi). */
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
  /** Bağlam bütçesine sığmadığı için modele verilmeyen kaynak numaraları. */
  dropped?: number[] | null;
  truncated?: unknown;
  summary_used?: boolean | null;
};

/** Bilinen hata kodları; backend yeni kod ekleyebilir. */
export type ChatErrorCode =
  | "model_not_found"
  | "ollama_unreachable"
  | "timeout"
  | "ollama_error"
  | "internal_error";

export type ChatDoneEvent = {
  type: "done";
  /** Beklenmeyen sunucu hatasında `done` yalnızca `trace_id: null` taşır; diğer alanlar isteğe bağlıdır. */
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
      /** Yeniden üretmede: yerine yazılan asistan mesajı (son mesaj kullanıcınınsa null). */
      regenerated_message_id?: number | null;
      /** Düzenlemede. */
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
    "Seçilen model Ollama'da indirilmemiş. Modeller sayfasından indirin ya da başka bir model seçin.",
  ollama_unreachable:
    "Model sunucusuna (Ollama) ulaşılamıyor. Servis başlatılıyor olabilir; biraz sonra yeniden deneyin.",
  timeout:
    "Cevap üretimi zaman aşımına uğradı. O ana kadar yazılan bölüm kaydedildi; yeniden üretebilirsiniz.",
  ollama_error: "Model sunucusu (Ollama) bir hata döndürdü.",
  internal_error: "Sunucuda beklenmeyen bir hata oluştu.",
};

/** Akıştaki `error` olayının koduna göre Türkçe açıklama; bilinmeyen kodda sunucunun mesajı. */
export function chatErrorText(code: string | null | undefined, message?: string | null): string {
  const known = code ? ERROR_TEXT[code] : undefined;
  if (known) return known;
  return message || "Cevap üretilirken bir hata oluştu.";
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
      // Tanınmayan olay türleri (backend'in ileride ekleyecekleri) sessizce yok sayılır.
      if (!raw || typeof raw !== "object") return;
      const type = (raw as { type?: unknown }).type;
      if (typeof type !== "string" || !KNOWN_EVENTS.has(type)) return;
      onEvent(raw as ChatEvent);
    },
  );
}

/** Boş `options`/`generation` gövdeye hiç eklenmez (eski biçimdeki istekle aynı kalır). */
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
 * /api/chat NDJSON akışını okur ve her olayı sırayla `onEvent`'e verir.
 * Akış bitince (ya da `signal` ile kesilince AbortError fırlatarak) döner.
 */
export function streamChat(
  body: ChatRequest,
  onEvent: (event: ChatEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const { options, generation, ...base } = body;
  return streamEvents("/api/chat", withOverrides(base, { options, generation }), onEvent, signal);
}

/** Son cevabı yeniden üretir (son mesaj kullanıcınınsa eksik cevabı üretir). Aynı olay akışı. */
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

/** Kullanıcı mesajını değiştirir, sonraki mesajları siler ve yeni metne cevap üretir. */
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
 * Sohbetteki koleksiyon filtresi için en küçük okuma yardımcıları. Koleksiyon
 * yönetimi (oluşturma, taşıma...) bu dosyanın işi değildir; o sayfa kendi
 * `lib/api/collections.ts` dosyasını getirir.
 */
export type ChatCollection = {
  id: string;
  name: string;
  is_default?: boolean;
  document_count?: number;
};

/** Koleksiyon listesi; tek kaynak `lib/api/collections.ts` içindeki istektir. */
export const listChatCollections: (signal?: AbortSignal) => Promise<ChatCollection[]> = listCollections;

/** Koleksiyondaki hazır belgelerin kimlikleri (`options.document_ids` için). */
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
