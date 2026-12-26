"use client";

import { Button, ConfirmDeleteButton } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { Conversation } from "@/lib/api";

/** Sohbet geçmişi: yeni sohbet düğmesi ve silinebilir sohbet listesi. */
export default function ConversationList({
  conversations,
  activeId,
  loading,
  onNewChat,
  onSelect,
  onDelete,
}: {
  conversations: Conversation[];
  activeId: string | null;
  loading: boolean;
  onNewChat: () => void;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
}) {
  return (
    <div className="flex h-full flex-col">
      <div className="p-3">
        <Button variant="primary" icon="plus" onClick={onNewChat} className="w-full">
          Yeni sohbet
        </Button>
      </div>
      <nav aria-label="Sohbet geçmişi" className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        <h2 className="px-2 pb-1 text-xs font-medium tracking-wide text-muted uppercase">
          Sohbetler
        </h2>
        {conversations.length === 0 ? (
          <p className="px-2 py-1 text-sm text-muted">
            {loading ? "Yükleniyor…" : "Henüz sohbet yok."}
          </p>
        ) : (
          <ul className="space-y-0.5">
            {conversations.map((c) => (
              <li
                key={c.id}
                className={cn(
                  "group flex items-center gap-1 rounded-md pr-1",
                  c.id === activeId ? "bg-raised" : "hover:bg-raised/60",
                )}
              >
                <a
                  href={`/?c=${c.id}`}
                  onClick={(e) => {
                    // Değiştirici tuşla tıklama (yeni sekme vb.) tarayıcıya kalsın.
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                    e.preventDefault();
                    onSelect(c.id);
                  }}
                  aria-current={c.id === activeId ? "page" : undefined}
                  title={c.title}
                  className="min-w-0 flex-1 truncate rounded-md px-2 py-1.5 text-sm"
                >
                  {c.title}
                </a>
                <span className="opacity-60 group-focus-within:opacity-100 group-hover:opacity-100">
                  <ConfirmDeleteButton label="Sohbeti sil" onConfirm={() => onDelete(c.id)} />
                </span>
              </li>
            ))}
          </ul>
        )}
      </nav>
    </div>
  );
}
