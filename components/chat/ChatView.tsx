"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { DocumentOption } from "@/components/settings/SchemaField";
import { useHealth } from "@/components/shell";
import { Alert, Badge, Button, Dialog, IconButton, useToast } from "@/components/ui";
import {
  deleteConversation,
  deleteFeedback,
  errorMessage,
  exportConversation,
  FEEDBACK_REASONS,
  generateConversationTitle,
  getConversation,
  getFeedbackReasons,
  getSettings,
  getSettingsSchema,
  chatErrorText,
  isAbortError,
  isNotFound,
  listChatCollections,
  listCollectionDocumentIds,
  listConversations,
  listDocuments,
  listModels,
  putFeedback,
  streamChat,
  streamEditMessage,
  streamRegenerate,
  updateConversation,
  type ChatCollection,
  type ChatEvent,
  type ChatOverrides,
  type Conversation,
  type ExportFormat,
  type FeedbackInput,
  type FeedbackReasonOption,
  type SettingsSection,
  type SettingsState,
} from "@/lib/api";
import { useLocalStorage } from "@/lib/storage";
import { useStableCallback } from "@/lib/useStableCallback";
import ChatOptionsPanel from "./ChatOptionsPanel";
import Composer from "./Composer";
import ConversationList, { type ConversationActions } from "./ConversationList";
import MessageList from "./MessageList";
import {
  buildOverrides,
  CHAT_OPTIONS_KEY,
  countActiveOptions,
  EMPTY_CHAT_OPTIONS,
  FALLBACK_SECTIONS,
  normalizeChatOptions,
  type ChatOptionsState,
} from "./options";
import {
  fromServerMessage,
  mergeServerMessages,
  type ChatMessage,
  type MessageActions,
} from "./types";

/** How long to wait for the server to save the partial answer after a stopped stream. */
const SYNC_AFTER_STOP_MS = 900;

/** Updates the address bar in a way compatible with the Next router, without reloading the page. */
function setUrlConversation(id: string | null, mode: "push" | "replace") {
  const url = id ? `/?c=${encodeURIComponent(id)}` : "/";
  if (mode === "push") window.history.pushState(null, "", url);
  else window.history.replaceState(null, "", url);
}

