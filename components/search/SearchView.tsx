"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useResource } from "@/components/documents/hooks";
import { Page, useHealth } from "@/components/shell";
import { Alert, Badge, Button, EmptyState, Field, Input, Spinner } from "@/components/ui";
import {
  errorMessage,
  getSearchConfig,
  isAbortError,
  listDocumentsBy,
  searchDetail,
  timed,
  type SearchDetail,
  type SearchMode,
  type SearchResult,
} from "@/lib/api";
import { useLocalStorage } from "@/lib/storage";
import { queryTerms } from "./highlight";
import OptionsPanel from "./OptionsPanel";
import {
  defaultCompareOptions,
  defaultLabOptions,
  describeOptions,
  FALLBACK_SEARCH_CONFIG,
  labErrors,
  MODE_LABELS,
  toSearchOptions,
  type LabOptions,
} from "./options";
import ResultCard, { type CompareMark } from "./ResultCard";
import RunSummary from "./RunSummary";
import ScopeFilter, { scopeIsValid, type SearchScope } from "./ScopeFilter";
import VectorStoresCard from "./VectorStoresCard";

const HISTORY_KEY = "ragllm-search-history";
const HISTORY_LIMIT = 10;

type HistoryEntry = { query: string; mode: SearchMode; top_k: number };
const EMPTY_HISTORY: HistoryEntry[] = [];
const ALL_SCOPE: SearchScope = { kind: "all" };

type RunLabel = "A" | "B";

type Run = {
  label: RunLabel;
  options: LabOptions;
  summary: string;
  detail: SearchDetail | null;
  error: string | null;
  durationMs: number;
};

type Outcome = { query: string; runs: Run[] };

/** Rank by RRF score among the returned chunks (an approximation of the pre-reranker rank). */
function fusionRanks(hits: SearchResult[]): Map<number, number> | null {
  if (!hits.some((hit) => hit.rerank_rank != null)) return null;
  const order = hits
    .map((hit, index) => ({ hit, index }))
    .sort((a, b) => b.hit.score - a.hit.score || a.index - b.index);
  return new Map(order.map((entry, i) => [entry.hit.id, i + 1]));
}

function rankMap(hits: SearchResult[]): Map<number, number> {
  return new Map(hits.map((hit, i) => [hit.id, i + 1]));
}

