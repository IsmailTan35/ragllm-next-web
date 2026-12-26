import { getJson, sendJson } from "./client";

export const SEARCH_MODES = ["hybrid", "vector", "keyword"] as const;
export type SearchMode = (typeof SEARCH_MODES)[number];

export type KeywordRanker = "ts_rank_cd" | "bm25";
export type QueryExpansion = "none" | "multi_query" | "hyde";
export type VectorStoreName = "pgvector" | "qdrant";

/**
 * Search options (same fields as `RagOptions`). All are optional;
 * a field not given falls back to the backend default. Do not send `null`:
 * omit the field entirely.
 */
export type SearchOptions = {
  mode?: SearchMode;
  /** 1–50 */
  top_k?: number;
  /** Number of candidates taken from each search, 1–500. */
  candidates?: number;
  /** If given, only these documents are searched; an empty list returns no results. */
  document_ids?: string[];
  vector_weight?: number;
  keyword_weight?: number;
  rrf_k?: number;
  keyword_ranker?: KeywordRanker;
  rerank?: boolean;
  rerank_candidates?: number;
  query_expansion?: QueryExpansion;
  expansion_queries?: number;
  vector_store?: VectorStoreName;
  /** Only meaningful on a store with `supports_native_hybrid` and when `mode=hybrid`. */
  native_hybrid?: boolean;
  /** HNSW search width; the store's default if not given. */
  ef_search?: number;
  /** The LLM used for query expansion. */
  model?: string;
};

export type SearchRequest = SearchOptions & { query: string };

export type SearchResult = {
  /** Chunk id (`chunks.id`). */
  id: number;
  content: string;
  page: number | null;
  document_id: string;
  filename: string;
  /** Rank in the vector search; null if the chunk did not come from that search. */
  vector_rank: number | null;
  /** Rank in the keyword search; null if the chunk did not come from that search. */
  keyword_rank: number | null;
  /** Fused (RRF) score. */
  score: number;
  /** Cosine similarity; null in `keyword` mode. */
  vector_score?: number | null;
  /** Raw keyword score (ts_rank_cd or BM25). */
  keyword_score?: number | null;
  /** Cross-encoder relevance score (0–1); null if the reranker was not applied. */
  rerank_score?: number | null;
  /** Rank after the reranker (from 1); null if not applied. */
  rerank_rank?: number | null;
};

export type SearchQueryInfo = {
  kind: "original" | "variant" | "hyde";
  text: string;
  /** Whether the query was used in the vector search. */
  vector: boolean;
  /** Whether the query was used in the keyword search. */
  keyword: boolean;
};

export type SearchTimings = {
  expand_ms?: number;
  embed_ms?: number;
  search_ms?: number;
  rerank_ms?: number;
  total_ms?: number;
  [stage: string]: number | undefined;
};

export type SearchExtra = {
  expansion?: {
    mode: QueryExpansion;
    queries: Array<{ kind: string; text: string }>;
    error?: string;
    skipped?: string;
  };
  vector_store?: {
    requested?: string;
    used?: string;
    native_hybrid?: boolean;
    lists?: number;
    error?: string;
    note?: string;
  };
  rerank?: { applied: boolean; candidates: number; changed?: number; error?: string };
  [key: string]: unknown;
};

export type SearchDetail = {
  query: string;
  queries: SearchQueryInfo[];
  /** Resolved options (defaults filled in). */
  options: Record<string, unknown>;
  timings: SearchTimings;
  extra: SearchExtra;
  hits: SearchResult[];
};

export type NumberLimit = { min?: number; max?: number };

export type VectorStoreChoice = {
  name: VectorStoreName;
  default: boolean;
  available: boolean;
  supports_native_hybrid: boolean;
};

export type RerankerStatus = {
  available: boolean;
  url?: string;
  model?: string | null;
  dtype?: string | null;
  max_input_length?: number | null;
  max_batch?: number | null;
  error?: string;
  enabled_by_default: boolean;
};

