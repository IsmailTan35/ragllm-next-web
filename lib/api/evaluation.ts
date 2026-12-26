import { getJson, request, sendJson, sendVoid } from "./client";

/**
 * Evaluation API (`/api/evaluation`): datasets, runs,
 * comparison, experiment matrix, options schema and export.
 * Contract: ragllm-api/docs/api/evaluation.md (types were written from the responses in the code).
 */

const BASE = "/api/evaluation";

type Query = Record<string, string | number | boolean | null | undefined>;

function withQuery(path: string, query?: Query): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value == null || value === "") continue;
    params.set(key, String(value));
  }
  const text = params.toString();
  return text ? `${path}?${text}` : path;
}

// ---------------------------------------------------------------- shared types

/** Rate field; null if it could not be measured. */
export type EvalRate = { rate: number; count: number; total: number };
/** A metric node: a rate object, a plain number, or not measured. */
export type EvalMetricValue = EvalRate | number | null | undefined;

export type EvalJson = Record<string, unknown>;

export const EVAL_ACTIVE_STATUSES: readonly string[] = ["queued", "running"];
export type EvalRunStatus =
  | "queued"
  | "running"
  | "completed"
  | "failed"
  | "cancelled"
  | "skipped";

export function isEvalActive(status: string): boolean {
  return EVAL_ACTIVE_STATUSES.includes(status);
}

// ---------------------------------------------------------------- options

export type EvalLabeled = { id: string; label: string };

export type EvalOptions = {
  /** JSON schema of the `RagOptions` class (pydantic). */
  rag_options_schema: EvalJson;
  rag_options_defaults: EvalJson;
  question_types: EvalLabeled[];
  error_tags: EvalLabeled[];
  run_statuses: string[];
  max_experiment_configs: number;
};

export const getEvalOptions = (signal?: AbortSignal) =>
  getJson<EvalOptions>(`${BASE}/options`, { signal });

// ---------------------------------------------------------------- datasets

export type EvalDataset = {
  id: string;
  name: string;
  description: string | null;
  created_at: string;
  updated_at: string;
  question_count: number;
  run_count: number;
  /** Type → question count; questions without a type are under the `untyped` key. */
  type_counts: Record<string, number>;
};

export type EvalQuestion = {
  id: number;
  position: number;
  external_id: string | null;
  question: string;
  expected_files: string[] | null;
  expected_page: number | null;
  expected_answer: string | null;
  question_type: string | null;
  language: string | null;
  answerable: boolean;
  key_facts: string[][] | null;
  evidence: string[] | null;
  extra: EvalJson | null;
};

export type EvalDatasetDetail = EvalDataset & { questions: EvalQuestion[] };

export type EvalDatasetImport = {
  name: string;
  description?: string | null;
  jsonl: string;
  replace?: boolean;
};

export const listEvalDatasets = (signal?: AbortSignal) =>
  getJson<EvalDataset[]>(`${BASE}/datasets`, { signal });

export const getEvalDataset = (id: string, signal?: AbortSignal) =>
  getJson<EvalDatasetDetail>(`${BASE}/datasets/${encodeURIComponent(id)}`, { signal });

/** 409: the same name exists (`replace` required); 422: invalid row (`satır N:` in the message). */
export const importEvalDataset = (body: EvalDatasetImport) =>
  sendJson<EvalDataset>(`${BASE}/datasets/import`, body);

export const deleteEvalDataset = (id: string) =>
  sendVoid(`${BASE}/datasets/${encodeURIComponent(id)}`, { method: "DELETE" });

// ---------------------------------------------------------------- runs

export type EvalRunConfig = {
  with_answers?: boolean;
  judge?: boolean;
  judge_model?: string | null;
  limit?: number | null;
  question_types?: string[] | null;
  scope_to_dataset?: boolean;
};

export type EvalProgress = { done: number; total: number; percent: number };

/** A few headline numbers shown in lists. */
export type EvalRunSummary = {
  questions: number | null;
  k: number | null;
  hit_at_1: EvalRate | null;
  hit_at_k: EvalRate | null;
  mrr: number | null;
  ndcg: number | null;
  accuracy: EvalRate | null;
  faithfulness: EvalRate | null;
  citation_accuracy: EvalRate | null;
  abstention: EvalRate | null;
  retrieval_ok_answer_wrong: number | null;
  failed: number | null;
};

