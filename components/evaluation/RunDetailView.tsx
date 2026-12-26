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
    return <StatCard key={label} label={label} value={fmtPercent(value.rate)} detail={`${value.count}/${value.total} soru`} />;
  }
  if (typeof value === "number") return <StatCard key={label} label={label} value={fmtNum(value)} />;
  return null;
}

function MetricCards({ metrics }: { metrics: EvalMetrics }) {
  const retrieval = metrics.retrieval ?? {};
  const answers = metrics.answers ?? {};
  const k = typeof retrieval.k === "number" ? retrieval.k : null;
  const cards = [
    <StatCard key="count" label="Soru" value={String(metrics.count)} detail={metrics.failed ? `${metrics.failed} çalıştırılamadı` : undefined} />,
    rateCard("İsabet@1", retrieval.hit_at_1),
    rateCard(k ? `İsabet@${k}` : "İsabet@K", retrieval.hit_at_k),
    rateCard("MRR", retrieval.mrr),
    rateCard("nDCG", retrieval.ndcg),
    rateCard("Bağlam tam", retrieval.context_has_answer),
    rateCard("Doğruluk", answers.accuracy),
    rateCard("Sadakat", answers.faithfulness),
    rateCard("Atıf doğruluğu", answers.citation_accuracy),
    rateCard("Çekimserlik", answers.abstention),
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
              <Th>Metrik</Th>
              <Th align="right">Değer</Th>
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
    <section aria-label="Soru türüne göre kırılım" className="flex flex-col gap-2">
      <h2 className="text-sm font-semibold">Soru türüne göre kırılım</h2>
      <Table caption="Soru türüne göre kırılım">
        <THead>
          <tr>
            <Th>Tür</Th>
            <Th align="right">Soru</Th>
            <Th align="right">İsabet@1</Th>
            <Th align="right">İsabet@K</Th>
            <Th align="right">MRR</Th>
            <Th align="right">nDCG</Th>
            <Th align="right">Recall</Th>
            {hasAnswers && (
              <>
                <Th align="right">Doğruluk</Th>
                <Th align="right">Sadakat</Th>
                <Th align="right">Atıf</Th>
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
    <section aria-label="Aşama gecikmeleri" className="flex min-w-0 flex-col gap-2">
      <h2 className="text-sm font-semibold">Aşama gecikmeleri</h2>
      {!entries.length ? (
        <p className="text-sm text-muted">Ölçülmedi.</p>
      ) : (
        <Table caption="Aşama gecikmeleri: p50, p95 ve ortalama">
          <THead>
            <tr>
              <Th>Aşama</Th>
              <Th align="right">p50</Th>
              <Th align="right">p95</Th>
              <Th align="right">Ortalama</Th>
              <Th align="right">Ölçüm</Th>
              <Th className="w-40">
                <span className="sr-only">p50 ve p95 çubuğu</span>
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
    <section aria-label="Hata türleri" className="flex min-w-0 flex-col gap-2">
      <h2 className="text-sm font-semibold">Hata türleri</h2>
      {!errors.length ? (
        <p className="text-sm text-muted">Hata etiketi yok.</p>
      ) : (
        <Table caption="Hata türleri ve soru sayıları">
          <THead>
            <tr>
              <Th>Hata türü</Th>
              <Th>Etiket</Th>
              <Th align="right">Soru</Th>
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
          <p className="font-medium">Hattın notları (istenen bir aşama uygulanmamış olabilir)</p>
          <ul className="mt-1 list-disc pl-5">
            {notes.map(([note, count]) => (
              <li key={note}>
                {note} <span className="text-xs">({count} soru)</span>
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
  correct: { label: "doğru", tone: "ok" },
  partial: { label: "kısmi", tone: "warn" },
  incorrect: { label: "yanlış", tone: "danger" },
  abstained: { label: "çekimser", tone: "neutral" },
  faithful: { label: "sadık", tone: "ok" },
  unfaithful: { label: "sadık değil", tone: "danger" },
};

function Verdict({ title, verdict }: { title: string; verdict: EvalVerdict | null | undefined }) {
  if (!verdict) return null;
  const known = verdict.verdict ? VERDICTS[verdict.verdict] : null;
  return (
    <div className="text-sm">
      <p className="flex flex-wrap items-center gap-1.5">
        <span className="font-medium">{title}:</span>
        <Badge tone={known?.tone ?? "neutral"}>{known?.label ?? verdict.verdict ?? "karar yok"}</Badge>
        {verdict.by_rule && <Badge title="Hakeme sorulmadan kuralla verildi">kuralla</Badge>}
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

function tri(value: boolean | null | undefined, yes = "evet", no = "hayır"): string {
  return value == null ? "ölçülmedi" : value ? yes : no;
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
      {result.error && <Alert tone="danger">Soru çalıştırılamadı: {result.error}</Alert>}

      {result.query && result.query !== result.question && (
        <Block title="Aramada kullanılan sorgu">
          <p className="text-sm">{result.query}</p>
        </Block>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <Block title="Cevap">
          {result.answer ? (
            <p className="text-sm break-words whitespace-pre-wrap">{result.answer}</p>
          ) : (
            <p className="text-sm text-muted">Cevap üretilmedi (yalnızca arama çalıştırması ya da hata).</p>
          )}
        </Block>
        <Block title="Referans cevap">
          {data.expected_answer ? (
            <p className="text-sm break-words whitespace-pre-wrap">{data.expected_answer}</p>
          ) : (
            <p className="text-sm text-muted">
              {data.answerable === false ? "Cevapsız soru: beklenen davranış çekimser kalmak." : "Yok."}
            </p>
          )}
          {data.expected_files?.length ? (
            <p className="mt-1 text-xs break-all text-muted">
              Beklenen belgeler: {data.expected_files.join(", ")}
              {data.expected_page != null ? ` (s. ${data.expected_page})` : ""}
            </p>
          ) : null}
        </Block>
      </div>

      {metrics && (
        <div className="grid gap-4 md:grid-cols-3">
          <Block title="Anahtar bilgiler">
            {metrics.facts ? (
              <div className="text-sm">
                <p>
                  {metrics.facts.matched}/{metrics.facts.total} bilgi cevapta var
                </p>
                {metrics.facts.missing.length > 0 && (
                  <p className="mt-1 flex flex-wrap items-center gap-1">
                    <span className="text-danger">Eksik:</span>
                    {metrics.facts.missing.map((fact) => (
                      <Badge key={fact} tone="danger">
                        {fact}
                      </Badge>
                    ))}
                  </p>
                )}
              </div>
            ) : (
              <p className="text-sm text-muted">Bu soruda kural kontrolü yok.</p>
            )}
            {metrics.ungrounded_numbers?.length ? (
              <p className="mt-1 text-sm">
                <span className="text-warn">Bağlamda geçmeyen sayılar:</span>{" "}
                {metrics.ungrounded_numbers.join(", ")}
              </p>
            ) : null}
            <p className="mt-1 text-xs text-muted">
              Nihai karar: {tri(metrics.correct, "doğru", "yanlış")} · çekimser: {tri(metrics.abstained)} · dil:{" "}
              {metrics.answer_language ?? "?"} ({tri(metrics.language_match, "eşleşiyor", "eşleşmiyor")}) ·
              bağlam cevabı içeriyor: {tri(metrics.context_has_answer)}
            </p>
          </Block>

          <Block title="Atıflar">
            {citations ? (
              <ul className="text-sm">
                <li>
                  Atıf yapılan parçalar:{" "}
                  {citations.cited?.length ? citations.cited.map((n) => `[${n}]`).join(" ") : "yok"}
                </li>
                {citations.invalid?.length ? (
                  <li className="text-danger">
                    Geçersiz numaralar: {citations.invalid.map((n) => `[${n}]`).join(" ")}
                  </li>
                ) : null}
                <li>Atıflar doğru: {tri(citations.ok)}</li>
                <li>Kesinlik: {citations.precision == null ? "ölçülmedi" : fmtPercent(citations.precision)}</li>
                {citations.fact_support && citations.fact_support.total > 0 && (
                  <li>
                    Doğru parçaya bağlanan bilgi: {citations.fact_support.supported}/
                    {citations.fact_support.total}
                    {citations.fact_support.uncited ? ` (${citations.fact_support.uncited} atıfsız)` : ""}
                  </li>
                )}
              </ul>
            ) : (
              <p className="text-sm text-muted">Ölçülmedi.</p>
            )}
          </Block>

          <Block title="Hakem">
            {judge ? (
              <div className="flex flex-col gap-2">
                <Verdict title="Doğruluk" verdict={judge.correctness} />
                <Verdict title="Sadakat" verdict={judge.faithfulness} />
                <Verdict title="Atıf desteği" verdict={judge.citation_support} />
                {!judge.correctness && !judge.faithfulness && !judge.citation_support && (
                  <p className="text-sm text-muted">Karar yok.</p>
                )}
              </div>
            ) : (
              <p className="text-sm text-muted">Hakem çalışmadı.</p>
            )}
          </Block>
        </div>
      )}

      {result.retrieval && (
        <Block title="Arama ölçümleri">
          <p className="text-sm tabular-nums">
            sıra: {result.retrieval.rank ?? "bulunamadı"} · nDCG: {fmtNum(result.retrieval.ndcg)} · recall:{" "}
            {fmtNum(result.retrieval.recall)}
            {result.retrieval.evidence_total > 0 &&
              ` · alıntı: ${result.retrieval.evidence_found ?? 0}/${result.retrieval.evidence_total}` +
                ` (ilk sıra: ${result.retrieval.evidence_rank ?? "yok"})`}
          </p>
        </Block>
      )}

      <Block title={`Parçalar (${hits.length})`}>
        {contentState === "loading" && (
          <p className="mb-2 flex items-center gap-2 text-xs text-muted">
            <Spinner size={12} label="Parça metinleri yükleniyor" />
            Parça metinleri yükleniyor…
          </p>
        )}
        {contentState === "error" && (
          <p className="mb-2 text-xs text-danger">Parça metinleri alınamadı; yalnızca puanlar gösteriliyor.</p>
        )}
        {hits.length === 0 ? (
          <p className="text-sm text-muted">Parça getirilmedi.</p>
        ) : (
          <ol className="flex flex-col gap-2">
            {hits.map((hit) => {
              const expected = Boolean(hit.filename && data.expected_files?.includes(hit.filename));
              return (
                <li key={hit.n} className="rounded-md border border-line bg-bg p-2.5">
                  <p className="flex flex-wrap items-center gap-1.5 text-sm">
                    <span className="font-mono font-semibold">[{hit.n}]</span>
                    <span className="font-medium break-all">{hit.filename ?? "?"}</span>
                    {hit.page != null && <span className="text-muted">s. {hit.page}</span>}
                    {expected && <Badge tone="ok">beklenen belge</Badge>}
                    {cited.has(hit.n) && <Badge tone="accent">atıf yapıldı</Badge>}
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
        <Block title="Süreler">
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
            <p className="text-sm text-muted">Ölçülmedi.</p>
          )}
        </Block>
        {result.extra && Object.keys(result.extra).length > 0 && (
          <Block title="İz verisi (extra)">
            <pre className="max-h-48 overflow-auto rounded-md border border-line bg-bg p-2 font-mono text-xs">
              {JSON.stringify(result.extra, null, 2)}
            </pre>
          </Block>
        )}
      </div>

      {result.error_tags.length > 0 && (
        <Block title="Hata etiketleri (ilki asıl neden)">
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
    <section aria-label="Soru bazında sonuçlar" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-sm font-semibold">Sorular</h2>
        <label className="flex items-center gap-1.5 text-sm">
          <input
            type="checkbox"
            checked={filters.onlyFailed}
            onChange={(e) => setFilters((prev) => ({ ...prev, onlyFailed: e.target.checked }))}
          />
          Yalnızca hatalı sorular
        </label>
        <Select
          value={filters.type}
          onChange={(e) => setFilters((prev) => ({ ...prev, type: e.target.value }))}
          aria-label="Soru türüne göre süz"
          className="w-auto"
        >
          <option value="">Tüm türler</option>
          {types.map((type) => (
            <option key={type} value={type}>
              {labelOf(options?.question_types, type)}
            </option>
          ))}
        </Select>
        <p className="text-sm text-muted" aria-live="polite">
          {items && !stale ? `${items.length} soru` : ""}
        </p>
        {(stale || (!items && !listError)) && <Spinner size={14} label="Sorular yükleniyor" />}
        {expanded.size > 0 && (
          <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setExpanded(new Set())}>
            Açık satırları kapat
          </Button>
        )}
      </div>

      {listError && <Alert tone="danger">Sonuçlar alınamadı: {listError}</Alert>}

      {items == null ? null : items.length === 0 ? (
        <EmptyState
          icon="search"
          title={
            filters.onlyFailed || filters.type
              ? "Süzgeçle eşleşen soru yok"
              : isEvalActive(run.status)
                ? "Henüz işlenen soru yok"
                : "Sonuç yok"
          }
        />
      ) : (
        <Table caption="Soru bazında sonuçlar" className={cn(stale && "opacity-60")}>
          <THead>
            <tr>
              <Th className="w-9">
                <span className="sr-only">Ayrıntı</span>
              </Th>
              <Th align="right">#</Th>
              <Th>Soru</Th>
              <Th>Tür</Th>
              <Th align="right">Sıra</Th>
              {run.with_answers && <Th>Cevap</Th>}
              <Th>Hata etiketleri</Th>
              <Th align="right">Süre</Th>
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
                        aria-label={`${result.position}. sorunun ayrıntısını ${open ? "kapat" : "aç"}`}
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
                        <span className="text-danger">bulunamadı</span>
                      ) : (
                        result.retrieval.rank
                      )}
                    </Td>
                    {run.with_answers && (
                      <Td className="whitespace-nowrap">
                        {correct == null ? (
                          <span className="text-muted">ölçülmedi</span>
                        ) : correct ? (
                          <span className="text-ok">✓ doğru</span>
                        ) : (
                          <span className="text-danger">✗ yanlış</span>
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
          ["Veri kümesi", run.dataset_name ?? "silinmiş küme"],
          ["Tür", run.with_answers ? "arama + cevap" : "yalnızca arama"],
          ["Oluşturulma", formatDateTime(run.created_at)],
          ["Süre", fmtMs(run.duration_ms)],
          ["Cevap modeli", run.models?.llm ?? "–"],
          ["Embedding modeli", run.models?.embed ?? "–"],
          ["Hakem modeli", run.models?.judge ?? "–"],
          ["Soru sınırı", config.limit == null ? "yok" : String(config.limit)],
          ["Soru türleri", config.question_types?.length ? config.question_types.join(", ") : "hepsi"],
          ["Kümenin belgeleriyle sınırlı", config.scope_to_dataset ? "evet" : "hayır"],
          ["Parmak izi", run.fingerprint ?? "–"],
          ["İşçi", run.worker ?? "–"],
        ].map(([label, value]) => (
          <div key={label} className="flex gap-2">
            <dt className="shrink-0 text-muted">{label}:</dt>
            <dd className="min-w-0 break-words">{value}</dd>
          </div>
        ))}
      </dl>
      <p>
        <span className="text-muted">İstenen seçenekler: </span>
        <span className="font-mono text-xs break-all">{fmtOptions(requested)}</span>
      </p>
      {resolved.length > 0 && (
        <details>
          <summary className="cursor-pointer rounded-sm text-muted hover:text-fg">
            Çözülmüş seçeneklerin tamamı ({resolved.length} alan)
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
      toast({ title: "İptal istendi", description: "O ana kadar yazılan sonuçlar kalır." });
    } catch (err) {
      noteFailure(err);
      toast({ tone: "danger", title: "İptal edilemedi", description: errorMessage(err) });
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
      toast({ tone: "ok", title: "Çalıştırma silindi", description: shown.name });
      router.push("/evaluation?tab=runs");
    } catch (err) {
      noteFailure(err);
      toast({ tone: "danger", title: "Çalıştırma silinemedi", description: errorMessage(err) });
      setBusy(false);
    }
  };

  const back = (
    <ButtonLink href="/evaluation?tab=runs" size="sm" variant="ghost">
      ← Çalıştırmalar
    </ButtonLink>
  );

  if (!shown) {
    return (
      <Page title="Çalıştırma" actions={back}>
        {error ? (
          error.notFound ? (
            <EmptyState
              icon="search"
              title="Çalıştırma bulunamadı"
              description="Silinmiş olabilir ya da adres hatalı."
            />
          ) : (
            <Alert tone="danger">Çalıştırma alınamadı: {error.message}</Alert>
          )
        ) : (
          <p className="flex items-center justify-center gap-2 py-10 text-sm text-muted">
            <Spinner size={14} label="Çalıştırma yükleniyor" />
            Çalıştırma yükleniyor…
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
          {shown.cancel_requested && active && <span>iptal bekleniyor</span>}
          <span>{shown.dataset_name ?? "silinmiş küme"}</span>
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
              İptal et
            </Button>
          ) : (
            <ConfirmDeleteButton
              label="Çalıştırmayı sonuçlarıyla sil"
              disabled={busy}
              onConfirm={() => void handleDelete()}
            >
              Sil
            </ConfirmDeleteButton>
          )}
        </>
      }
    >
      {error && <Alert tone="warn">Durum yenilenemedi: {error.message}</Alert>}
      {shown.error && (
        <Alert tone={shown.status === "skipped" ? "warn" : "danger"}>
          {shown.status === "skipped" ? "Atlandı: " : "Hata: "}
          {shown.error}
        </Alert>
      )}

      {(active || shown.progress.done < shown.progress.total) && (
        <Card className="flex flex-wrap items-center gap-3 p-3">
          <span className="text-sm font-medium">İlerleme</span>
          <ProgressBar
            className="flex-1"
            done={shown.progress.done}
            total={shown.progress.total}
            active={shown.status === "running"}
            label="İşlenen soru"
          />
          <span className="text-sm text-muted tabular-nums">%{fmtNum(shown.progress.percent, 1)}</span>
        </Card>
      )}

      <OptionsCard run={shown} />

      {metrics ? (
        <>
          <MetricCards metrics={metrics} />
          <div className="grid gap-5 lg:grid-cols-2">
            <SectionTable
              title="Arama metrikleri"
              section={metrics.retrieval}
              labels={RETRIEVAL_LABELS}
              emptyText="Beklenen belgesi olan soru yok; arama ölçülmedi."
            />
            <SectionTable
              title="Cevap kalitesi"
              section={metrics.answers}
              labels={ANSWER_LABELS}
              emptyText="Yalnızca arama çalıştırması; cevap üretilmedi."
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
            ? "Özet metrikler çalıştırma bitince hesaplanır; işlenen sorular aşağıda görünür."
            : "Bu çalıştırmanın özet metriği yok."}
        </p>
      )}

      {shown.status !== "skipped" && <ResultsSection run={shown} options={options} />}

      {metrics?.retrieval && typeof metrics.retrieval.k === "number" && (
        <p className="text-xs text-muted">
          K = {fmtMetric(metrics.retrieval.k)} (modele verilen parça sayısı). Oranlar beklenen belgesi olan
          sorular üzerinden hesaplanır.
        </p>
      )}
    </Page>
  );
}
