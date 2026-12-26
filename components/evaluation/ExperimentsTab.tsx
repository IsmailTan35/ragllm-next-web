"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { useHealth } from "@/components/shell";
import {
  Alert,
  Button,
  Card,
  CardHeader,
  ConfirmDeleteButton,
  EmptyState,
  Field,
  IconButton,
  Input,
  Select,
  Spinner,
  Table,
  TBody,
  Td,
  Textarea,
  Th,
  THead,
  Tr,
  useToast,
  type SortDirection,
} from "@/components/ui";
import {
  cancelEvalExperiment,
  createEvalExperiment,
  deleteEvalExperiment,
  errorMessage,
  getEvalExperiment,
  isAbortError,
  isNotFound,
  listEvalDatasets,
  listEvalExperiments,
  type EvalDataset,
  type EvalExperiment,
  type EvalExperimentRow,
  type EvalExperimentSummary,
  type EvalJson,
  type EvalMetricValue,
  type EvalOptions,
} from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/cn";
import { parseOptionValue, parseRagSchema, type OptionField } from "./ragOptions";
import {
  DEFAULT_RUN_SETTINGS,
  resolveRunSettings,
  RunSettingsFields,
  type RunSettingsDraft,
} from "./RunSettings";
import {
  collator,
  ExportButtons,
  fmtMs,
  fmtOptions,
  fmtValue,
  MetricCell,
  metricNumber,
  ProgressBar,
  runHref,
  RunStatusBadge,
  usePolling,
} from "./shared";

// ---------------------------------------------------------------- grid input

type Axis = { id: number; field: string; values: string };

const FIRST_AXES: Axis[] = [{ id: 0, field: "", values: "" }];

/** Converts the axes into the `grid` dictionary; on error returns axis id → message. */
function resolveGrid(
  axes: Axis[],
  fields: OptionField[],
): { grid: Record<string, unknown[]>; errors: Record<number, string>; combinations: number } {
  const grid: Record<string, unknown[]> = {};
  const errors: Record<number, string> = {};
  for (const axis of axes) {
    const name = axis.field.trim();
    const tokens = axis.values
      .split(",")
      .map((token) => token.trim())
      .filter(Boolean);
    if (!name && !tokens.length) continue;
    if (!name) {
      errors[axis.id] = "Alan seçin.";
      continue;
    }
    if (name in grid) {
      errors[axis.id] = "Bu alan başka bir eksende var.";
      continue;
    }
    if (!tokens.length) {
      errors[axis.id] = "En az bir değer yazın.";
      continue;
    }
    const field = fields.find((f) => f.name === name);
    const values: unknown[] = [];
    for (const token of tokens) {
      // For list-typed fields (e.g. document_ids) each value is a single-item list.
      const parsed = parseOptionValue(field, token);
      if ("error" in parsed) {
        errors[axis.id] = `"${token}": ${parsed.error}`;
        break;
      }
      values.push(parsed.value);
    }
    if (!errors[axis.id]) grid[name] = values;
  }
  const sizes = Object.values(grid).map((values) => values.length);
  return { grid, errors, combinations: sizes.length ? sizes.reduce((a, b) => a * b, 1) : 0 };
}

function parseConfigs(text: string): { configs: EvalJson[] | null; error: string | null } {
  if (!text.trim()) return { configs: null, error: null };
  try {
    const parsed: unknown = JSON.parse(text);
    if (
      Array.isArray(parsed) &&
      parsed.every((item) => item != null && typeof item === "object" && !Array.isArray(item))
    ) {
      return { configs: parsed.length ? (parsed as EvalJson[]) : null, error: null };
    }
    return { configs: null, error: "Nesnelerden oluşan bir JSON listesi olmalı." };
  } catch {
    return { configs: null, error: "Geçerli JSON değil." };
  }
}

// ---------------------------------------------------------------- results table

type ColumnKey = keyof EvalExperimentRow;
type Column = {
  key: ColumnKey;
  label: string;
  /** "max": higher is better; "min": lower is better; otherwise the best is not highlighted. */
  best?: "max" | "min";
  kind: "metric" | "ms" | "text" | "status";
  answersOnly?: boolean;
};

