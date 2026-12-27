"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Page, useHealth } from "@/components/shell";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  ProgressBar,
  Segmented,
  Spinner,
  Table,
  TBody,
  Td,
  Th,
  THead,
  Tr,
  useToast,
} from "@/components/ui";
import {
  errorMessage,
  feedbackExportPath,
  feedbackReasonLabel,
  getStats,
  listFeedback,
  request,
  traceHref,
  type FeedbackItem,
  type Stats,
  type StatsDay,
  type StatsLatency,
} from "@/lib/api";
import { formatDateTime, formatDuration, formatNumber, formatRatio } from "@/lib/format";

const PERIODS = [
  { value: "7", label: "7 days" },
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
  { value: "365", label: "1 year" },
] as const;

type Period = (typeof PERIODS)[number]["value"];

const STAGE_LABELS: Record<string, string> = {
  total: "Total",
  queue: "Queue wait",
  rewrite: "Query rewrite",
  expansion: "Query expansion",
  embed: "Embedding",
  search: "Search",
  rerank: "Rerank",
  first_token: "First token",
  llm: "Model (LLM)",
  followups: "Follow-up questions",
};

/** Known stages in pipeline order, unknown ones at the end by name. */
const STAGE_ORDER = Object.keys(STAGE_LABELS);

/** "1 answer", "2 answers". */
function counted(count: number, noun: string): string {
  return `${formatNumber(count)} ${noun}${count === 1 ? "" : "s"}`;
}

const dayLabel = new Intl.DateTimeFormat("en-US", { day: "numeric", month: "short" });

function formatDay(date: string): string {
  const parsed = new Date(`${date}T00:00:00`);
  return Number.isNaN(parsed.getTime()) ? date : dayLabel.format(parsed);
}

function ms(value: number | null | undefined): string {
  return value == null ? "-" : formatDuration(value);
}

function StatCard({ label, value, detail }: { label: string; value: ReactNode; detail?: ReactNode }) {
  return (
    <Card className="p-3">
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-1 text-xl font-semibold tabular-nums">{value}</p>
      {detail && <p className="mt-0.5 text-xs text-muted">{detail}</p>}
    </Card>
  );
}

