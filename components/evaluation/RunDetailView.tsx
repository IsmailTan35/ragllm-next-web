"use client";

import { useParams, useRouter } from "next/navigation";
import { Fragment, useCallback, useEffect, useState, type ReactNode } from "react";
import { Page, useHealth } from "@/components/shell";
import {
  Alert,
  Badge,
  Button,
  ButtonLink,
  Card,
  ConfirmDeleteButton,
  EmptyState,
  Select,
  Spinner,
  Table,
  TBody,
  Td,
  Th,
  THead,
  Tr,
  useToast,
  type BadgeTone,
} from "@/components/ui";
import {
  cancelEvalRun,
  deleteEvalRun,
  errorMessage,
  getEvalResults,
  getEvalRun,
  isAbortError,
  isEvalActive,
  isNotFound,
  type EvalHit,
  type EvalMetricSection,
  type EvalMetrics,
  type EvalOptions,
  type EvalResult,
  type EvalRun,
  type EvalVerdict,
} from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/cn";
import {
  ANSWER_LABELS,
  ExportButtons,
  fmtMetric,
  fmtMs,
  fmtNum,
  fmtOptions,
  fmtPercent,
  fmtValue,
  isRate,
  labelOf,
  LATENCY_LABELS,
  MetricCell,
  ProgressBar,
  RETRIEVAL_LABELS,
  RunStatusBadge,
  useEvalOptions,
  usePolling,
} from "./shared";

// ---------------------------------------------------------------- summary sections

function StatCard({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <Card className="p-3">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-0.5 text-lg font-semibold tabular-nums">{value}</dd>
      {detail && <dd className="text-xs text-muted tabular-nums">{detail}</dd>}
    </Card>
  );
}

function rateCard(label: string, value: unknown) {
  if (isRate(value)) {
    return <StatCard key={label} label={label} value={fmtPercent(value.rate)} detail={`${value.count}/${value.total} questions`} />;
  }
  if (typeof value === "number") return <StatCard key={label} label={label} value={fmtNum(value)} />;
  return null;
}

function MetricCards({ metrics }: { metrics: EvalMetrics }) {
  const retrieval = metrics.retrieval ?? {};
  const answers = metrics.answers ?? {};
  const k = typeof retrieval.k === "number" ? retrieval.k : null;
  const cards = [
    <StatCard key="count" label="Questions" value={String(metrics.count)} detail={metrics.failed ? `${metrics.failed} could not be run` : undefined} />,
    rateCard("Hit@1", retrieval.hit_at_1),
    rateCard(k ? `Hit@${k}` : "Hit@K", retrieval.hit_at_k),
    rateCard("MRR", retrieval.mrr),
    rateCard("nDCG", retrieval.ndcg),
    rateCard("Full context", retrieval.context_has_answer),
    rateCard("Correctness", answers.accuracy),
    rateCard("Faithfulness", answers.faithfulness),
    rateCard("Citation accuracy", answers.citation_accuracy),
    rateCard("Abstention", answers.abstention),
  ].filter(Boolean);
  return <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">{cards}</dl>;
}

