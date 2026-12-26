import type {
  KeywordRanker,
  NumberLimit,
  QueryExpansion,
  SearchConfig,
  SearchMode,
  SearchOptions,
  VectorStoreName,
} from "@/lib/api";

/** Form state of a configuration in the search lab. An empty number field is kept as NaN. */
export type LabOptions = {
  mode: SearchMode;
  top_k: number;
  candidates: number;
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
  /** null: the store's default. */
  ef_search: number | null;
};

export type NumericKey =
  | "top_k"
  | "candidates"
  | "vector_weight"
  | "keyword_weight"
  | "rrf_k"
  | "rerank_candidates"
  | "expansion_queries"
  | "ef_search";

/** Values used to build the form when the backend is unreachable (docs/api/retrieval.md). */
export const FALLBACK_SEARCH_CONFIG: SearchConfig = {
  defaults: {
    mode: "hybrid",
    top_k: 6,
    candidates: 30,
    vector_weight: 1,
    keyword_weight: 0.3,
    rrf_k: 2,
    keyword_ranker: "ts_rank_cd",
    rerank: false,
    rerank_candidates: 20,
    query_expansion: "none",
    expansion_queries: 3,
    vector_store: "pgvector",
    native_hybrid: false,
    ef_search: null,
  },
  modes: ["hybrid", "vector", "keyword"],
  keyword_rankers: ["ts_rank_cd", "bm25"],
  query_expansions: ["none", "multi_query", "hyde"],
  vector_stores: [
    { name: "pgvector", default: true, available: true, supports_native_hybrid: false },
    { name: "qdrant", default: false, available: false, supports_native_hybrid: true },
  ],
  reranker: { available: false, enabled_by_default: false },
  limits: {
    top_k: { min: 1, max: 50 },
    candidates: { min: 1, max: 500 },
    vector_weight: { min: 0, max: 10 },
    keyword_weight: { min: 0, max: 10 },
    rrf_k: { min: 1, max: 1000 },
    rerank_candidates: { min: 1, max: 200 },
    expansion_queries: { min: 1, max: 6 },
    ef_search: { min: 1, max: 10000 },
  },
  embed_model: "",
  embed_dim: 0,
};

export const MODE_LABELS: Record<SearchMode, string> = {
  hybrid: "Hibrit",
  vector: "Vektör",
  keyword: "Anahtar kelime",
};

export const MODE_TITLES: Record<SearchMode, string> = {
  hybrid: "Vektör ve anahtar kelime aramasını birleştirir (ağırlıklı RRF)",
  vector: "Yalnızca anlam benzerliği (embedding)",
  keyword: "Yalnızca tam metin araması",
};

export const EXPANSION_LABELS: Record<QueryExpansion, string> = {
  none: "Kapalı",
  multi_query: "Çoklu sorgu (multi_query)",
  hyde: "Varsayımsal cevap (HyDE)",
};

export const RANKER_LABELS: Record<KeywordRanker, string> = {
  ts_rank_cd: "ts_rank_cd (PostgreSQL)",
  bm25: "BM25",
};

export function defaultLabOptions(config: SearchConfig): LabOptions {
  const d = config.defaults;
  return {
    mode: d.mode,
    top_k: d.top_k,
    candidates: d.candidates,
    vector_weight: d.vector_weight,
    keyword_weight: d.keyword_weight,
    rrf_k: d.rrf_k,
    keyword_ranker: d.keyword_ranker,
    rerank: d.rerank,
    rerank_candidates: d.rerank_candidates,
    query_expansion: d.query_expansion,
    expansion_queries: d.expansion_queries,
    vector_store: d.vector_store,
    native_hybrid: d.native_hybrid,
    ef_search: d.ef_search ?? null,
  };
}

/** Starting point for the second configuration of the comparison: same settings, different mode. */
export function defaultCompareOptions(config: SearchConfig): LabOptions {
  const base = defaultLabOptions(config);
  return { ...base, mode: base.mode === "vector" ? "hybrid" : "vector" };
}

export function supportsNativeHybrid(options: LabOptions, config: SearchConfig): boolean {
  return (
    options.mode === "hybrid" &&
    (config.vector_stores.find((s) => s.name === options.vector_store)?.supports_native_hybrid ?? false)
  );
}

