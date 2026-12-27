import { API_URL, getJson, sendJson, sendVoid } from "./client";

/**
 * Fallback extension list used when the backend is unreachable. The current list
 * is in the `extensions` field of the `getIngestOptions()` response.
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

/** Processing stage: queued → extracting / ocr → chunking → embedding → writing → done | failed. */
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

/** The settings the document's chunks were produced with (`chunking` on the document object). */
export type ChunkingSettings = {
  strategy: ChunkStrategy;
  size: number;
  overlap: number;
  contextual: boolean;
  semantic_threshold: number | null;
};

/** Chunking fields in upload and re-index requests; a field not given falls back to the default. */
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

  // Wave 1 fields. An old backend may not return them; that is why they are optional.
  stage?: DocumentStage;
  /** 0–100; does not go backwards during a single processing run. */
  progress?: number;
  /** Display-ready stage detail: "OCR: page 2/3", "32/87 chunks". */
  stage_detail?: string | null;
  /** Extension of the stored file, without the dot. */
  file_type?: string | null;
  source_type?: DocumentSourceType;
  source_url?: string | null;
  content_hash?: string | null;
  collection_id?: string;
  collection_name?: string;
  tags?: string[];
  metadata?: DocumentMetadata;
  /** null for documents processed in wave 0. */
  chunking?: ChunkingSettings | null;
  char_count?: number | null;
  token_estimate?: number | null;
  /** The reason if the last re-index failed; the document stays `ready` with its old chunks. */
  reindex_error?: string | null;
  processed_at?: string | null;
  updated_at?: string | null;
};

/** Response of the upload endpoints: document + duplicate info. */
export type UploadedDocument = DocumentInfo & {
  /** true: no new document was created, the existing document with the same content was returned. */
  duplicate?: boolean;
  duplicate_of?: string | null;
};

export type OnDuplicate = "return" | "allow";

/** Shared options of the upload (file, URL, text) requests. */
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
  /** Text occurring in the document name. */
  q?: string;
  /** Documents carrying all of them. */
  tags?: string[];
  collection_id?: string;
  /** File types (without the dot); any of them. */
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
  /** Replaced entirely with the new one; [] to clear. */
  tags?: string[];
  /** Replaced entirely with the new one. */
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

/** Flat list of all documents, newest to oldest (same as wave 0). */
export const listDocuments = (signal?: AbortSignal) =>
  getJson<DocumentInfo[]>("/api/documents", { signal });

/** Filtered and sorted flat list (no pagination). */
export const listDocumentsBy = (query: DocumentQuery, signal?: AbortSignal) =>
  getJson<DocumentInfo[]>(`/api/documents${documentQueryString(query)}`, { signal });

/** Filtered, sorted and paginated list; `total` is the total count matching the filters. */
export const queryDocuments = (
  query: DocumentQuery,
  paging: { limit: number; offset: number },
  signal?: AbortSignal,
) => getJson<DocumentPage>(`/api/documents${documentQueryString(query, paging)}`, { signal });

export const listDocumentTags = (signal?: AbortSignal) =>
  getJson<TagCount[]>("/api/documents/tags", { signal });

export const getIngestOptions = (signal?: AbortSignal) =>
  getJson<IngestOptions>("/api/documents/options", { signal });

/** Multi-file upload. The options apply to all files in the request. */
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

/** The page is downloaded during the request; an error (blocked address, timeout...) is returned immediately. */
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

/** Fields not given come from the document's current setting. 409: the document is currently being processed. */
export const reindexDocument = (id: string, chunking: ChunkingRequest = {}) =>
  sendJson<DocumentInfo>(`/api/documents/${id}/reindex`, chunking);

/** Applied only to the listed documents (1–200 ids). */
export const reindexDocuments = (documentIds: string[], chunking: ChunkingRequest = {}) =>
  sendJson<BulkReindexResult>("/api/documents/reindex", {
    document_ids: documentIds,
    ...chunking,
  });

/** Re-processes a failed document with the settings it was uploaded with. 409: the document is not `failed`. */
export const retryDocument = (id: string) =>
  getJson<DocumentInfo>(`/api/documents/${id}/retry`, { method: "POST" });

/** Extracted full text. 409: the document is still being processed; 404: no text. */
export const getDocumentText = (id: string, signal?: AbortSignal) =>
  getJson<DocumentText>(`/api/documents/${id}/text`, { signal });

export const getDocumentStats = (id: string, signal?: AbortSignal) =>
  getJson<DocumentStats>(`/api/documents/${id}/stats`, { signal });

/** Download URL of the stored original file (Content-Disposition: attachment). */
export const documentFileUrl = (id: string) => `${API_URL}/api/documents/${id}/file`;
