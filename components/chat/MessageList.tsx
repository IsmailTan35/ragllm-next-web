"use client";

import { memo, useEffect, useRef } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { ButtonLink, EmptyState, Spinner } from "@/components/ui";
import type { Source } from "@/lib/api";

export type ChatMessage = {
  key: string;
  role: "user" | "assistant";
  content: string;
  sources: Source[] | null;
  /** Cevap hâlâ akıyor. */
  pending?: boolean;
  /** Kullanıcı akışı durdurdu. */
  stopped?: boolean;
  error?: string;
};

const remarkPlugins = [remarkGfm];

function Sources({ sources }: { sources: Source[] }) {
  return (
    <details className="mt-3 rounded-md border border-line bg-panel text-sm">
      <summary className="rounded-md px-3 py-2 font-medium text-muted select-none hover:text-fg">
        Kaynaklar ({sources.length})
      </summary>
      <ol className="space-y-2 border-t border-line px-3 py-2.5">
        {sources.map((s) => (
          <li key={s.n} className="flex gap-2.5">
            <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-sm bg-raised text-xs font-semibold">
              {s.n}
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-baseline gap-x-2">
                <span className="font-medium break-all">{s.filename}</span>
                {s.page != null && <span className="text-xs text-muted">sayfa {s.page}</span>}
              </div>
              <p className="mt-0.5 text-xs leading-relaxed break-words whitespace-pre-wrap text-muted">
                {s.snippet}
              </p>
            </div>
          </li>
        ))}
      </ol>
    </details>
  );
}

const MessageItem = memo(function MessageItem({ message }: { message: ChatMessage }) {
  if (message.role === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] rounded-2xl rounded-br-md bg-bubble px-4 py-2.5 break-words whitespace-pre-wrap">
          {message.content}
        </div>
      </div>
    );
  }

  const waiting = message.pending && !message.content;
  return (
    <div>
      {waiting ? (
        <p className="flex items-center gap-2 text-sm text-muted">
          <span className="typing-dot inline-block size-2 rounded-full bg-muted" />
          {message.sources ? "Yanıt yazılıyor…" : "Belgelerde aranıyor…"}
        </p>
      ) : (
        message.content && (
          <div className="markdown">
            <Markdown remarkPlugins={remarkPlugins}>{message.content}</Markdown>
          </div>
        )
      )}
      {message.stopped && <p className="mt-2 text-xs text-muted">Yanıt durduruldu.</p>}
      {message.error && (
        <p
          role="alert"
          className="mt-2 rounded-md border border-danger/40 px-3 py-2 text-sm break-words text-danger"
        >
          Hata: {message.error}
        </p>
      )}
      {message.sources && message.sources.length > 0 && <Sources sources={message.sources} />}
    </div>
  );
});

export default function MessageList({
  messages,
  loading,
  hasReadyDocuments,
}: {
  messages: ChatMessage[];
  loading: boolean;
  hasReadyDocuments: boolean;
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
          <Spinner size={14} label="Sohbet yükleniyor" />
          Sohbet yükleniyor…
        </p>
      ) : messages.length === 0 ? (
        <EmptyState
          className="h-full justify-center"
          icon="chat"
          title={<span className="text-xl font-semibold">Belgelerinize soru sorun</span>}
          description={
            hasReadyDocuments
              ? "Cevaplar yalnızca yüklediğiniz belgelere dayanır ve kullanılan kaynaklar her cevabın altında gösterilir."
              : "Başlamak için Belgeler sayfasından bir belge yükleyin. Belge hazır olduğunda içeriği hakkında soru sorabilirsiniz."
          }
          action={
            !hasReadyDocuments && (
              <ButtonLink href="/documents" variant="primary" icon="upload">
                Belge yükle
              </ButtonLink>
            )
          }
        />
      ) : (
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-6">
          {messages.map((m) => (
            <MessageItem key={m.key} message={m} />
          ))}
        </div>
      )}
    </div>
  );
}
