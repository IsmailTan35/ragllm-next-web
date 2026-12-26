import { API_URL, getJson, sendJson, sendVoid } from "./client";

/**
 * Backend'e ulaşılamadığında kullanılan yedek uzantı listesi. Güncel liste
 * `getIngestOptions()` cevabındaki `extensions` alanındadır.
 */
export const ACCEPTED_EXTENSIONS = [
  ".pdf",
  ".docx",
  ".pptx",
  ".xlsx",
  ".csv",
  ".tsv",
  ".html",
  ".htm",
  ".xhtml",
  ".epub",
  ".eml",
  ".txt",
  ".md",
  ".markdown",
  ".png",
  ".jpg",
  ".jpeg",
  ".tif",
  ".tiff",
  ".bmp",
  ".webp",
] as const;

export type DocumentStatus = "processing" | "ready" | "failed";

/** İşleme aşaması: queued → extracting / ocr → chunking → embedding → writing → done | failed. */
export type DocumentStage =
  | "queued"
  | "extracting"
  | "ocr"
  | "chunking"
  | "embedding"
  | "writing"
  | "done"
  | "failed";

export type DocumentSourceType = "file" | "url" | "text";

export type ChunkStrategy = "recursive" | "markdown" | "sentence" | "semantic";

/** Belgenin parçalarının üretildiği ayarlar (belge nesnesindeki `chunking`). */
export type ChunkingSettings = {
  strategy: ChunkStrategy;
  size: number;
  overlap: number;
  contextual: boolean;
  semantic_threshold: number | null;
};

/** Yükleme ve yeniden indeksleme isteklerindeki parçalama alanları; verilmeyen alan varsayılana düşer. */
export type ChunkingRequest = {
  strategy?: ChunkStrategy;
  chunk_size?: number;
  chunk_overlap?: number;
  contextual?: boolean;
  semantic_threshold?: number;
};

export type MetadataValue = string | number | boolean | null;
export type DocumentMetadata = Record<string, MetadataValue>;

export type DocumentInfo = {
  id: string;
  filename: string;
  size_bytes: number;
  status: DocumentStatus;
  error: string | null;
  page_count: number | null;
  chunk_count: number | null;
  used_ocr: boolean | null;
  created_at: string;

  // Dalga 1 alanları. Eski bir backend bunları döndürmeyebilir; bu yüzden isteğe bağlılar.
  stage?: DocumentStage;
  /** 0–100; bir işleme boyunca geri gitmez. */
  progress?: number;
  /** Gösterilmeye hazır aşama ayrıntısı: "OCR: sayfa 2/3", "32/87 parça". */
  stage_detail?: string | null;
  /** Saklanan dosyanın uzantısı, noktasız. */
  file_type?: string | null;
  source_type?: DocumentSourceType;
  source_url?: string | null;
  content_hash?: string | null;
  collection_id?: string;
  collection_name?: string;
  tags?: string[];
  metadata?: DocumentMetadata;
  /** Dalga 0'da işlenmiş belgelerde null. */
  chunking?: ChunkingSettings | null;
  char_count?: number | null;
  token_estimate?: number | null;
  /** Son yeniden indeksleme başarısız olduysa nedeni; belge eski parçalarıyla `ready` kalır. */
  reindex_error?: string | null;
  processed_at?: string | null;
  updated_at?: string | null;
};

/** Yükleme uç noktalarının cevabı: belge + kopya bilgisi. */
export type UploadedDocument = DocumentInfo & {
  /** true: yeni belge oluşturulmadı, aynı içerikli var olan belge döndü. */
  duplicate?: boolean;
  duplicate_of?: string | null;
};

export type OnDuplicate = "return" | "allow";

/** Yükleme (dosya, URL, metin) isteklerinin ortak seçenekleri. */
export type IngestRequestOptions = ChunkingRequest & {
  collection_id?: string;
  tags?: string[];
  metadata?: DocumentMetadata;
  on_duplicate?: OnDuplicate;
};