/** All metrics of a section; (new) fields without a known label are shown with their raw name. */
function SectionTable({
  title,
  section,
  labels,
  emptyText,
}: {
  title: string;
  section: EvalMetricSection | null;
  labels: Record<string, string>;
  emptyText: string;
}) {
  const rows = Object.entries(section ?? {}).filter(([key]) => key !== "k" && key !== "count");
  return (
    <section aria-label={title} className="flex min-w-0 flex-col gap-2">
      <h2 className="text-sm font-semibold">{title}</h2>
      {!section ? (
        <p className="text-sm text-muted">{emptyText}</p>
      ) : (
        <Table caption={title}>
          <THead>
            <tr>
              <Th>Metric</Th>
              <Th align="right">Value</Th>
            </tr>
          </THead>
          <TBody>
            {rows.map(([key, value]) => (
              <Tr key={key}>
                <Td>
                  {labels[key] ?? key}
                  <span className="ml-1.5 font-mono text-xs text-muted">{key}</span>
                </Td>
                <Td align="right" className="whitespace-nowrap">
                  <MetricCell value={value} />
                </Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      )}
    </section>
  );
}

function TypeBreakdown({ metrics, options }: { metrics: EvalMetrics; options: EvalOptions | null }) {
  const entries = Object.entries(metrics.by_type ?? {});
  if (!entries.length) return null;
  const hasAnswers = entries.some(([, section]) => section.answers);
  return (
    <section aria-label="Breakdown by question type" className="flex flex-col gap-2">
      <h2 className="text-sm font-semibold">Breakdown by question type</h2>
      <Table caption="Breakdown by question type">
        <THead>
          <tr>
            <Th>Type</Th>
            <Th align="right">Questions</Th>
            <Th align="right">Hit@1</Th>
            <Th align="right">Hit@K</Th>
            <Th align="right">MRR</Th>
            <Th align="right">nDCG</Th>
            <Th align="right">Recall</Th>
            {hasAnswers && (
              <>
                <Th align="right">Correctness</Th>
                <Th align="right">Faithfulness</Th>
                <Th align="right">Citation</Th>
              </>
            )}
          </tr>
        </THead>
        <TBody>
          {entries.map(([type, section]) => {
            const retrieval = section.retrieval ?? {};
            const answers = section.answers ?? {};
            return (
              <Tr key={type}>
                <Td title={type}>{labelOf(options?.question_types, type)}</Td>
                <Td align="right" className="tabular-nums">{section.count}</Td>
                <Td align="right"><MetricCell value={retrieval.hit_at_1} /></Td>
                <Td align="right"><MetricCell value={retrieval.hit_at_k} /></Td>
                <Td align="right"><MetricCell value={retrieval.mrr} /></Td>
                <Td align="right"><MetricCell value={retrieval.ndcg} /></Td>
                <Td align="right"><MetricCell value={retrieval.recall} /></Td>
                {hasAnswers && (
                  <>
                    <Td align="right"><MetricCell value={answers.accuracy} /></Td>
                    <Td align="right"><MetricCell value={answers.faithfulness} /></Td>
                    <Td align="right"><MetricCell value={answers.citation_accuracy} /></Td>
                  </>
                )}
              </Tr>
            );
          })}
        </TBody>
      </Table>
    </section>
  );
}

function LatencyTable({ metrics }: { metrics: EvalMetrics }) {
  const entries = Object.entries(metrics.latency ?? {});
  const widest = Math.max(1, ...entries.map(([, stat]) => stat.p95 ?? 0));
  return (
    <section aria-label="Stage latencies" className="flex min-w-0 flex-col gap-2">
      <h2 className="text-sm font-semibold">Stage latencies</h2>
      {!entries.length ? (
        <p className="text-sm text-muted">Not measured.</p>
      ) : (
        <Table caption="Stage latencies: p50, p95 and mean">
          <THead>
            <tr>
              <Th>Stage</Th>
              <Th align="right">p50</Th>
              <Th align="right">p95</Th>
              <Th align="right">Mean</Th>
              <Th align="right">Samples</Th>
              <Th className="w-40">
                <span className="sr-only">p50 and p95 bar</span>
              </Th>
            </tr>
          </THead>
          <TBody>
            {entries.map(([key, stat]) => (
              <Tr key={key}>
                <Td>
                  {LATENCY_LABELS[key] ?? key}
                  <span className="ml-1.5 font-mono text-xs text-muted">{key}</span>
                </Td>
                <Td align="right" className="whitespace-nowrap tabular-nums">{fmtMs(stat.p50)}</Td>
                <Td align="right" className="whitespace-nowrap tabular-nums">{fmtMs(stat.p95)}</Td>
                <Td align="right" className="whitespace-nowrap tabular-nums">{fmtMs(stat.mean)}</Td>
                <Td align="right" className="tabular-nums">{stat.n}</Td>
                <Td>
                  {/* Light bar is p95, dark bar is p50; the values are written in the columns beside it. */}
                  <div aria-hidden="true" className="relative h-2 rounded-full bg-raised">
                    <div
                      className="absolute inset-y-0 left-0 rounded-full bg-accent/35"
                      style={{ width: `${((stat.p95 ?? 0) * 100) / widest}%` }}
                    />
                    <div
                      className="absolute inset-y-0 left-0 rounded-full bg-accent"
                      style={{ width: `${((stat.p50 ?? 0) * 100) / widest}%` }}
                    />
                  </div>
                </Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      )}
    </section>
  );
}

function ErrorTable({ metrics, options }: { metrics: EvalMetrics; options: EvalOptions | null }) {
  const errors = Object.entries(metrics.errors ?? {});
  const notes = Object.entries(metrics.pipeline_notes ?? {});
  return (
    <section aria-label="Error types" className="flex min-w-0 flex-col gap-2">
      <h2 className="text-sm font-semibold">Error types</h2>
      {!errors.length ? (
        <p className="text-sm text-muted">No error tags.</p>
      ) : (
        <Table caption="Error types and question counts">
          <THead>
            <tr>
              <Th>Error type</Th>
              <Th>Tag</Th>
              <Th align="right">Questions</Th>
            </tr>
          </THead>
          <TBody>
            {errors.map(([tag, count]) => (
              <Tr key={tag}>
                <Td>{labelOf(options?.error_tags, tag)}</Td>
                <Td className="font-mono text-xs">{tag}</Td>
                <Td align="right" className="tabular-nums">{count}</Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      )}
      {notes.length > 0 && (
        <Alert tone="warn">
          <p className="font-medium">Pipeline notes (a requested stage may not have been applied)</p>
          <ul className="mt-1 list-disc pl-5">
            {notes.map(([note, count]) => (
              <li key={note}>
                {note} <span className="text-xs">({count} questions)</span>
              </li>
            ))}
          </ul>
        </Alert>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- question detail

const VERDICTS: Record<string, { label: string; tone: BadgeTone }> = {
  correct: { label: "correct", tone: "ok" },
  partial: { label: "partial", tone: "warn" },
  incorrect: { label: "incorrect", tone: "danger" },
  abstained: { label: "abstained", tone: "neutral" },
  faithful: { label: "faithful", tone: "ok" },
  unfaithful: { label: "unfaithful", tone: "danger" },
};

function Verdict({ title, verdict }: { title: string; verdict: EvalVerdict | null | undefined }) {
  if (!verdict) return null;
  const known = verdict.verdict ? VERDICTS[verdict.verdict] : null;
  return (
    <div className="text-sm">
      <p className="flex flex-wrap items-center gap-1.5">
        <span className="font-medium">{title}:</span>
        <Badge tone={known?.tone ?? "neutral"}>{known?.label ?? verdict.verdict ?? "no verdict"}</Badge>
        {verdict.by_rule && <Badge title="Decided by rule without asking the judge">by rule</Badge>}
      </p>
      {verdict.reason && <p className="mt-0.5 text-muted">{verdict.reason}</p>}
    </div>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <h4 className="mb-1 text-xs font-semibold tracking-wide text-muted uppercase">{title}</h4>
      {children}
    </div>
  );
}

function tri(value: boolean | null | undefined, yes = "yes", no = "no"): string {
  return value == null ? "not measured" : value ? yes : no;
}

/** The chunk's numeric fields other than `n`, the id and the text (rank and scores). */
function hitScores(hit: EvalHit): [string, number][] {
  return Object.entries(hit).filter(
    (entry): entry is [string, number] =>
      typeof entry[1] === "number" && !["n", "chunk_id", "page"].includes(entry[0]),
  );
}

function ResultDetail({
  result,
  hits,
  contentState,
  options,
}: {
  result: EvalResult;
  /** Chunks with their texts; if not loaded yet, the text-less chunks from the list. */
  hits: EvalHit[];
  contentState: "loading" | "ready" | "error";
  options: EvalOptions | null;
}) {
  const data = result.question_data ?? {};
  const metrics = result.answer_metrics;
  const citations = metrics?.citations;
  const cited = new Set(citations?.cited ?? []);
  const judge = metrics?.judge;
  const timings = Object.entries(result.timings ?? {}).filter(
    (entry): entry is [string, number] => typeof entry[1] === "number",
  );

  return (
    <div className="flex flex-col gap-4 bg-panel/50 p-4 whitespace-normal">
      {result.error && <Alert tone="danger">The question could not be run: {result.error}</Alert>}

      {result.query && result.query !== result.question && (
        <Block title="Query used for search">
          <p className="text-sm">{result.query}</p>
        </Block>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <Block title="Answer">
          {result.answer ? (
            <p className="text-sm break-words whitespace-pre-wrap">{result.answer}</p>
          ) : (
            <p className="text-sm text-muted">No answer was generated (search-only run or an error).</p>
          )}
        </Block>
        <Block title="Reference answer">
          {data.expected_answer ? (
            <p className="text-sm break-words whitespace-pre-wrap">{data.expected_answer}</p>
          ) : (
            <p className="text-sm text-muted">
              {data.answerable === false ? "Unanswerable question: the expected behavior is to abstain." : "None."}
            </p>
          )}
          {data.expected_files?.length ? (
            <p className="mt-1 text-xs break-all text-muted">
              Expected documents: {data.expected_files.join(", ")}
              {data.expected_page != null ? ` (p. ${data.expected_page})` : ""}
            </p>
          ) : null}
        </Block>
      </div>

      {metrics && (
        <div className="grid gap-4 md:grid-cols-3">
          <Block title="Key facts">
            {metrics.facts ? (
              <div className="text-sm">
                <p>
                  {metrics.facts.matched}/{metrics.facts.total} facts present in the answer
                </p>
                {metrics.facts.missing.length > 0 && (
                  <p className="mt-1 flex flex-wrap items-center gap-1">
                    <span className="text-danger">Missing:</span>
                    {metrics.facts.missing.map((fact) => (
                      <Badge key={fact} tone="danger">
                        {fact}
                      </Badge>
                    ))}
                  </p>
                )}
              </div>
            ) : (
              <p className="text-sm text-muted">This question has no rule check.</p>
            )}
            {metrics.ungrounded_numbers?.length ? (
              <p className="mt-1 text-sm">
                <span className="text-warn">Numbers not found in the context:</span>{" "}
                {metrics.ungrounded_numbers.join(", ")}
              </p>
            ) : null}
            <p className="mt-1 text-xs text-muted">
              Final verdict: {tri(metrics.correct, "correct", "incorrect")} · abstained: {tri(metrics.abstained)} ·
              language: {metrics.answer_language ?? "?"} ({tri(metrics.language_match, "matches", "does not match")}
              ) · context contains the answer: {tri(metrics.context_has_answer)}
            </p>
          </Block>

          <Block title="Citations">
            {citations ? (
              <ul className="text-sm">
                <li>
                  Cited chunks:{" "}
                  {citations.cited?.length ? citations.cited.map((n) => `[${n}]`).join(" ") : "none"}
                </li>
                {citations.invalid?.length ? (
                  <li className="text-danger">
                    Invalid numbers: {citations.invalid.map((n) => `[${n}]`).join(" ")}
                  </li>
                ) : null}
                <li>Citations correct: {tri(citations.ok)}</li>
                <li>Precision: {citations.precision == null ? "not measured" : fmtPercent(citations.precision)}</li>
                {citations.fact_support && citations.fact_support.total > 0 && (
                  <li>
                    Facts tied to the right chunk: {citations.fact_support.supported}/
                    {citations.fact_support.total}
                    {citations.fact_support.uncited ? ` (${citations.fact_support.uncited} uncited)` : ""}
                  </li>
                )}
              </ul>
            ) : (
              <p className="text-sm text-muted">Not measured.</p>
            )}
          </Block>

          <Block title="Judge">
            {judge ? (
              <div className="flex flex-col gap-2">
                <Verdict title="Correctness" verdict={judge.correctness} />
                <Verdict title="Faithfulness" verdict={judge.faithfulness} />
                <Verdict title="Citation support" verdict={judge.citation_support} />
                {!judge.correctness && !judge.faithfulness && !judge.citation_support && (
                  <p className="text-sm text-muted">No verdict.</p>
                )}
              </div>
            ) : (
              <p className="text-sm text-muted">The judge did not run.</p>
            )}
          </Block>
        </div>
      )}

      {result.retrieval && (
        <Block title="Search measurements">
          <p className="text-sm tabular-nums">
            rank: {result.retrieval.rank ?? "not found"} · nDCG: {fmtNum(result.retrieval.ndcg)} · recall:{" "}
            {fmtNum(result.retrieval.recall)}
            {result.retrieval.evidence_total > 0 &&
              ` · evidence: ${result.retrieval.evidence_found ?? 0}/${result.retrieval.evidence_total}` +
                ` (first rank: ${result.retrieval.evidence_rank ?? "none"})`}
          </p>
        </Block>
      )}

      <Block title={`Chunks (${hits.length})`}>
        {contentState === "loading" && (
          <p className="mb-2 flex items-center gap-2 text-xs text-muted">
            <Spinner size={12} label="Loading chunk texts" />
            Loading chunk texts…
          </p>
        )}
        {contentState === "error" && (
          <p className="mb-2 text-xs text-danger">Could not load chunk texts; only scores are shown.</p>
        )}
        {hits.length === 0 ? (
          <p className="text-sm text-muted">No chunks were retrieved.</p>
        ) : (
          <ol className="flex flex-col gap-2">
            {hits.map((hit) => {
              const expected = Boolean(hit.filename && data.expected_files?.includes(hit.filename));
              return (
                <li key={hit.n} className="rounded-md border border-line bg-bg p-2.5">
                  <p className="flex flex-wrap items-center gap-1.5 text-sm">
                    <span className="font-mono font-semibold">[{hit.n}]</span>
                    <span className="font-medium break-all">{hit.filename ?? "?"}</span>
                    {hit.page != null && <span className="text-muted">p. {hit.page}</span>}
                    {expected && <Badge tone="ok">expected document</Badge>}
                    {cited.has(hit.n) && <Badge tone="accent">cited</Badge>}
                  </p>
                  <p className="mt-0.5 flex flex-wrap gap-x-3 font-mono text-xs text-muted">
                    {hitScores(hit).map(([key, value]) => (
                      <span key={key}>
                        {key}={Number.isInteger(value) ? value : fmtNum(value, 4)}
                      </span>
                    ))}
                  </p>
                  {typeof hit.content === "string" && (
                    <p className="mt-1.5 max-h-48 overflow-y-auto text-xs break-words whitespace-pre-wrap">
                      {hit.content}
                    </p>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </Block>

      <div className="grid gap-4 md:grid-cols-2">
        <Block title="Timings">
          {timings.length ? (
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-sm">
              {timings.map(([key, value]) => (
                <Fragment key={key}>
                  <dt className="text-muted">{LATENCY_LABELS[key] ?? key}</dt>
                  <dd className="tabular-nums">{fmtMs(value)}</dd>
                </Fragment>
              ))}
            </dl>
          ) : (
            <p className="text-sm text-muted">Not measured.</p>
          )}
        </Block>
        {result.extra && Object.keys(result.extra).length > 0 && (
          <Block title="Trace data (extra)">
            <pre className="max-h-48 overflow-auto rounded-md border border-line bg-bg p-2 font-mono text-xs">
              {JSON.stringify(result.extra, null, 2)}
            </pre>
          </Block>
        )}
      </div>

      {result.error_tags.length > 0 && (
        <Block title="Error tags (the first is the root cause)">
          <ul className="list-disc pl-5 text-sm">
            {result.error_tags.map((tag) => (
              <li key={tag}>
                <span className="font-mono text-xs">{tag}</span>: {labelOf(options?.error_tags, tag)}
              </li>
            ))}
          </ul>
        </Block>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- question table

type Filters = { onlyFailed: boolean; type: string };
type Loaded<T> = { key: string; data: T };

function ResultsSection({
  run,
  options,
}: {
  run: EvalRun;
  options: EvalOptions | null;
}) {
  const { online, noteFailure } = useHealth();
  const [filters, setFilters] = useState<Filters>({ onlyFailed: false, type: "" });
  const [list, setList] = useState<Loaded<EvalResult[]> | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<ReadonlySet<number>>(new Set());
  // Chunk texts are requested when the first row is opened, once per filter.
  const [content, setContent] = useState<Loaded<Map<number, EvalHit[]>> | null>(null);
  const [contentError, setContentError] = useState<string | null>(null);

  const runId = run.id;
  const done = run.progress.done;
  const filterKey = `${filters.onlyFailed}|${filters.type}`;
  // While the run is in progress, both the list and the texts go stale as new results arrive (as done changes).
  const contentKey = `${filterKey}|${done}`;

  useEffect(() => {
    const controller = new AbortController();
    getEvalResults(
      runId,
      { only_failed: filters.onlyFailed, question_type: filters.type || undefined, include_content: false },
      controller.signal,
    ).then(
      (value) => {
        setList({ key: `${filters.onlyFailed}|${filters.type}`, data: value.items });
        setListError(null);
      },
      (err: unknown) => {
        if (isAbortError(err)) return;
        noteFailure(err);
        setListError(errorMessage(err));
      },
    );
    return () => controller.abort();
  }, [runId, filters, done, online, noteFailure]);

  const wantsContent = expanded.size > 0;
  useEffect(() => {
    if (!wantsContent) return;
    const controller = new AbortController();
    const key = `${filters.onlyFailed}|${filters.type}|${done}`;
    getEvalResults(
      runId,
      { only_failed: filters.onlyFailed, question_type: filters.type || undefined },
      controller.signal,
    ).then(
      (value) => {
        setContent({ key, data: new Map(value.items.map((item) => [item.position, item.hits])) });
        setContentError(null);
      },
      (err: unknown) => {
        if (isAbortError(err)) return;
        noteFailure(err);
        setContentError(key);
      },
    );
    return () => controller.abort();
  }, [wantsContent, runId, filters, done, online, noteFailure]);

  const toggle = (position: number) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(position)) next.delete(position);
      else next.add(position);
      return next;
    });

  const items = list?.data ?? null;
  const stale = list != null && list.key !== filterKey;
  const typeIds = Object.keys(run.metrics?.by_type ?? {});
  const types = typeIds.length ? typeIds : (options?.question_types ?? []).map((t) => t.id);

  return (
    <section aria-label="Results per question" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-sm font-semibold">Questions</h2>
        <label className="flex items-center gap-1.5 text-sm">
          <input
            type="checkbox"
            checked={filters.onlyFailed}
            onChange={(e) => setFilters((prev) => ({ ...prev, onlyFailed: e.target.checked }))}
          />
          Failed questions only
        </label>
        <Select
          value={filters.type}
          onChange={(e) => setFilters((prev) => ({ ...prev, type: e.target.value }))}
          aria-label="Filter by question type"
          className="w-auto"
        >
          <option value="">All types</option>
          {types.map((type) => (
            <option key={type} value={type}>
              {labelOf(options?.question_types, type)}
            </option>
          ))}
        </Select>
        <p className="text-sm text-muted" aria-live="polite">
          {items && !stale ? `${items.length} questions` : ""}
        </p>
        {(stale || (!items && !listError)) && <Spinner size={14} label="Loading questions" />}
        {expanded.size > 0 && (
          <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setExpanded(new Set())}>
            Collapse open rows
          </Button>
        )}
      </div>

      {listError && <Alert tone="danger">Could not load results: {listError}</Alert>}

      {items == null ? null : items.length === 0 ? (
        <EmptyState
          icon="search"
          title={
            filters.onlyFailed || filters.type
              ? "No questions match the filter"
              : isEvalActive(run.status)
                ? "No questions processed yet"
                : "No results"
          }
        />
      ) : (
        <Table caption="Results per question" className={cn(stale && "opacity-60")}>
          <THead>
            <tr>
              <Th className="w-9">
                <span className="sr-only">Details</span>
              </Th>
              <Th align="right">#</Th>
              <Th>Question</Th>
              <Th>Type</Th>
              <Th align="right">Rank</Th>
              {run.with_answers && <Th>Answer</Th>}
              <Th>Error tags</Th>
              <Th align="right">Duration</Th>
            </tr>
          </THead>
          <TBody>
            {items.map((result) => {
              const open = expanded.has(result.position);
              const correct = result.answer_metrics?.correct;
              const loadedHits = content?.key === contentKey ? content.data.get(result.position) : undefined;
              const columns = run.with_answers ? 8 : 7;
              return (
                <Fragment key={result.position}>
                  <Tr interactive selected={open} onClick={() => toggle(result.position)}>
                    <Td>
                      <button
                        type="button"
                        aria-expanded={open}
                        aria-label={`${open ? "Collapse" : "Expand"} details of question ${result.position}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggle(result.position);
                        }}
                        className="inline-flex size-6 items-center justify-center rounded-sm text-muted hover:bg-raised hover:text-fg"
                      >
                        <span aria-hidden="true" className={cn("transition-transform", open && "rotate-90")}>
                          ▸
                        </span>
                      </button>
                    </Td>
                    <Td align="right" className="text-muted tabular-nums">{result.position}</Td>
                    <Td className="min-w-64">{result.question}</Td>
                    <Td className="whitespace-nowrap">{labelOf(options?.question_types, result.question_type)}</Td>
                    <Td align="right" className="whitespace-nowrap tabular-nums">
                      {result.retrieval == null ? (
                        <span className="text-muted">–</span>
                      ) : result.retrieval.rank == null ? (
                        <span className="text-danger">not found</span>
                      ) : (
                        result.retrieval.rank
                      )}
                    </Td>
                    {run.with_answers && (
                      <Td className="whitespace-nowrap">
                        {correct == null ? (
                          <span className="text-muted">not measured</span>
                        ) : correct ? (
                          <span className="text-ok">✓ correct</span>
                        ) : (
                          <span className="text-danger">✗ incorrect</span>
                        )}
                      </Td>
                    )}
                    <Td>
                      {result.error_tags.length ? (
                        <span className="flex flex-wrap gap-1">
                          {result.error_tags.map((tag) => (
                            <Badge key={tag} tone="danger" title={labelOf(options?.error_tags, tag)}>
                              {tag}
                            </Badge>
                          ))}
                        </span>
                      ) : (
                        <span className="text-muted">–</span>
                      )}
                    </Td>
                    <Td align="right" className="whitespace-nowrap tabular-nums">
                      {fmtMs(result.timings?.total_ms)}
                    </Td>
                  </Tr>
                  {open && (
                    <tr>
                      <td colSpan={columns} className="p-0">
                        <ResultDetail
                          result={result}
                          hits={loadedHits ?? result.hits}
                          contentState={loadedHits ? "ready" : contentError === contentKey ? "error" : "loading"}
                          options={options}
                        />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </TBody>
        </Table>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- page

function OptionsCard({ run }: { run: EvalRun }) {
  const resolved = Object.entries(run.options ?? {});
  const requested = run.requested_options ?? {};
  const config = run.config ?? {};
  return (
    <Card className="flex flex-col gap-2 text-sm">
      <dl className="grid gap-x-6 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
        {[
          ["Dataset", run.dataset_name ?? "deleted dataset"],
          ["Type", run.with_answers ? "search + answer" : "search only"],
          ["Created", formatDateTime(run.created_at)],
          ["Duration", fmtMs(run.duration_ms)],
          ["Answer model", run.models?.llm ?? "–"],
          ["Embedding model", run.models?.embed ?? "–"],
          ["Judge model", run.models?.judge ?? "–"],
          ["Question limit", config.limit == null ? "none" : String(config.limit)],
          ["Question types", config.question_types?.length ? config.question_types.join(", ") : "all"],
          ["Limited to the dataset's documents", config.scope_to_dataset ? "yes" : "no"],
          ["Fingerprint", run.fingerprint ?? "–"],
          ["Worker", run.worker ?? "–"],
        ].map(([label, value]) => (
          <div key={label} className="flex gap-2">
            <dt className="shrink-0 text-muted">{label}:</dt>
            <dd className="min-w-0 break-words">{value}</dd>
          </div>
        ))}
      </dl>
      <p>
        <span className="text-muted">Requested options: </span>
        <span className="font-mono text-xs break-all">{fmtOptions(requested)}</span>
      </p>
      {resolved.length > 0 && (
        <details>
          <summary className="cursor-pointer rounded-sm text-muted hover:text-fg">
            All resolved options ({resolved.length} fields)
          </summary>
          <dl className="mt-2 grid gap-x-6 gap-y-0.5 font-mono text-xs sm:grid-cols-2 lg:grid-cols-3">
            {resolved.map(([key, value]) => (
              <div key={key} className="flex gap-1.5">
                <dt className="shrink-0 text-muted">{key}:</dt>
                <dd className={cn("min-w-0 break-all", key in requested && "font-semibold")}>{fmtValue(value)}</dd>
              </div>
            ))}
          </dl>
        </details>
      )}
    </Card>
  );
}

export default function RunDetailView() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const { online, noteFailure } = useHealth();
  const { options } = useEvalOptions();

  const [run, setRun] = useState<EvalRun | null>(null);
  const [error, setError] = useState<{ message: string; notFound: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    (signal?: AbortSignal) =>
      getEvalRun(id, signal).then(
        (value) => {
          setRun(value);
          setError(null);
        },
        (err: unknown) => {
          if (isAbortError(err)) return;
          noteFailure(err);
          setError({ message: errorMessage(err), notFound: isNotFound(err) });
        },
      ),
    [id, noteFailure],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [online, load]);

  const shown = run && run.id === id ? run : null;
  const active = shown ? isEvalActive(shown.status) : false;
  // Poll status and progress while the run is in progress (stops while the tab is hidden).
  usePolling(() => void load(), active);

  const handleCancel = async () => {
    if (!shown) return;
    setBusy(true);
    try {
      setRun(await cancelEvalRun(shown.id));
      toast({ title: "Cancellation requested", description: "Results written so far are kept." });
    } catch (err) {
      noteFailure(err);
      toast({ tone: "danger", title: "Could not cancel", description: errorMessage(err) });
      void load();
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!shown) return;
    setBusy(true);
    try {
      await deleteEvalRun(shown.id);
      toast({ tone: "ok", title: "Run deleted", description: shown.name });
      router.push("/evaluation?tab=runs");
    } catch (err) {
      noteFailure(err);
      toast({ tone: "danger", title: "Could not delete run", description: errorMessage(err) });
      setBusy(false);
    }
  };

  const back = (
    <ButtonLink href="/evaluation?tab=runs" size="sm" variant="ghost">
      ← Runs
    </ButtonLink>
  );

  if (!shown) {
    return (
      <Page title="Run" actions={back}>
        {error ? (
          error.notFound ? (
            <EmptyState
              icon="search"
              title="Run not found"
              description="It may have been deleted, or the address is wrong."
            />
          ) : (
            <Alert tone="danger">Could not load run: {error.message}</Alert>
          )
        ) : (
          <p className="flex items-center justify-center gap-2 py-10 text-sm text-muted">
            <Spinner size={14} label="Loading run" />
            Loading run…
          </p>
        )}
      </Page>
    );
  }

  const metrics = shown.metrics;

  return (
    <Page
      title={shown.name}
      description={
        <span className="flex flex-wrap items-center gap-2">
          <RunStatusBadge status={shown.status} />
          {shown.cancel_requested && active && <span>cancellation pending</span>}
          <span>{shown.dataset_name ?? "deleted dataset"}</span>
        </span>
      }
      actions={
        <>
          {back}
          <ExportButtons target={{ kind: "run", id: shown.id }} disabled={active && !metrics} />
          {active ? (
            <Button
              size="sm"
              icon="stop"
              loading={busy}
              disabled={shown.cancel_requested}
              onClick={() => void handleCancel()}
            >
              Cancel
            </Button>
          ) : (
            <ConfirmDeleteButton
              label="Delete the run and its results"
              disabled={busy}
              onConfirm={() => void handleDelete()}
            >
              Delete
            </ConfirmDeleteButton>
          )}
        </>
      }
    >
      {error && <Alert tone="warn">Could not refresh status: {error.message}</Alert>}
      {shown.error && (
        <Alert tone={shown.status === "skipped" ? "warn" : "danger"}>
          {shown.status === "skipped" ? "Skipped: " : "Error: "}
          {shown.error}
        </Alert>
      )}

      {(active || shown.progress.done < shown.progress.total) && (
        <Card className="flex flex-wrap items-center gap-3 p-3">
          <span className="text-sm font-medium">Progress</span>
          <ProgressBar
            className="flex-1"
            done={shown.progress.done}
            total={shown.progress.total}
            active={shown.status === "running"}
            label="Processed questions"
          />
          <span className="text-sm text-muted tabular-nums">{fmtNum(shown.progress.percent, 1)}%</span>
        </Card>
      )}

      <OptionsCard run={shown} />

      {metrics ? (
        <>
          <MetricCards metrics={metrics} />
          <div className="grid gap-5 lg:grid-cols-2">
            <SectionTable
              title="Search metrics"
              section={metrics.retrieval}
              labels={RETRIEVAL_LABELS}
              emptyText="No questions have an expected document; search was not measured."
            />
            <SectionTable
              title="Answer quality"
              section={metrics.answers}
              labels={ANSWER_LABELS}
              emptyText="Search-only run; no answers were generated."
            />
          </div>
          <TypeBreakdown metrics={metrics} options={options} />
          <div className="grid gap-5 lg:grid-cols-2">
            <LatencyTable metrics={metrics} />
            <ErrorTable metrics={metrics} options={options} />
          </div>
        </>
      ) : (
        <p className="text-sm text-muted">
          {active
            ? "Summary metrics are computed when the run finishes; processed questions appear below."
            : "This run has no summary metrics."}
        </p>
      )}

      {shown.status !== "skipped" && <ResultsSection run={shown} options={options} />}

      {metrics?.retrieval && typeof metrics.retrieval.k === "number" && (
        <p className="text-xs text-muted">
          K = {fmtMetric(metrics.retrieval.k)} (number of chunks given to the model). Rates are computed over
          questions that have an expected document.
        </p>
      )}
    </Page>
  );
}
