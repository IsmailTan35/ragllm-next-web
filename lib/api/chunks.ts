import { getJson } from "./client";
import type { DocumentMetadata, DocumentStatus } from "./documents";

/** A document chunk (the embedding is not returned). */
export type DocumentChunk = {
  id: number;
  document_id: string;
  /** Order within the document, from 0. */
  idx: number;
  page: number | null;
  content: string;
  /** Headings in effect where the chunk starts, outermost to innermost. */
  heading_path: string[] | null;
  /** Range in the full text; null for wave 0 chunks. */
  char_start: number | null;
  char_end: number | null;
  char_count: number;
  token_estimate: number;
  metadata: DocumentMetadata | null;
};

export type ChunkPage = {
  items: DocumentChunk[];
  total: number;
  limit: number;
  offset: number;
  document: { id: string; filename: string; status: DocumentStatus };
};

export type ChunkWithNeighbors = {
  chunk: DocumentChunk;
  previous: DocumentChunk[];
  next: DocumentChunk[];
  document: { id: string; filename: string; status: DocumentStatus; chunk_count: number | null };
};

export type ChunkQuery = {
  /** 1–200, default 20. */
  limit?: number;
  offset?: number;
  /** Only the chunks of this page (slide, worksheet). */
  page?: number;
  /** Phrase occurring in the chunk text. */
  q?: string;
};

export function listDocumentChunks(documentId: string, query: ChunkQuery = {}, signal?: AbortSignal) {
  const params = new URLSearchParams();
  if (query.limit != null) params.set("limit", String(query.limit));
  if (query.offset != null) params.set("offset", String(query.offset));
  if (query.page != null) params.set("page", String(query.page));
  if (query.q?.trim()) params.set("q", query.q.trim());
  const text = params.toString();
  return getJson<ChunkPage>(`/api/documents/${documentId}/chunks${text ? `?${text}` : ""}`, {
    signal,
  });
}

/**
 * The chunk and the previous/next `neighbors` (0–10) chunks in the same document. `chunkId`
 * is the `id` value in search results. 404: no such chunk (if the document was
 * re-indexed, the old ids are invalid).
 */
export const getChunk = (chunkId: number, neighbors = 1, signal?: AbortSignal) =>
  getJson<ChunkWithNeighbors>(`/api/chunks/${chunkId}?neighbors=${neighbors}`, { signal });
