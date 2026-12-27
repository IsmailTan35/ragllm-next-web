"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  EMPTY_DRAFT,
  parseRagSchema,
  RagOptionsFields,
  resolveDraft,
  type OptionsDraft,
} from "@/components/evaluation/ragOptions";
import { fmtMs, fmtNum, fmtValue, LATENCY_LABELS, useEvalOptions } from "@/components/evaluation/shared";
import { useHealth } from "@/components/shell";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  Field,
  Table,
  TBody,
  Td,
  Textarea,
  Th,
  THead,
  Tr,
} from "@/components/ui";
import {
  errorMessage,
  isAbortError,
  replayTrace,
  traceHref,
  type ChatOverrides,
  type TraceDetail,
  type TraceReplayResult,
} from "@/lib/api";
import { fetchTraceAnswer } from "@/lib/api/trace-detail";
import { cn } from "@/lib/cn";

type SideSource = {
  n: number;
  filename: string | null;
  page: number | null;
  score: number | null;
  snippet?: string | null;
  used?: boolean;
};

function asNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function asString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

/** `extra.generation.used_sources` (empty if absent). */
export function usedSources(extra: Record<string, unknown> | null | undefined): number[] {
  const generation = extra?.generation;
  if (!generation || typeof generation !== "object") return [];
  const used = (generation as Record<string, unknown>).used_sources;
  return Array.isArray(used) ? used.filter((n): n is number => typeof n === "number") : [];
}

function Side({
  title,
  action,
  answer,
  answerNote,
  model,
  total,
  sources,
}: {
  title: string;
  action?: ReactNode;
  answer: string | null;
  answerNote?: string;
  model: string | null;
  total: number | null | undefined;
  sources: SideSource[];
}) {
  return (
    <Card className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">{title}</h3>
        {action}
      </div>
      <p className="text-xs text-muted">
        model: <span className="font-mono">{model ?? "–"}</span> · total: {fmtMs(total)}
      </p>
      <div>
        <h4 className="mb-1 text-xs font-semibold tracking-wide text-muted uppercase">Answer</h4>
        {answer ? (
          <p className="text-sm break-words whitespace-pre-wrap">{answer}</p>
        ) : (
          <p className="text-sm text-muted">{answerNote ?? "No answer."}</p>
        )}
      </div>
      <div>
        <h4 className="mb-1 text-xs font-semibold tracking-wide text-muted uppercase">
          Chunks ({sources.length})
        </h4>
        {sources.length === 0 ? (
          <p className="text-sm text-muted">No chunks were retrieved.</p>
        ) : (
          <ol className="flex flex-col gap-1.5">
            {sources.map((source) => (
              <li key={source.n} className="rounded-md border border-line p-2 text-sm">
                <p className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono font-semibold">[{source.n}]</span>
                  <span className="break-all">{source.filename ?? "?"}</span>
                  {source.page != null && <span className="text-muted">p. {source.page}</span>}
                  {source.score != null && (
                    <span className="font-mono text-xs text-muted">score={fmtNum(source.score, 4)}</span>
                  )}
                  {source.used && <Badge tone="accent">cited</Badge>}
                </p>
                {source.snippet && (
                  <p className="mt-1 max-h-24 overflow-y-auto text-xs break-words whitespace-pre-wrap text-muted">
                    {source.snippet}
                  </p>
                )}
              </li>
            ))}
          </ol>
        )}
      </div>
    </Card>
  );
}

/**
 * Re-runs the trace's question with the same or modified options and
 * shows the original trace and the new result side by side. No message is added
 * to the conversation; the backend records a new trace.
 */