const COLUMNS: Column[] = [
  { key: "position", label: "#", kind: "text" },
  { key: "label", label: "Yapılandırma", kind: "text" },
  { key: "status", label: "Durum", kind: "status" },
  { key: "hit_at_1", label: "İsabet@1", kind: "metric", best: "max" },
  { key: "hit_at_3", label: "İsabet@3", kind: "metric", best: "max" },
  { key: "hit_at_k", label: "İsabet@K", kind: "metric", best: "max" },
  { key: "mrr", label: "MRR", kind: "metric", best: "max" },
  { key: "ndcg", label: "nDCG", kind: "metric", best: "max" },
  { key: "recall", label: "Recall", kind: "metric", best: "max" },
  { key: "context_has_answer", label: "Bağlam tam", kind: "metric", best: "max" },
  { key: "accuracy", label: "Doğruluk", kind: "metric", best: "max", answersOnly: true },
  { key: "faithfulness", label: "Sadakat", kind: "metric", best: "max", answersOnly: true },
  { key: "citation_accuracy", label: "Atıf", kind: "metric", best: "max", answersOnly: true },
  { key: "abstention", label: "Çekimserlik", kind: "metric", best: "max", answersOnly: true },
  { key: "total_p50_ms", label: "p50 toplam", kind: "ms", best: "min" },
  { key: "total_p95_ms", label: "p95 toplam", kind: "ms", best: "min" },
  { key: "duration_ms", label: "Süre", kind: "ms" },
];

function sortValue(row: EvalExperimentRow, column: Column): string | number | null {
  const value = row[column.key];
  if (column.kind === "metric" || column.kind === "ms") return metricNumber(value as EvalMetricValue);
  if (typeof value === "number" || typeof value === "string") return value;
  return null;
}

/** Best value in each column (if at least two rows were measured). */
function bestValues(rows: EvalExperimentRow[]): Partial<Record<ColumnKey, number>> {
  const best: Partial<Record<ColumnKey, number>> = {};
  for (const column of COLUMNS) {
    if (!column.best) continue;
    const values = rows
      .map((row) => metricNumber(row[column.key] as EvalMetricValue))
      .filter((v): v is number => v != null);
    if (values.length < 2) continue;
    best[column.key] = column.best === "max" ? Math.max(...values) : Math.min(...values);
  }
  return best;
}

