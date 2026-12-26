import { getJson } from "./client";
import type { DocumentMetadata, DocumentStatus } from "./documents";

/** Bir belge parçası (embedding dönmez). */
export type DocumentChunk = {
  id: number;
  document_id: string;
  /** Belge içindeki sıra, 0'dan. */
  idx: number;
  page: number | null;
  content: string;
  /** Parçanın başladığı yerde geçerli başlıklar, dıştan içe. */
  heading_path: string[] | null;
  /** Tam metindeki aralık; dalga 0 parçalarında null. */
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
  /** 1–200, varsayılan 20. */
  limit?: number;
  offset?: number;
  /** Yalnızca bu sayfanın (slayt, çalışma sayfası) parçaları. */
  page?: number;
  /** Parça metninde geçen ifade. */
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
 * Parça ve aynı belgedeki önceki/sonraki `neighbors` (0–10) parça. `chunkId`,
 * arama sonuçlarındaki `id` değeridir. 404: parça yok (belge yeniden
 * indekslendiyse eski kimlikler geçersizdir).
 */
export const getChunk = (chunkId: number, neighbors = 1, signal?: AbortSignal) =>
  getJson<ChunkWithNeighbors>(`/api/chunks/${chunkId}?neighbors=${neighbors}`, { signal });