export default function ReplayPanel({ trace }: { trace: TraceDetail }) {
  const { online, noteFailure } = useHealth();
  const { options: evalOptions } = useEvalOptions();

  const [draft, setDraft] = useState<OptionsDraft>(EMPTY_DRAFT);
  const [generationText, setGenerationText] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<TraceReplayResult | null>(null);
  const [original, setOriginal] = useState<{ answer: string | null; note?: string } | null>(null);
  const controllerRef = useRef<AbortController | null>(null);

  // The base is the trace's recorded options; shown in hints as the "in trace" value.
  const fields = useMemo(
    () => parseRagSchema(evalOptions?.rag_options_schema, trace.options),
    [evalOptions, trace.options],
  );

  // The original answer is not stored in the trace; it is read from the linked conversation message.
  const { conversation_id: conversationId, message_id: messageId } = trace;
  useEffect(() => {
    if (!conversationId || messageId == null) return;
    const controller = new AbortController();
    fetchTraceAnswer(conversationId, messageId, controller.signal).then(
      (answer) =>
        setOriginal({ answer, note: answer ? undefined : "The message was not found in the conversation (it may have been regenerated or deleted)." }),
      (err: unknown) => {
        if (isAbortError(err)) return;
        noteFailure(err);
        setOriginal({ answer: null, note: `Could not load the original answer: ${errorMessage(err)}` });
      },
    );
    return () => controller.abort();
  }, [conversationId, messageId, online, noteFailure]);

  useEffect(() => () => controllerRef.current?.abort(), []);

  const run = async (withOverrides: boolean) => {
    if (running) return;
    const overrides: ChatOverrides = {};
    if (withOverrides) {
      const resolved = resolveDraft(fields, draft);
      setFieldErrors(resolved.errors);
      if (Object.keys(resolved.errors).length) {
        setFormError("Some options have invalid values; fix the marked fields.");
        return;
      }
      if (Object.keys(resolved.options).length) overrides.options = resolved.options;
      if (generationText.trim()) {
        try {
          const parsed: unknown = JSON.parse(generationText);
          if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("not an object");
          overrides.generation = parsed as ChatOverrides["generation"];
        } catch {
          setFormError("Generation options must be a valid JSON object.");
          return;
        }
      }
    }
    setFormError(null);
    setRunning(true);
    const controller = new AbortController();
    controllerRef.current = controller;
    try {
      setResult(await replayTrace(trace.id, overrides, controller.signal));
    } catch (err) {
      if (!isAbortError(err)) {
        noteFailure(err);
        setFormError(errorMessage(err));
      }
    } finally {
      setRunning(false);
    }
  };

  const hasOverrides =
    Object.values(draft.values).some((value) => value.trim() !== "") ||
    draft.json.trim() !== "" ||
    generationText.trim() !== "";

  const used = new Set(usedSources(trace.extra));
  const originalSources: SideSource[] = (trace.hits ?? []).map((hit, index) => ({
    n: asNumber(hit.n) ?? index + 1,
    filename: asString(hit.filename),
    page: asNumber(hit.page),
    score: asNumber(hit.score),
    used: used.has(asNumber(hit.n) ?? index + 1),
  }));

  const optionDiff = result
    ? Object.keys({ ...(trace.options ?? {}), ...result.options })
        .filter(
          (key) => JSON.stringify((trace.options ?? {})[key] ?? null) !== JSON.stringify(result.options[key] ?? null),
        )
        .sort()
    : [];
  const timingKeys = result
    ? [...new Set([...Object.keys(trace.timings ?? {}), ...Object.keys(result.timings ?? {})])]
    : [];

  return (
    <section aria-label="Replay" className="flex flex-col gap-4">
      <Card>
        <CardHeader
          title="Replay"
          description="The baseline is the options recorded in the trace (not today's settings). Fields you fill in override them. No message is added to the conversation; a new trace is recorded."
        />
        <div className="flex flex-col gap-3">
          <RagOptionsFields
            fields={fields}
            draft={draft}
            onChange={setDraft}
            errors={fieldErrors}
            defaultLabel="in trace"
          />
          <Field
            label="Generation options (JSON, optional)"
            hint='GenerationOptions fields, e.g. {"template": "concise", "max_tokens": 200}'
          >
            <Textarea
              rows={2}
              value={generationText}
              onChange={(e) => setGenerationText(e.target.value)}
              spellCheck={false}
              className="font-mono text-xs"
            />
          </Field>
          {trace.rewritten_query && trace.rewritten_query !== trace.question && (
            <p className="text-xs text-muted">
              The conversation history is not sent again: the rewritten query from the trace is asked instead
              of the original question.
            </p>
          )}
          {formError && <Alert tone="danger">{formError}</Alert>}
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" icon="activity" loading={running} onClick={() => void run(false)}>
              Run with the same options
            </Button>
            <Button icon="activity" disabled={!hasOverrides || running} onClick={() => void run(true)}>
              Run with modified options
            </Button>
            {running ? (
              <Button variant="ghost" icon="stop" onClick={() => controllerRef.current?.abort()}>
                Stop waiting
              </Button>
            ) : (
              <Button
                variant="ghost"
                disabled={!hasOverrides}
                onClick={() => {
                  setDraft(EMPTY_DRAFT);
                  setGenerationText("");
                  setFieldErrors({});
                  setFormError(null);
                }}
              >
                Clear fields
              </Button>
            )}
            {running && (
              <span className="text-sm text-muted" role="status">
                Running… generating the answer may take a while depending on model speed.
              </span>
            )}
          </div>
        </div>
      </Card>

      {result && (
        <>
          {result.error && <Alert tone="danger">The replay failed: {result.error.message}</Alert>}
          {(result.warnings?.length ?? 0) > 0 && (
            <Alert tone="warn">
              <ul className="list-disc pl-5">
                {result.warnings?.map((warning, index) => <li key={index}>{warning.message ?? warning.type}</li>)}
              </ul>
            </Alert>
          )}

          <div className="grid gap-4 lg:grid-cols-2">
            <Side
              title="Original"
              answer={original?.answer ?? null}
              answerNote={
                original?.note ??
                (conversationId && messageId != null
                  ? "Loading the original answer…"
                  : "The trace does not store the answer text and this trace is not linked to a conversation message.")
              }
              model={trace.model}
              total={trace.timings?.total_ms}
              sources={originalSources}
            />
            <Side
              title="Replay"
              action={
                result.trace_id ? (
                  <Link href={traceHref(result.trace_id)} className="text-sm text-accent hover:underline">
                    Open the new trace →
                  </Link>
                ) : undefined
              }
              answer={result.answer || null}
              answerNote={result.no_answer ? "The model did not answer." : undefined}
              model={result.model}
              total={result.timings?.total_ms}
              sources={(result.sources ?? []).map((source) => ({
                n: source.n,
                filename: source.filename,
                page: source.page,
                score: source.score,
                snippet: source.snippet,
                used: source.used ?? result.used_sources?.includes(source.n),
              }))}
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="flex min-w-0 flex-col gap-2">
              <h3 className="text-sm font-semibold">Option differences</h3>
              {optionDiff.length === 0 ? (
                <p className="text-sm text-muted">Options are identical.</p>
              ) : (
                <Table caption="Option differences between the original trace and the replay">
                  <THead>
                    <tr>
                      <Th>Option</Th>
                      <Th>Original</Th>
                      <Th>New</Th>
                    </tr>
                  </THead>
                  <TBody>
                    {optionDiff.map((key) => (
                      <Tr key={key}>
                        <Td className="font-mono text-xs">{key}</Td>
                        <Td className="font-mono text-xs break-all">{fmtValue((trace.options ?? {})[key])}</Td>
                        <Td className="font-mono text-xs break-all">{fmtValue(result.options[key])}</Td>
                      </Tr>
                    ))}
                  </TBody>
                </Table>
              )}
            </div>
            <div className="flex min-w-0 flex-col gap-2">
              <h3 className="text-sm font-semibold">Timing differences</h3>
              <Table caption="Stage timings of the original trace and the replay">
                <THead>
                  <tr>
                    <Th>Stage</Th>
                    <Th align="right">Original</Th>
                    <Th align="right">New</Th>
                    <Th align="right">Difference</Th>
                  </tr>
                </THead>
                <TBody>
                  {timingKeys.map((key) => {
                    const before = asNumber(trace.timings?.[key]);
                    const after = asNumber(result.timings?.[key]);
                    const delta = before != null && after != null ? after - before : null;
                    return (
                      <Tr key={key}>
                        <Td title={key}>{LATENCY_LABELS[key] ?? key}</Td>
                        <Td align="right" className="whitespace-nowrap tabular-nums">{fmtMs(before)}</Td>
                        <Td align="right" className="whitespace-nowrap tabular-nums">{fmtMs(after)}</Td>
                        <Td
                          align="right"
                          className={cn(
                            "whitespace-nowrap tabular-nums",
                            delta != null && delta < 0 && "text-ok",
                            delta != null && delta > 0 && "text-danger",
                          )}
                        >
                          {delta == null
                            ? "–"
                            : `${delta > 0 ? "▲ +" : delta < 0 ? "▼ −" : ""}${fmtMs(Math.abs(delta))}`}
                        </Td>
                      </Tr>
                    );
                  })}
                </TBody>
              </Table>
              <p className="text-xs text-muted">▼ faster, ▲ slower.</p>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