export type IngestOptions = {
  extensions: string[];
  strategies: ChunkStrategy[];
  defaults: ChunkingSettings;
  limits: {
    chunk_size_min: number;
    chunk_size_max: number;
    max_upload_mb: number;
    url_max_mb: number;
    url_timeout_seconds: number;
    max_text_chars: number;
    ingest_concurrency: number;
  };
  stages: DocumentStage[];
  default_collection_id: string;
};

export const DOCUMENT_SORT_KEYS = [
  "created_at",
  "updated_at",
  "filename",
  "size_bytes",
  "chunk_count",
  "page_count",
  "status",
] as const;
export type DocumentSortKey = (typeof DOCUMENT_SORT_KEYS)[number];

export type DocumentQuery = {
  /** Belge adında geçen metin. */
  q?: string;
  /** Hepsini taşıyan belgeler. */
  tags?: string[];
  collection_id?: string;
  /** Dosya türleri (noktasız); herhangi biri. */
  types?: string[];
  status?: DocumentStatus;
  source_type?: DocumentSourceType;
  sort?: DocumentSortKey;
  order?: "asc" | "desc";
};

export type DocumentPage = {
  items: DocumentInfo[];
  total: number;
  limit: number;
  offset: number;
};

export type TagCount = { tag: string; count: number };

export type BulkReindexResult = {
  results: Array<{
    document_id: string;
    result: "queued" | "not_found" | "busy" | "missing_file";
  }>;
  queued: number;
};

export type DocumentText = {
  document_id: string;
  filename: string;
  char_count: number;
  token_estimate: number;
  text: string;
  pages: Array<{ page: number | null; char_start: number; char_end: number }>;
};

export type HistogramBucket = { from: number; to: number; count: number };

export type DocumentStats = {
  document_id: string;
  filename: string;
  status: DocumentStatus;
  chunking: ChunkingSettings | null;
  page_count: number | null;
  chunk_count: number;
  char_count: number | null;
  token_estimate: number | null;
  chunk_char_count: number;
  chunk_token_estimate: number;
  overlap_ratio: number | null;
  chunk_length: { min: number; max: number; mean: number; median: number; p90: number } | null;
  histogram: HistogramBucket[];
};

export type DocumentUpdate = {
  filename?: string;
  /** Bütünüyle yenisiyle değiştirilir; silmek için []. */
  tags?: string[];
  /** Bütünüyle yenisiyle değiştirilir. */
  metadata?: DocumentMetadata;
  collection_id?: string;
};

export function hasAcceptedExtension(
  filename: string,
  extensions: readonly string[] = ACCEPTED_EXTENSIONS,
): boolean {
  const lower = filename.toLowerCase();
  return extensions.some((ext) => lower.endsWith(ext.toLowerCase()));
}

function documentQueryString(query: DocumentQuery, paging?: { limit: number; offset: number }) {
  const params = new URLSearchParams();
  if (query.q?.trim()) params.set("q", query.q.trim());
  for (const tag of query.tags ?? []) params.append("tag", tag);
  if (query.collection_id) params.set("collection_id", query.collection_id);
  for (const type of query.types ?? []) params.append("type", type);
  if (query.status) params.set("status", query.status);
  if (query.source_type) params.set("source_type", query.source_type);
  if (query.sort) params.set("sort", query.sort);
  if (query.order) params.set("order", query.order);
  if (paging) {
    params.set("limit", String(paging.limit));
    params.set("offset", String(paging.offset));
  }
  const text = params.toString();
  return text ? `?${text}` : "";
}

/** Tüm belgelerin düz listesi, yeniden eskiye (dalga 0 ile aynı). */
export const listDocuments = (signal?: AbortSignal) =>
  getJson<DocumentInfo[]>("/api/documents", { signal });

/** Süzülmüş ve sıralanmış düz liste (sayfalama yok). */
export const listDocumentsBy = (query: DocumentQuery, signal?: AbortSignal) =>
  getJson<DocumentInfo[]>(`/api/documents${documentQueryString(query)}`, { signal });