function ExperimentDetail({
  experiment,
  onCancel,
  cancelling,
}: {
  experiment: EvalExperiment;
  onCancel: () => void;
  cancelling: boolean;
}) {
  const [sort, setSort] = useState<{ key: ColumnKey; direction: SortDirection }>({
    key: "position",
    direction: "asc",
  });

  const ran = useMemo(
    () => experiment.rows.filter((row) => row.status !== "skipped"),
    [experiment.rows],
  );
  const hasAnswers = ran.some((row) => row.accuracy != null || row.faithfulness != null);
  const columns = COLUMNS.filter((column) => !column.answersOnly || hasAnswers);
  const best = useMemo(() => bestValues(ran), [ran]);

  const sorted = useMemo(() => {
    const column = COLUMNS.find((c) => c.key === sort.key) ?? COLUMNS[0];
    return [...ran].sort((a, b) => {
      const x = sortValue(a, column);
      const y = sortValue(b, column);
      // Empty values go last regardless of direction.
      if (x == null && y == null) return 0;
      if (x == null) return 1;
      if (y == null) return -1;
      const result =
        typeof x === "number" && typeof y === "number" ? x - y : collator.compare(String(x), String(y));
      return sort.direction === "asc" ? result : -result;
    });
  }, [ran, sort]);

  const toggleSort = (column: Column) =>
    setSort((prev) =>
      prev.key === column.key
        ? { key: column.key, direction: prev.direction === "asc" ? "desc" : "asc" }
        : { key: column.key, direction: column.best === "max" ? "desc" : "asc" },
    );

  const running = experiment.status === "running";
  const { progress } = experiment;
  const notes = ran.filter((row) => row.note);

  return (
    <section aria-label="Deney sonucu" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-sm font-semibold">{experiment.name}</h2>
        <RunStatusBadge status={experiment.status} />
        <span className="text-xs text-muted">
          {experiment.dataset_name ?? "silinmiş küme"} · {formatDateTime(experiment.created_at)}
        </span>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {running && (
            <Button size="sm" icon="stop" loading={cancelling} onClick={onCancel}>
              Deneyi iptal et
            </Button>
          )}
          <ExportButtons target={{ kind: "experiment", id: experiment.id }} />
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <p className="mb-1 text-xs text-muted">Biten yapılandırma</p>
          <ProgressBar
            done={progress.runs_finished}
            total={progress.runs_total}
            label="Biten yapılandırma"
            active={running}
          />
        </div>
        <div>
          <p className="mb-1 text-xs text-muted">İşlenen soru</p>
          <ProgressBar
            done={progress.questions_done}
            total={progress.questions_total}
            label="İşlenen soru"
            active={running}
          />
        </div>
      </div>

      {ran.length === 0 ? (
        <p className="text-sm text-muted">Çalıştırılan yapılandırma yok.</p>
      ) : (
        <>
          <p className="text-xs text-muted">
            <span aria-hidden="true">★</span> ve kalın yazı: sütunun en iyi değeri (gecikmede en küçük).
            Sıralamak için sütun başlığına tıklayın.
          </p>
          <Table caption={`${experiment.name}: yapılandırma sonuçları`}>
            <THead>
              <tr>
                {columns.map((column) => (
                  <Th
                    key={column.key}
                    align={column.kind === "metric" || column.kind === "ms" || column.key === "position" ? "right" : "left"}
                    sort={sort.key === column.key ? sort.direction : null}
                    onSort={() => toggleSort(column)}
                  >
                    {column.label}
                  </Th>
                ))}
              </tr>
            </THead>
            <TBody>
              {sorted.map((row) => (
                <Tr key={row.run_id}>
                  {columns.map((column) => {
                    if (column.key === "position") {
                      return (
                        <Td key={column.key} align="right" className="text-muted tabular-nums">
                          {row.position ?? "–"}
                        </Td>
                      );
                    }
                    if (column.key === "label") {
                      return (
                        <Td key={column.key} className="max-w-xs">
                          <Link
                            href={runHref(row.run_id)}
                            className="font-mono text-xs break-words hover:underline"
                            title="Çalıştırma ayrıntısını aç"
                          >
                            {row.label}
                          </Link>
                          {row.status === "running" && (
                            <ProgressBar
                              className="mt-1"
                              done={row.progress_done ?? 0}
                              total={row.progress_total ?? 0}
                              label={`${row.label}: işlenen soru`}
                              active
                            />
                          )}
                        </Td>
                      );
                    }
                    if (column.kind === "status") {
                      return (
                        <Td key={column.key}>
                          <RunStatusBadge status={row.status} />
                        </Td>
                      );
                    }
                    const value = row[column.key] as EvalMetricValue;
                    const number = metricNumber(value);
                    const isBest = number != null && best[column.key] === number;
                    return (
                      <Td
                        key={column.key}
                        align="right"
                        className={cn("whitespace-nowrap", isBest && "bg-ok/10 font-semibold")}
                      >
                        {isBest && (
                          <>
                            <span aria-hidden="true" className="mr-1 text-ok">
                              ★
                            </span>
                            <span className="sr-only">en iyi: </span>
                          </>
                        )}
                        {column.kind === "ms" ? (
                          <span className="tabular-nums">{fmtMs(number)}</span>
                        ) : (
                          <MetricCell value={value} />
                        )}
                      </Td>
                    );
                  })}
                </Tr>
              ))}
            </TBody>
          </Table>
        </>
      )}

      {notes.length > 0 && (
        <Alert tone="warn">
          <p className="font-medium">Notlar</p>
          <ul className="mt-1 list-disc pl-5">
            {notes.map((row) => (
              <li key={row.run_id}>
                <span className="font-mono text-xs">{row.label}</span>: {row.note}
              </li>
            ))}
          </ul>
        </Alert>
      )}

      {experiment.skipped.length > 0 && (
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold">Atlanan yapılandırmalar ({experiment.skipped.length})</h3>
          <Table caption="Atlanan yapılandırmalar ve nedenleri">
            <THead>
              <tr>
                <Th>Yapılandırma</Th>
                <Th>İstenen seçenekler</Th>
                <Th>Neden</Th>
              </tr>
            </THead>
            <TBody>
              {experiment.skipped.map((item, index) => (
                <Tr key={`${index}-${item.label}`}>
                  <Td className="font-mono text-xs break-words">{item.label}</Td>
                  <Td className="font-mono text-xs break-all">{fmtOptions(item.requested_options)}</Td>
                  <Td className="text-warn">{item.reason ?? "–"}</Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        </div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- tab

export default function ExperimentsTab({
  options,
  selectedId,
  onSelect,
}: {
  options: EvalOptions | null;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}) {
  const { online, noteFailure } = useHealth();
  const toast = useToast();

  const [datasets, setDatasets] = useState<EvalDataset[] | null>(null);
  const [experiments, setExperiments] = useState<EvalExperimentSummary[] | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [detail, setDetail] = useState<EvalExperiment | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const [name, setName] = useState("");
  const [settings, setSettings] = useState<RunSettingsDraft>(DEFAULT_RUN_SETTINGS);
  const [axes, setAxes] = useState<Axis[]>(FIRST_AXES);
  const [configsText, setConfigsText] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [showErrors, setShowErrors] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const fields = useMemo(
    () => parseRagSchema(options?.rag_options_schema, options?.rag_options_defaults),
    [options],
  );
  const resolved = useMemo(() => resolveGrid(axes, fields), [axes, fields]);
  const configs = useMemo(() => parseConfigs(configsText), [configsText]);
  const plannedCount = resolved.combinations + (configs.configs?.length ?? 0);
  const maxConfigs = options?.max_experiment_configs ?? 64;

  useEffect(() => {
    const controller = new AbortController();
    listEvalDatasets(controller.signal).then(setDatasets, (err: unknown) => {
      if (!isAbortError(err)) noteFailure(err);
    });
    return () => controller.abort();
  }, [online, noteFailure]);

  const loadList = useCallback(
    (signal?: AbortSignal) =>
      listEvalExperiments({ limit: 50 }, signal).then(
        (page) => {
          setExperiments(page.items);
          setListError(null);
        },
        (err: unknown) => {
          if (isAbortError(err)) return;
          noteFailure(err);
          setListError(errorMessage(err));
        },
      ),
    [noteFailure],
  );

  const loadDetail = useCallback(
    (id: string, signal?: AbortSignal) =>
      getEvalExperiment(id, signal).then(
        (value) => {
          setDetail(value);
          setDetailError(null);
        },
        (err: unknown) => {
          if (isAbortError(err)) return;
          noteFailure(err);
          setDetailError(errorMessage(err));
        },
      ),
    [noteFailure],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadList(controller.signal);
    return () => controller.abort();
  }, [online, loadList]);

  useEffect(() => {
    if (!selectedId) return;
    const controller = new AbortController();
    void loadDetail(selectedId, controller.signal);
    return () => controller.abort();
  }, [selectedId, online, loadDetail]);

  const shown = detail && detail.id === selectedId ? detail : null;
  const listActive = experiments?.some((item) => item.active > 0) ?? false;
  const detailActive = shown?.status === "running";

  // Poll progress while an experiment is running (stops while the tab is hidden).
  usePolling(() => {
    if (selectedId && detailActive) void loadDetail(selectedId);
    void loadList();
  }, listActive || detailActive);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setShowErrors(true);
    const resolvedSettings = resolveRunSettings(settings);
    if ("error" in resolvedSettings) return setFormError(resolvedSettings.error);
    if (Object.keys(resolved.errors).length) return setFormError("Izgara eksenlerinde hata var.");
    if (configs.error) return setFormError(`Ek yapılandırmalar: ${configs.error}`);
    if (plannedCount === 0) return setFormError("En az bir eksen ya da ek yapılandırma girin.");
    if (plannedCount > maxConfigs) {
      return setFormError(`En fazla ${maxConfigs} yapılandırma çalıştırılabilir (istenen: ${plannedCount}).`);
    }
    setFormError(null);
    setSubmitting(true);
    try {
      const created = await createEvalExperiment({
        ...resolvedSettings.config,
        name: name.trim(),
        grid: resolved.combinations ? resolved.grid : null,
        configs: configs.configs,
      });
      toast({
        tone: "ok",
        title: "Deney başlatıldı",
        description: `${created.progress.runs_total} yapılandırma${created.skipped.length ? `, ${created.skipped.length} atlandı` : ""}`,
      });
      setDetail(created);
      setDetailError(null);
      onSelect(created.id);
      setShowErrors(false);
      void loadList();
    } catch (err) {
      noteFailure(err);
      setFormError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = async () => {
    if (!shown) return;
    setCancelling(true);
    try {
      setDetail(await cancelEvalExperiment(shown.id));
      toast({ title: "Deney iptal ediliyor", description: shown.name });
    } catch (err) {
      noteFailure(err);
      toast({ tone: "danger", title: "Deney iptal edilemedi", description: errorMessage(err) });
    } finally {
      setCancelling(false);
      void loadList();
    }
  };

  const handleDelete = async (item: EvalExperimentSummary) => {
    try {
      await deleteEvalExperiment(item.id);
      toast({ tone: "ok", title: "Deney silindi", description: item.name });
    } catch (err) {
      if (!isNotFound(err)) {
        noteFailure(err);
        toast({ tone: "danger", title: "Deney silinemedi", description: errorMessage(err) });
        return;
      }
    }
    if (selectedId === item.id) onSelect(null);
    void loadList();
  };

  const updateAxis = (id: number, change: Partial<Axis>) =>
    setAxes((prev) => prev.map((axis) => (axis.id === id ? { ...axis, ...change } : axis)));

  return (
    <>
      <Card>
        <CardHeader
          title="Deney matrisi başlat"
          description="Her eksen bir RagOptions alanı ve denenecek değerleridir; eksenlerin çarpımı kadar yapılandırma sırayla çalışır."
        />
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <Field label="Deney adı" className="max-w-md">
            <Input
              required
              maxLength={200}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="ör. mod x top_k"
            />
          </Field>
          <RunSettingsFields
            draft={settings}
            onChange={setSettings}
            datasets={datasets}
            questionTypes={options?.question_types}
          />

          <fieldset className="flex flex-col gap-2">
            <legend className="text-sm font-medium">Izgara eksenleri</legend>
            <p className="text-xs text-muted">
              Değerleri virgülle ayırın, ör. <code className="font-mono">hybrid, vector, keyword</code> ya da{" "}
              <code className="font-mono">3, 6, 12</code>. Sunucu varsayılanı için{" "}
              <code className="font-mono">null</code> yazın.
            </p>
            {axes.map((axis, index) => {
              const field = fields.find((f) => f.name === axis.field);
              const error = showErrors ? resolved.errors[axis.id] : undefined;
              return (
                <div key={axis.id} className="flex flex-wrap items-start gap-2">
                  <div className="w-full sm:w-56">
                    {fields.length ? (
                      <Select
                        aria-label={`${index + 1}. eksen: alan`}
                        value={axis.field}
                        onChange={(e) => updateAxis(axis.id, { field: e.target.value })}
                      >
                        <option value="">Alan seçin…</option>
                        {fields.map((f) => (
                          <option key={f.name} value={f.name}>
                            {f.name}
                          </option>
                        ))}
                      </Select>
                    ) : (
                      <Input
                        aria-label={`${index + 1}. eksen: alan`}
                        value={axis.field}
                        onChange={(e) => updateAxis(axis.id, { field: e.target.value })}
                        placeholder="alan adı, ör. mode"
                        className="font-mono"
                      />
                    )}
                  </div>
                  <div className="min-w-48 flex-1">
                    <Input
                      aria-label={`${index + 1}. eksen: değerler (virgülle ayrılmış)`}
                      aria-invalid={error ? true : undefined}
                      value={axis.values}
                      onChange={(e) => updateAxis(axis.id, { values: e.target.value })}
                      placeholder={
                        field?.kind === "enum"
                          ? field.choices.map(String).join(", ")
                          : field?.kind === "boolean"
                            ? "true, false"
                            : "değer1, değer2"
                      }
                      className="font-mono"
                    />
                    {error ? (
                      <p role="alert" className="mt-1 text-xs text-danger">
                        {error}
                      </p>
                    ) : (
                      field && (
                        <p className="mt-1 text-xs text-muted">
                          {field.kind === "enum"
                            ? `seçenekler: ${field.choices.map(String).join(", ")}`
                            : `tür: ${field.kind}`}
                          {field.min != null || field.max != null
                            ? ` · aralık: ${field.min ?? "…"}–${field.max ?? "…"}`
                            : ""}
                          {field.defaultValue !== undefined ? ` · varsayılan: ${fmtValue(field.defaultValue)}` : ""}
                        </p>
                      )
                    )}
                  </div>
                  <IconButton
                    icon="close"
                    label={`${index + 1}. ekseni kaldır`}
                    disabled={axes.length === 1}
                    onClick={() => setAxes((prev) => prev.filter((a) => a.id !== axis.id))}
                  />
                </div>
              );
            })}
            <div>
              <Button
                size="sm"
                icon="plus"
                onClick={() =>
                  setAxes((prev) => [
                    ...prev,
                    { id: Math.max(...prev.map((a) => a.id)) + 1, field: "", values: "" },
                  ])
                }
              >
                Eksen ekle
              </Button>
            </div>
          </fieldset>

          <Field
            label="Ek yapılandırmalar (isteğe bağlı, JSON listesi)"
            hint='Izgaradan önce çalışır. Her öğe bir RagOptions sözlüğüdür; "label" anahtarı tablodaki addır.'
            error={showErrors ? configs.error : undefined}
          >
            <Textarea
              rows={2}
              value={configsText}
              onChange={(e) => setConfigsText(e.target.value)}
              spellCheck={false}
              className="font-mono text-xs"
              placeholder='[{"label": "hibrit + reranker", "mode": "hybrid", "rerank": true}]'
            />
          </Field>

          <p
            className={cn("text-sm", plannedCount > maxConfigs ? "text-danger" : "text-muted")}
            aria-live="polite"
          >
            Çalışacak yapılandırma: <span className="font-medium tabular-nums">{plannedCount}</span> / en
            fazla {maxConfigs}
          </p>
          {formError && <Alert tone="danger">{formError}</Alert>}
          <div>
            <Button type="submit" variant="primary" icon="plus" loading={submitting}>
              Deneyi başlat
            </Button>
          </div>
        </form>
      </Card>

      {listError && <Alert tone="danger">Deneyler alınamadı: {listError}</Alert>}

      {experiments == null ? (
        !listError && (
          <p className="flex items-center justify-center gap-2 py-8 text-sm text-muted">
            <Spinner size={14} label="Deneyler yükleniyor" />
            Deneyler yükleniyor…
          </p>
        )
      ) : experiments.length === 0 ? (
        <EmptyState
          icon="layers"
          title="Henüz deney yok"
          description="Yukarıdaki formdan bir ızgara tanımlayıp deneyi başlatın."
        />
      ) : (
        <Table caption="Deneyler">
          <THead>
            <tr>
              <Th>Ad</Th>
              <Th>Veri kümesi</Th>
              <Th align="right">Yapılandırma</Th>
              <Th align="right">Tamamlanan</Th>
              <Th align="right">Süren</Th>
              <Th align="right">Atlanan</Th>
              <Th align="right">Başarısız / iptal</Th>
              <Th>Oluşturulma</Th>
              <Th>
                <span className="sr-only">İşlemler</span>
              </Th>
            </tr>
          </THead>
          <TBody>
            {experiments.map((item) => (
              <Tr key={item.id} selected={item.id === selectedId}>
                <Td className="max-w-xs">
                  <button
                    type="button"
                    aria-expanded={item.id === selectedId}
                    onClick={() => onSelect(item.id === selectedId ? null : item.id)}
                    title={`${item.name}: sonuç tablosunu göster`}
                    className="block max-w-full truncate rounded-sm text-left font-medium hover:underline"
                  >
                    {item.name}
                  </button>
                </Td>
                <Td className="text-muted">{item.dataset_name ?? "silinmiş küme"}</Td>
                <Td align="right" className="tabular-nums">{item.run_count}</Td>
                <Td align="right" className="tabular-nums">{item.completed}</Td>
                <Td align="right" className="tabular-nums">
                  {item.active > 0 ? (
                    <span className="inline-flex items-center gap-1.5">
                      <Spinner size={12} label="Sürüyor" />
                      {item.active}
                    </span>
                  ) : (
                    0
                  )}
                </Td>
                <Td align="right" className="tabular-nums">{item.skipped}</Td>
                <Td align="right" className="tabular-nums">{item.failed}</Td>
                <Td className="whitespace-nowrap text-muted">{formatDateTime(item.created_at)}</Td>
                <Td align="right">
                  <ConfirmDeleteButton
                    label={`${item.name} deneyini çalıştırmalarıyla sil`}
                    disabled={item.active > 0}
                    onConfirm={() => void handleDelete(item)}
                  />
                </Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      )}

      {selectedId &&
        (shown ? (
          <ExperimentDetail experiment={shown} onCancel={() => void handleCancel()} cancelling={cancelling} />
        ) : detailError ? (
          <Alert tone="danger">Deney alınamadı: {detailError}</Alert>
        ) : (
          <p className="flex items-center gap-2 text-sm text-muted">
            <Spinner size={14} label="Deney yükleniyor" />
            Deney yükleniyor…
          </p>
        ))}
    </>
  );
}
