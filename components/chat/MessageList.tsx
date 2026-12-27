"use client";

import Link from "next/link";
import { memo, useEffect, useId, useRef, useState, type ButtonHTMLAttributes } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  Badge,
  Button,
  ButtonLink,
  EmptyState,
  Icon,
  Spinner,
  Textarea,
  type IconName,
} from "@/components/ui";
import { cn } from "@/lib/cn";
import {
  feedbackReasonLabel,
  traceHref,
  type AnswerWarning,
  type FeedbackReasonOption,
  type Source,
} from "@/lib/api";
import type { ChatMessage, MessageActions } from "./types";

export type { ChatMessage } from "./types";

const remarkPlugins = [remarkGfm];

const MAX_MESSAGE_LENGTH = 4000;
const MAX_COMMENT_LENGTH = 2000;

const WARNING_LABELS: Record<string, string> = {
  invalid_citation: "Invalid citation",
  unsupported_number: "Unsupported number",
  unsupported_code: "Unsupported code",
};

const INTERRUPTED_LABELS: Record<string, string> = {
  timeout: "Interrupted: timeout",
  error: "Interrupted: error",
  client_disconnected: "Interrupted: connection closed",
};

/** Small inline action button (the row below the answer). */
function ActionButton({
  icon,
  label,
  pressed,
  tone,
  className,
  ...rest
}: {
  icon: IconName;
  label: string;
  /** If given, it is announced as a toggle button. */
  pressed?: boolean;
  tone?: "ok" | "danger";
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "aria-label">) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      className={cn(
        "inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted transition-colors",
        "hover:bg-raised hover:text-fg disabled:cursor-not-allowed disabled:opacity-50",
        pressed && (tone === "danger" ? "bg-danger/12 text-danger" : "bg-ok/12 text-ok"),
        className,
      )}
      {...rest}
    >
      <Icon name={icon} size={15} />
    </button>
  );
}

function SourceItem({ source, dimmed }: { source: Source; dimmed?: boolean }) {
  return (
    <li className={cn("flex gap-2.5", dimmed && "opacity-70")}>
      <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-sm bg-raised text-xs font-semibold">
        {source.n}
      </span>
      <div className="min-w-0">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <span className="font-medium break-all">{source.filename}</span>
          {source.page != null && <span className="text-xs text-muted">page {source.page}</span>}
        </div>
        <p className="mt-0.5 text-xs leading-relaxed break-words whitespace-pre-wrap text-muted">
          {source.snippet}
        </p>
      </div>
    </li>
  );
}

/**
 * Source list. If the answer was verified (`used` is known), cited and
 * uncited sources are shown in separate groups.
 */
function Sources({ sources }: { sources: Source[] }) {
  const verified = sources.some((s) => typeof s.used === "boolean");
  const used = sources.filter((s) => s.used);
  const unused = sources.filter((s) => !s.used);

  return (
    <details className="mt-3 rounded-md border border-line bg-panel text-sm">
      <summary className="rounded-md px-3 py-2 font-medium text-muted select-none hover:text-fg">
        Sources ({sources.length})
        {verified && (
          <span className="ml-1.5 font-normal">
            · {used.length} used{unused.length > 0 && `, ${unused.length} not used`}
          </span>
        )}
      </summary>
      {verified ? (
        <div className="space-y-3 border-t border-line px-3 py-2.5">
          {used.length > 0 && (
            <section aria-label="Sources used in the answer">
              <h4 className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-ok">
                <Icon name="check" size={13} />
                Used in the answer
              </h4>
              <ol className="space-y-2">
                {used.map((s) => (
                  <SourceItem key={s.n} source={s} />
                ))}
              </ol>
            </section>
          )}
          {unused.length > 0 && (
            <section aria-label="Sources not used in the answer">
              <h4 className="mb-1.5 text-xs font-medium text-muted">
                Given to the model but not cited
              </h4>
              <ol className="space-y-2">
                {unused.map((s) => (
                  <SourceItem key={s.n} source={s} dimmed />
                ))}
              </ol>
            </section>
          )}
        </div>
      ) : (
        <ol className="space-y-2 border-t border-line px-3 py-2.5">
          {sources.map((s) => (
            <SourceItem key={s.n} source={s} />
          ))}
        </ol>
      )}
    </details>
  );
}

