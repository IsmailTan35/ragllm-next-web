"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Page, useHealth } from "@/components/shell";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  ConfirmDialog,
  EmptyState,
  Field,
  Input,
  ProgressBar,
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
  deleteModel,
  errorCode,
  errorMessage,
  isAbortError,
  listModels,
  modelErrorTitle,
  pullModel,
  resetDefaultChatModel,
  setDefaultChatModel,
  type ModelInfo,
  type ModelsResponse,
} from "@/lib/api";
import { formatBytes, formatDateTime, formatNumber } from "@/lib/format";

const MODEL_NAME = /^[A-Za-z0-9][A-Za-z0-9._/:-]{0,199}$/;

const KIND_LABELS: Record<string, string> = { chat: "Chat", embedding: "Embedding" };

type PullState = {
  name: string;
  status: string | null;
  percent: number | null;
  completed: number | null;
  total: number | null;
  phase: "running" | "done" | "error" | "stopped";
  error?: string;
};

const dash = <span className="text-muted">-</span>;

function describeError(err: unknown): string {
  const title = modelErrorTitle(errorCode(err));
  const message = errorMessage(err);
  return title && title !== message ? `${title} ${message}` : message;
}

function Summary({ data }: { data: ModelsResponse }) {
  const { defaults, generation_queue: queue } = data;
  const ratio = data.gpu_vram_bytes > 0 ? data.loaded_vram_bytes / data.gpu_vram_bytes : 0;
  return (
    <div className="grid gap-3 md:grid-cols-3">
      <Card>
        <p className="text-xs text-muted">Default chat model</p>
        <p className="mt-1 font-mono text-sm font-semibold break-all">{defaults.chat_model}</p>
        <p className="mt-1 text-xs text-muted">
          {defaults.chat_model_source === "settings"
            ? `From the runtime setting. Environment variable: ${defaults.env_chat_model}`
            : "From the LLM_MODEL environment variable."}
        </p>
      </Card>
      <Card>
        <p className="text-xs text-muted">Embedding model</p>
        <p className="mt-1 font-mono text-sm font-semibold break-all">
          {defaults.embedding_model}{" "}
          <span className="font-sans text-xs font-normal text-muted">
            ({defaults.embedding_dim} dimensions)
          </span>
        </p>
        {defaults.embedding_locked && (
          <details className="mt-1 text-xs text-muted">
            <summary className="rounded-sm select-none hover:text-fg">
              Locked: cannot be changed here
            </summary>
            <p className="mt-1">{defaults.embedding_locked_reason}</p>
          </details>
        )}
      </Card>
      <Card>
        <p className="text-xs text-muted">GPU memory (loaded models)</p>
        <p className="mt-1 text-sm font-semibold">
          {formatBytes(data.loaded_vram_bytes)}{" "}
          <span className="font-normal text-muted">/ {formatBytes(data.gpu_vram_bytes)}</span>
        </p>
        <ProgressBar
          className="mt-2"
          label="GPU memory in use"
          value={ratio}
          tone={ratio > 0.9 ? "danger" : ratio > 0.7 ? "warn" : "accent"}
        />
        <p className="mt-2 text-xs text-muted">
          Generation queue: {queue.active}/{queue.limit} running, {queue.waiting} waiting
        </p>
      </Card>
    </div>
  );
}

