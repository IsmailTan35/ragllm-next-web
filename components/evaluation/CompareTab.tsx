"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useHealth } from "@/components/shell";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Field,
  Select,
  Spinner,
  Table,
  TBody,
  Td,
  Th,
  THead,
  Tr,
} from "@/components/ui";
import {
  compareEvalRuns,
  errorMessage,
  isAbortError,
  listEvalRuns,
  type EvalComparison,
  type EvalMetricDelta,
  type EvalOptions,
  type EvalQuestionChange,
  type EvalQuestionSide,
  type EvalRun,
} from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/cn";
import {
  ChangeMark,
  ExportButtons,
  fmtMs,
  fmtNum,
  fmtValue,
  labelOf,
  metricLabel,
  runHref,
} from "./shared";

/** Metrics that are counts (not in the 0–1 range) are shown as integers. */
const COUNT_METRICS = new Set([
  "answers.answerable",
  "answers.unanswerable",
  "answers.retrieval_ok",
  "answers.retrieval_ok_answer_wrong",
  "failed",
]);

function fmtMetricValue(metric: string, value: number | null): string {
  if (value == null) return "–";
  if (metric.startsWith("latency.")) return fmtMs(value);
  if (COUNT_METRICS.has(metric)) return fmtNum(value, 0);
  return fmtNum(value, 3);
}

function fmtDelta(metric: string, delta: number | null): string {
  if (delta == null) return "–";
  const sign = delta > 0 ? "+" : delta < 0 ? "−" : "";
  const size = Math.abs(delta);
  if (metric.startsWith("latency.")) return `${sign}${fmtNum(size, 1)} ms`;
  if (COUNT_METRICS.has(metric)) return `${sign}${fmtNum(size, 0)}`;
  return `${sign}${fmtNum(size, 3)}`;
}

const SECTION_TITLES: Record<string, string> = {
  retrieval: "Search",
  answers: "Answer quality",
  latency: "Latency",
  failed: "General",
};

function groupMetrics(metrics: EvalMetricDelta[]): [string, EvalMetricDelta[]][] {
  const groups = new Map<string, EvalMetricDelta[]>();
  for (const row of metrics) {
    const section = row.metric.split(".")[0];
    groups.set(section, [...(groups.get(section) ?? []), row]);
  }
  return ["retrieval", "answers", "latency", "failed"]
    .filter((section) => groups.has(section))
    .map((section) => [section, groups.get(section)!]);
}

function sideText(side: EvalQuestionSide): string {
  const parts = [`rank: ${side.rank ?? "not found"}`];
  if (side.correct != null) parts.push(side.correct ? "answer correct" : "answer wrong");
  return parts.join(" · ");
}

function QuestionTable({
  caption,
  items,
  options,
}: {
  caption: string;
  items: EvalQuestionChange[];
  options: EvalOptions | null;
}) {
  if (!items.length) return <p className="text-sm text-muted">None.</p>;
  return (
    <Table caption={caption}>
      <THead>
        <tr>
          <Th align="right">#</Th>
          <Th>Question</Th>
          <Th>Type</Th>
          <Th>Search</Th>
          <Th>Answer</Th>
          <Th>Baseline</Th>
          <Th>Candidate</Th>
        </tr>
      </THead>
      <TBody>
        {items.map((item) => (
          <Tr key={`${item.position}-${item.question}`}>
            <Td align="right" className="align-top text-muted tabular-nums">
              {item.position ?? "–"}
            </Td>
            <Td className="min-w-56 align-top">{item.question}</Td>
            <Td className="align-top whitespace-nowrap">
              {labelOf(options?.question_types, item.question_type)}
            </Td>
            <Td className="align-top">
              <ChangeMark change={item.retrieval} />
            </Td>
            <Td className="align-top">
              <ChangeMark change={item.answer} />
            </Td>
            {[item.base, item.candidate].map((side, index) => (
              <Td key={index} className="align-top text-xs">
                {sideText(side)}
                {side.error_tags?.length ? (
                  <span className="mt-0.5 flex flex-wrap gap-1">
                    {side.error_tags.map((tag) => (
                      <Badge key={tag} tone="danger" title={tag}>
                        {labelOf(options?.error_tags, tag)}
                      </Badge>
                    ))}
                  </span>
                ) : null}
              </Td>
            ))}
          </Tr>
        ))}
      </TBody>
    </Table>
  );
}

