import { getJson, request, sendJson, sendVoid } from "./client";

export type Conversation = {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
  /** Aşağıdakiler eski backend sürümlerinde yoktur. */
  pinned?: boolean;
  archived?: boolean;
  message_count?: number;
};

export type Source = {
  n: number;
  document_id: string;
  filename: string;
  page: number | null;
  snippet: string;
  score: number;
  chunk_id?: number | null;
  /** Cevapta bu kaynağa atıf yapıldı mı (yalnızca kayıtlı asistan mesajlarında). */
  used?: boolean;
};

export type AnswerWarningType = "invalid_citation" | "unsupported_number" | "unsupported_code";

export type AnswerWarning = {
  /** Bilinen türler `AnswerWarningType`; backend yeni tür ekleyebilir. */
  type: string;
  value: string | number;
  message: string;
};

/** `null`: tamamlandı; "timeout" | "error" | "client_disconnected": yarım cevap. */
export type Interrupted = "timeout" | "error" | "client_disconnected" | (string & {}) | null;

export type FeedbackRating = "up" | "down";

export type MessageFeedback = {
  rating: FeedbackRating;
  reason: string | null;
  comment: string | null;
  updated_at?: string;
};

/** Mesajın `meta` alanı; eski mesajlarda boş nesnedir, bu yüzden her alan isteğe bağlı. */
export type MessageMeta = {
  // asistan
  trace_id?: string | null;
  model?: string | null;
  template?: string | null;
  used_sources?: number[];
  invalid_citations?: number[];
  warnings?: AnswerWarning[];
  no_answer?: boolean;
  interrupted?: Interrupted;
  followups?: string[];
  version?: number;
  // kullanıcı
  edited?: boolean;
  original_content?: string;
};

export type Message = {
  id: number;
  role: "user" | "assistant";
  content: string;
  sources: Source[] | null;
  created_at: string;
  meta?: MessageMeta | null;
  feedback?: MessageFeedback | null;
};

/** Sohbetin kalıcı seçenekleri (`PATCH /api/conversations/{id}`). */
export type ConversationOptions = {
  options?: Record<string, unknown>;
  generation?: Record<string, unknown>;
  collection_ids?: Array<string | number>;
};

export type ConversationDetail = Conversation & {
  messages: Message[];
  options?: ConversationOptions | null;
  has_summary?: boolean;
};

export type ArchivedFilter = "false" | "true" | "all";

export type ConversationListParams = {
  /** Varsayılan "false": arşivlenenler gizli. */
  archived?: ArchivedFilter;
  pinned?: boolean;
  /** Başlıkta arar. */
  q?: string;
};

function toQuery(params: Record<string, string | number | boolean | null | undefined>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") query.set(key, String(value));
  }
  const text = query.toString();
  return text ? `?${text}` : "";
}

/** Sabitlenenler önce, sonra son güncellenen. `limit` gönderilmez; cevap düz listedir. */
export const listConversations = (signal?: AbortSignal, params: ConversationListParams = {}) =>
  getJson<Conversation[]>(`/api/conversations${toQuery(params)}`, { signal });

export const getConversation = (id: string, signal?: AbortSignal) =>
  getJson<ConversationDetail>(`/api/conversations/${id}`, { signal });

export const deleteConversation = (id: string) =>
  sendVoid(`/api/conversations/${id}`, { method: "DELETE" });

export type ConversationSearchMatch = {
  message_id: number;
  role: "user" | "assistant";
  snippet: string;
  created_at: string;
};

export type ConversationSearchItem = Conversation & {
  title_match: boolean;
  match_count: number;
  matches: ConversationSearchMatch[];
};

export type ConversationSearchResult = {
  items: ConversationSearchItem[];
  total: number;
  limit: number;
  offset: number;
  q: string;
};

/** Başlıklarda ve mesaj metinlerinde arar (`q` en az 2 karakter). */
export const searchConversations = (
  q: string,
  params: { limit?: number; offset?: number; archived?: ArchivedFilter } = {},
  signal?: AbortSignal,
) =>
  getJson<ConversationSearchResult>(`/api/conversations/search${toQuery({ q, ...params })}`, {
    signal,
  });

export type ConversationPatch = {
  title?: string;
  pinned?: boolean;
  archived?: boolean;
  /** `null` temizler. */
  options?: Record<string, unknown> | null;
  generation?: Record<string, unknown> | null;
  collection_ids?: Array<string | number> | null;
};

export type ConversationPatchResult = Conversation & {
  options?: ConversationOptions | null;
  /** Ör. koleksiyon desteği yüklü değilse uyarı metinleri. */
  notes?: string[];
};

/** Yeniden adlandırma, sabitleme, arşivleme, kalıcı seçenekler. Yalnızca verilen alanlar değişir. */
export const updateConversation = (id: string, patch: ConversationPatch) =>
  sendJson<ConversationPatchResult>(`/api/conversations/${id}`, patch, { method: "PATCH" });

export type GeneratedTitle = { id: string; title: string; generated: boolean; model: string | null };

/** İlk kullanıcı mesajından LLM ile başlık üretir ve kaydeder. */
export const generateConversationTitle = (id: string) =>
  getJson<GeneratedTitle>(`/api/conversations/${id}/title`, { method: "POST" });

export type ExportFormat = "markdown" | "json";

export const conversationExportUrl = (id: string, format: ExportFormat) =>
  `/api/conversations/${id}/export${toQuery({ format })}`;

/**
 * Sohbeti dışa aktarır ve içeriği Blob olarak döndürür. Dosya adı istemcide
 * üretilir: `Content-Disposition` başlığı CORS nedeniyle okunamayabilir.
 */
export async function exportConversation(id: string, format: ExportFormat): Promise<Blob> {
  const res = await request(conversationExportUrl(id, format));
  return res.blob();
}

export type MessageVersion = {
  version: number;
  content: string;
  sources: Source[] | null;
  meta: (MessageMeta & { feedback?: MessageFeedback }) | null;
  created_at: string;
  replaced_at: string;
};

export type MessageVersions = {
  message_id: number;
  current_version: number;
  versions: MessageVersion[];
};

/** Yeniden üretilen bir cevabın eski sürümleri (eskiden yeniye). */
export const listMessageVersions = (conversationId: string, messageId: number, signal?: AbortSignal) =>
  getJson<MessageVersions>(
    `/api/conversations/${conversationId}/messages/${messageId}/versions`,
    { signal },
  );