export type EvalLatencyStat = { p50: number; p95: number; mean: number; n: number };

/** Section (search or answer) metrics: field name → rate or number. New fields show up automatically. */
export type EvalMetricSection = Record<string, EvalMetricValue>;

export type EvalTypeBreakdown = {
  count: number;
  retrieval: EvalMetricSection | null;
  answers: EvalMetricSection | null;
};

export type EvalMetrics = EvalTypeBreakdown & {
  failed: number;
  latency: Record<string, EvalLatencyStat>;
  errors: Record<string, number>;
  pipeline_notes: Record<string, number>;
  by_type: Record<string, EvalTypeBreakdown>;
};

export type EvalRun = {
  id: string;
  name: string;
  status: EvalRunStatus | string;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
  duration_ms: number | null;
  dataset_id: string | null;
  dataset_name: string | null;
  experiment_id: string | null;
  experiment_position: number | null;
  options: EvalJson;
  requested_options: EvalJson;
  config: EvalRunConfig;
  models: { llm?: string | null; embed?: string | null; judge?: string | null };
  with_answers: boolean;
  progress: EvalProgress;
  summary: EvalRunSummary | null;
  /** null in the `GET /runs` list; populated in `GET /runs/{id}`. */
  metrics: EvalMetrics | null;
  fingerprint: string | null;
  error: string | null;
  cancel_requested: boolean;
  worker: string | null;
  heartbeat_at: string | null;
};

export type EvalRunCreate = EvalRunConfig & {
  dataset_id: string;
  name?: string | null;
  options?: EvalJson;
};

export type EvalPage<T> = { items: T[]; total: number; limit: number; offset: number };

export type EvalRunListQuery = {
  limit?: number;
  offset?: number;
  dataset_id?: string;
  experiment_id?: string;
  status?: string;
};

export const listEvalRuns = (query: EvalRunListQuery = {}, signal?: AbortSignal) =>
  getJson<EvalPage<EvalRun>>(withQuery(`${BASE}/runs`, query), { signal });

export const getEvalRun = (id: string, signal?: AbortSignal) =>
  getJson<EvalRun>(`${BASE}/runs/${encodeURIComponent(id)}`, { signal });

export const createEvalRun = (body: EvalRunCreate) => sendJson<EvalRun>(`${BASE}/runs`, body);

export const cancelEvalRun = (id: string) =>
  getJson<EvalRun>(`${BASE}/runs/${encodeURIComponent(id)}/cancel`, { method: "POST" });

export const deleteEvalRun = (id: string) =>
  sendVoid(`${BASE}/runs/${encodeURIComponent(id)}`, { method: "DELETE" });

// ---------------------------------------------------------------- results

export type EvalHit = {
  n: number;
  chunk_id: number | string | null;
  document_id?: string | null;
  filename?: string | null;
  page?: number | null;
  /** Not returned when requested with `include_content=false`. */
  content?: string;
  score?: number | null;
  /** Other numeric fields added by the pipeline (vector_rank, rerank_score ...). */
  [key: string]: unknown;
};

export type EvalVerdict = {
  verdict: string | null;
  reason?: string | null;
  /** true: the verdict was given by a rule without asking the judge. */
  by_rule?: boolean;
  context?: string;
};

export type EvalResultRetrieval = {
  rank: number | null;
  rr: number;
  hit_at_1: boolean;
  hit_at_3: boolean;
  hit_at_k: boolean;
  ndcg: number | null;
  recall: number | null;
  all_found: boolean;
  evidence_total: number;
  evidence_found: number | null;
  evidence_rank: number | null;
  evidence_recall: number | null;
  context_has_answer: boolean;
};

