"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ACCEPTED_EXTENSIONS,
  API_URL,
  ApiError,
  deleteConversation,
  deleteDocument,
  errorMessage,
  getConversation,
  getHealth,
  isAbortError,
  listConversations,
  listDocuments,
  streamChat,
  uploadDocuments,
  type Conversation,
  type DocumentInfo,
  type Health,
} from "@/lib/api";
import Composer from "./Composer";
import MessageList, { type ChatMessage } from "./MessageList";
import Sidebar from "./Sidebar";

const HEALTH_POLL_MS = 4000;
const DOCUMENTS_POLL_MS = 2000;

type HealthState =
  | { kind: "loading" }
  | { kind: "unreachable" }
  | { kind: "ok"; health: Health };

function healthWarning(state: HealthState): string | null {
  if (state.kind === "loading") return null;
  if (state.kind === "unreachable") {
    return `Sunucuya ulaşılamıyor (${API_URL}). Backend'in çalıştığından emin olun; bağlantı yeniden deneniyor…`;
  }
  const h = state.health;
  if (h.embed_ready && h.llm_ready) return null;
  if (!h.reachable) {
    return "Ollama'ya ulaşılamıyor. Model sunucusu başlatılıyor olabilir; yeniden deneniyor…";
  }
  const missing = [
    !h.embed_ready && `${h.embed_model} (embedding)`,
    !h.llm_ready && `${h.llm_model} (dil modeli)`,
  ].filter(Boolean);
  return `Modeller henüz hazır değil: ${missing.join(", ")}. İndirme sürüyor olabilir; hazır olunca bu uyarı kendiliğinden kalkar.`;
}