export default function CompareTab({
  options,
  baseId,
  candidateId,
  onChange,
}: {
  options: EvalOptions | null;
  baseId: string | null;
  candidateId: string | null;
  onChange: (base: string | null, candidate: string | null) => void;
}) {
  const { online, noteFailure } = useHealth();
  const [runs, setRuns] = useState<EvalRun[] | null>(null);
  const [runsError, setRunsError] = useState<string | null>(null);
  const [result, setResult] = useState<{ key: string; data: EvalComparison } | null>(null);
  const [error, setError] = useState<{ key: string; message: string } | null>(null);
  const [changedOnly, setChangedOnly] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    listEvalRuns({ limit: 200 }, controller.signal).then(
      (page) => {
        setRuns(page.items);
        setRunsError(null);
      },
      (err: unknown) => {
        if (isAbortError(err)) return;
        noteFailure(err);
        setRunsError(errorMessage(err));
      },
    );
    return () => controller.abort();
  }, [online, noteFailure]);

  const ready = Boolean(baseId && candidateId && baseId !== candidateId);
  const key = `${baseId}|${candidateId}`;

  useEffect(() => {
    if (!baseId || !candidateId || baseId === candidateId) return;
    const controller = new AbortController();
    const requestKey = `${baseId}|${candidateId}`;
    compareEvalRuns(baseId, candidateId, controller.signal).then(
      (data) => {
        setResult({ key: requestKey, data });
        setError(null);
      },
      (err: unknown) => {
        if (isAbortError(err)) return;
        noteFailure(err);
        setError({ key: requestKey, message: errorMessage(err) });
      },
    );
    return () => controller.abort();
  }, [baseId, candidateId, online, noteFailure]);

  const comparison = ready && result?.key === key ? result.data : null;
  const compareError = ready && error?.key === key ? error.message : null;

  // Selectable runs: those with results. An id coming from the URL is still shown even if it is not in the list.
  const selectable = (runs ?? []).filter((run) => run.summary != null);
  const optionLabel = (run: EvalRun) =>
    `${run.name} · ${run.dataset_name ?? "deleted dataset"} · ${formatDateTime(run.created_at)}`;
  const runSelect = (label: string, value: string | null, onPick: (id: string | null) => void) => (
    <Field label={label} className="min-w-0 flex-1">
      <Select value={value ?? ""} onChange={(e) => onPick(e.target.value || null)}>
        <option value="">Select…</option>
        {value && !selectable.some((run) => run.id === value) && <option value={value}>{value}</option>}
        {selectable.map((run) => (
          <option key={run.id} value={run.id}>
            {optionLabel(run)}
          </option>
        ))}
      </Select>
    </Field>
  );

  const optionChanges = Object.entries(comparison?.option_changes ?? {});
  const metricRows = (comparison?.metrics ?? []).filter((row) => !changedOnly || row.better != null);

  return (
    <>
      <Card>
        <CardHeader
          title="Compare two runs"
          description="Differences are the candidate's change relative to the baseline (candidate − baseline). Questions are matched by their text."
        />
        <div className="flex flex-wrap items-end gap-3">
          {runSelect("Baseline", baseId, (id) => onChange(id, candidateId))}
          <Button
            icon="activity"
            disabled={!baseId && !candidateId}
            onClick={() => onChange(candidateId, baseId)}
            title="Swap baseline and candidate"
          >
            Swap
          </Button>
          {runSelect("Candidate", candidateId, (id) => onChange(baseId, id))}
        </div>
        {runsError && (
          <Alert tone="danger" className="mt-3">
            Could not load runs: {runsError}
          </Alert>
        )}
        {runs && selectable.length < 2 && (
          <p className="mt-3 text-sm text-muted">
            Comparison needs at least two runs with results.
          </p>
        )}
        {baseId && baseId === candidateId && (
          <Alert tone="warn" className="mt-3">
            Select two different runs to compare.
          </Alert>
        )}
      </Card>

      {compareError && <Alert tone="danger">Could not load comparison: {compareError}</Alert>}

      {!ready ? (
        <EmptyState
          icon="chart"
          title="Select two runs"
          description="You can also tick two rows in the Runs tab and choose “Compare the two selected”."
        />
      ) : !comparison ? (
        !compareError && (
          <p className="flex items-center justify-center gap-2 py-8 text-sm text-muted">
            <Spinner size={14} label="Loading comparison" />
            Loading comparison…
          </p>
        )
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm">
              <Link href={runHref(comparison.base.id)} className="font-medium hover:underline">
                {comparison.base.name}
              </Link>
              <span className="text-muted"> (baseline) → </span>
              <Link href={runHref(comparison.candidate.id)} className="font-medium hover:underline">
                {comparison.candidate.name}
              </Link>
              <span className="text-muted"> (candidate)</span>
            </p>
            <div className="ml-auto flex items-center gap-2">
              <ExportButtons
                target={{ kind: "compare", base: comparison.base.id, candidate: comparison.candidate.id }}
              />
            </div>
          </div>

          {comparison.same_retrieval && (
            <Alert>
              The retrieved chunks are identical in both runs (same fingerprint): the changed option did not
              affect search.
            </Alert>
          )}

          <section aria-label="Option differences" className="flex flex-col gap-2">
            <h2 className="text-sm font-semibold">Option differences</h2>
            {optionChanges.length === 0 ? (
              <p className="text-sm text-muted">Resolved options are identical.</p>
            ) : (
              <Table caption="Option differences">
                <THead>
                  <tr>
                    <Th>Option</Th>
                    <Th>Baseline</Th>
                    <Th>Candidate</Th>
                  </tr>
                </THead>
                <TBody>
                  {optionChanges.map(([name, change]) => (
                    <Tr key={name}>
                      <Td className="font-mono text-xs">{name}</Td>
                      <Td className="font-mono text-xs break-all">{fmtValue(change.base)}</Td>
                      <Td className="font-mono text-xs break-all">{fmtValue(change.candidate)}</Td>
                    </Tr>
                  ))}
                </TBody>
              </Table>
            )}
          </section>

          <section aria-label="Metric differences" className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">Metric differences</h2>
              <label className="flex items-center gap-1.5 text-sm">
                <input
                  type="checkbox"
                  checked={changedOnly}
                  onChange={(e) => setChangedOnly(e.target.checked)}
                />
                Changed only
              </label>
            </div>
            <p className="text-xs text-muted">
              ▲ improved, ▼ regressed, = unchanged. For latency and error counts, lower is better.
            </p>
            {metricRows.length === 0 ? (
              <p className="text-sm text-muted">No metrics to show.</p>
            ) : (
              <Table caption="Metric differences">
                <THead>
                  <tr>
                    <Th>Metric</Th>
                    <Th align="right">Baseline</Th>
                    <Th align="right">Candidate</Th>
                    <Th align="right">Difference</Th>
                    <Th>Direction</Th>
                  </tr>
                </THead>
                {groupMetrics(metricRows).map(([section, rows]) => (
                  <TBody key={section}>
                    <tr className="bg-panel">
                      <th scope="colgroup" colSpan={5} className="px-3 py-1.5 text-left text-xs font-semibold">
                        {SECTION_TITLES[section] ?? section}
                      </th>
                    </tr>
                    {rows.map((row) => (
                      <Tr key={row.metric}>
                        <Td>
                          {metricLabel(row.metric)}
                          <span className="ml-1.5 font-mono text-xs text-muted">{row.metric}</span>
                        </Td>
                        <Td align="right" className="whitespace-nowrap tabular-nums">
                          {fmtMetricValue(row.metric, row.base)}
                        </Td>
                        <Td align="right" className="whitespace-nowrap tabular-nums">
                          {fmtMetricValue(row.metric, row.candidate)}
                        </Td>
                        <Td
                          align="right"
                          className={cn(
                            "font-medium whitespace-nowrap tabular-nums",
                            row.better === true && "text-ok",
                            row.better === false && "text-danger",
                          )}
                        >
                          {fmtDelta(row.metric, row.delta)}
                        </Td>
                        <Td>
                          <ChangeMark
                            change={
                              row.better === true
                                ? "better"
                                : row.better === false
                                  ? "worse"
                                  : row.delta == null
                                    ? null
                                    : "same"
                            }
                          />
                        </Td>
                      </Tr>
                    ))}
                  </TBody>
                ))}
              </Table>
            )}
          </section>

          <section aria-label="Change per question" className="flex flex-col gap-3">
            <h2 className="text-sm font-semibold">Questions</h2>
            <dl className="grid gap-3 sm:grid-cols-3">
              <Card>
                <dt className="text-xs text-muted">Matched questions</dt>
                <dd className="text-lg font-semibold tabular-nums">{comparison.questions.matched}</dd>
                <dd className="text-xs text-muted">
                  only in baseline: {comparison.questions.only_in_base.length} · only in candidate:{" "}
                  {comparison.questions.only_in_candidate.length}
                </dd>
              </Card>
              {(
                [
                  ["Search rank", comparison.questions.retrieval],
                  ["Answer correctness", comparison.questions.answer],
                ] as const
              ).map(([title, counts]) => (
                <Card key={title}>
                  <dt className="text-xs text-muted">{title}</dt>
                  <dd className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-sm tabular-nums">
                    <span className="text-ok">▲ {counts.improved} improved</span>
                    <span className="text-danger">▼ {counts.regressed} regressed</span>
                    <span className="text-muted">= {counts.same} same</span>
                  </dd>
                </Card>
              ))}
            </dl>

            <h3 className="flex items-center gap-2 text-sm font-semibold">
              <span className="text-danger" aria-hidden="true">▼</span>
              Regressed questions ({comparison.questions.regressed.length})
            </h3>
            <QuestionTable caption="Regressed questions" items={comparison.questions.regressed} options={options} />

            <h3 className="flex items-center gap-2 text-sm font-semibold">
              <span className="text-ok" aria-hidden="true">▲</span>
              Improved questions ({comparison.questions.improved.length})
            </h3>
            <QuestionTable caption="Improved questions" items={comparison.questions.improved} options={options} />
          </section>
        </>
      )}
    </>
  );
}
