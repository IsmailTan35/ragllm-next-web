import { getJson, sendJson } from "./client";

export const SEARCH_MODES = ["hybrid", "vector", "keyword"] as const;
export type SearchMode = (typeof SEARCH_MODES)[number];

export type KeywordRanker = "ts_rank_cd" | "bm25";
export type QueryExpansion = "none" | "multi_query" | "hyde";
export type VectorStoreName = "pgvector" | "qdrant";

/**
 * Arama seçenekleri (`RagOptions` ile aynı alanlar). Hepsi isteğe bağlıdır;
 * verilmeyen alan backend varsayılanına düşer. `null` göndermeyin: alanı
 * hiç eklemeyin.
 */
export type SearchOptions = {
  mode?: SearchMode;
  /** 1–50 */
  top_k?: number;
  /** Her aramadan alınan aday sayısı, 1–500. */
  candidates?: number;
  /** Verilirse yalnızca bu belgelerde aranır; boş liste sonuç döndürmez. */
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
  /** Yalnızca `supports_native_hybrid` olan depoda ve `mode=hybrid` iken anlamlı. */
  native_hybrid?: boolean;
  /** HNSW arama genişliği; verilmezse deponun varsayılanı. */
  ef_search?: number;
  /** Sorgu genişletmede kullanılan LLM. */
  model?: string;
};

export type SearchRequest = SearchOptions & { query: string };

export type SearchResult = {
  /** Parça kimliği (`chunks.id`). */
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
  /** Kosinüs benzerliği; `keyword` modunda null. */
  vector_score?: number | null;
  /** Ham anahtar kelime puanı (ts_rank_cd ya da BM25). */
  keyword_score?: number | null;
  /** Cross-encoder ilgililik puanı (0–1); reranker uygulanmadıysa null. */
  rerank_score?: number | null;
  /** Reranker sonrası sıra (1'den); uygulanmadıysa null. */
  rerank_rank?: number | null;
};

export type SearchQueryInfo = {
  kind: "original" | "variant" | "hyde";
  text: string;
  /** Sorgu vektör aramasında kullanıldı mı. */
  vector: boolean;
  /** Sorgu anahtar kelime aramasında kullanıldı mı. */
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
  /** Çözülmüş seçenekler (varsayılanlar doldurulmuş). */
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
  /** pgvector: her zaman "source". Qdrant: idle, syncing, ok, unavailable, error. */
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
  /** pgvector için sayı; Qdrant için eksik/fazla parça sayıları (Qdrant kapalıysa yok). */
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
  /** Depodaki parça (nokta) sayısı; depo kapalıysa yok. */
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
  /** true: aynı anda başka bir backend örneği eşitliyordu. */
  skipped?: boolean;
  reason?: string;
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

/** Aynı arama; üretilen sorgular, aşama süreleri, reranker ve depo durumu ile. */
export const searchDetail = (body: SearchRequest, signal?: AbortSignal) =>
  sendJson<SearchDetail>("/api/search/detail", body, { signal });

/** Seçilebilir değerler, varsayılanlar, sınırlar, reranker ve depo durumu. Hata döndürmez. */
export const getSearchConfig = (signal?: AbortSignal) =>
  getJson<SearchConfig>("/api/search/config", { signal });

export const getVectorStores = (signal?: AbortSignal) =>
  getJson<VectorStores>("/api/vector-stores", { signal });

/** Qdrant'ı şimdi eşitler. 503: Qdrant'a ulaşılamıyor. */
export const syncQdrant = () =>
  getJson<QdrantSyncResult>("/api/vector-stores/qdrant/sync", { method: "POST" });

/** Qdrant koleksiyonunu silip PostgreSQL'deki parçalardan baştan kurar. 503: Qdrant'a ulaşılamıyor. */
export const rebuildQdrant = () =>
  getJson<QdrantSyncResult>("/api/vector-stores/qdrant/rebuild", { method: "POST" });