function exportFilename(title: string, format: ExportFormat): string {
  const base =
    title
      .replace(/[\\/:*?"<>|]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 80)
      .trim() || "conversation";
  return `${base}.${format === "json" ? "json" : "md"}`;
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

type StreamRun = {
  assistantKey: string;
  /** `meta.user_message_id` is written to this message. */
  userKey?: string;
  start: (onEvent: (event: ChatEvent) => void, signal: AbortSignal) => Promise<void>;
  /** On regenerate: the previous answer to restore if the new one stays empty (the server does the same). */
  restore?: ChatMessage;
  /** Called if the request failed before the stream started (HTTP or network error). */
  onRequestError?: () => void;
};

/**
 * Chat page. The open conversation is determined by `?c=<id>` in the address:
 * the same conversation opens when the page is refreshed or the link is shared,
 * and the browser's back/forward buttons move between conversations.
 */
export default function ChatView() {
  const { online, noteFailure } = useHealth();
  const toast = useToast();
  const urlId = useSearchParams().get("c");

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [conversationsLoaded, setConversationsLoaded] = useState(false);
  const [archivedView, setArchivedView] = useState(false);
  const [busyConversationId, setBusyConversationId] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  /** Title and archive state of the open conversation (known even when it is not in the list view). */
  const [activeInfo, setActiveInfo] = useState<{ title: string; archived: boolean } | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingConversation, setLoadingConversation] = useState(urlId !== null);
  const [streaming, setStreaming] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [documents, setDocuments] = useState<DocumentOption[] | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);

  // Per-request options and the lists the panel needs.
  const [storedOptions, setStoredOptions] = useLocalStorage<ChatOptionsState>(
    CHAT_OPTIONS_KEY,
    EMPTY_CHAT_OPTIONS,
  );
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [optionErrors, setOptionErrors] = useState<Record<string, string>>({});
  const [schemaSections, setSchemaSections] = useState<SettingsSection[] | null>(null);
  const [settings, setSettings] = useState<SettingsState | null>(null);
  const [models, setModels] = useState<string[]>([]);
  /** null: the collections endpoint is missing (404) or unreachable; the filter field is hidden. */
  const [collections, setCollections] = useState<ChatCollection[] | null>(null);
  const [collectionDocs, setCollectionDocs] = useState<Record<string, string[]>>({});
  const [reasons, setReasons] = useState<FeedbackReasonOption[]>(FEEDBACK_REASONS);

  const abortRef = useRef<AbortController | null>(null);
  /** The stream the user cut with "Stop" (to tell it apart from a navigation-caused abort). */
  const userStopRef = useRef<AbortController | null>(null);
  const loadSeqRef = useRef(0);
  const listSeqRef = useRef(0);
  /** The conversation the on-screen messages belong to (to compare with the address). */
  const heldIdRef = useRef<string | null>(null);
  const keyRef = useRef(0);
  const nextKey = () => `local-${++keyRef.current}`;

  const sections = schemaSections ?? FALLBACK_SECTIONS;
  const chatOptions = useMemo(() => {
    const normalized = normalizeChatOptions(storedOptions);
    // Without a collections endpoint the old selection is neither applied nor counted.
    return collections === null && normalized.collections.length > 0
      ? { ...normalized, collections: [] }
      : normalized;
  }, [storedOptions, collections]);
  const activeOptionCount = countActiveOptions(chatOptions, sections);

  const refreshConversations = useCallback(async () => {
    const seq = ++listSeqRef.current;
    try {
      const list = await listConversations(undefined, { archived: archivedView ? "true" : "false" });
      if (seq !== listSeqRef.current) return;
      setConversations(list);
      setConversationsLoaded(true);
    } catch (err) {
      noteFailure(err);
      // Don't let the list say "Loading" forever; it is requested again once the backend is back.
      if (seq === listSeqRef.current) setConversationsLoaded(true);
    }
  }, [noteFailure, archivedView]);

  const refreshDocuments = useCallback(async () => {
    try {
      const list = await listDocuments();
      setDocuments(
        list.filter((d) => d.status === "ready").map((d) => ({ id: d.id, filename: d.filename })),
      );
    } catch (err) {
      noteFailure(err);
    }
  }, [noteFailure]);

  /** Helper lists for the options panel and the feedback form; none of them is required. */
  const loadAuxiliary = useCallback(async () => {
    const [schema, current, modelList, collectionList, reasonList] = await Promise.allSettled([
      getSettingsSchema(),
      getSettings(),
      listModels("chat"),
      listChatCollections(),
      getFeedbackReasons(),
    ]);
    if (schema.status === "fulfilled" && Array.isArray(schema.value?.sections)) {
      setSchemaSections(schema.value.sections);
    }
    if (current.status === "fulfilled") setSettings(current.value);
    if (modelList.status === "fulfilled" && Array.isArray(modelList.value?.models)) {
      setModels(modelList.value.models.filter((m) => m.selectable).map((m) => m.name));
    }
    setCollections(
      collectionList.status === "fulfilled" && Array.isArray(collectionList.value)
        ? collectionList.value
        : null,
    );
    if (
      reasonList.status === "fulfilled" &&
      Array.isArray(reasonList.value) &&
      reasonList.value.length > 0
    ) {
      setReasons(reasonList.value);
    }
  }, []);

  // Initial load, and refresh when the backend becomes reachable again.
  useEffect(() => {
    void refreshConversations();
  }, [online, refreshConversations]);

  useEffect(() => {
    void refreshDocuments();
    void loadAuxiliary();
  }, [online, refreshDocuments, loadAuxiliary]);

  // Document ids of the selected collections: fetched in advance so they can be used without
  // waiting when a question is sent; refreshed at the start and end of every stream.
  const collectionKey = chatOptions.collections.join(",");
  useEffect(() => {
    if (!collectionKey) return;
    const ids = collectionKey.split(",");
    let cancelled = false;
    void Promise.allSettled(ids.map((id) => listCollectionDocumentIds(id))).then((results) => {
      if (cancelled) return;
      setCollectionDocs((prev) => {
        const next = { ...prev };
        results.forEach((result, index) => {
          if (result.status === "fulfilled") next[ids[index]] = result.value;
          else delete next[ids[index]];
        });
        return next;
      });
    });
    return () => {
      cancelled = true;
    };
  }, [collectionKey, online, streaming]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const stopStream = () => {
    userStopRef.current = abortRef.current;
    abortRef.current?.abort();
  };

  /** Switches the screen to the given conversation (null: new conversation). Does not change the address. */
  const showConversation = useCallback(
    async (id: string | null) => {
      abortRef.current?.abort();
      const seq = ++loadSeqRef.current;
      heldIdRef.current = id;
      setActiveId(id);
      setActiveInfo(null);
      setMessages([]);
      setChatError(null);
      setLoadingConversation(id !== null);
      if (id === null) return;
      try {
        const detail = await getConversation(id);
        if (seq !== loadSeqRef.current) return;
        setMessages(detail.messages.map(fromServerMessage));
        setActiveInfo({ title: detail.title, archived: detail.archived === true });
      } catch (err) {
        if (seq !== loadSeqRef.current) return;
        noteFailure(err);
        setChatError(
          isNotFound(err)
            ? "This conversation was not found; it may have been deleted."
            : `Could not load the conversation: ${errorMessage(err)}`,
        );
        if (isNotFound(err)) void refreshConversations();
      } finally {
        if (seq === loadSeqRef.current) setLoadingConversation(false);
      }
    },
    [noteFailure, refreshConversations],
  );

  // If the address changed from outside (first open, back/forward, navigation link), sync the screen.
  useEffect(() => {
    if (urlId === heldIdRef.current) return;
    void showConversation(urlId);
  }, [urlId, showConversation]);

  const handleNewChat = () => {
    setHistoryOpen(false);
    if (heldIdRef.current !== null || urlId !== null) setUrlConversation(null, "push");
    void showConversation(null);
  };

  const handleSelect = (id: string) => {
    setHistoryOpen(false);
    if (id === activeId && !chatError) return;
    if (id !== urlId) setUrlConversation(id, "push");
    void showConversation(id);
  };

  // ---------------------------------------------------------------- conversation list actions

  const patchConversation = (id: string, patch: Partial<Conversation>) => {
    setConversations((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
    if (id === heldIdRef.current) {
      setActiveInfo((prev) =>
        prev
          ? { title: patch.title ?? prev.title, archived: patch.archived ?? prev.archived }
          : prev,
      );
    }
  };

  const conversationActions: ConversationActions = {
    rename: async (id, title) => {
      try {
        const updated = await updateConversation(id, { title });
        patchConversation(id, { title: updated.title });
        return true;
      } catch (err) {
        noteFailure(err);
        toast({ title: "Could not rename", description: errorMessage(err), tone: "danger" });
        return false;
      }
    },
    setPinned: async (id, pinned) => {
      try {
        await updateConversation(id, { pinned });
        patchConversation(id, { pinned });
        // Pinned ones move to the top of the list; the order is taken from the server.
        void refreshConversations();
      } catch (err) {
        noteFailure(err);
        toast({ title: "Could not change the pin", description: errorMessage(err), tone: "danger" });
      }
    },
    setArchived: async (id, archived) => {
      try {
        await updateConversation(id, { archived });
        // The conversation leaves the view being looked at (active or archive).
        setConversations((prev) => prev.filter((c) => c.id !== id));
        if (id === heldIdRef.current) {
          setActiveInfo((prev) => (prev ? { ...prev, archived } : prev));
        }
        toast({ title: archived ? "Conversation archived" : "Conversation unarchived", tone: "ok" });
      } catch (err) {
        noteFailure(err);
        toast({ title: "Could not change the archive status", description: errorMessage(err), tone: "danger" });
      }
    },
    generateTitle: async (id) => {
      setBusyConversationId(id);
      try {
        const result = await generateConversationTitle(id);
        patchConversation(id, { title: result.title });
        toast(
          result.generated
            ? { title: "Title generated", description: result.title, tone: "ok" }
            : {
                title: "The model could not produce a usable title",
                description: "The title was shortened from the first message.",
              },
        );
      } catch (err) {
        noteFailure(err);
        toast({ title: "Could not generate a title", description: errorMessage(err), tone: "danger" });
      } finally {
        setBusyConversationId((prev) => (prev === id ? null : prev));
      }
    },
    exportAs: async (id, format) => {
      try {
        const blob = await exportConversation(id, format);
        const title =
          conversations.find((c) => c.id === id)?.title ??
          (id === heldIdRef.current ? activeInfo?.title : undefined) ??
          "conversation";
        downloadBlob(blob, exportFilename(title, format));
      } catch (err) {
        noteFailure(err);
        toast({ title: "Could not export", description: errorMessage(err), tone: "danger" });
      }
    },
    remove: async (id) => {
      try {
        await deleteConversation(id);
      } catch (err) {
        noteFailure(err);
        if (!isNotFound(err)) {
          toast({ title: "Could not delete the conversation", description: errorMessage(err), tone: "danger" });
          return;
        }
      }
      setConversations((prev) => prev.filter((c) => c.id !== id));
      if (id === heldIdRef.current) {
        setUrlConversation(null, "replace");
        void showConversation(null);
      }
    },
  };

  const toggleArchivedView = (archived: boolean) => {
    setConversations([]);
    setConversationsLoaded(false);
    setArchivedView(archived);
  };

  // ---------------------------------------------------------------- stream

  /** Options to add to the request body; returns null and shows the reason if a value is invalid. */
  const prepareOverrides = (): ChatOverrides | null => {
    const built = buildOverrides(chatOptions, sections);
    if (!built.ok) {
      setOptionErrors(built.errors);
      setOptionsOpen(true);
      return null;
    }
    setOptionErrors({});
    const overrides = built.overrides;
    if (chatOptions.collections.length > 0) {
      const unresolved = chatOptions.collections.filter((id) => !(id in collectionDocs));
      if (unresolved.length > 0) {
        setChatError(
          "The documents in the collection filter could not be loaded yet. Try again in a few seconds or remove the collection filter in the question options.",
        );
        return null;
      }
      const explicit = Array.isArray(overrides.options?.document_ids)
        ? overrides.options.document_ids
        : [];
      const ids = [
        ...new Set([...explicit, ...chatOptions.collections.flatMap((id) => collectionDocs[id])]),
      ];
      if (ids.length === 0) {
        setChatError(
          "The selected collections have no ready documents; a search with this filter returns nothing. Change the filter in the question options.",
        );
        return null;
      }
      overrides.options = { ...overrides.options, document_ids: ids };
    }
    return overrides;
  };

  /** After a stopped stream, fetches the message ids and the partially saved answer from the server. */
  const syncAfterStop = async (conversationId: string) => {
    await new Promise((resolve) => setTimeout(resolve, SYNC_AFTER_STOP_MS));
    if (heldIdRef.current !== conversationId || abortRef.current) return;
    try {
      const detail = await getConversation(conversationId);
      if (heldIdRef.current !== conversationId || abortRef.current) return;
      setMessages((prev) => mergeServerMessages(prev, detail.messages));
    } catch {
      // Syncing is optional: without it, feedback and editing become available after a page refresh.
    }
  };

  const runStream = async ({ assistantKey, userKey, start, restore, onRequestError }: StreamRun) => {
    const controller = new AbortController();
    abortRef.current = controller;
    const patchKey = (key: string, fn: (m: ChatMessage) => ChatMessage) => {
      // Don't touch anything if another conversation was opened (the stream was cut and replaced by a new one).
      if (controller.signal.aborted && abortRef.current !== controller) return;
      setMessages((prev) => prev.map((m) => (m.key === key ? fn(m) : m)));
    };
    const patch = (fn: (m: ChatMessage) => ChatMessage) => patchKey(assistantKey, fn);

    setChatError(null);
    setStreaming(true);
    let received = false;
    let requestFailed = false;

    try {
      await start((event) => {
        if (controller.signal.aborted) return;
        received = true;
        switch (event.type) {
          case "meta": {
            // Id of the new conversation: the messages are already on screen and are not reloaded;
            // only the address is updated so that a refresh brings back the same conversation.
            if (heldIdRef.current !== event.conversation_id) {
              heldIdRef.current = event.conversation_id;
              setActiveId(event.conversation_id);
              setUrlConversation(event.conversation_id, "replace");
            }
            const userId = event.user_message_id;
            if (userKey && userId != null) patchKey(userKey, (m) => ({ ...m, id: userId }));
            const replacedId = event.regenerated_message_id;
            if (replacedId != null) patch((m) => ({ ...m, id: replacedId }));
            void refreshConversations();
            break;
          }
          case "sources":
            patch((m) => ({ ...m, sources: event.sources }));
            break;
          case "queue":
            patch((m) => ({
              ...m,
              queue: {
                position: event.position,
                active: event.active,
                waiting: event.waiting,
                limit: event.limit,
              },
            }));
            break;
          case "token":
            patch((m) => ({ ...m, content: m.content + event.text, queue: null }));
            break;
          case "followups":
            patch((m) => ({ ...m, followups: event.questions }));
            break;
          case "title": {
            const id = heldIdRef.current;
            if (id) patchConversation(id, { title: event.title });
            break;
          }
          case "error":
            patch((m) => ({
              ...m,
              error: chatErrorText(event.code, event.message),
              errorCode: event.code,
            }));
            break;
          case "done": {
            const used = event.used_sources;
            patch((m) => ({
              ...m,
              id: event.message_id ?? m.id,
              traceId: event.trace_id ?? m.traceId ?? null,
              warnings: event.warnings ?? m.warnings,
              invalidCitations: event.invalid_citations ?? m.invalidCitations,
              noAnswer: event.no_answer ?? m.noAnswer,
              interrupted: event.interrupted ?? null,
              dropped: event.context?.dropped ?? undefined,
              sources:
                used && m.sources
                  ? m.sources.map((s) => ({ ...s, used: used.includes(s.n) }))
                  : m.sources,
              version:
                restore && event.message_id != null ? (restore.version ?? 1) + 1 : m.version,
            }));
            break;
          }
        }
      }, controller.signal);
    } catch (err) {
      if (isAbortError(err) || controller.signal.aborted) {
        patch((m) => ({ ...m, stopped: true }));
      } else {
        noteFailure(err);
        requestFailed = !received;
        patch((m) => ({ ...m, error: errorMessage(err) }));
      }
    } finally {
      patch((m) => {
        const next: ChatMessage = { ...m, pending: false, queue: null };
        if (restore && !next.content) {
          // The server does the same: if the new answer stayed empty, the old answer stays in place.
          return {
            ...restore,
            error: next.error,
            errorCode: next.errorCode,
            note: next.error
              ? "Could not regenerate; the previous answer was kept."
              : "Regeneration stopped; the previous answer was kept.",
          };
        }
        return next;
      });
      if (abortRef.current === controller) {
        const stoppedByUser = userStopRef.current === controller;
        abortRef.current = null;
        userStopRef.current = null;
        setStreaming(false);
        void refreshConversations();
        if (requestFailed) onRequestError?.();
        else if (stoppedByUser && heldIdRef.current) void syncAfterStop(heldIdRef.current);
      }
    }
  };

  const handleSend = (text: string): boolean => {
    if (abortRef.current || loadingConversation) return false;
    const overrides = prepareOverrides();
    if (!overrides) return false;
    const userKey = nextKey();
    const assistantKey = nextKey();
    setMessages((prev) => [
      ...prev,
      { key: userKey, role: "user", content: text, sources: null },
      { key: assistantKey, role: "assistant", content: "", sources: null, pending: true },
    ]);
    void runStream({
      assistantKey,
      userKey,
      start: (onEvent, signal) =>
        streamChat(
          { message: text, conversation_id: heldIdRef.current, ...overrides },
          onEvent,
          signal,
        ),
    });
    return true;
  };

  const handleRegenerate = () => {
    if (abortRef.current || loadingConversation) return;
    const last = messages[messages.length - 1];
    if (!last) return;
    const lastUser = [...messages].reverse().find((m) => m.role === "user");
    const conversationId = heldIdRef.current;

    // If the conversation was never created (the first request did not reach the server), send the question from scratch.
    if (!conversationId) {
      if (!lastUser) return;
      const overrides = prepareOverrides();
      if (!overrides) return;
      const userKey = nextKey();
      const assistantKey = nextKey();
      setMessages([
        { key: userKey, role: "user", content: lastUser.content, sources: null },
        { key: assistantKey, role: "assistant", content: "", sources: null, pending: true },
      ]);
      void runStream({
        assistantKey,
        userKey,
        start: (onEvent, signal) =>
          streamChat(
            { message: lastUser.content, conversation_id: null, ...overrides },
            onEvent,
            signal,
          ),
      });
      return;
    }

    const overrides = prepareOverrides();
    if (!overrides) return;
    let assistantKey: string;
    let restore: ChatMessage | undefined;
    if (last.role === "assistant") {
      assistantKey = last.key;
      restore = last.content
        ? { ...last, pending: false, stopped: false, error: undefined, errorCode: undefined, note: undefined }
        : undefined;
      setMessages((prev) =>
        prev.map((m) =>
          m.key === assistantKey
            ? { key: m.key, id: m.id, role: "assistant", content: "", sources: null, pending: true }
            : m,
        ),
      );
    } else {
      const key = nextKey();
      assistantKey = key;
      setMessages((prev) => [
        ...prev,
        { key, role: "assistant", content: "", sources: null, pending: true },
      ]);
    }
    void runStream({
      assistantKey,
      userKey: lastUser?.key,
      restore,
      start: (onEvent, signal) => streamRegenerate(conversationId, overrides, onEvent, signal),
    });
  };

  const handleEdit = (key: string, text: string): boolean => {
    if (abortRef.current || loadingConversation) return false;
    const conversationId = heldIdRef.current;
    const target = messages.find((m) => m.key === key);
    if (!conversationId || !target || target.id == null || target.role !== "user") return false;
    const overrides = prepareOverrides();
    if (!overrides) return false;
    const messageId = target.id;
    const assistantKey = nextKey();
    setMessages((prev) => {
      const index = prev.findIndex((m) => m.key === key);
      if (index < 0) return prev;
      const original = prev[index];
      return [
        ...prev.slice(0, index),
        {
          ...original,
          content: text,
          edited: true,
          originalContent: original.originalContent ?? original.content,
        },
        { key: assistantKey, role: "assistant", content: "", sources: null, pending: true },
      ];
    });
    void runStream({
      assistantKey,
      userKey: key,
      start: (onEvent, signal) =>
        streamEditMessage(conversationId, messageId, { message: text, ...overrides }, onEvent, signal),
      // If the request was rejected nothing changed on the server: restore the truncated on-screen list.
      onRequestError: () => {
        void showConversation(conversationId).then(() =>
          setChatError("Could not edit the message; the conversation was reloaded as stored on the server."),
        );
      },
    });
    return true;
  };

  const handleFeedback = async (
    key: string,
    messageId: number,
    input: FeedbackInput | null,
  ): Promise<boolean> => {
    try {
      if (input) {
        const saved = await putFeedback(messageId, input);
        setMessages((prev) =>
          prev.map((m) =>
            m.key === key
              ? {
                  ...m,
                  feedback: {
                    rating: saved.rating,
                    reason: saved.reason,
                    comment: saved.comment,
                    updated_at: saved.updated_at,
                  },
                }
              : m,
          ),
        );
        toast({ title: "Your feedback was saved", tone: "ok", duration: 2500 });
      } else {
        try {
          await deleteFeedback(messageId);
        } catch (err) {
          if (!isNotFound(err)) throw err;
        }
        setMessages((prev) => prev.map((m) => (m.key === key ? { ...m, feedback: null } : m)));
      }
      return true;
    } catch (err) {
      noteFailure(err);
      toast({ title: "Could not save the feedback", description: errorMessage(err), tone: "danger" });
      return false;
    }
  };

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast({ title: "Copied to clipboard", tone: "ok", duration: 2000 });
    } catch {
      toast({
        title: "Could not copy",
        description: "The browser did not allow access to the clipboard.",
        tone: "danger",
      });
    }
  };

  // Message rows are wrapped in `memo`: the action references are kept stable so that only the
  // changed message is rendered on every token during a stream.
  const regenerate = useStableCallback(handleRegenerate);
  const edit = useStableCallback(handleEdit);
  const ask = useStableCallback((text: string) => {
    handleSend(text);
  });
  const feedback = useStableCallback(handleFeedback);
  const copy = useStableCallback((text: string) => {
    void handleCopy(text);
  });
  const messageActions = useMemo<MessageActions>(
    () => ({ regenerate, edit, ask, feedback, copy }),
    [regenerate, edit, ask, feedback, copy],
  );

  const activeTitle =
    conversations.find((c) => c.id === activeId)?.title ?? activeInfo?.title ?? "New conversation";
  const readyDocuments = documents?.length ?? null;

  const history = (
    <ConversationList
      conversations={conversations}
      activeId={activeId}
      loading={!conversationsLoaded}
      archivedView={archivedView}
      busyId={busyConversationId}
      onToggleArchived={toggleArchivedView}
      onNewChat={handleNewChat}
      onSelect={handleSelect}
      actions={conversationActions}
    />
  );

  return (
    <div className="flex h-full min-h-0">
      <aside className="hidden w-72 shrink-0 border-r border-line bg-panel lg:block">{history}</aside>

      <Dialog
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        title="Conversation history"
        placement="left"
        className="bg-panel"
      >
        {history}
      </Dialog>

      <ChatOptionsPanel
        open={optionsOpen}
        onClose={() => setOptionsOpen(false)}
        value={chatOptions}
        onChange={(next) => {
          setStoredOptions(next);
          if (Object.keys(optionErrors).length > 0) setOptionErrors({});
        }}
        sections={sections}
        usingFallback={schemaSections === null}
        settings={settings}
        models={models}
        documents={documents ?? []}
        collections={collections}
        errors={optionErrors}
        activeCount={activeOptionCount}
      />

      <section aria-label="Chat" className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-12 shrink-0 items-center gap-2 border-b border-line px-3">
          <IconButton
            icon="clock"
            label="Open conversation history"
            className="lg:hidden"
            onClick={() => setHistoryOpen(true)}
          />
          <h1 className="min-w-0 flex-1 truncate text-sm font-medium" title={activeTitle}>
            {activeTitle}
          </h1>
          {activeInfo?.archived && <Badge className="shrink-0">Archived</Badge>}
          <Link
            href="/documents"
            className="hidden shrink-0 rounded-sm text-xs text-muted underline-offset-2 hover:text-fg hover:underline sm:inline"
          >
            {readyDocuments == null
              ? "Documents"
              : readyDocuments === 0
                ? "No ready documents"
                : `${readyDocuments} ${readyDocuments === 1 ? "document" : "documents"} ready`}
          </Link>
          <Button
            size="sm"
            variant="secondary"
            icon="sliders"
            aria-label={
              activeOptionCount > 0
                ? `Question options (${activeOptionCount} active)`
                : "Question options"
            }
            aria-haspopup="dialog"
            onClick={() => setOptionsOpen(true)}
          >
            <span className="hidden sm:inline">Options</span>
            {activeOptionCount > 0 && <Badge tone="accent">{activeOptionCount}</Badge>}
          </Button>
          <IconButton
            icon="plus"
            label="New conversation"
            className="lg:hidden"
            onClick={handleNewChat}
          />
        </header>

        {chatError && (
          <div className="px-4 pt-3">
            <Alert tone="danger" onDismiss={() => setChatError(null)}>
              {chatError}
            </Alert>
          </div>
        )}

        <MessageList
          messages={messages}
          loading={loadingConversation}
          hasReadyDocuments={readyDocuments == null || readyDocuments > 0}
          busy={streaming}
          hasConversation={activeId !== null}
          reasons={reasons}
          actions={messageActions}
        />
        <Composer
          streaming={streaming}
          disabled={loadingConversation}
          onSend={handleSend}
          onStop={stopStream}
          footer={
            activeOptionCount > 0 && (
              <button
                type="button"
                onClick={() => setOptionsOpen(true)}
                className="rounded-sm text-accent underline-offset-2 hover:underline"
              >
                {activeOptionCount} question {activeOptionCount === 1 ? "option" : "options"} active
              </button>
            )
          }
        />
      </section>
    </div>
  );
}