export type EvalAnswerMetrics = {
  answerable: boolean;
  correct: boolean | null;
  abstained: boolean;
  facts: { total: number; matched: number; missing: string[]; ok: boolean } | null;
  citations: {
    cited?: number[];
    invalid?: number[];
    has_citation?: boolean;
    precision?: number | null;
    fact_support?: { total: number; supported: number; uncited: number };
    ok?: boolean | null;
  } | null;
  ungrounded_numbers: string[] | null;
  answer_language: string | null;
  language_match: boolean | null;
  judge: {
    correctness?: EvalVerdict | null;
    faithfulness?: EvalVerdict | null;
    citation_support?: EvalVerdict | null;
  } | null;
  context_has_answer: boolean;
};

export type EvalResult = {
  position: number;
  created_at: string;
  question: string;
  question_type: string | null;
  question_data: {
    external_id?: string | null;
    expected_files?: string[] | null;
    expected_page?: number | null;
    expected_answer?: string | null;
    language?: string | null;
    answerable?: boolean;
    key_facts?: string[][] | null;
    evidence?: string[] | null;
  } | null;
  query: string | null;
  hits: EvalHit[];
  answer: string | null;
  timings: Record<string, number | null> | null;
  extra: EvalJson | null;
  retrieval: EvalResultRetrieval | null;
  answer_metrics: EvalAnswerMetrics | null;
  error_tags: string[];
  error: string | null;
};

export type EvalResultsQuery = {
  only_failed?: boolean;
  question_type?: string;
  include_content?: boolean;
};

export const getEvalResults = (id: string, query: EvalResultsQuery = {}, signal?: AbortSignal) =>
  getJson<{ run_id: string; count: number; items: EvalResult[] }>(
    withQuery(`${BASE}/runs/${encodeURIComponent(id)}/results`, {
      only_failed: query.only_failed || undefined,
      question_type: query.question_type,
      include_content: query.include_content === false ? false : undefined,
    }),
    { signal },
  );

// ---------------------------------------------------------------- comparison

export type EvalChange = "improved" | "regressed" | "same" | null;

export type EvalCompareRun = {
  id: string;
  name: string;
  status: string;
  dataset_name: string | null;
  options: EvalJson | null;
  models: EvalJson | null;
  config: EvalRunConfig | null;
  created_at: string;
  duration_ms: number | null;
};

export type EvalMetricDelta = {
  metric: string;
  base: number | null;
  candidate: number | null;
  delta: number | null;
  /** true: improvement, false: regression, null: unchanged or not measured. */
  better: boolean | null;
};

export type EvalQuestionSide = {
  rank: number | null;
  correct: boolean | null;
  error_tags: string[] | null;
};

export type EvalQuestionChange = {
  position: number | null;
  question: string;
  question_type: string | null;
  retrieval: EvalChange;
  answer: EvalChange;
  base: EvalQuestionSide;
  candidate: EvalQuestionSide;
};

export type EvalChangeCounts = { improved: number; regressed: number; same: number };

export type EvalComparison = {
  base: EvalCompareRun;
  candidate: EvalCompareRun;
  option_changes: Record<string, { base: unknown; candidate: unknown }>;
  same_retrieval: boolean;
  metrics: EvalMetricDelta[];
  questions: {
    matched: number;
    only_in_base: string[];
    only_in_candidate: string[];
    retrieval: EvalChangeCounts;
    answer: EvalChangeCounts;
    improved: EvalQuestionChange[];
    regressed: EvalQuestionChange[];
  };
};

/** 409: one of the runs has no results yet; 422: the same run was given twice. */
export const compareEvalRuns = (base: string, candidate: string, signal?: AbortSignal) =>
  getJson<EvalComparison>(withQuery(`${BASE}/compare`, { base, candidate }), { signal });

// ---------------------------------------------------------------- experiment matrix

export type EvalExperimentSummary = {
  id: string;
  created_at: string;
  name: string;
  dataset_id: string | null;
  dataset_name: string | null;
  run_count: number;
  completed: number;
  active: number;
  skipped: number;
  /** Total of failed and cancelled runs. */
  failed: number;
};