/** Whether the option has any effect in this configuration (if not, the field is shown disabled). */
export function isRelevant(key: keyof LabOptions, options: LabOptions, config: SearchConfig): boolean {
  const native = options.native_hybrid && supportsNativeHybrid(options, config);
  switch (key) {
    case "vector_weight":
    case "keyword_weight":
    case "rrf_k":
      return options.mode === "hybrid" && !native;
    case "keyword_ranker":
      return options.mode !== "vector" && !native;
    case "rerank_candidates":
      return options.rerank;
    case "expansion_queries":
      return options.query_expansion === "multi_query";
    case "vector_store":
    case "ef_search":
      return options.mode !== "keyword";
    case "native_hybrid":
      return supportsNativeHybrid(options, config);
    default:
      return true;
  }
}

const INTEGER_KEYS: ReadonlySet<NumericKey> = new Set([
  "top_k",
  "candidates",
  "rrf_k",
  "rerank_candidates",
  "expansion_queries",
  "ef_search",
]);

function checkNumber(value: number, limit: NumberLimit | undefined, integer: boolean): string | null {
  if (!Number.isFinite(value)) return "Bir sayı girin.";
  if (integer && !Number.isInteger(value)) return "Tam sayı girin.";
  if (limit?.min != null && value < limit.min) return `En az ${limit.min} olmalı.`;
  if (limit?.max != null && value > limit.max) return `En çok ${limit.max} olabilir.`;
  return null;
}

export type LabErrors = Partial<Record<NumericKey, string>>;

export function labErrors(options: LabOptions, config: SearchConfig): LabErrors {
  const errors: LabErrors = {};
  const keys: Exclude<NumericKey, "ef_search">[] = [
    "top_k",
    "candidates",
    "vector_weight",
    "keyword_weight",
    "rrf_k",
    "rerank_candidates",
    "expansion_queries",
  ];
  for (const key of keys) {
    if (!isRelevant(key, options, config)) continue;
    const message = checkNumber(options[key], config.limits[key], INTEGER_KEYS.has(key));
    if (message) errors[key] = message;
  }
  if (options.ef_search != null && isRelevant("ef_search", options, config)) {
    const message = checkNumber(options.ef_search, config.limits.ef_search, true);
    if (message) errors.ef_search = message;
  }
  return errors;
}

/** Converts the form into request fields. Ineffective and empty fields are not sent (the backend default applies). */
export function toSearchOptions(options: LabOptions, config: SearchConfig): SearchOptions {
  const request: SearchOptions = {
    mode: options.mode,
    top_k: options.top_k,
    candidates: options.candidates,
    rerank: options.rerank,
    query_expansion: options.query_expansion,
  };
  if (isRelevant("vector_weight", options, config)) {
    request.vector_weight = options.vector_weight;
    request.keyword_weight = options.keyword_weight;
    request.rrf_k = options.rrf_k;
  }
  if (isRelevant("keyword_ranker", options, config)) request.keyword_ranker = options.keyword_ranker;
  if (options.rerank) request.rerank_candidates = options.rerank_candidates;
  if (options.query_expansion === "multi_query") request.expansion_queries = options.expansion_queries;
  if (isRelevant("vector_store", options, config)) {
    request.vector_store = options.vector_store;
    if (options.ef_search != null) request.ef_search = options.ef_search;
    if (supportsNativeHybrid(options, config)) request.native_hybrid = options.native_hybrid;
  }
  return request;
}

/** One-line summary of the configuration (for comparison headings). */
export function describeOptions(options: LabOptions, config: SearchConfig): string {
  const native = options.native_hybrid && supportsNativeHybrid(options, config);
  const parts: string[] = [MODE_LABELS[options.mode] ?? options.mode, `K=${options.top_k}`];
  if (options.mode === "hybrid") {
    parts.push(
      native
        ? "depoda birleştirme"
        : `ağırlık ${options.vector_weight}/${options.keyword_weight}, rrf_k=${options.rrf_k}`,
    );
  }
  if (isRelevant("keyword_ranker", options, config) && options.keyword_ranker !== "ts_rank_cd") {
    parts.push(options.keyword_ranker);
  }
  if (options.rerank) parts.push(`rerank (${options.rerank_candidates})`);
  if (options.query_expansion !== "none") {
    parts.push(
      options.query_expansion === "multi_query"
        ? `multi_query ×${options.expansion_queries}`
        : options.query_expansion,
    );
  }
  if (options.mode !== "keyword") {
    parts.push(options.vector_store);
    if (options.ef_search != null) parts.push(`ef=${options.ef_search}`);
  }
  return parts.join(" · ");
}