/** Süzülmüş, sıralanmış ve sayfalanmış liste; `total` süzgeçlere uyan toplam sayıdır. */
export const queryDocuments = (
  query: DocumentQuery,
  paging: { limit: number; offset: number },
  signal?: AbortSignal,
) => getJson<DocumentPage>(`/api/documents${documentQueryString(query, paging)}`, { signal });

export const listDocumentTags = (signal?: AbortSignal) =>
  getJson<TagCount[]>("/api/documents/tags", { signal });

export const getIngestOptions = (signal?: AbortSignal) =>
  getJson<IngestOptions>("/api/documents/options", { signal });

/** Çoklu dosya yükleme. Seçenekler istekteki tüm dosyalara uygulanır. */
export function uploadDocuments(files: File[], options: IngestRequestOptions = {}) {
  const form = new FormData();
  for (const file of files) form.append("files", file);
  if (options.on_duplicate) form.append("on_duplicate", options.on_duplicate);
  if (options.collection_id) form.append("collection_id", options.collection_id);
  for (const tag of options.tags ?? []) form.append("tags", tag);
  if (options.metadata && Object.keys(options.metadata).length) {
    form.append("metadata", JSON.stringify(options.metadata));
  }
  if (options.strategy) form.append("strategy", options.strategy);
  if (options.chunk_size != null) form.append("chunk_size", String(options.chunk_size));
  if (options.chunk_overlap != null) form.append("chunk_overlap", String(options.chunk_overlap));
  if (options.contextual != null) form.append("contextual", String(options.contextual));
  if (options.semantic_threshold != null) {
    form.append("semantic_threshold", String(options.semantic_threshold));
  }
  return getJson<UploadedDocument[]>("/api/documents", { method: "POST", body: form });
}

/** Sayfa istek sırasında indirilir; hata (engelli adres, zaman aşımı...) hemen döner. */
export const importDocumentFromUrl = (
  body: IngestRequestOptions & { url: string; filename?: string },
) => sendJson<UploadedDocument>("/api/documents/url", body);

export const createDocumentFromText = (
  body: IngestRequestOptions & { text: string; title?: string; format?: "text" | "markdown" },
) => sendJson<UploadedDocument>("/api/documents/text", body);

export const getDocument = (id: string, signal?: AbortSignal) =>
  getJson<DocumentInfo>(`/api/documents/${id}`, { signal });

export const updateDocument = (id: string, patch: DocumentUpdate) =>
  sendJson<DocumentInfo>(`/api/documents/${id}`, patch, { method: "PATCH" });

export const deleteDocument = (id: string) =>
  sendVoid(`/api/documents/${id}`, { method: "DELETE" });

/** Verilmeyen alanlar belgenin mevcut ayarından gelir. 409: belge şu anda işleniyor. */
export const reindexDocument = (id: string, chunking: ChunkingRequest = {}) =>
  sendJson<DocumentInfo>(`/api/documents/${id}/reindex`, chunking);

/** Yalnızca sayılan belgelere uygulanır (1–200 kimlik). */
export const reindexDocuments = (documentIds: string[], chunking: ChunkingRequest = {}) =>
  sendJson<BulkReindexResult>("/api/documents/reindex", {
    document_ids: documentIds,
    ...chunking,
  });

/** Başarısız belgeyi yüklendiği ayarlarla yeniden işler. 409: belge `failed` değil. */
export const retryDocument = (id: string) =>
  getJson<DocumentInfo>(`/api/documents/${id}/retry`, { method: "POST" });

/** Çıkarılmış tam metin. 409: belge henüz işleniyor; 404: metin yok. */
export const getDocumentText = (id: string, signal?: AbortSignal) =>
  getJson<DocumentText>(`/api/documents/${id}/text`, { signal });

export const getDocumentStats = (id: string, signal?: AbortSignal) =>
  getJson<DocumentStats>(`/api/documents/${id}/stats`, { signal });

/** Saklanan özgün dosyanın indirme adresi (Content-Disposition: attachment). */
export const documentFileUrl = (id: string) => `${API_URL}/api/documents/${id}/file`;