export type EvalExperimentRow = {
  run_id: string;
  position: number | null;
  label: string;
  status: string;
  requested_options: EvalJson | null;
  options: EvalJson | null;
  progress_done: number | null;
  progress_total: number | null;
  k: number | null;
  hit_at_1: EvalRate | null;
  hit_at_3: EvalRate | null;
  hit_at_k: EvalRate | null;
  mrr: number | null;
  ndcg: number | null;
  recall: number | null;
  context_has_answer: EvalRate | null;
  accuracy: EvalRate | null;
  faithfulness: EvalRate | null;
  citation_accuracy: EvalRate | null;
  abstention: EvalRate | null;
  retrieval_ok_answer_wrong: number | null;
  search_p50_ms: number | null;
  total_p50_ms: number | null;
  total_p95_ms: number | null;
  duration_ms: number | null;
  note: string | null;
};

export type EvalExperiment = {
  id: string;
  created_at: string;
  name: string;
  dataset_id: string | null;
  dataset_name: string | null;
  config: EvalRunConfig & { grid?: Record<string, unknown[]> | null; configs?: EvalJson[] | null };
  status: "running" | "completed" | "failed" | "cancelled" | "skipped" | string;
  progress: {
    runs_finished: number;
    runs_total: number;
    questions_done: number;
    questions_total: number;
  };
  skipped: { label: string; requested_options: EvalJson | null; reason: string | null }[];
  rows: EvalExperimentRow[];
};

export type EvalExperimentCreate = EvalRunConfig & {
  dataset_id: string;
  name: string;
  grid?: Record<string, unknown[]> | null;
  configs?: EvalJson[] | null;
};

export const listEvalExperiments = (
  query: { limit?: number; offset?: number } = {},
  signal?: AbortSignal,
) => getJson<EvalPage<EvalExperimentSummary>>(withQuery(`${BASE}/experiments`, query), { signal });

export const getEvalExperiment = (id: string, signal?: AbortSignal) =>
  getJson<EvalExperiment>(`${BASE}/experiments/${encodeURIComponent(id)}`, { signal });

export const createEvalExperiment = (body: EvalExperimentCreate) =>
  sendJson<EvalExperiment>(`${BASE}/experiments`, body);

export const cancelEvalExperiment = (id: string) =>
  getJson<EvalExperiment>(`${BASE}/experiments/${encodeURIComponent(id)}/cancel`, {
    method: "POST",
  });

export const deleteEvalExperiment = (id: string) =>
  sendVoid(`${BASE}/experiments/${encodeURIComponent(id)}`, { method: "DELETE" });

// ---------------------------------------------------------------- export

export type EvalExportFormat = "json" | "markdown";

export type EvalExportTarget =
  | { kind: "run"; id: string }
  | { kind: "experiment"; id: string }
  | { kind: "compare"; base: string; candidate: string }
  | { kind: "dataset"; id: string };

/** Export URL and the name of the downloaded file (same as the name the backend gives). */
export function evalExportLocation(
  target: EvalExportTarget,
  format: EvalExportFormat,
): { path: string; filename: string } {
  const ext = format === "markdown" ? "md" : "json";
  switch (target.kind) {
    case "run":
      return {
        path: withQuery(`${BASE}/runs/${encodeURIComponent(target.id)}/export`, { format }),
        filename: `eval-run-${target.id}.${ext}`,
      };
    case "experiment":
      return {
        path: withQuery(`${BASE}/experiments/${encodeURIComponent(target.id)}/export`, { format }),
        filename: `eval-experiment-${target.id}.${ext}`,
      };
    case "compare":
      return {
        path: withQuery(`${BASE}/compare/export`, {
          base: target.base,
          candidate: target.candidate,
          format,
        }),
        filename: `eval-compare.${ext}`,
      };
    case "dataset":
      return {
        path: `${BASE}/datasets/${encodeURIComponent(target.id)}/export`,
        filename: `eval-dataset-${target.id}.jsonl`,
      };
  }
}

/**
 * Downloads the exported file. The file is loaded into memory first; this way, when the
 * backend is down the browser does not navigate to an error page and the caller can show the error message.
 */
export async function downloadEvalExport(
  target: EvalExportTarget,
  format: EvalExportFormat = "json",
): Promise<void> {
  const { path, filename } = evalExportLocation(target, format);
  const res = await request(path);
  const url = URL.createObjectURL(await res.blob());
  try {
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
  } finally {
    // The URL must stay valid until the browser starts the download.
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
}
