"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useHealth } from "@/components/shell";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  ConfirmDeleteButton,
  EmptyState,
  Field,
  Input,
  Spinner,
  Table,
  TBody,
  Td,
  Textarea,
  Th,
  THead,
  Tr,
  useToast,
} from "@/components/ui";
import {
  ApiError,
  deleteEvalDataset,
  errorMessage,
  getEvalDataset,
  importEvalDataset,
  isAbortError,
  listEvalDatasets,
  type EvalDataset,
  type EvalDatasetDetail,
  type EvalOptions,
} from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { Checkbox, ExportButtons, labelOf } from "./shared";

type ImportError = { message: string; status: number; line: number | null; lineText: string | null };

/** Extracts the row number and that row's text from the `line N:` prefix in the backend 422 message. */
function describeImportError(err: unknown, jsonl: string): ImportError {
  const message = errorMessage(err);
  const match = /(?:line|satır)\s+(\d+)/i.exec(message);
  const line = match ? Number(match[1]) : null;
  const lineText = line ? (jsonl.split(/\r?\n/)[line - 1] ?? null) : null;
  return { message, status: err instanceof ApiError ? err.status : 0, line, lineText };
}

function TypeCounts({
  counts,
  options,
}: {
  counts: Record<string, number>;
  options: EvalOptions | null;
}) {
  const entries = Object.entries(counts);
  if (!entries.length) return <span className="text-muted">–</span>;
  return (
    <span className="flex flex-wrap gap-1">
      {entries.map(([type, count]) => (
        <Badge key={type} title={type}>
          {labelOf(options?.question_types, type)}: {count}
        </Badge>
      ))}
    </span>
  );
}