/** Model management: list, default chat model, pull (progress stream) and delete. */
export default function ModelsView() {
  const { online, noteFailure, recheck } = useHealth();
  const toast = useToast();

  const [data, setData] = useState<ModelsResponse | null>(null);
  const [loadError, setLoadError] = useState<{ message: string; code?: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<ModelInfo | null>(null);
  const [tooLarge, setTooLarge] = useState<{ model: ModelInfo; message: string } | null>(null);
  const [pullName, setPullName] = useState("");
  const [pullNameError, setPullNameError] = useState<string | null>(null);
  const [pull, setPull] = useState<PullState | null>(null);
  const pullAbortRef = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await listModels());
      setLoadError(null);
    } catch (err) {
      noteFailure(err);
      setLoadError({ message: errorMessage(err), code: errorCode(err) });
    } finally {
      setLoading(false);
    }
  }, [noteFailure]);

  // Initial load, and refresh when the backend becomes reachable again.
  useEffect(() => {
    void load();
  }, [online, load]);

  useEffect(() => () => pullAbortRef.current?.abort(), []);

  const makeDefault = async (model: ModelInfo, force = false) => {
    setBusy(`default:${model.name}`);
    try {
      await setDefaultChatModel(model.name, force);
      setTooLarge(null);
      toast({ title: `Default chat model: ${model.name}`, tone: "ok" });
      recheck();
      await load();
    } catch (err) {
      noteFailure(err);
      if (errorCode(err) === "model_too_large" && !force) {
        setTooLarge({ model, message: errorMessage(err) });
      } else {
        setTooLarge(null);
        toast({ title: "Could not set the default model", description: describeError(err), tone: "danger" });
      }
    } finally {
      setBusy(null);
    }
  };

  const resetDefault = async () => {
    setBusy("reset-default");
    try {
      const defaults = await resetDefaultChatModel();
      toast({ title: `Default chat model: ${defaults.chat_model}`, tone: "ok" });
      recheck();
      await load();
    } catch (err) {
      noteFailure(err);
      toast({ title: "Could not reset the default model", description: describeError(err), tone: "danger" });
    } finally {
      setBusy(null);
    }
  };

  const confirmDelete = async () => {
    if (!toDelete) return;
    const name = toDelete.name;
    setBusy(`delete:${name}`);
    try {
      const result = await deleteModel(name);
      toast({
        title: `${result.deleted} deleted`,
        description:
          result.freed_bytes != null ? `${formatBytes(result.freed_bytes)} freed.` : undefined,
        tone: "ok",
      });
      await load();
    } catch (err) {
      noteFailure(err);
      toast({ title: `Could not delete ${name}`, description: describeError(err), tone: "danger" });
    } finally {
      setBusy(null);
      setToDelete(null);
    }
  };

  const startPull = async () => {
    const name = pullName.trim();
    if (!MODEL_NAME.test(name)) {
      setPullNameError("Enter a valid model name, e.g. gemma3:4b or qwen2.5:7b.");
      return;
    }
    setPullNameError(null);
    const controller = new AbortController();
    pullAbortRef.current?.abort();
    pullAbortRef.current = controller;
    setPull({ name, status: "Starting…", percent: null, completed: null, total: null, phase: "running" });

    let finished = false;
    try {
      await pullModel(
        name,
        (event) => {
          if (controller.signal.aborted) return;
          if (event.type === "progress") {
            setPull((prev) =>
              prev && prev.phase === "running"
                ? {
                    ...prev,
                    status: event.status,
                    percent: event.percent,
                    completed: event.completed,
                    total: event.total,
                  }
                : prev,
            );
          } else if (event.type === "done") {
            finished = true;
            setPull((prev) => (prev ? { ...prev, phase: "done", percent: 100, status: "Completed" } : prev));
            toast({ title: `${event.model} downloaded`, tone: "ok" });
          } else {
            finished = true;
            const title = modelErrorTitle(event.code);
            setPull((prev) =>
              prev
                ? {
                    ...prev,
                    phase: "error",
                    error: title && title !== event.message ? `${title} ${event.message}` : event.message,
                  }
                : prev,
            );
          }
        },
        controller.signal,
      );
      if (!finished && !controller.signal.aborted) {
        setPull((prev) =>
          prev ? { ...prev, phase: "error", error: "The stream closed without reporting a result." } : prev,
        );
      }
    } catch (err) {
      if (isAbortError(err) || controller.signal.aborted) {
        setPull((prev) => (prev && prev.phase === "running" ? { ...prev, phase: "stopped" } : prev));
      } else {
        noteFailure(err);
        setPull((prev) => (prev ? { ...prev, phase: "error", error: describeError(err) } : prev));
      }
    } finally {
      if (pullAbortRef.current === controller) pullAbortRef.current = null;
      recheck();
      void load();
    }
  };

  const pulling = pull?.phase === "running";
  const models = data?.models ?? [];

  return (
    <Page
      title="Models"
      description="Models downloaded in Ollama, the default chat model, and downloading and deleting models."
      actions={
        <>
          {data?.defaults.chat_model_source === "settings" && (
            <Button
              variant="ghost"
              icon="undo"
              loading={busy === "reset-default"}
              disabled={busy !== null}
              onClick={() => void resetDefault()}
              title={`Returns to the LLM_MODEL value (${data.defaults.env_chat_model})`}
            >
              Reset to environment variable
            </Button>
          )}
          <Button variant="secondary" icon="refresh" onClick={() => void load()}>
            Refresh
          </Button>
        </>
      }
    >
      {loadError && (
        <Alert tone={loadError.code === "ollama_unreachable" ? "warn" : "danger"}>
          {loadError.code === "ollama_unreachable"
            ? `Cannot reach Ollama; the model list could not be loaded. ${loadError.message}`
            : `Could not load the model list: ${loadError.message}`}
        </Alert>
      )}

      {data && <Summary data={data} />}

      <Card>
        <CardHeader
          title="Download model"
          description="Enter the model name from the Ollama library, with its tag. If the download is interrupted, starting it again with the same name resumes where it left off."
        />
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (!pulling) void startPull();
          }}
          className="flex flex-wrap items-start gap-2"
        >
          <Field label="Model name" error={pullNameError} className="min-w-56 flex-1">
            <Input
              value={pullName}
              onChange={(e) => {
                setPullName(e.target.value);
                setPullNameError(null);
              }}
              placeholder="gemma3:4b"
              autoComplete="off"
              spellCheck={false}
              disabled={pulling}
              aria-invalid={pullNameError ? true : undefined}
              className="font-mono"
            />
          </Field>
          <div className="pt-6">
            {pulling ? (
              <Button variant="danger" icon="stop" onClick={() => pullAbortRef.current?.abort()}>
                Stop
              </Button>
            ) : (
              <Button type="submit" variant="primary" icon="download" disabled={!pullName.trim()}>
                Download
              </Button>
            )}
          </div>
        </form>

        {pull && (
          <div className="mt-3 rounded-md border border-line bg-panel p-3 text-sm" aria-live="polite">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="font-mono font-medium break-all">{pull.name}</span>
              <span className="text-xs text-muted tabular-nums">
                {pull.percent != null && `${pull.percent.toLocaleString("en-US")}%`}
                {pull.completed != null && pull.total != null && (
                  <>
                    {" · "}
                    {formatBytes(pull.completed)} / {formatBytes(pull.total)}
                  </>
                )}
              </span>
            </div>
            <ProgressBar
              className="my-2"
              label={`${pull.name} download progress`}
              value={pull.phase === "done" ? 1 : pull.percent == null ? null : pull.percent / 100}
              tone={pull.phase === "error" ? "danger" : pull.phase === "done" ? "ok" : pull.phase === "stopped" ? "muted" : "accent"}
            />
            {pull.phase === "running" && <p className="text-xs text-muted">{pull.status ?? "In progress…"}</p>}
            {pull.phase === "done" && <p className="text-xs text-ok">Download complete.</p>}
            {pull.phase === "stopped" && (
              <p className="text-xs text-muted">
                Download stopped. If you start it again with the same name, it resumes where it left off.
              </p>
            )}
            {pull.phase === "error" && (
              <p role="alert" className="text-xs text-danger">
                Download failed: {pull.error}
              </p>
            )}
          </div>
        )}
      </Card>

      {loading && !data ? (
        <p className="flex items-center gap-2 text-sm text-muted">
          <Spinner size={14} label="Loading models" />
          Loading models…
        </p>
      ) : !data ? (
        <EmptyState
          icon="cpu"
          title="The model list cannot be shown"
          description="The list refreshes on its own once the backend and Ollama are reachable."
          action={
            <Button variant="secondary" icon="refresh" onClick={() => void load()}>
              Try again
            </Button>
          }
        />
      ) : models.length === 0 ? (
        <EmptyState
          icon="cpu"
          title="No downloaded models"
          description="Download a chat model with the form above."
        />
      ) : (
        <Table caption="Downloaded models">
          <THead>
            <tr>
              <Th>Model</Th>
              <Th>Type</Th>
              <Th align="right">Size</Th>
              <Th>Parameters</Th>
              <Th align="right">Context</Th>
              <Th>Memory</Th>
              <Th align="right">VRAM</Th>
              <Th>GPU</Th>
              <Th align="right">
                <span className="sr-only">Actions</span>
              </Th>
            </tr>
          </THead>
          <TBody>
            {models.map((model) => {
              const lockedReason = model.is_embedding_model
                ? data.defaults.embedding_locked_reason
                : model.is_default_chat
                  ? "The default chat model cannot be deleted. Make another model the default first."
                  : model.name === data.defaults.env_chat_model
                    ? "The model in the LLM_MODEL environment variable is protected; it cannot be deleted."
                    : null;
              return (
                <Tr key={model.name}>
                  <Td>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono font-medium break-all">{model.name}</span>
                      {model.is_default_chat && <Badge tone="ok">Default</Badge>}
                      {model.is_embedding_model && <Badge tone="accent">Embedding model</Badge>}
                    </div>
                    {model.modified_at && (
                      <p className="mt-0.5 text-xs text-muted">
                        {[model.family, formatDateTime(model.modified_at)].filter(Boolean).join(" · ")}
                      </p>
                    )}
                  </Td>
                  <Td>
                    <Badge>{KIND_LABELS[model.kind] ?? model.kind}</Badge>
                    {!model.selectable && model.kind === "chat" && (
                      <p className="mt-0.5 text-xs text-muted">Not selectable</p>
                    )}
                  </Td>
                  <Td align="right" className="whitespace-nowrap tabular-nums">
                    {model.size_bytes != null ? formatBytes(model.size_bytes) : dash}
                  </Td>
                  <Td className="whitespace-nowrap">
                    {[model.parameter_size, model.quantization].filter(Boolean).join(" · ") || dash}
                  </Td>
                  <Td align="right" className="whitespace-nowrap tabular-nums">
                    {model.context_length != null ? formatNumber(model.context_length) : dash}
                  </Td>
                  <Td>
                    {model.loaded ? (
                      <Badge tone="ok" title={model.expires_at ? `Unloads at: ${formatDateTime(model.expires_at)}` : undefined}>
                        Loaded
                      </Badge>
                    ) : (
                      <span className="text-xs text-muted">Not loaded</span>
                    )}
                    {model.loaded && model.loaded_context_length != null && (
                      <p className="mt-0.5 text-xs text-muted tabular-nums">
                        context {formatNumber(model.loaded_context_length)}
                      </p>
                    )}
                  </Td>
                  <Td align="right" className="whitespace-nowrap tabular-nums">
                    {model.vram_bytes != null ? (
                      <span title={model.vram_estimated ? "Estimated from the file size (×1.2)" : "Value reported by Ollama"}>
                        {model.vram_estimated ? "≈ " : ""}
                        {formatBytes(model.vram_bytes)}
                      </span>
                    ) : (
                      dash
                    )}
                  </Td>
                  <Td>
                    {model.fits_gpu ? (
                      <Badge tone="ok">Fits</Badge>
                    ) : (
                      <Badge tone="warn" title="Estimated VRAM exceeds the GPU; it may spill over to the CPU and slow down">
                        May not fit
                      </Badge>
                    )}
                  </Td>
                  <Td align="right">
                    <div className="flex items-center justify-end gap-1.5">
                      {model.selectable && !model.is_default_chat && (
                        <Button
                          size="sm"
                          variant="secondary"
                          loading={busy === `default:${model.name}`}
                          disabled={busy !== null}
                          onClick={() => void makeDefault(model)}
                          aria-label={`Make ${model.name} the default chat model`}
                        >
                          Make default
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="danger"
                        icon="trash"
                        disabled={busy !== null || lockedReason !== null}
                        title={lockedReason ?? undefined}
                        onClick={() => setToDelete(model)}
                        aria-label={`Delete model ${model.name}`}
                      >
                        Delete
                      </Button>
                    </div>
                  </Td>
                </Tr>
              );
            })}
          </TBody>
        </Table>
      )}

      <ConfirmDialog
        open={toDelete !== null}
        title="Delete model"
        confirmLabel="Delete model"
        busy={toDelete !== null && busy === `delete:${toDelete.name}`}
        onConfirm={() => void confirmDelete()}
        onClose={() => setToDelete(null)}
      >
        <p>
          <span className="font-mono font-medium">{toDelete?.name}</span> will be deleted from Ollama
          {toDelete?.size_bytes != null && ` (frees ${formatBytes(toDelete.size_bytes)})`}. To use it
          again you will need to download it again.
        </p>
      </ConfirmDialog>

      <ConfirmDialog
        open={tooLarge !== null}
        title="The model may not fit on the GPU"
        confirmLabel="Make default anyway"
        tone="primary"
        busy={tooLarge !== null && busy === `default:${tooLarge.model.name}`}
        onConfirm={() => tooLarge && void makeDefault(tooLarge.model, true)}
        onClose={() => setTooLarge(null)}
      >
        <p>{tooLarge?.message}</p>
      </ConfirmDialog>
    </Page>
  );
}