export type SearchConfig = {
  defaults: {
    mode: SearchMode;
    top_k: number;
    candidates: number;
    temperature?: number;
    model?: string | null;
    document_ids?: string[] | null;
    vector_weight: number;
    keyword_weight: number;
    rrf_k: number;
    keyword_ranker: KeywordRanker;
    rerank: boolean;
    rerank_candidates: number;
    query_expansion: QueryExpansion;
    expansion_queries: number;
    vector_store: VectorStoreName;
    native_hybrid: boolean;
    ef_search: number | null;
  };
  modes: SearchMode[];
  keyword_rankers: KeywordRanker[];
  query_expansions: QueryExpansion[];
  vector_stores: VectorStoreChoice[];
  reranker: RerankerStatus;
  limits: Partial<
    Record<
      | "top_k"
      | "candidates"
      | "vector_weight"
      | "keyword_weight"
      | "rrf_k"
      | "rerank_candidates"
      | "expansion_queries"
      | "ef_search",
      NumberLimit
    >
  >;
  embed_model: string;
  embed_dim: number;
};

export type VectorStoreSync = {
  /** pgvector: always "source". Qdrant: idle, syncing, ok, unavailable, error. */
  state?: string;
  last_sync_at?: string | null;
  last_duration_ms?: number | null;
  last_upserted?: number;
  last_deleted?: number;
  total_upserted?: number;
  total_deleted?: number;
  runs?: number;
  error?: string | null;
  listening?: boolean;
  /** A count for pgvector; missing/extra chunk counts for Qdrant (absent if Qdrant is down). */
  pending?: number | { missing: number; stale: number; postgres_count: number };
  in_sync?: boolean;
};

export type VectorStoreIndex = {
  type?: string;
  name?: string;
  distance?: string;
  m?: number | null;
  ef_construction?: number | null;
  ef_search?: number | null;
  size_bytes?: number | null;
  full_scan_threshold_kb?: number | null;
  indexed_vectors_count?: number | null;
  segments_count?: number | null;
  status?: string | null;
  sparse?: { name?: string; modifier?: string; weights?: string } | null;
};

export type VectorStoreStatus = {
  name: string;
  available: boolean;
  url?: string;
  collection?: string;
  collection_exists?: boolean;
  /** Number of chunks (points) in the store; absent if the store is down. */
  count?: number;
  index?: VectorStoreIndex;
  sync?: VectorStoreSync;
  error?: string;
};

export type VectorStores = { default: string; stores: VectorStoreStatus[] };

export type QdrantSyncResult = {
  upserted?: number;
  deleted?: number;
  postgres_count?: number;
  rebuilt?: boolean;
  collection_created?: boolean;
  duration_ms?: number;
  /** true: another backend instance was syncing at the same time. */
  skipped?: boolean;
  reason?: string;
};

/** /api/search: the response can be a flat list or `{ results: [...] }`. */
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

/** The same search; with generated queries, stage durations, reranker and store status. */
export const searchDetail = (body: SearchRequest, signal?: AbortSignal) =>
  sendJson<SearchDetail>("/api/search/detail", body, { signal });

/** Selectable values, defaults, limits, reranker and store status. Does not return an error. */
export const getSearchConfig = (signal?: AbortSignal) =>
  getJson<SearchConfig>("/api/search/config", { signal });

export const getVectorStores = (signal?: AbortSignal) =>
  getJson<VectorStores>("/api/vector-stores", { signal });

/** Syncs Qdrant now. 503: Qdrant is unreachable. */
export const syncQdrant = () =>
  getJson<QdrantSyncResult>("/api/vector-stores/qdrant/sync", { method: "POST" });

/** Deletes the Qdrant collection and rebuilds it from the chunks in PostgreSQL. 503: Qdrant is unreachable. */
export const rebuildQdrant = () =>
  getJson<QdrantSyncResult>("/api/vector-stores/qdrant/rebuild", { method: "POST" });