export default function DatasetsTab({
  options,
  selectedId,
  onSelect,
  onRun,
}: {
  options: EvalOptions | null;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onRun: (id: string) => void;
}) {
  const { online, noteFailure } = useHealth();
  const toast = useToast();

  const [datasets, setDatasets] = useState<EvalDataset[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [detail, setDetail] = useState<EvalDatasetDetail | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  // To request the questions again when the same dataset is re-imported (replace).
  const [detailEpoch, setDetailEpoch] = useState(0);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [jsonl, setJsonl] = useState("");
  const [replace, setReplace] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<ImportError | null>(null);

  const load = useCallback(
    (signal?: AbortSignal) =>
      listEvalDatasets(signal).then(
        (items) => {
          setDatasets(items);
          setLoadError(null);
        },
        (err: unknown) => {
          if (isAbortError(err)) return;
          noteFailure(err);
          setLoadError(errorMessage(err));
        },
      ),
    [noteFailure],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [online, load]);

  // Questions of the selected dataset.
  useEffect(() => {
    if (!selectedId) return;
    const controller = new AbortController();
    getEvalDataset(selectedId, controller.signal).then(
      (value) => {
        setDetail(value);
        setDetailError(null);
      },
      (err: unknown) => {
        if (isAbortError(err)) return;
        noteFailure(err);
        setDetailError(errorMessage(err));
      },
    );
    return () => controller.abort();
  }, [selectedId, detailEpoch, online, noteFailure]);

  const shownDetail = detail && detail.id === selectedId ? detail : null;

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      setJsonl(await file.text());
      setImportError(null);
      if (!name.trim()) setName(file.name.replace(/\.(jsonl|ndjson|json|txt)$/i, ""));
    } catch {
      toast({ tone: "danger", title: "Could not read file", description: file.name });
    }
  };

  const handleImport = async (e: FormEvent) => {
    e.preventDefault();
    if (importing) return;
    setImporting(true);
    setImportError(null);
    try {
      const created = await importEvalDataset({
        name: name.trim(),
        description: description.trim() || null,
        jsonl,
        replace,
      });
      toast({
        tone: "ok",
        title: "Dataset imported",
        description: `${created.name}: ${created.question_count} questions`,
      });
      setName("");
      setDescription("");
      setJsonl("");
      setReplace(false);
      // If the same dataset was re-imported (replace), keep the open question table from going stale.
      setDetail(null);
      setDetailEpoch((n) => n + 1);
      onSelect(created.id);
      void load();
    } catch (err) {
      noteFailure(err);
      setImportError(describeImportError(err, jsonl));
    } finally {
      setImporting(false);
    }
  };

  const handleDelete = async (dataset: EvalDataset) => {
    try {
      await deleteEvalDataset(dataset.id);
      toast({ tone: "ok", title: "Dataset deleted", description: dataset.name });
      if (selectedId === dataset.id) onSelect(null);
      setDatasets((prev) => prev?.filter((d) => d.id !== dataset.id) ?? prev);
    } catch (err) {
      noteFailure(err);
      toast({ tone: "danger", title: "Could not delete dataset", description: errorMessage(err) });
    }
  };

  const lineCount = jsonl.split(/\r?\n/).filter((line) => line.trim()).length;

  return (
    <>
      <Card>
        <CardHeader
          title="Import JSONL"
          description="One JSON object per line: question, expected_file(s), expected_answer, type, key_facts, evidence… Up to 2000 questions."
        />
        <form onSubmit={handleImport} className="flex flex-col gap-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Name" hint="Must be unique.">
              <Input
                required
                maxLength={200}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. mavikuyu-60"
              />
            </Field>
            <Field label="Description">
              <Input
                maxLength={2000}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="optional"
              />
            </Field>
          </div>
          <Field label="JSONL file" hint="The file is read in the browser; its content can be edited below.">
            <input
              type="file"
              accept=".jsonl,.ndjson,.json,.txt,application/x-ndjson,application/json,text/plain"
              onChange={(e) => {
                void handleFile(e.target.files?.[0]);
                e.target.value = "";
              }}
              className="text-sm file:mr-3 file:h-8 file:rounded-md file:border file:border-line file:bg-bg file:px-2.5 file:text-sm file:font-medium file:text-fg hover:file:bg-raised"
            />
          </Field>
          <Field
            label="JSONL content"
            hint={jsonl.trim() ? `${lineCount} non-empty lines` : "Choose a file or paste the lines here."}
          >
            <Textarea
              required
              rows={6}
              value={jsonl}
              onChange={(e) => setJsonl(e.target.value)}
              spellCheck={false}
              className="font-mono text-xs"
              placeholder={'{"question": "How many days is the return period?", "expected_file": "return-policy.md"}'}
              aria-invalid={importError?.line ? true : undefined}
            />
          </Field>
          <Checkbox
            checked={replace}
            onChange={setReplace}
            hint="Earlier runs and their results are kept."
          >
            Replace the questions if a dataset with this name exists
          </Checkbox>

          {importError && (
            <Alert tone="danger" onDismiss={() => setImportError(null)}>
              <p className="font-medium">
                {importError.status === 409
                  ? "A dataset with this name already exists"
                  : importError.line
                    ? `Import failed: line ${importError.line} is invalid`
                    : "Import failed"}
              </p>
              <p className="mt-0.5">{importError.message}</p>
              {importError.status === 409 && !replace && (
                <p className="mt-0.5">
                  To replace its questions, tick the box above and submit again.
                </p>
              )}
              {importError.lineText != null && (
                <pre className="mt-1.5 overflow-x-auto rounded-sm bg-bg/60 p-2 font-mono text-xs whitespace-pre-wrap text-fg">
                  <span className="text-muted select-none">{importError.line} │ </span>
                  {importError.lineText || "(empty line)"}
                </pre>
              )}
            </Alert>
          )}

          <div>
            <Button type="submit" variant="primary" icon="upload" loading={importing}>
              Import
            </Button>
          </div>
        </form>
      </Card>

      {loadError && <Alert tone="danger">Could not load datasets: {loadError}</Alert>}

      {datasets == null ? (
        !loadError && (
          <p className="flex items-center justify-center gap-2 py-8 text-sm text-muted">
            <Spinner size={14} label="Loading datasets" />
            Loading datasets…
          </p>
        )
      ) : datasets.length === 0 ? (
        <EmptyState
          icon="layers"
          title="No datasets yet"
          description="Import a JSONL file using the form above."
        />
      ) : (
        <Table caption="Datasets">
          <THead>
            <tr>
              <Th>Name</Th>
              <Th align="right">Questions</Th>
              <Th>Type breakdown</Th>
              <Th align="right">Runs</Th>
              <Th>Updated</Th>
              <Th>
                <span className="sr-only">Actions</span>
              </Th>
            </tr>
          </THead>
          <TBody>
            {datasets.map((dataset) => (
              <Tr key={dataset.id} selected={dataset.id === selectedId}>
                <Td className="max-w-xs">
                  <button
                    type="button"
                    aria-expanded={dataset.id === selectedId}
                    onClick={() => onSelect(dataset.id === selectedId ? null : dataset.id)}
                    title={`${dataset.name}: show questions`}
                    className="block max-w-full truncate rounded-sm text-left font-medium hover:underline"
                  >
                    {dataset.name}
                  </button>
                  {dataset.description && (
                    <p className="mt-0.5 text-xs break-words text-muted">{dataset.description}</p>
                  )}
                </Td>
                <Td align="right" className="tabular-nums">
                  {dataset.question_count}
                </Td>
                <Td className="max-w-md">
                  <TypeCounts counts={dataset.type_counts ?? {}} options={options} />
                </Td>
                <Td align="right" className="tabular-nums">
                  {dataset.run_count}
                </Td>
                <Td className="whitespace-nowrap text-muted">{formatDateTime(dataset.updated_at)}</Td>
                <Td align="right">
                  <span className="flex items-center justify-end gap-1.5">
                    <Button size="sm" onClick={() => onRun(dataset.id)}>
                      Run
                    </Button>
                    <ExportButtons target={{ kind: "dataset", id: dataset.id }} formats={["json"]} />
                    <ConfirmDeleteButton
                      label={`Delete dataset ${dataset.name}`}
                      onConfirm={() => void handleDelete(dataset)}
                    />
                  </span>
                </Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      )}

      {selectedId && (
        <section aria-label="Dataset questions" className="flex flex-col gap-3">
          <h2 className="text-sm font-semibold">
            Questions{shownDetail ? `: ${shownDetail.name} (${shownDetail.questions.length})` : ""}
          </h2>
          {detailError && !shownDetail ? (
            <Alert tone="danger">Could not load questions: {detailError}</Alert>
          ) : !shownDetail ? (
            <p className="flex items-center gap-2 text-sm text-muted">
              <Spinner size={14} label="Loading questions" />
              Loading questions…
            </p>
          ) : (
            <Table caption={`Questions of dataset ${shownDetail.name}`} className="max-h-[32rem] overflow-y-auto">
              <THead>
                <tr>
                  <Th align="right">#</Th>
                  <Th>Question</Th>
                  <Th>Type</Th>
                  <Th>Expected documents</Th>
                  <Th>Reference answer</Th>
                  <Th>Key facts</Th>
                </tr>
              </THead>
              <TBody>
                {shownDetail.questions.map((q) => (
                  <Tr key={q.id}>
                    <Td align="right" className="align-top text-muted tabular-nums">
                      {q.position}
                    </Td>
                    <Td className="min-w-64 align-top">
                      {q.question}
                      <span className="mt-0.5 flex flex-wrap gap-1 text-xs text-muted">
                        <span>{[q.external_id, q.language].filter(Boolean).join(" · ")}</span>
                        {q.answerable === false && <Badge tone="warn">unanswerable</Badge>}
                      </span>
                    </Td>
                    <Td className="align-top whitespace-nowrap">
                      {labelOf(options?.question_types, q.question_type)}
                    </Td>
                    <Td className="align-top text-xs break-all">
                      {q.expected_files?.length ? q.expected_files.join(", ") : <span className="text-muted">–</span>}
                      {q.expected_page != null && <span className="text-muted"> (p. {q.expected_page})</span>}
                    </Td>
                    <Td className="max-w-xs align-top text-xs">
                      {q.expected_answer ?? <span className="text-muted">–</span>}
                    </Td>
                    <Td className="align-top text-xs">
                      {q.key_facts?.length ? (
                        q.key_facts.map((alts) => alts.join(" | ")).join("; ")
                      ) : (
                        <span className="text-muted">–</span>
                      )}
                    </Td>
                  </Tr>
                ))}
              </TBody>
            </Table>
          )}
        </section>
      )}
    </>
  );
}