function Warnings({ warnings }: { warnings: AnswerWarning[] }) {
  return (
    <div
      role="status"
      className="mt-3 rounded-md border border-warn-line bg-warn-bg px-3 py-2 text-sm text-warn-fg"
    >
      <p className="flex items-center gap-1.5 font-medium">
        <Icon name="alert" size={15} className="shrink-0" />
        Answer check found {warnings.length} {warnings.length === 1 ? "warning" : "warnings"}
      </p>
      <ul className="mt-1 space-y-0.5 pl-5">
        {warnings.map((warning, index) => (
          <li key={`${warning.type}-${warning.value}-${index}`} className="list-disc break-words">
            <span className="font-medium">{WARNING_LABELS[warning.type] ?? warning.type}:</span>{" "}
            {warning.message || String(warning.value)}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Like / dislike buttons and the reason + note form for a dislike. */
function Feedback({
  message,
  reasons,
  actions,
}: {
  message: ChatMessage;
  reasons: FeedbackReasonOption[];
  actions: MessageActions;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<string>("");
  const [comment, setComment] = useState("");
  const [saving, setSaving] = useState(false);
  const formId = useId();
  const rating = message.feedback?.rating ?? null;
  const messageId = message.id;
  if (messageId == null) return null;

  const send = async (input: Parameters<MessageActions["feedback"]>[2]) => {
    setSaving(true);
    const ok = await actions.feedback(message.key, messageId, input);
    setSaving(false);
    if (ok) setOpen(false);
  };

  const openForm = () => {
    setReason(rating === "down" ? (message.feedback?.reason ?? "") : "");
    setComment(rating === "down" ? (message.feedback?.comment ?? "") : "");
    setOpen(true);
  };

  return (
    <>
      <ActionButton
        icon="thumbUp"
        label={rating === "up" ? "Remove like" : "Like answer"}
        pressed={rating === "up"}
        tone="ok"
        disabled={saving}
        onClick={() => void send(rating === "up" ? null : { rating: "up" })}
      />
      <ActionButton
        icon="thumbDown"
        label={rating === "down" ? "Edit dislike reason" : "Dislike answer"}
        pressed={rating === "down"}
        tone="danger"
        disabled={saving}
        aria-expanded={open}
        aria-controls={open ? formId : undefined}
        onClick={() => (open ? setOpen(false) : openForm())}
      />
      {open && (
        <form
          id={formId}
          onSubmit={(e) => {
            e.preventDefault();
            void send({ rating: "down", reason: reason || null, comment: comment.trim() || null });
          }}
          className="order-last mt-1 w-full basis-full space-y-2.5 rounded-md border border-line bg-panel p-3 text-sm"
        >
          <fieldset>
            <legend className="mb-1.5 font-medium">What was wrong with this answer?</legend>
            <div className="flex flex-wrap gap-1.5">
              {reasons.map((option) => (
                <label
                  key={option.value}
                  className={cn(
                    "inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
                    "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent",
                    reason === option.value
                      ? "border-danger bg-danger/10 text-danger"
                      : "border-line text-muted hover:text-fg",
                  )}
                >
                  <input
                    type="radio"
                    name={`${formId}-reason`}
                    value={option.value}
                    checked={reason === option.value}
                    onChange={() => setReason(option.value)}
                    onClick={() => {
                      // Clicking the selected reason again clears the selection (the reason is optional).
                      if (reason === option.value) setReason("");
                    }}
                    className="sr-only"
                  />
                  {option.label}
                </label>
              ))}
            </div>
          </fieldset>
          <label className="flex flex-col gap-1">
            <span className="text-xs text-muted">Note (optional)</span>
            <Textarea
              rows={2}
              value={comment}
              maxLength={MAX_COMMENT_LENGTH}
              onChange={(e) => setComment(e.target.value)}
              placeholder="What should the correct answer have been?"
            />
          </label>
          <div className="flex flex-wrap items-center justify-end gap-2">
            {rating === "down" && (
              <Button size="sm" variant="ghost" disabled={saving} onClick={() => void send(null)}>
                Remove feedback
              </Button>
            )}
            <Button size="sm" variant="ghost" disabled={saving} onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" type="submit" variant="primary" loading={saving}>
              Send
            </Button>
          </div>
        </form>
      )}
    </>
  );
}

function UserMessage({
  message,
  busy,
  canEdit,
  actions,
}: {
  message: ChatMessage;
  busy: boolean;
  canEdit: boolean;
  actions: MessageActions;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const editing = draft !== null;
  const trimmed = draft?.trim() ?? "";

  const submit = () => {
    if (!trimmed || busy) return;
    if (trimmed === message.content) {
      setDraft(null);
      return;
    }
    if (actions.edit(message.key, trimmed)) setDraft(null);
  };

  if (editing) {
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="ml-auto w-full max-w-[85%] space-y-2"
      >
        <Textarea
          autoFocus
          rows={Math.min(8, Math.max(2, (draft ?? "").split("\n").length))}
          value={draft ?? ""}
          maxLength={MAX_MESSAGE_LENGTH}
          aria-label="Edit message"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.preventDefault();
              setDraft(null);
            } else if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              submit();
            }
          }}
        />
        <div className="flex flex-wrap items-center justify-end gap-2">
          <span className="mr-auto text-xs text-muted">
            All messages after this one are deleted and an answer is generated for the new text.
          </span>
          <Button size="sm" variant="ghost" onClick={() => setDraft(null)}>
            Cancel
          </Button>
          <Button size="sm" type="submit" variant="primary" disabled={!trimmed || busy}>
            Save and ask again
          </Button>
        </div>
      </form>
    );
  }

  return (
    <div className="group flex flex-col items-end gap-1">
      <div className="max-w-[85%] rounded-2xl rounded-br-md bg-bubble px-4 py-2.5 break-words whitespace-pre-wrap">
        {message.content}
      </div>
      <div className="flex items-center gap-0.5">
        {message.edited && (
          <span
            className="mr-1 text-xs text-muted"
            title={message.originalContent ? `Original text: ${message.originalContent}` : undefined}
          >
            edited
          </span>
        )}
        <div className="flex items-center gap-0.5 opacity-60 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
          <ActionButton icon="copy" label="Copy message" onClick={() => actions.copy(message.content)} />
          {canEdit && (
            <ActionButton
              icon="edit"
              label="Edit message and ask again"
              disabled={busy}
              onClick={() => setDraft(message.content)}
            />
          )}
        </div>
      </div>
    </div>
  );
}

function AssistantMessage({
  message,
  isLast,
  busy,
  canRetry,
  reasons,
  actions,
}: {
  message: ChatMessage;
  isLast: boolean;
  busy: boolean;
  canRetry: boolean;
  reasons: FeedbackReasonOption[];
  actions: MessageActions;
}) {
  const waiting = message.pending && !message.content;
  const done = !message.pending;
  const warnings = message.warnings ?? [];
  const dropped = message.dropped ?? [];
  const followups = message.followups ?? [];
  const interrupted = message.interrupted;

  return (
    <div>
      {waiting ? (
        <p role="status" className="flex flex-wrap items-center gap-2 text-sm text-muted">
          <span className="typing-dot inline-block size-2 rounded-full bg-muted" />
          {message.queue ? (
            <>
              <span className="font-medium text-fg">In queue: {message.queue.position}</span>
              <span>
                The model is busy ({message.queue.active}/{message.queue.limit} generations running,{" "}
                {message.queue.waiting} waiting).
              </span>
            </>
          ) : message.sources ? (
            "Writing the answer…"
          ) : (
            "Searching the documents…"
          )}
        </p>
      ) : (
        message.content && (
          <div className="markdown">
            <Markdown remarkPlugins={remarkPlugins}>{message.content}</Markdown>
          </div>
        )
      )}

      {message.stopped && <p className="mt-2 text-xs text-muted">Answer stopped.</p>}
      {message.error && (
        <div
          role="alert"
          className="mt-2 rounded-md border border-danger/40 px-3 py-2 text-sm break-words text-danger"
        >
          <p>
            <span className="font-medium">Error:</span> {message.error}
            {message.errorCode && (
              <code className="ml-1.5 font-mono text-xs opacity-80">({message.errorCode})</code>
            )}
          </p>
        </div>
      )}
      {message.note && <p className="mt-2 text-xs text-muted">{message.note}</p>}

      {done && (message.noAnswer || interrupted || (message.version ?? 1) > 1) && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {message.noAnswer && (
            <Badge tone="warn" title="The model could not find the answer to the question in the retrieved chunks">
              <Icon name="search" size={12} />
              Not found in the documents
            </Badge>
          )}
          {interrupted && (
            <Badge tone="danger" title="The answer was cut off before it finished; the text up to that point was saved">
              <Icon name="alert" size={12} />
              {INTERRUPTED_LABELS[interrupted] ?? `Interrupted: ${interrupted}`}
            </Badge>
          )}
          {(message.version ?? 1) > 1 && (
            <Badge title="This answer was regenerated; older versions are kept on the server">
              Version {message.version}
            </Badge>
          )}
        </div>
      )}

      {done && warnings.length > 0 && <Warnings warnings={warnings} />}

      {done && dropped.length > 0 && (
        <p className="mt-2 flex items-start gap-1.5 text-xs text-muted">
          <Icon name="info" size={13} className="mt-0.5 shrink-0" />
          <span>
            {dropped.length} {dropped.length === 1 ? "chunk was" : "chunks were"} not given to the model
            because they did not fit the context window ({dropped.map((n) => `[${n}]`).join(", ")}). To
            include more, lower the chunk count or enlarge the context window.
          </span>
        </p>
      )}

      {message.sources && message.sources.length > 0 && <Sources sources={message.sources} />}

      {done && (
        <div className="mt-2 flex flex-wrap items-center gap-0.5">
          {message.content && (
            <ActionButton icon="copy" label="Copy answer" onClick={() => actions.copy(message.content)} />
          )}
          {isLast && canRetry && (
            <ActionButton
              icon="refresh"
              label={message.content ? "Regenerate answer" : "Try again"}
              disabled={busy}
              onClick={actions.regenerate}
            />
          )}
          {message.content && <Feedback message={message} reasons={reasons} actions={actions} />}
          {message.feedback?.rating === "down" && message.feedback.reason && (
            <span className="ml-1 text-xs text-muted">
              {feedbackReasonLabel(message.feedback.reason, reasons)}
            </span>
          )}
          {(message.traceId || message.model) && (
            <span className="ml-auto flex items-center gap-2 pl-2 text-xs text-muted">
              {message.model && <span className="font-mono">{message.model}</span>}
              {message.traceId && (
                <Link
                  href={traceHref(message.traceId)}
                  prefetch={false}
                  className="inline-flex items-center gap-1 rounded-sm underline-offset-2 hover:text-fg hover:underline"
                  title="Shows the stage timings and retrieved chunks for this answer"
                >
                  <Icon name="activity" size={13} />
                  Trace
                </Link>
              )}
            </span>
          )}
        </div>
      )}

      {done && isLast && followups.length > 0 && (
        <div className="mt-3">
          <p className="mb-1.5 text-xs font-medium text-muted">Suggested follow-up questions</p>
          <ul className="flex flex-col items-start gap-1.5">
            {followups.map((question) => (
              <li key={question}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => actions.ask(question)}
                  className="rounded-lg border border-line bg-panel px-3 py-1.5 text-left text-sm transition-colors hover:border-accent hover:bg-raised disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {question}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

const MessageItem = memo(function MessageItem({
  message,
  isLast,
  busy,
  hasConversation,
  reasons,
  actions,
}: {
  message: ChatMessage;
  isLast: boolean;
  busy: boolean;
  hasConversation: boolean;
  reasons: FeedbackReasonOption[];
  actions: MessageActions;
}) {
  if (message.role === "user") {
    return (
      <UserMessage
        message={message}
        busy={busy}
        canEdit={hasConversation && message.id != null}
        actions={actions}
      />
    );
  }
  return (
    <AssistantMessage
      message={message}
      isLast={isLast}
      busy={busy}
      canRetry
      reasons={reasons}
      actions={actions}
    />
  );
});

export default function MessageList({
  messages,
  loading,
  hasReadyDocuments,
  busy,
  hasConversation,
  reasons,
  actions,
}: {
  messages: ChatMessage[];
  loading: boolean;
  hasReadyDocuments: boolean;
  /** An answer is streaming; regenerate, edit and follow-up questions are locked. */
  busy: boolean;
  hasConversation: boolean;
  reasons: FeedbackReasonOption[];
  actions: MessageActions;
}) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const stickRef = useRef(true);
  const countRef = useRef(0);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const countChanged = countRef.current !== messages.length;
    countRef.current = messages.length;
    if (countChanged) stickRef.current = true;
    if (stickRef.current) el.scrollTop = el.scrollHeight;
  }, [messages]);

  return (
    <div
      ref={scrollerRef}
      onScroll={(e) => {
        const el = e.currentTarget;
        stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
      }}
      className="min-h-0 flex-1 overflow-y-auto"
    >
      {loading ? (
        <p className="flex items-center justify-center gap-2 p-8 text-sm text-muted">
          <Spinner size={14} label="Loading conversation" />
          Loading conversation…
        </p>
      ) : messages.length === 0 ? (
        <EmptyState
          className="h-full justify-center"
          icon="chat"
          title={<span className="text-xl font-semibold">Ask questions about your documents</span>}
          description={
            hasReadyDocuments
              ? "Answers are based only on the documents you upload, and the sources used are shown below each answer."
              : "To get started, upload a document on the Documents page. Once it is ready, you can ask questions about its content."
          }
          action={
            !hasReadyDocuments && (
              <ButtonLink href="/documents" variant="primary" icon="upload">
                Upload document
              </ButtonLink>
            )
          }
        />
      ) : (
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-6">
          {messages.map((m, index) => (
            <MessageItem
              key={m.key}
              message={m}
              isLast={index === messages.length - 1}
              busy={busy}
              hasConversation={hasConversation}
              reasons={reasons}
              actions={actions}
            />
          ))}
        </div>
      )}
    </div>
  );
}