function hasAcceptedExtension(name: string): boolean {
  const lower = name.toLowerCase();
  return ACCEPTED_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

export default function ChatApp() {
  const [health, setHealth] = useState<HealthState>({ kind: "loading" });
  const [healthEpoch, setHealthEpoch] = useState(0);

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingConversation, setLoadingConversation] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  const [documents, setDocuments] = useState<DocumentInfo[]>([]);
  const [uploading, setUploading] = useState(false);
  const [documentsError, setDocumentsError] = useState<string | null>(null);

  const [sidebarOpen, setSidebarOpen] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const loadSeqRef = useRef(0);
  const keyRef = useRef(0);
  const nextKey = () => `local-${++keyRef.current}`;

  const noteFailure = useCallback((err: unknown) => {
    // Ağ hatası: durum yoklamasını yeniden başlat ki uyarı bandı görünsün.
    if (err instanceof ApiError && err.status === 0) setHealthEpoch((n) => n + 1);
  }, []);

  const refreshConversations = useCallback(async () => {
    try {
      setConversations(await listConversations());
    } catch (err) {
      noteFailure(err);
    }
  }, [noteFailure]);

  const refreshDocuments = useCallback(async () => {
    try {
      setDocuments(await listDocuments());
    } catch (err) {
      noteFailure(err);
    }
  }, [noteFailure]);

  // Modeller hazır olana kadar durum yoklaması.
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let wasDown = false;

    const tick = async () => {
      let ready = false;
      try {
        const result = await getHealth(controller.signal);
        if (controller.signal.aborted) return;
        setHealth({ kind: "ok", health: result });
        ready = result.embed_ready && result.llm_ready;
        if (wasDown) {
          wasDown = false;
          void refreshConversations();
          void refreshDocuments();
        }
      } catch (err) {
        if (isAbortError(err) || controller.signal.aborted) return;
        wasDown = true;
        setHealth({ kind: "unreachable" });
      }
      if (!ready) timer = setTimeout(tick, HEALTH_POLL_MS);
    };
    void tick();

    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [healthEpoch, refreshConversations, refreshDocuments]);

  // İlk yükleme.
  useEffect(() => {
    void refreshConversations();
    void refreshDocuments();
  }, [refreshConversations, refreshDocuments]);

  // İşlenen belge varken belge listesi yoklaması.
  const hasProcessing = documents.some((d) => d.status === "processing");
  useEffect(() => {
    if (!hasProcessing) return;
    const timer = setInterval(() => void refreshDocuments(), DOCUMENTS_POLL_MS);
    return () => clearInterval(timer);
  }, [hasProcessing, refreshDocuments]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const stopStream = () => {
    abortRef.current?.abort();
  };

  const handleNewChat = () => {
    stopStream();
    loadSeqRef.current++;
    setActiveId(null);
    setMessages([]);
    setLoadingConversation(false);
    setChatError(null);
    setSidebarOpen(false);
  };

  const handleSelect = async (id: string) => {
    setSidebarOpen(false);
    if (id === activeId && !chatError) return;
    stopStream();
    const seq = ++loadSeqRef.current;
    setActiveId(id);
    setMessages([]);
    setChatError(null);
    setLoadingConversation(true);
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
      setChatError(`Sohbet yüklenemedi: ${errorMessage(err)}`);
      if (err instanceof ApiError && err.status === 404) void refreshConversations();
    } finally {
      if (seq === loadSeqRef.current) setLoadingConversation(false);
    }
  };

  const handleDeleteConversation = async (id: string) => {
    try {
      await deleteConversation(id);
    } catch (err) {
      noteFailure(err);
      if (!(err instanceof ApiError && err.status === 404)) {
        setChatError(`Sohbet silinemedi: ${errorMessage(err)}`);
        return;
      }
    }
    if (id === activeId) handleNewChat();
    setConversations((prev) => prev.filter((c) => c.id !== id));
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
        { message: text, conversation_id: activeId },
        (event) => {
          switch (event.type) {
            case "meta":
              // Yeni sohbetin kimliği; mesajlar zaten ekranda, yeniden yüklenmez.
              setActiveId(event.conversation_id);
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

  const handleUpload = async (files: File[]) => {
    const accepted = files.filter((f) => hasAcceptedExtension(f.name));
    const rejected = files.filter((f) => !hasAcceptedExtension(f.name));
    setDocumentsError(
      rejected.length
        ? `Desteklenmeyen dosya türü: ${rejected.map((f) => f.name).join(", ")}`
        : null,
    );
    if (!accepted.length) return;

    setUploading(true);
    try {
      const created = await uploadDocuments(accepted);
      setDocuments((prev) => {
        const ids = new Set(created.map((d) => d.id));
        return [...created, ...prev.filter((d) => !ids.has(d.id))];
      });
    } catch (err) {
      noteFailure(err);
      setDocumentsError(`Yükleme başarısız: ${errorMessage(err)}`);
      // Çoklu yüklemede hata öncesi dosyalar kaydedilmiş olabilir.
      void refreshDocuments();
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteDocument = async (id: string) => {
    try {
      await deleteDocument(id);
    } catch (err) {
      noteFailure(err);
      if (!(err instanceof ApiError && err.status === 404)) {
        setDocumentsError(`Belge silinemedi: ${errorMessage(err)}`);
        return;
      }
    }
    setDocumentsError(null);
    setDocuments((prev) => prev.filter((d) => d.id !== id));
  };

  const warning = healthWarning(health);
  const activeTitle = conversations.find((c) => c.id === activeId)?.title ?? "Yeni sohbet";

  return (
    <div className="flex h-dvh overflow-hidden">
      {sidebarOpen && (
        <button
          type="button"
          aria-label="Kenar çubuğunu kapat"
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 z-10 bg-black/40 md:hidden"
        />
      )}
      <aside
        className={`fixed inset-y-0 left-0 z-20 w-80 max-w-[85vw] border-r border-line transition-transform md:static md:w-80 md:shrink-0 md:translate-x-0 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <Sidebar
          conversations={conversations}
          activeId={activeId}
          onNewChat={handleNewChat}
          onSelect={handleSelect}
          onDeleteConversation={handleDeleteConversation}
          documents={documents}
          uploading={uploading}
          documentsError={documentsError}
          onUpload={handleUpload}
          onDeleteDocument={handleDeleteDocument}
        />
      </aside>

      <main className="flex min-w-0 flex-1 flex-col">
        {warning && (
          <div
            role="status"
            className="border-b border-warn-line bg-warn-bg px-4 py-2 text-center text-sm text-warn-fg"
          >
            {warning}
          </div>
        )}
        <header className="flex items-center gap-2 border-b border-line px-3 py-2 md:hidden">
          <button
            type="button"
            aria-label="Kenar çubuğunu aç"
            onClick={() => setSidebarOpen(true)}
            className="rounded-md border border-line px-2.5 py-1 text-sm hover:bg-raised"
          >
            ☰
          </button>
          <span className="min-w-0 truncate text-sm font-medium">{activeTitle}</span>
        </header>

        {chatError && (
          <p
            role="alert"
            className="border-b border-line px-4 py-2 text-center text-sm text-danger"
          >
            {chatError}
          </p>
        )}

        <MessageList
          messages={messages}
          loading={loadingConversation}
          hasReadyDocuments={documents.some((d) => d.status === "ready")}
        />
        <Composer streaming={streaming} onSend={handleSend} onStop={stopStream} />
      </main>
    </div>
  );
}