/** Daily question count: one column per day; failed questions in a separate colour on top of the column. */
function DailyChart({ days }: { days: StatsDay[] }) {
  const max = Math.max(1, ...days.map((d) => d.questions));
  const total = days.reduce((sum, d) => sum + d.questions, 0);
  const errors = days.reduce((sum, d) => sum + d.errors, 0);
  const height = 100;
  const gap = days.length > 120 ? 0 : 0.2;

  return (
    <div>
      <div className="flex items-stretch gap-2">
        <div className="flex flex-col justify-between text-right text-xs text-muted tabular-nums" aria-hidden="true">
          <span>{formatNumber(max)}</span>
          <span>0</span>
        </div>
        <svg
          role="img"
          aria-label={`Questions per day: ${total} questions in total over ${days.length} days, ${errors} errors; ${max} questions on the busiest day.`}
          viewBox={`0 0 ${days.length} ${height}`}
          preserveAspectRatio="none"
          className="h-40 min-w-0 flex-1 border-b border-l border-line"
        >
          {days.map((day, index) => {
            const full = (day.questions / max) * height;
            const failed = (Math.min(day.errors, day.questions) / max) * height;
            return (
              <g key={day.date}>
                <title>{`${formatDay(day.date)}: ${day.questions} questions${day.errors ? `, ${day.errors} errors` : ""}`}</title>
                {/* Invisible full-height area so that the tooltip also shows on empty days */}
                <rect x={index} y={0} width={1} height={height} fill="transparent" />
                <rect
                  x={index + gap / 2}
                  y={height - full}
                  width={1 - gap}
                  height={full - failed}
                  className="fill-accent"
                />
                <rect
                  x={index + gap / 2}
                  y={height - failed}
                  width={1 - gap}
                  height={failed}
                  className="fill-danger"
                />
              </g>
            );
          })}
        </svg>
      </div>
      <div className="mt-1 flex justify-between pl-8 text-xs text-muted" aria-hidden="true">
        <span>{days.length ? formatDay(days[0].date) : ""}</span>
        <span>{days.length ? formatDay(days[days.length - 1].date) : ""}</span>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-accent" aria-hidden="true" /> Questions
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-danger" aria-hidden="true" /> Failed
        </span>
      </div>
      <details className="mt-2 text-sm">
        <summary className="rounded-sm text-xs text-muted select-none hover:text-fg">
          Show as table
        </summary>
        <div className="mt-2 max-h-64 overflow-y-auto">
          <Table caption="Question and error counts per day">
            <THead>
              <tr>
                <Th>Day</Th>
                <Th align="right">Questions</Th>
                <Th align="right">Errors</Th>
              </tr>
            </THead>
            <TBody>
              {[...days].reverse().map((day) => (
                <Tr key={day.date}>
                  <Td>{formatDay(day.date)}</Td>
                  <Td align="right" className="tabular-nums">{day.questions}</Td>
                  <Td align="right" className="tabular-nums">{day.errors}</Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        </div>
      </details>
    </div>
  );
}

/** Stage latencies: dark bar p50, light bar p95; the scale is the largest p95. */
function LatencyChart({ latency }: { latency: Record<string, StatsLatency> }) {
  const stages = Object.keys(latency).sort((a, b) => {
    const x = STAGE_ORDER.indexOf(a);
    const y = STAGE_ORDER.indexOf(b);
    if (x >= 0 && y >= 0) return x - y;
    if (x >= 0) return -1;
    if (y >= 0) return 1;
    return a.localeCompare(b);
  });
  const max = Math.max(1, ...stages.map((s) => latency[s].p95 ?? latency[s].p50 ?? 0));

  return (
    <div>
      <ul className="space-y-2.5">
        {stages.map((stage) => {
          const item = latency[stage];
          const p50 = ((item.p50 ?? 0) / max) * 100;
          const p95 = ((item.p95 ?? 0) / max) * 100;
          return (
            <li key={stage} className="grid grid-cols-[minmax(0,9rem)_1fr] items-center gap-x-3 gap-y-0.5 text-sm">
              <span className="truncate" title={stage}>
                {STAGE_LABELS[stage] ?? stage}
              </span>
              <span className="relative h-3 overflow-hidden rounded-sm bg-raised" aria-hidden="true">
                <span className="absolute inset-y-0 left-0 rounded-sm bg-accent/35" style={{ width: `${p95}%` }} />
                <span className="absolute inset-y-0 left-0 rounded-sm bg-accent" style={{ width: `${p50}%` }} />
              </span>
              <span className="col-span-2 text-xs text-muted tabular-nums">
                p50 {ms(item.p50)} · p95 {ms(item.p95)} · avg {ms(item.avg)}
                <span className="sr-only">, {item.count} measurements</span>
              </span>
            </li>
          );
        })}
      </ul>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-accent" aria-hidden="true" /> p50 (median)
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-accent/35" aria-hidden="true" /> p95
        </span>
        <span>Failed requests are excluded.</span>
      </div>
    </div>
  );
}

/** Labelled horizontal bar list (document citations, dislike reasons). */
function BarList({
  items,
  tone = "accent",
}: {
  items: Array<{ key: string; label: string; value: number; detail?: string }>;
  tone?: "accent" | "danger" | "warn";
}) {
  const max = Math.max(1, ...items.map((item) => item.value));
  return (
    <ul className="space-y-2">
      {items.map((item) => (
        <li key={item.key} className="text-sm">
          <div className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 truncate" title={item.label}>
              {item.label}
            </span>
            <span className="shrink-0 text-xs text-muted tabular-nums">
              {item.detail ?? formatNumber(item.value)}
            </span>
          </div>
          <ProgressBar
            className="mt-1 h-1.5"
            label={`${item.label}: ${item.value}`}
            value={item.value / max}
            tone={tone}
          />
        </li>
      ))}
    </ul>
  );
}

function FeedbackSummary({
  feedback,
  recent,
  onExport,
  exporting,
}: {
  feedback: NonNullable<Stats["feedback"]>;
  recent: FeedbackItem[] | null;
  onExport: () => void;
  exporting: boolean;
}) {
  const up = feedback.up ?? 0;
  const down = feedback.down ?? 0;
  const rated = feedback.rated ?? up + down;
  const reasons = feedback.down_reasons ?? [];

  return (
    <Card>
      <CardHeader
        title="Feedback summary"
        description="Likes and dislikes given to answers during the period."
        actions={
          <Button
            size="sm"
            variant="secondary"
            icon="download"
            loading={exporting}
            disabled={down === 0}
            onClick={onExport}
            title="Downloads the disliked answers in evaluation dataset format (JSONL)"
          >
            Download disliked
          </Button>
        }
      />
      {rated === 0 ? (
        <p className="text-sm text-muted">No feedback was given in this period.</p>
      ) : (
        <div className="space-y-4">
          <div>
            <div
              role="img"
              aria-label={`${up} likes, ${down} dislikes`}
              className="flex h-3 overflow-hidden rounded-full bg-raised"
            >
              <span className="bg-ok" style={{ width: `${(up / rated) * 100}%` }} />
              <span className="bg-danger" style={{ width: `${(down / rated) * 100}%` }} />
            </div>
            <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-4">
              <div>
                <dt className="text-xs text-muted">Likes</dt>
                <dd className="font-semibold text-ok tabular-nums">{formatNumber(up)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Dislikes</dt>
                <dd className="font-semibold text-danger tabular-nums">{formatNumber(down)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Satisfaction</dt>
                <dd className="font-semibold tabular-nums">{formatRatio(feedback.satisfaction)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Feedback rate</dt>
                <dd className="font-semibold tabular-nums">
                  {formatRatio(feedback.rate)}{" "}
                  <span className="text-xs font-normal text-muted">
                    ({rated}/{feedback.answers ?? "-"} answers)
                  </span>
                </dd>
              </div>
            </dl>
          </div>

          {reasons.length > 0 && (
            <div>
              <h3 className="mb-2 text-xs font-medium text-muted">Dislike reasons</h3>
              <BarList
                tone="danger"
                items={reasons.map((r) => ({
                  key: r.reason,
                  label: feedbackReasonLabel(r.reason),
                  value: r.count,
                }))}
              />
            </div>
          )}
        </div>
      )}

      {recent && recent.length > 0 && (
        <div className="mt-4 border-t border-line pt-3">
          <h3 className="mb-2 text-xs font-medium text-muted">Recent disliked answers</h3>
          <ul className="divide-y divide-line">
            {recent.map((item) => (
              <li key={item.id} className="py-2 text-sm">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge tone="danger">{feedbackReasonLabel(item.reason)}</Badge>
                  <span className="text-xs text-muted">{formatDateTime(item.updated_at)}</span>
                  {item.model && <span className="font-mono text-xs text-muted">{item.model}</span>}
                </div>
                <p className="mt-1 font-medium break-words">{item.question ?? "(no question recorded)"}</p>
                {item.comment && (
                  <p className="mt-0.5 break-words text-muted">“{item.comment}”</p>
                )}
                <p className="mt-1 flex flex-wrap gap-x-3 text-xs">
                  {item.conversation_id && (
                    <Link
                      href={`/?c=${encodeURIComponent(item.conversation_id)}`}
                      className="rounded-sm text-accent underline-offset-2 hover:underline"
                    >
                      Open conversation
                    </Link>
                  )}
                  {item.trace_id && (
                    <Link
                      href={traceHref(item.trace_id)}
                      className="rounded-sm text-accent underline-offset-2 hover:underline"
                    >
                      Open trace
                    </Link>
                  )}
                </p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}

type Fetched = { stats: Stats | null; recent: FeedbackItem[] | null; error: unknown };

/** Statistics are required; if the recent feedback does not arrive that section is not shown. */
async function fetchStats(days: Period, signal?: AbortSignal): Promise<Fetched> {
  const [stats, feedback] = await Promise.allSettled([
    getStats({ days: Number(days), top: 10 }, signal),
    listFeedback({ rating: "down", limit: 5 }, signal),
  ]);
  return {
    stats: stats.status === "fulfilled" ? stats.value : null,
    recent: feedback.status === "fulfilled" ? feedback.value.items : null,
    error: stats.status === "rejected" ? stats.reason : null,
  };
}

/** Usage statistics: counts, daily questions, latencies, models, feedback. */
export default function StatsView() {
  const { online, noteFailure } = useHealth();
  const toast = useToast();

  const [period, setPeriod] = useState<Period>("30");
  const [stats, setStats] = useState<Stats | null>(null);
  const [recent, setRecent] = useState<FeedbackItem[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  const apply = useCallback(
    (result: Fetched) => {
      if (result.stats) {
        setStats(result.stats);
        setRecent(result.recent);
        setLoadError(null);
      } else {
        noteFailure(result.error);
        setLoadError(errorMessage(result.error));
      }
      setLoading(false);
    },
    [noteFailure],
  );

  // Initial load, period change, and refresh when the backend becomes reachable again.
  useEffect(() => {
    const controller = new AbortController();
    void fetchStats(period, controller.signal).then((result) => {
      if (!controller.signal.aborted) apply(result);
    });
    return () => controller.abort();
  }, [online, period, apply]);

  const exportDown = async () => {
    setExporting(true);
    try {
      const res = await request(feedbackExportPath({ rating: "down" }));
      const url = URL.createObjectURL(await res.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = `feedback-down-${new Date().toISOString().slice(0, 10)}.jsonl`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      noteFailure(err);
      toast({ title: "Could not export", description: errorMessage(err), tone: "danger" });
    } finally {
      setExporting(false);
    }
  };

  const counts = stats?.counts ?? {};
  const answers = stats?.answers ?? {};
  const days = stats?.questions_per_day ?? [];
  const latency = stats?.latency_ms ?? {};
  const models = stats?.models ?? [];
  const documents = stats?.top_documents ?? [];
  const queue = stats?.generation_queue;
  const count = (value: number | undefined) => (value == null ? "-" : formatNumber(value));
  const periodLabel = PERIODS.find((p) => p.value === period)?.label ?? `${period} days`;

  return (
    <Page
      title="Statistics"
      description="Usage counts, latencies, model usage and feedback. Totals cover all data; the other sections cover the selected period."
      actions={
        <>
          <Segmented
            label="Period"
            value={period}
            onChange={(next) => {
              setLoading(true);
              setPeriod(next);
            }}
            options={PERIODS}
            className="shrink-0 whitespace-nowrap"
          />
          <Button
            variant="secondary"
            icon="refresh"
            onClick={() => {
              setLoading(true);
              void fetchStats(period).then(apply);
            }}
          >
            Refresh
          </Button>
        </>
      }
    >
      {loadError && <Alert tone="danger">Could not load statistics: {loadError}</Alert>}

      {!stats ? (
        loading && !loadError ? (
          <p className="flex items-center gap-2 text-sm text-muted">
            <Spinner size={14} label="Loading statistics" />
            Loading statistics…
          </p>
        ) : (
          <EmptyState
            icon="chart"
            title="Statistics cannot be shown"
            description="The page refreshes on its own once the backend is reachable."
          />
        )
      ) : (
        <div className={loading ? "space-y-5 opacity-70" : "space-y-5"} aria-busy={loading}>
          <section aria-label="Totals">
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
              <StatCard
                label="Documents"
                value={count(counts.documents)}
                detail={counts.documents_ready != null && `${formatNumber(counts.documents_ready)} ready`}
              />
              <StatCard label="Chunks" value={count(counts.chunks)} />
              <StatCard
                label="Conversations"
                value={count(counts.conversations)}
                detail={
                  counts.conversations_archived != null &&
                  `${formatNumber(counts.conversations_archived)} archived`
                }
              />
              <StatCard
                label="Messages"
                value={count(counts.messages)}
                detail={
                  counts.user_messages != null &&
                  counts.assistant_messages != null &&
                  `${counted(counts.user_messages, "question")} · ${counted(counts.assistant_messages, "answer")}`
                }
              />
              <StatCard label="Traces" value={count(counts.traces)} />
              <StatCard label="Feedback" value={count(counts.feedback)} />
            </div>
          </section>

          <section aria-label={`Last ${periodLabel}: answers`}>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
              <StatCard
                label={`Questions (${periodLabel})`}
                value={count(answers.total)}
                detail={answers.answered != null && `${formatNumber(answers.answered)} answered`}
              />
              <StatCard
                label="Error rate"
                value={formatRatio(answers.error_rate)}
                detail={answers.errors != null && counted(answers.errors, "error")}
              />
              <StatCard
                label="“Not found” rate"
                value={formatRatio(stats.no_answer?.rate)}
                detail={
                  stats.no_answer &&
                  counted(stats.no_answer.count, "answer") +
                    (answers.llm_skipped ? ` · model skipped for ${formatNumber(answers.llm_skipped)}` : "")
                }
              />
              <StatCard
                label="Interrupted"
                value={formatRatio(answers.interrupted_rate)}
                detail={answers.interrupted != null && counted(answers.interrupted, "answer")}
              />
              <StatCard
                label="Answers with warnings"
                value={count(answers.with_warnings)}
                detail={
                  answers.with_invalid_citations != null &&
                  `${formatNumber(answers.with_invalid_citations)} with invalid citations`
                }
              />
              <StatCard
                label="Generation queue"
                value={queue ? `${queue.active}/${queue.limit}` : "-"}
                detail={queue && `${queue.waiting} waiting (right now)`}
              />
            </div>
          </section>

          <Card>
            <CardHeader title="Questions per day" description={`Last ${periodLabel}; each column is one day.`} />
            {days.length === 0 || days.every((d) => d.questions === 0) ? (
              <p className="text-sm text-muted">No questions were asked in this period.</p>
            ) : (
              <DailyChart days={days} />
            )}
          </Card>

          <div className="grid gap-5 lg:grid-cols-2">
            <Card>
              <CardHeader title="Stage latencies" description="Time a question spends in each stage of the pipeline." />
              {Object.keys(latency).length === 0 ? (
                <p className="text-sm text-muted">No timing measurements in this period.</p>
              ) : (
                <LatencyChart latency={latency} />
              )}
            </Card>

            <Card>
              <CardHeader
                title="Most cited documents"
                description="Citation: a chunk marked with [n] in the answer; retrieved: a chunk given to the model."
              />
              {documents.length === 0 ? (
                <p className="text-sm text-muted">No documents were cited in this period.</p>
              ) : (
                <BarList
                  items={documents.map((doc, index) => ({
                    key: doc.document_id ?? `doc-${index}`,
                    label: doc.filename ?? "(deleted document)",
                    value: doc.citations,
                    detail: `${counted(doc.citations, "citation")} · ${formatNumber(doc.retrieved)} retrieved · ${counted(doc.answers, "answer")}`,
                  }))}
                />
              )}
            </Card>
          </div>

          <Card padded={false}>
            <div className="px-4 pt-4">
              <CardHeader title="Model usage" description={`Models that generated answers in the last ${periodLabel}.`} />
            </div>
            {models.length === 0 ? (
              <p className="px-4 pb-4 text-sm text-muted">No models were used in this period.</p>
            ) : (
              <Table caption="Model usage" className="rounded-none border-x-0 border-b-0">
                <THead>
                  <tr>
                    <Th>Model</Th>
                    <Th align="right">Requests</Th>
                    <Th align="right">Errors</Th>
                    <Th align="right">p50 total</Th>
                    <Th align="right">p95 total</Th>
                    <Th align="right">Prompt tokens</Th>
                    <Th align="right">Answer tokens</Th>
                    <Th>Last used</Th>
                  </tr>
                </THead>
                <TBody>
                  {models.map((model) => (
                    <Tr key={model.model ?? "-"}>
                      <Td className="font-mono">{model.model ?? "-"}</Td>
                      <Td align="right" className="tabular-nums">{formatNumber(model.requests)}</Td>
                      <Td align="right" className="tabular-nums">
                        {model.errors > 0 ? (
                          <span className="text-danger">{formatNumber(model.errors)}</span>
                        ) : (
                          0
                        )}
                      </Td>
                      <Td align="right" className="whitespace-nowrap tabular-nums">{ms(model.p50_total_ms)}</Td>
                      <Td align="right" className="whitespace-nowrap tabular-nums">{ms(model.p95_total_ms)}</Td>
                      <Td align="right" className="tabular-nums">{formatNumber(model.prompt_tokens)}</Td>
                      <Td align="right" className="tabular-nums">{formatNumber(model.completion_tokens)}</Td>
                      <Td className="whitespace-nowrap text-muted">
                        {model.last_used_at ? formatDateTime(model.last_used_at) : "-"}
                      </Td>
                    </Tr>
                  ))}
                </TBody>
              </Table>
            )}
          </Card>

          {stats.feedback && (
            <FeedbackSummary
              feedback={stats.feedback}
              recent={recent}
              onExport={() => void exportDown()}
              exporting={exporting}
            />
          )}
        </div>
      )}
    </Page>
  );
}