function ResultList({
  run,
  terms,
  other,
  compact,
}: {
  run: Run;
  terms: string[];
  /** The other run in the comparison. */
  other?: Run;
  compact?: boolean;
}) {
  if (run.error || !run.detail) {
    return <Alert tone="danger">Search failed: {run.error ?? "unknown error"}</Alert>;
  }
  const hits = run.detail.hits ?? [];
  const fusion = fusionRanks(hits);
  const otherRanks = other?.detail ? rankMap(other.detail.hits ?? []) : null;

  return (
    <div className="flex flex-col gap-3">
      <RunSummary detail={run.detail} durationMs={run.durationMs} />
      {hits.length === 0 ? (
        <EmptyState
          icon="search"
          title="No matching chunks found"
          description="Try different words, widen the scope, or make sure there are documents in the ready state."
        />
      ) : (
        <ol className="flex flex-col gap-3">
          {hits.map((result, index) => {
            const compare: CompareMark | undefined =
              other && otherRanks
                ? { otherLabel: other.label, otherRank: otherRanks.get(result.id) ?? null }
                : undefined;
            return (
              <li key={result.id}>
                <ResultCard
                  rank={index + 1}
                  result={result}
                  terms={terms}
                  fusionRank={fusion?.get(result.id) ?? null}
                  compare={compare}
                  compact={compact}
                />
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

function CompareOverview({ a, b }: { a: Run; b: Run }) {
  if (!a.detail || !b.detail) return null;
  const hitsA = a.detail.hits ?? [];
  const hitsB = b.detail.hits ?? [];
  const idsA = new Set(hitsA.map((h) => h.id));
  const idsB = new Set(hitsB.map((h) => h.id));
  const common = hitsA.filter((h) => idsB.has(h.id)).length;
  const onlyA = hitsA.length - common;
  const onlyB = hitsB.filter((h) => !idsA.has(h.id)).length;
  const union = common + onlyA + onlyB;
  const sameTop = hitsA.length > 0 && hitsB.length > 0 && hitsA[0].id === hitsB[0].id;

  return (
    <p role="status" className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
      <Badge tone="ok">{common} in both</Badge>
      <Badge tone="warn">{onlyA} only in A</Badge>
      <Badge tone="warn">{onlyB} only in B</Badge>
      <span className="text-muted">
        Overlap: {union ? Math.round((common / union) * 100) : 0}%
        {hitsA.length > 0 && hitsB.length > 0
          ? sameTop
            ? " · same top result"
            : " · different top result"
          : ""}
      </span>
    </p>
  );
}

export default function SearchView() {
  const { noteFailure } = useHealth();
  const configResource = useResource("search-config", getSearchConfig);
  const config = configResource.latest ?? FALLBACK_SEARCH_CONFIG;

  const [query, setQuery] = useState("");
  // null: not touched yet; backend defaults are shown.
  const [draftA, setDraftA] = useState<LabOptions | null>(null);
  const [draftB, setDraftB] = useState<LabOptions | null>(null);
  const [comparing, setComparing] = useState(false);
  const [scope, setScope] = useState<SearchScope>(ALL_SCOPE);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [history, setHistory] = useLocalStorage<HistoryEntry[]>(HISTORY_KEY, EMPTY_HISTORY);
  const abortRef = useRef<AbortController | null>(null);
  const resultsRef = useRef<HTMLDivElement>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  const defaultsA = useMemo(() => defaultLabOptions(config), [config]);
  const defaultsB = useMemo(() => defaultCompareOptions(config), [config]);
  const optionsA = draftA ?? defaultsA;
  const optionsB = draftB ?? defaultsB;

  const invalidA = Object.keys(labErrors(optionsA, config)).length > 0;
  const invalidB = comparing && Object.keys(labErrors(optionsB, config)).length > 0;
  const canSearch = query.trim() !== "" && !invalidA && !invalidB && scopeIsValid(scope);

  const run = async (text: string, a: LabOptions, b: LabOptions | null) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const { signal } = controller;

    setLoading(true);
    setError(null);
    const entry: HistoryEntry = { query: trimmed, mode: a.mode, top_k: a.top_k };
    setHistory(
      [
        entry,
        ...history.filter(
          (h) => h.query !== entry.query || h.mode !== entry.mode || h.top_k !== entry.top_k,
        ),
      ].slice(0, HISTORY_LIMIT),
    );

    try {
      // The backend filters by document ids; if a collection is selected, the ids are fetched now.
      let documentIds: string[] | undefined;
      if (scope.kind === "documents") documentIds = scope.documentIds;
      else if (scope.kind === "collection") {
        const documents = await listDocumentsBy({ collection_id: scope.collectionId }, signal);
        documentIds = documents.map((d) => d.id);
      }

      const runs: Run[] = [];
      // Run sequentially: concurrent requests distort each other's timing.
      for (const [label, options] of [
        ["A", a],
        ["B", b],
      ] as const) {
        if (!options) continue;
        const summary = describeOptions(options, config);
        try {
          const { value, durationMs } = await timed(() =>
            searchDetail(
              {
                query: trimmed,
                ...toSearchOptions(options, config),
                ...(documentIds ? { document_ids: documentIds } : {}),
              },
              signal,
            ),
          );
          runs.push({ label, options, summary, detail: value, error: null, durationMs });
        } catch (err) {
          if (isAbortError(err) || signal.aborted) return;
          noteFailure(err);
          runs.push({ label, options, summary, detail: null, error: errorMessage(err), durationMs: 0 });
        }
      }
      if (signal.aborted) return;
      setOutcome({ query: trimmed, runs });
      // The options panel can be long; the results are scrolled into view.
      requestAnimationFrame(() =>
        resultsRef.current?.scrollIntoView({ block: "start", behavior: "smooth" }),
      );
    } catch (err) {
      if (isAbortError(err) || signal.aborted) return;
      noteFailure(err);
      setError(errorMessage(err));
      setOutcome(null);
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setLoading(false);
      }
    }
  };

  const rerun = (entry: HistoryEntry) => {
    const a = { ...optionsA, mode: entry.mode, top_k: entry.top_k };
    setQuery(entry.query);
    setDraftA(a);
    void run(entry.query, a, comparing ? optionsB : null);
  };

  const terms = outcome ? queryTerms(outcome.query) : [];
  const [first, second] = outcome?.runs ?? [];

  return (
    <Page
      title="Search lab"
      description="See which chunks a query retrieves, each chunk's vector, keyword, RRF and reranker scores, and the stage durations; compare two configurations side by side with the same question. No answer is generated."
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (canSearch) void run(query, optionsA, comparing ? optionsB : null);
        }}
        className="flex flex-col gap-4"
      >
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Query" className="min-w-60 flex-1">
            <Input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              maxLength={2000}
              placeholder="e.g. how many days is the return period?"
              autoFocus
            />
          </Field>
          <Button type="submit" variant="primary" icon="search" loading={loading} disabled={!canSearch}>
            {comparing ? "Compare" : "Search"}
          </Button>
          {loading && (
            <Button onClick={() => abortRef.current?.abort()} icon="stop">
              Stop
            </Button>
          )}
        </div>

        {configResource.error != null && !configResource.latest && (
          <Alert tone="warn">
            The search configuration could not be loaded from the server ({errorMessage(configResource.error)}); the
            documented defaults are shown.
          </Alert>
        )}

        <details className="rounded-lg border border-line" open>
          <summary className="flex flex-wrap items-center gap-x-2 gap-y-1 px-4 py-2.5 text-sm font-medium">
            Options
            <span className="font-normal text-muted">
              {comparing
                ? `A: ${describeOptions(optionsA, config)} — B: ${describeOptions(optionsB, config)}`
                : describeOptions(optionsA, config)}
            </span>
            {(invalidA || invalidB) && <span className="font-normal text-danger">· has invalid values</span>}
          </summary>
          <div className="flex flex-col gap-4 border-t border-line p-4">
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-sm font-medium">
                <input
                  type="checkbox"
                  checked={comparing}
                  onChange={(e) => setComparing(e.target.checked)}
                />
                Compare two configurations
              </label>
              {config.embed_model && (
                <span className="text-xs text-muted">
                  Embedding: {config.embed_model}
                  {config.embed_dim ? ` (${config.embed_dim} dimensions)` : ""}
                </span>
              )}
              <Button
                size="sm"
                variant="ghost"
                className="ml-auto"
                disabled={draftA == null && draftB == null}
                onClick={() => {
                  setDraftA(null);
                  setDraftB(null);
                }}
              >
                Reset to defaults
              </Button>
            </div>
            <div className={comparing ? "grid gap-5 lg:grid-cols-2" : "max-w-2xl"}>
              <OptionsPanel
                title={comparing ? "Configuration A" : "Configuration"}
                value={optionsA}
                onChange={setDraftA}
                config={config}
              />
              {comparing && (
                <OptionsPanel
                  title="Configuration B"
                  value={optionsB}
                  onChange={setDraftB}
                  config={config}
                  actions={
                    <Button size="sm" variant="ghost" icon="copy" onClick={() => setDraftB({ ...optionsA })}>
                      Copy from A
                    </Button>
                  }
                />
              )}
            </div>
            <ScopeFilter value={scope} onChange={setScope} />
          </div>
        </details>
      </form>

      {history.length > 0 && (
        <section aria-label="Recent queries" className="flex flex-wrap items-center gap-1.5">
          <h2 className="mr-1 text-xs font-medium text-muted">Recent queries</h2>
          {history.map((entry) => (
            <button
              key={`${entry.mode}-${entry.top_k}-${entry.query}`}
              type="button"
              onClick={() => rerun(entry)}
              title={`${MODE_LABELS[entry.mode] ?? entry.mode}, ${entry.top_k} results: run again`}
              className="inline-flex max-w-64 items-center gap-1.5 rounded-full border border-line bg-panel px-2.5 py-1 text-xs hover:bg-raised"
            >
              <span className="truncate">{entry.query}</span>
              <span className="shrink-0 text-muted">
                {MODE_LABELS[entry.mode] ?? entry.mode} · {entry.top_k}
              </span>
            </button>
          ))}
          <Button variant="ghost" size="sm" onClick={() => setHistory([])}>
            Clear
          </Button>
        </section>
      )}

      <div ref={resultsRef} aria-hidden="true" className="-mb-5 scroll-mt-4" />
      {error && <Alert tone="danger">Search failed: {error}</Alert>}

      {loading && !outcome && (
        <p className="flex items-center justify-center gap-2 py-10 text-sm text-muted">
          <Spinner size={14} label="Searching" />
          Searching…
        </p>
      )}

      {outcome && first && !second && (
        <section aria-label="Results" className="flex flex-col gap-3" aria-busy={loading}>
          <p role="status" className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
            <span className="font-medium text-fg">{first.detail?.hits?.length ?? 0} {first.detail?.hits?.length === 1 ? "result" : "results"}</span>
            <span aria-hidden="true">·</span>
            <span className="break-words">&quot;{outcome.query}&quot;</span>
            <span aria-hidden="true">·</span>
            <span>{first.summary}</span>
          </p>
          <ResultList run={first} terms={terms} />
        </section>
      )}

      {outcome && first && second && (
        <section aria-label="Comparison results" className="flex flex-col gap-3" aria-busy={loading}>
          <p className="text-sm text-muted">
            <span className="font-medium text-fg">Comparison</span> ·{" "}
            <span className="break-words">&quot;{outcome.query}&quot;</span>
          </p>
          <CompareOverview a={first} b={second} />
          <div className="grid gap-5 lg:grid-cols-2">
            {[
              { run: first, other: second },
              { run: second, other: first },
            ].map(({ run: current, other }) => (
              <section
                key={current.label}
                aria-label={`Configuration ${current.label} results`}
                className="flex min-w-0 flex-col gap-3"
              >
                <h3 className="flex flex-wrap items-baseline gap-x-2 text-sm font-semibold">
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-sm bg-accent text-xs text-accent-fg">
                    {current.label}
                  </span>
                  <span className="font-normal text-muted">{current.summary}</span>
                  {current.detail && (
                    <span className="font-normal text-muted">
                      · {current.detail.hits?.length ?? 0} {current.detail.hits?.length === 1 ? "result" : "results"}
                    </span>
                  )}
                </h3>
                <ResultList run={current} terms={terms} other={other} compact />
              </section>
            ))}
          </div>
        </section>
      )}

      {!outcome && !loading && !error && (
        <EmptyState
          icon="search"
          title="Enter a query"
          description="Results are listed with rank, source document, vector / keyword / RRF / reranker scores and stage durations."
        />
      )}

      <VectorStoresCard />
    </Page>
  );
}
