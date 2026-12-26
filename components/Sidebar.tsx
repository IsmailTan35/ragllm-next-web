"use client";

import { useRef, useState } from "react";
import { ACCEPTED_EXTENSIONS, type Conversation, type DocumentInfo } from "@/lib/api";
import ConfirmDeleteButton from "./ConfirmDeleteButton";

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function DocumentRow({
  doc,
  onDelete,
}: {
  doc: DocumentInfo;
  onDelete: (id: string) => void;
}) {
  return (
    <li className="rounded-md border border-line bg-bg px-2.5 py-2">
      <div className="flex items-start gap-2">
        <span className="min-w-0 flex-1 truncate text-sm" title={doc.filename}>
          {doc.filename}
        </span>
        <ConfirmDeleteButton label="Belgeyi sil" onConfirm={() => onDelete(doc.id)} />
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
        {doc.status === "processing" && (
          <span className="flex items-center gap-1.5 text-accent">
            <span className="typing-dot inline-block size-1.5 rounded-full bg-accent" />
            İşleniyor…
          </span>
        )}
        {doc.status === "ready" && (
          <>
            <span className="font-medium text-ok">Hazır</span>
            {doc.page_count != null && <span>{doc.page_count} sayfa</span>}
            {doc.chunk_count != null && <span>{doc.chunk_count} parça</span>}
            {doc.used_ocr && (
              <span className="rounded bg-raised px-1 py-px font-medium text-fg">OCR</span>
            )}
          </>
        )}
        {doc.status === "failed" && <span className="font-medium text-danger">Hata</span>}
        <span>{formatSize(doc.size_bytes)}</span>
      </div>
      {doc.status === "failed" && doc.error && (
        <p className="mt-1 break-words text-xs text-danger">{doc.error}</p>
      )}
    </li>
  );
}

export default function Sidebar({
  conversations,
  activeId,
  onNewChat,
  onSelect,
  onDeleteConversation,
  documents,
  uploading,
  documentsError,
  onUpload,
  onDeleteDocument,
}: {
  conversations: Conversation[];
  activeId: string | null;
  onNewChat: () => void;
  onSelect: (id: string) => void;
  onDeleteConversation: (id: string) => void;
  documents: DocumentInfo[];
  uploading: boolean;
  documentsError: string | null;
  onUpload: (files: File[]) => void;
  onDeleteDocument: (id: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  return (
    <div className="flex h-full flex-col bg-panel">
      <div className="flex items-center justify-between gap-2 px-3 pt-3">
        <span className="px-1 text-base font-semibold">RagLLM</span>
      </div>
      <div className="p-3">
        <button
          type="button"
          onClick={onNewChat}
          className="w-full rounded-md bg-accent px-3 py-2 text-sm font-medium text-accent-fg hover:opacity-90"
        >
          + Yeni sohbet
        </button>
      </div>

      <nav aria-label="Sohbetler" className="min-h-24 flex-1 overflow-y-auto px-2 pb-2">
        <h2 className="px-2 pb-1 text-xs font-medium uppercase tracking-wide text-muted">
          Sohbetler
        </h2>
        {conversations.length === 0 ? (
          <p className="px-2 py-1 text-sm text-muted">Henüz sohbet yok.</p>
        ) : (
          <ul className="space-y-0.5">
            {conversations.map((c) => (
              <li
                key={c.id}
                className={`group flex items-center gap-1 rounded-md pr-1 ${
                  c.id === activeId ? "bg-raised" : "hover:bg-raised/60"
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelect(c.id)}
                  aria-current={c.id === activeId ? "true" : undefined}
                  title={c.title}
                  className="min-w-0 flex-1 truncate px-2 py-1.5 text-left text-sm"
                >
                  {c.title}
                </button>
                <span className="opacity-60 group-hover:opacity-100">
                  <ConfirmDeleteButton
                    label="Sohbeti sil"
                    onConfirm={() => onDeleteConversation(c.id)}
                  />
                </span>
              </li>
            ))}
          </ul>
        )}
      </nav>

      <section
        aria-label="Belgeler"
        className="flex max-h-[55%] flex-col border-t border-line px-3 pt-3 pb-3"
      >
        <h2 className="px-1 pb-2 text-xs font-medium uppercase tracking-wide text-muted">
          Belgeler{documents.length > 0 ? ` (${documents.length})` : ""}
        </h2>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            const files = Array.from(e.dataTransfer.files);
            if (files.length) onUpload(files);
          }}
          className={`rounded-md border border-dashed px-3 py-3 text-center text-xs ${
            dragging ? "border-accent bg-bubble" : "border-line"
          }`}
        >
          <input
            ref={inputRef}
            type="file"
            multiple
            accept={ACCEPTED_EXTENSIONS.join(",")}
            className="hidden"
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = "";
              if (files.length) onUpload(files);
            }}
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => inputRef.current?.click()}
            className="rounded-md border border-line bg-bg px-3 py-1.5 text-sm font-medium hover:bg-raised disabled:opacity-60"
          >
            {uploading ? "Yükleniyor…" : "Dosya seç"}
          </button>
          <p className="mt-2 text-muted">ya da dosyaları buraya sürükleyin</p>
          <p className="mt-1 text-muted">PDF, DOCX, TXT, MD ve görseller (OCR)</p>
        </div>

        {documentsError && (
          <p role="alert" className="mt-2 break-words text-xs text-danger">
            {documentsError}
          </p>
        )}

        {documents.length > 0 && (
          <ul className="mt-2 min-h-0 flex-1 space-y-1.5 overflow-y-auto">
            {documents.map((doc) => (
              <DocumentRow key={doc.id} doc={doc} onDelete={onDeleteDocument} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
