import { sendJson } from "./client";

export const SEARCH_MODES = ["hybrid", "vector", "keyword"] as const;
export type SearchMode = (typeof SEARCH_MODES)[number];

export type SearchRequest = {
  query: string;
  top_k?: number;
  /** Backend bu alanı tanımıyorsa yok sayar ve hibrit arama yapar. */
  mode?: SearchMode;
};

export type SearchResult = {
  id: number;
  content: string;
  page: number | null;
  document_id: string;
  filename: string;
  /** Vektör aramasındaki sıra; parça o aramadan gelmediyse null. */
  vector_rank: number | null;
  /** Anahtar kelime aramasındaki sıra; parça o aramadan gelmediyse null. */
  keyword_rank: number | null;
  /** Birleşik (RRF) puan. */
  score: number;
};

/** /api/search: yanıt düz liste ya da `{ results: [...] }` olabilir. */
export async function searchChunks(
  body: SearchRequest,
  signal?: AbortSignal,
): Promise<SearchResult[]> {
  const data = await sendJson<SearchResult[] | { results?: SearchResult[] }>(
    "/api/search",
    body,
    { signal },
  );
  if (Array.isArray(data)) return data;
  return Array.isArray(data?.results) ? data.results : [];
}
