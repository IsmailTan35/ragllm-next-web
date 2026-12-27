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
  Input,
  Select,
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
  cancelEvalRun,
  createEvalRun,
  deleteEvalRun,
  errorMessage,
  isAbortError,
  isEvalActive,
  isNotFound,
  listEvalDatasets,
  listEvalRuns,
  type EvalDataset,
  type EvalOptions,
  type EvalPage,
  type EvalRun,
} from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { EMPTY_DRAFT, parseRagSchema, RagOptionsFields, resolveDraft, type OptionsDraft } from "./ragOptions";
import {
  DEFAULT_RUN_SETTINGS,
  resolveRunSettings,
  RunSettingsFields,
  type RunSettingsDraft,
} from "./RunSettings";
import {
  fmtMs,
  fmtNum,
  MetricCell,
  Pager,
  ProgressBar,
  runHref,
  RunStatusBadge,
  STATUS_LABELS,
  usePolling,
} from "./shared";

const PAGE_SIZE = 20;

export default function RunsTab({
  options,
  initialDatasetId,
  onCompare,
}: {
  options: EvalOptions | null;
  initialDatasetId: string | null;
  onCompare: (base: string, candidate: string) => void;
}) {
  const { online, noteFailure } = useHealth();
  const toast = useToast();

  const [datasets, setDatasets] = useState<EvalDataset[] | null>(null);
  const [page, setPage] = useState<EvalPage<EvalRun> | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [datasetFilter, setDatasetFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [offset, setOffset] = useState(0);
  const [picked, setPicked] = useState<string[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [settings, setSettings] = useState<RunSettingsDraft>({
    ...DEFAULT_RUN_SETTINGS,
    datasetId: initialDatasetId ?? "",
  });
  const [runName, setRunName] = useState("");
  const [draft, setDraft] = useState<OptionsDraft>(EMPTY_DRAFT);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const fields = useMemo(
    () => parseRagSchema(options?.rag_options_schema, options?.rag_options_defaults),
    [options],
  );

  useEffect(() => {
    const controller = new AbortController();
    listEvalDatasets(controller.signal).then(setDatasets, (err: unknown) => {
      if (!isAbortError(err)) noteFailure(err);
    });
    return () => controller.abort();
  }, [online, noteFailure]);

  const load = useCallback(
    (signal?: AbortSignal) =>
      listEvalRuns(
        {
          limit: PAGE_SIZE,
          offset,
          dataset_id: datasetFilter || undefined,
          status: statusFilter || undefined,
        },
        signal,
      ).then(
        (value) => {
          setPage(value);
          setLoadError(null);
        },
        (err: unknown) => {
          if (isAbortError(err)) return;
          noteFailure(err);
          setLoadError(errorMessage(err));
        },
      ),
    [offset, datasetFilter, statusFilter, noteFailure],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [online, load]);

  // Poll the list while a run is in progress (stops while the tab is hidden).
  const hasActive = page?.items.some((run) => isEvalActive(run.status)) ?? false;
  usePolling(() => void load(), hasActive);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const resolvedSettings = resolveRunSettings(settings);
    const resolvedOptions = resolveDraft(fields, draft);
    setFieldErrors(resolvedOptions.errors);
    if ("error" in resolvedSettings) {
      setFormError(resolvedSettings.error);
      return;
    }
    if (Object.keys(resolvedOptions.errors).length) {
      setFormError("Some options have invalid values; fix the marked fields.");
      return;
    }
    setFormError(null);
    setSubmitting(true);
    try {
      const run = await createEvalRun({
        ...resolvedSettings.config,
        name: runName.trim() || null,
        options: resolvedOptions.options,
      });
      toast({ tone: "ok", title: "Run queued", description: run.name });
      setRunName("");
      setOffset(0);
      void load();
    } catch (err) {
      noteFailure(err);
      setFormError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = async (run: EvalRun) => {
    setBusyId(run.id);
    try {
      await cancelEvalRun(run.id);
      toast({ title: "Cancellation requested", description: run.name });
    } catch (err) {
      noteFailure(err);
      toast({ tone: "danger", title: "Could not cancel", description: errorMessage(err) });
    } finally {
      setBusyId(null);
      void load();
    }
  };

  const handleDelete = async (run: EvalRun) => {
    setBusyId(run.id);
    try {
      await deleteEvalRun(run.id);
      toast({ tone: "ok", title: "Run deleted", description: run.name });
    } catch (err) {
      if (!isNotFound(err)) {
        noteFailure(err);
        toast({ tone: "danger", title: "Could not delete run", description: errorMessage(err) });
      }
    } finally {
      setBusyId(null);
      setPicked((prev) => prev.filter((id) => id !== run.id));
      void load();
    }
  };

  // At most two runs are selected for comparison; a third selection drops the oldest.
  const togglePicked = (id: string) =>
    setPicked((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id].slice(-2)));

  const compare = () => {
    if (picked.length !== 2) return;
    // Base: the older one in the list (the list is sorted newest to oldest).
    const order = page?.items.map((run) => run.id) ?? [];
    const [newer, older] = [...picked].sort((a, b) => order.indexOf(a) - order.indexOf(b));
    onCompare(older, newer);
  };

  const total = page?.total ?? 0;
  const statuses = options?.run_statuses ?? Object.keys(STATUS_LABELS);

  return (
    <>
      <Card>
        <CardHeader
          title="Start a run"
          description="Runs execute in the background, one after another; only one run is processed at a time."
        />
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <RunSettingsFields
            draft={settings}
            onChange={setSettings}
            datasets={datasets}
            questionTypes={options?.question_types}
          />
          <Field label="Name" hint="If empty, a summary of the options is used." className="max-w-md">
            <Input
              maxLength={200}
              value={runName}
              onChange={(e) => setRunName(e.target.value)}
              placeholder="e.g. hybrid + reranker"
            />
          </Field>
          <fieldset className="flex flex-col gap-2">
            <legend className="text-sm font-medium">Search and generation options (RagOptions)</legend>
            <p className="text-xs text-muted">
              A field left empty falls back to the server default. Fields come from the backend schema.
            </p>
            <RagOptionsFields fields={fields} draft={draft} onChange={setDraft} errors={fieldErrors} />
          </fieldset>
          {formError && <Alert tone="danger">{formError}</Alert>}
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" variant="primary" icon="plus" loading={submitting}>
              Start run
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                setDraft(EMPTY_DRAFT);
                setFieldErrors({});
                setFormError(null);
              }}
            >
              Clear options
            </Button>
          </div>
        </form>
      </Card>

      <div className="flex flex-wrap items-center gap-2">
        <Select
          value={datasetFilter}
          onChange={(e) => {
            setDatasetFilter(e.target.value);
            setOffset(0);
          }}
          aria-label="Filter by dataset"
          className="w-auto max-w-56"
        >
          <option value="">All datasets</option>
          {(datasets ?? []).map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </Select>
        <Select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setOffset(0);
          }}
          aria-label="Filter by status"
          className="w-auto"
        >
          <option value="">All statuses</option>
          {statuses.map((status) => (
            <option key={status} value={status}>
              {STATUS_LABELS[status] ?? status}
            </option>
          ))}
        </Select>
        <p className="text-sm text-muted" aria-live="polite">
          {page ? `${total} runs` : ""}
        </p>
        <div className="ml-auto flex items-center gap-2">
          {hasActive && (
            <span className="flex items-center gap-1.5 text-xs text-muted">
              <Spinner size={12} label="Refreshing list" />
              Watching running runs
            </span>
          )}
          <Button size="sm" disabled={picked.length !== 2} onClick={compare}>
            Compare the two selected ({picked.length}/2)
          </Button>
        </div>
      </div>

      {loadError && <Alert tone="danger">Could not load runs: {loadError}</Alert>}

      {page == null ? (
        !loadError && (
          <p className="flex items-center justify-center gap-2 py-8 text-sm text-muted">
            <Spinner size={14} label="Loading runs" />
            Loading runs…
          </p>
        )
      ) : page.items.length === 0 ? (
        <EmptyState
          icon="chart"
          title={datasetFilter || statusFilter ? "No runs match the filter" : "No runs yet"}
          description="Select a dataset in the form above and start a run."
        />
      ) : (
        <Table caption="Evaluation runs">
          <THead>
            <tr>
              <Th className="w-9">
                <span className="sr-only">Select to compare</span>
              </Th>
              <Th>Name</Th>
              <Th>Status</Th>
              <Th>Progress</Th>
              <Th align="right">Hit@1</Th>
              <Th align="right">Hit@K</Th>
              <Th align="right">MRR</Th>
              <Th align="right">Correctness</Th>
              <Th align="right">Faithfulness</Th>
              <Th align="right">Duration</Th>
              <Th>Created</Th>
              <Th>
                <span className="sr-only">Actions</span>
              </Th>
            </tr>
          </THead>
          <TBody>
            {page.items.map((run) => {
              const active = isEvalActive(run.status);
              const summary = run.summary;
              return (
                <Tr key={run.id} selected={picked.includes(run.id)}>
                  <Td>
                    <input
                      type="checkbox"
                      aria-label={`Select run ${run.name} to compare`}
                      checked={picked.includes(run.id)}
                      disabled={!summary}
                      title={summary ? undefined : "No results yet"}
                      onChange={() => togglePicked(run.id)}
                    />
                  </Td>
                  <Td className="max-w-xs">
                    <Link
                      href={runHref(run.id)}
                      className="block max-w-full truncate font-medium hover:underline"
                      title={run.name}
                    >
                      {run.name}
                    </Link>
                    <p className="truncate text-xs text-muted">
                      {run.dataset_name ?? "deleted dataset"}
                      {run.with_answers ? " · with answers" : " · search only"}
                      {run.experiment_id ? " · experiment" : ""}
                    </p>
                    {run.error && (
                      <p className="mt-0.5 text-xs break-words whitespace-normal text-danger">{run.error}</p>
                    )}
                  </Td>
                  <Td>
                    <RunStatusBadge status={run.status} />
                    {run.cancel_requested && active && (
                      <p className="mt-0.5 text-xs text-muted">cancellation pending</p>
                    )}
                  </Td>
                  <Td>
                    <ProgressBar
                      done={run.progress.done}
                      total={run.progress.total}
                      active={run.status === "running"}
                      label={`${run.name}: processed questions`}
                    />
                  </Td>
                  <Td align="right">
                    <MetricCell value={summary?.hit_at_1} />
                  </Td>
                  <Td align="right">
                    <MetricCell value={summary?.hit_at_k} />
                  </Td>
                  <Td align="right" className="tabular-nums">
                    {fmtNum(summary?.mrr)}
                  </Td>
                  <Td align="right">
                    <MetricCell value={summary?.accuracy} />
                  </Td>
                  <Td align="right">
                    <MetricCell value={summary?.faithfulness} />
                  </Td>
                  <Td align="right" className="whitespace-nowrap tabular-nums">
                    {fmtMs(run.duration_ms)}
                  </Td>
                  <Td className="whitespace-nowrap text-muted">{formatDateTime(run.created_at)}</Td>
                  <Td align="right">
                    <span className="flex items-center justify-end gap-1.5">
                      {active ? (
                        <Button
                          size="sm"
                          icon="stop"
                          disabled={busyId === run.id || run.cancel_requested}
                          onClick={() => void handleCancel(run)}
                          aria-label={`Cancel run ${run.name}`}
                        >
                          Cancel
                        </Button>
                      ) : (
                        <ConfirmDeleteButton
                          label={`Delete run ${run.name}`}
                          disabled={busyId === run.id}
                          onConfirm={() => void handleDelete(run)}
                        />
                      )}
                    </span>
                  </Td>
                </Tr>
              );
            })}
          </TBody>
        </Table>
      )}

      {page && total > PAGE_SIZE && (
        <Pager offset={offset} limit={PAGE_SIZE} total={total} onChange={setOffset} />
      )}
    </>
  );
}
