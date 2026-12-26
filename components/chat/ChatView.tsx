"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useHealth } from "@/components/shell";
import { Alert, Dialog, IconButton } from "@/components/ui";
import {
  deleteConversation,
  errorMessage,
  getConversation,
  isAbortError,
  isNotFound,
  listConversations,
  listDocuments,
  streamChat,
  type Conversation,
} from "@/lib/api";
import Composer from "./Composer";
import ConversationList from "./ConversationList";
import MessageList, { type ChatMessage } from "./MessageList";

/** Adres çubuğunu Next yönlendiricisiyle uyumlu biçimde, sayfayı yeniden yüklemeden günceller. */
function setUrlConversation(id: string | null, mode: "push" | "replace") {
  const url = id ? `/?c=${encodeURIComponent(id)}` : "/";
  if (mode === "push") window.history.pushState(null, "", url);
  else window.history.replaceState(null, "", url);
}

/**
 * Sohbet sayfası. Açık sohbet adresteki `?c=<id>` ile belirlenir: sayfa
 * yenilenince ya da bağlantı paylaşılınca aynı sohbet açılır, tarayıcının
 * geri/ileri düğmeleri sohbetler arasında gezdirir.
 */
export default function ChatView() {
  const { online, noteFailure } = useHealth();
  const urlId = useSearchParams().get("c");

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [conversationsLoaded, setConversationsLoaded] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingConversation, setLoadingConversation] = useState(urlId !== null);
  const [streaming, setStreaming] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [readyDocuments, setReadyDocuments] = useState<number | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const loadSeqRef = useRef(0);
  /** Ekrandaki mesajların ait olduğu sohbet (adresle karşılaştırmak için). */
  const heldIdRef = useRef<string | null>(null);
  const keyRef = useRef(0);
  const nextKey = () => `local-${++keyRef.current}`;

  const refreshConversations = useCallback(async () => {
    try {
      setConversations(await listConversations());
      setConversationsLoaded(true);
    } catch (err) {
      noteFailure(err);
    }
  }, [noteFailure]);

  const refreshDocumentCount = useCallback(async () => {
    try {
      const documents = await listDocuments();
      setReadyDocuments(documents.filter((d) => d.status === "ready").length);
    } catch (err) {
      noteFailure(err);
    }
  }, [noteFailure]);

  // İlk yükleme ve backend yeniden erişilebilir olduğunda yenileme.
  useEffect(() => {
    void refreshConversations();
    void refreshDocumentCount();
  }, [online, refreshConversations, refreshDocumentCount]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const stopStream = () => {
    abortRef.current?.abort();
  };

  /** Ekranı verilen sohbete (null: yeni sohbet) geçirir. Adresi değiştirmez. */
  const showConversation = useCallback(
    async (id: string | null) => {
      abortRef.current?.abort();
      const seq = ++loadSeqRef.current;
      heldIdRef.current = id;
      setActiveId(id);
      setMessages([]);
      setChatError(null);
      setLoadingConversation(id !== null);
      if (id === null) return;
      try {
        const detail = await getConversation(id);
        if (seq !== loadSeqRef.current) return;
        setMessages(
          detail.messages.map((m) => ({
            key: `db-${m.id}`,
            role: m.role,
            content: m.content,
            sources: m.sources,
          })),
        );
      } catch (err) {
        if (seq !== loadSeqRef.current) return;
        noteFailure(err);
        setChatError(
          isNotFound(err)
            ? "Bu sohbet bulunamadı; silinmiş olabilir."
            : `Sohbet yüklenemedi: ${errorMessage(err)}`,
        );
        if (isNotFound(err)) void refreshConversations();
      } finally {
        if (seq === loadSeqRef.current) setLoadingConversation(false);
      }
    },
    [noteFailure, refreshConversations],
  );

  // Adres dışarıdan değiştiyse (ilk açılış, geri/ileri, gezinme bağlantısı) ekranı eşitle.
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

  const handleDeleteConversation = async (id: string) => {
    try {
      await deleteConversation(id);
    } catch (err) {
      noteFailure(err);
      if (!isNotFound(err)) {
        setChatError(`Sohbet silinemedi: ${errorMessage(err)}`);
        return;
      }
    }
    setConversations((prev) => prev.filter((c) => c.id !== id));
    if (id === heldIdRef.current) {
      setUrlConversation(null, "replace");
      void showConversation(null);
    }
  };

  const handleSend = async (text: string) => {
    if (streaming || loadingConversation) return;
    const controller = new AbortController();
    abortRef.current = controller;
    const assistantKey = nextKey();
    const patch = (fn: (m: ChatMessage) => ChatMessage) => {
      if (controller.signal.aborted && abortRef.current !== controller) return;
      setMessages((prev) => prev.map((m) => (m.key === assistantKey ? fn(m) : m)));
    };

    setChatError(null);
    setMessages((prev) => [
      ...prev,
      { key: nextKey(), role: "user", content: text, sources: null },
      { key: assistantKey, role: "assistant", content: "", sources: null, pending: true },
    ]);
    setStreaming(true);

    try {
      await streamChat(
        { message: text, conversation_id: heldIdRef.current },
        (event) => {
          if (controller.signal.aborted) return;
          switch (event.type) {
            case "meta":
              // Yeni sohbetin kimliği: mesajlar zaten ekranda, yeniden yüklenmez;
              // yalnızca adres güncellenir ki yenilemede aynı sohbet gelsin.
              if (heldIdRef.current !== event.conversation_id) {
                heldIdRef.current = event.conversation_id;
                setActiveId(event.conversation_id);
                setUrlConversation(event.conversation_id, "replace");
              }
              void refreshConversations();
              break;
            case "sources":
              patch((m) => ({ ...m, sources: event.sources }));
              break;
            case "token":
              patch((m) => ({ ...m, content: m.content + event.text }));
              break;
            case "error":
              patch((m) => ({ ...m, error: event.message }));
              break;
            case "done":
              break;
          }
        },
        controller.signal,
      );
    } catch (err) {
      if (isAbortError(err) || controller.signal.aborted) {
        patch((m) => ({ ...m, stopped: true }));
      } else {
        noteFailure(err);
        patch((m) => ({ ...m, error: errorMessage(err) }));
      }
    } finally {
      patch((m) => ({ ...m, pending: false }));
      if (abortRef.current === controller) {
        abortRef.current = null;
        setStreaming(false);
        void refreshConversations();
      }
    }
  };

  const activeTitle = conversations.find((c) => c.id === activeId)?.title ?? "Yeni sohbet";

  const history = (
    <ConversationList
      conversations={conversations}
      activeId={activeId}
      loading={!conversationsLoaded}
      onNewChat={handleNewChat}
      onSelect={handleSelect}
      onDelete={handleDeleteConversation}
    />
  );

  return (
    <div className="flex h-full min-h-0">
      <aside className="hidden w-72 shrink-0 border-r border-line bg-panel lg:block">{history}</aside>

      <Dialog
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        title="Sohbet geçmişi"
        placement="left"
        className="bg-panel"
      >
        {history}
      </Dialog>

      <section aria-label="Sohbet" className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-12 shrink-0 items-center gap-2 border-b border-line px-3">
          <IconButton
            icon="clock"
            label="Sohbet geçmişini aç"
            className="lg:hidden"
            onClick={() => setHistoryOpen(true)}
          />
          <h1 className="min-w-0 flex-1 truncate text-sm font-medium" title={activeTitle}>
            {activeTitle}
          </h1>
          <Link
            href="/documents"
            className="shrink-0 rounded-sm text-xs text-muted underline-offset-2 hover:text-fg hover:underline"
          >
            {readyDocuments == null
              ? "Belgeler"
              : readyDocuments === 0
                ? "Hazır belge yok"
                : `${readyDocuments} belge hazır`}
          </Link>
          <IconButton
            icon="plus"
            label="Yeni sohbet"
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
        />
        <Composer
          streaming={streaming}
          disabled={loadingConversation}
          onSend={handleSend}
          onStop={stopStream}
        />
      </section>
    </div>
  );
}
