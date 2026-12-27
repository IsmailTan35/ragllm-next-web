import type {
  AnswerWarning,
  FeedbackInput,
  Interrupted,
  Message,
  MessageFeedback,
  QueueInfo,
  Source,
} from "@/lib/api";

/** A message on screen: the stored message's fields + transient state during a stream. */
export type ChatMessage = {
  /** React key; `db-<id>` for stored messages, `local-<n>` for new ones. */
  key: string;
  /** Database id; unknown until the stream ends (or if saving failed). */
  id?: number;
  role: "user" | "assistant";
  content: string;
  sources: Source[] | null;

  // -- stream state (assistant)
  /** The answer is still streaming. */
  pending?: boolean;
  /** The user stopped the stream. */
  stopped?: boolean;
  error?: string;
  errorCode?: string;
  /** Queue info while waiting for a generation slot. */
  queue?: QueueInfo | null;
  /** Short note after an error or a stop (e.g. "the previous answer was kept"). */
  note?: string;

  // -- verification results of the answer (assistant)
  traceId?: string | null;
  model?: string | null;
  warnings?: AnswerWarning[];
  invalidCitations?: number[];
  noAnswer?: boolean;
  interrupted?: Interrupted;
  /** Source numbers not given to the model because they did not fit the context budget. */
  dropped?: number[];
  followups?: string[];
  /** 2+ if regenerated. */
  version?: number;
  feedback?: MessageFeedback | null;

  // -- user
  edited?: boolean;
  originalContent?: string;
};

export function fromServerMessage(message: Message): ChatMessage {
  const meta = message.meta ?? {};
  const base: ChatMessage = {
    key: `db-${message.id}`,
    id: message.id,
    role: message.role,
    content: message.content,
    sources: message.sources,
  };
  if (message.role === "user") {
    return { ...base, edited: meta.edited, originalContent: meta.original_content };
  }
  return {
    ...base,
    traceId: meta.trace_id ?? null,
    model: meta.model ?? null,
    warnings: meta.warnings,
    invalidCitations: meta.invalid_citations,
    noAnswer: meta.no_answer,
    interrupted: meta.interrupted ?? null,
    followups: meta.followups,
    version: meta.version,
    feedback: message.feedback ?? null,
  };
}

/**
 * Syncing with the server record after a stopped stream: assigns ids to the
 * messages and takes the fields of the partially saved answer. Stops where the
 * local order and the server order diverge (there may be an extra empty answer locally).
 */
export function mergeServerMessages(local: ChatMessage[], server: Message[]): ChatMessage[] {
  const next = [...local];
  for (let i = 0; i < Math.min(local.length, server.length); i++) {
    const mine = local[i];
    const theirs = server[i];
    if (mine.role !== theirs.role) break;
    if (mine.id != null && mine.id !== theirs.id) break;
    if (mine.role === "user") {
      next[i] = { ...mine, id: theirs.id };
      continue;
    }
    const saved = fromServerMessage(theirs);
    next[i] = {
      ...mine,
      id: theirs.id,
      // The server may have saved a few more tokens the client never saw before the connection dropped.
      content: mine.stopped && saved.content ? saved.content : mine.content,
      sources: saved.sources ?? mine.sources,
      traceId: saved.traceId ?? mine.traceId,
      model: saved.model ?? mine.model,
      warnings: saved.warnings ?? mine.warnings,
      invalidCitations: saved.invalidCitations ?? mine.invalidCitations,
      noAnswer: saved.noAnswer ?? mine.noAnswer,
      interrupted: saved.interrupted ?? mine.interrupted,
      version: saved.version ?? mine.version,
      feedback: saved.feedback ?? mine.feedback,
    };
  }
  return next;
}

/** Actions the message list reports to ChatView; their references are stable across renders. */
export type MessageActions = {
  /** Regenerates the last answer (or retries the question that failed). */
  regenerate: () => void;
  /** Changes the user message and continues from there; false if not accepted. */
  edit: (key: string, text: string) => boolean;
  /** Asks the follow-up question. */
  ask: (text: string) => void;
  /** Removes the feedback if `input` is null. true on success. */
  feedback: (key: string, messageId: number, input: FeedbackInput | null) => Promise<boolean>;
  copy: (text: string) => void;
};
