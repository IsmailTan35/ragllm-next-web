"use client";

import { useEffect, useState, type MouseEvent, type ReactNode } from "react";
import {
  Badge,
  Button,
  ConfirmDialog,
  Icon,
  Input,
  Menu,
  Spinner,
  type MenuItem,
} from "@/components/ui";
import { cn } from "@/lib/cn";
import {
  errorMessage,
  isAbortError,
  searchConversations,
  type Conversation,
  type ConversationSearchItem,
  type ExportFormat,
} from "@/lib/api";

const SEARCH_DEBOUNCE_MS = 300;
const MIN_QUERY = 2;

/** Conversation actions the sidebar reports to ChatView. */
export type ConversationActions = {
  /** true on success. */
  rename: (id: string, title: string) => Promise<boolean>;
  setPinned: (id: string, pinned: boolean) => void;
  setArchived: (id: string, archived: boolean) => void;
  /** Generates a title from the first message with the LLM. */
  generateTitle: (id: string) => void;
  exportAs: (id: string, format: ExportFormat) => void;
  remove: (id: string) => void;
};

/** The backend searches by substring; highlighting works the same way (case-insensitive). */
function highlightNeedle(text: string, needle: string): ReactNode {
  if (!needle) return text;
  const lowerText = text.toLocaleLowerCase("tr");
  const lowerNeedle = needle.toLocaleLowerCase("tr");
  // Turkish lowercasing can change the string's length (İ → i̇); highlighting is skipped in that case.
  if (lowerText.length !== text.length) return text;
  const parts: ReactNode[] = [];
  let from = 0;
  for (;;) {
    const at = lowerText.indexOf(lowerNeedle, from);
    if (at < 0) break;
    if (at > from) parts.push(text.slice(from, at));
    parts.push(<mark key={at}>{text.slice(at, at + needle.length)}</mark>);
    from = at + needle.length;
  }
  if (from === 0) return text;
  if (from < text.length) parts.push(text.slice(from));
  return parts;
}

/** Leave modifier-key clicks (new tab etc.) to the browser; a plain click opens inside the app. */
function plainClick(e: MouseEvent<HTMLAnchorElement>): boolean {
  return !(e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0);
}

function RenameInput({
  initial,
  onSubmit,
  onCancel,
}: {
  initial: string;
  onSubmit: (title: string) => void;
  onCancel: () => void;
}) {
  const [text, setText] = useState(initial);
  const commit = () => {
    const title = text.trim();
    if (!title || title === initial) onCancel();
    else onSubmit(title);
  };
  return (
    <Input
      autoFocus
      value={text}
      maxLength={200}
      aria-label="New conversation title"
      onChange={(e) => setText(e.target.value)}
      onFocus={(e) => e.target.select()}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          commit();
        } else if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          onCancel();
        }
      }}
      className="my-0.5 h-8 min-w-0 flex-1 px-2"
    />
  );
}

/**
 * Conversation history: new conversation, search (title and message text),
 * archive view and a per-conversation action menu (pin, rename, generate
 * title, archive, export, delete).
 */
export default function ConversationList({
  conversations,
  activeId,
  loading,
  archivedView,
  busyId,
  onToggleArchived,
  onNewChat,
  onSelect,
  actions,
}: {
  conversations: Conversation[];
  activeId: string | null;
  loading: boolean;
  /** true: only archived conversations are listed. */
  archivedView: boolean;
  /** The conversation with an operation in progress (e.g. a title is being generated). */
  busyId: string | null;
  onToggleArchived: (archived: boolean) => void;
  onNewChat: () => void;
  onSelect: (id: string) => void;
  actions: ConversationActions;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<ConversationSearchItem[] | null>(null);
  const [resultTotal, setResultTotal] = useState(0);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Conversation | null>(null);

  const needle = query.trim();
  const searchActive = needle.length >= MIN_QUERY;

  useEffect(() => {
    if (needle.length < MIN_QUERY) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const data = await searchConversations(needle, { limit: 30 }, controller.signal);
        if (controller.signal.aborted) return;
        setResults(data.items);
        setResultTotal(data.total);
        setSearchError(null);
      } catch (err) {
        if (isAbortError(err) || controller.signal.aborted) return;
        setResults(null);
        setSearchError(errorMessage(err));
      } finally {
        if (!controller.signal.aborted) setSearching(false);
      }
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [needle]);

  const changeQuery = (value: string) => {
    setQuery(value);
    const active = value.trim().length >= MIN_QUERY;
    setSearching(active);
    if (!active) {
      setResults(null);
      setSearchError(null);
    }
  };

  const menuItems = (c: Conversation): MenuItem[] => [
    {
      key: "pin",
      icon: "pin",
      label: c.pinned ? "Unpin" : "Pin",
      onSelect: () => actions.setPinned(c.id, !c.pinned),
    },
    { key: "rename", icon: "edit", label: "Rename", onSelect: () => setRenamingId(c.id) },
    {
      key: "title",
      icon: "sparkles",
      label: "Generate title (LLM)",
      disabled: busyId === c.id,
      onSelect: () => actions.generateTitle(c.id),
    },
    {
      key: "archive",
      icon: "archive",
      label: c.archived ? "Unarchive" : "Archive",
      onSelect: () => actions.setArchived(c.id, !c.archived),
    },
    { key: "sep-export", separator: true },
    {
      key: "markdown",
      icon: "download",
      label: "Download as Markdown",
      onSelect: () => actions.exportAs(c.id, "markdown"),
    },
    {
      key: "json",
      icon: "download",
      label: "Download as JSON",
      onSelect: () => actions.exportAs(c.id, "json"),
    },
    { key: "sep-delete", separator: true },
    { key: "delete", icon: "trash", label: "Delete", tone: "danger", onSelect: () => setDeleteTarget(c) },
  ];

  const row = (c: Conversation, extra?: ReactNode) => {
    const active = c.id === activeId;
    const renaming = renamingId === c.id;
    return (
      <li
        key={c.id}
        className={cn("group rounded-md", active ? "bg-raised" : "hover:bg-raised/60")}
      >
        <div className="flex items-center gap-1 pr-1">
          {renaming ? (
            <div className="flex min-w-0 flex-1 pl-1">
              <RenameInput
                initial={c.title}
                onCancel={() => setRenamingId(null)}
                onSubmit={(title) => {
                  setRenamingId(null);
                  void actions.rename(c.id, title);
                }}
              />
            </div>
          ) : (
            <a
              href={`/?c=${c.id}`}
              onClick={(e) => {
                if (!plainClick(e)) return;
                e.preventDefault();
                onSelect(c.id);
              }}
              aria-current={active ? "page" : undefined}
              title={c.title}
              className="flex min-w-0 flex-1 items-center gap-1.5 rounded-md px-2 py-1.5 text-sm"
            >
              {c.pinned && (
                <span className="shrink-0 text-accent" title="Pinned">
                  <Icon name="pin" size={13} />
                  <span className="sr-only">Pinned: </span>
                </span>
              )}
              <span className="min-w-0 flex-1 truncate">{c.title}</span>
              {busyId === c.id && <Spinner size={12} label="Working" />}
              {c.archived && !archivedView && <Badge className="shrink-0">Archived</Badge>}
              {c.message_count != null && (
                <span
                  className="shrink-0 text-xs text-muted tabular-nums"
                  title={`${c.message_count} ${c.message_count === 1 ? "message" : "messages"}`}
                  aria-label={`${c.message_count} ${c.message_count === 1 ? "message" : "messages"}`}
                >
                  {c.message_count}
                </span>
              )}
            </a>
          )}
          {!renaming && (
            <Menu
              label={`Conversation actions: ${c.title}`}
              items={menuItems(c)}
              className="opacity-60 group-focus-within:opacity-100 group-hover:opacity-100 aria-expanded:opacity-100"
            />
          )}
        </div>
        {extra}
      </li>
    );
  };

  return (
    <div className="flex h-full flex-col">
      <div className="space-y-2 p-3">
        <Button variant="primary" icon="plus" onClick={onNewChat} className="w-full">
          New conversation
        </Button>
        <div className="relative">
          <Icon
            name="search"
            size={15}
            className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted"
          />
          <Input
            type="search"
            value={query}
            onChange={(e) => changeQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape" && query) {
                e.preventDefault();
                e.stopPropagation();
                changeQuery("");
              }
            }}
            placeholder="Search conversations…"
            aria-label="Search conversations (title and message text)"
            className="h-8 pl-8"
          />
        </div>
      </div>

      <nav aria-label="Conversation history" className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {searchActive ? (
          <>
            <h2 className="flex items-center gap-2 px-2 pb-1 text-xs font-medium tracking-wide text-muted uppercase">
              Search results
              {searching && <Spinner size={11} label="Searching" />}
            </h2>
            {searchError ? (
              <p role="alert" className="px-2 py-1 text-sm text-danger">
                Search failed: {searchError}
              </p>
            ) : results === null ? (
              <p className="px-2 py-1 text-sm text-muted">Searching…</p>
            ) : results.length === 0 ? (
              <p className="px-2 py-1 text-sm text-muted">No matches for “{needle}”.</p>
            ) : (
              <>
                <ul className="space-y-0.5">
                  {results.map((item) =>
                    row(
                      item,
                      (item.matches.length > 0 || item.title_match) && (
                        <a
                          href={`/?c=${item.id}`}
                          tabIndex={-1}
                          onClick={(e) => {
                            if (!plainClick(e)) return;
                            e.preventDefault();
                            onSelect(item.id);
                          }}
                          className="block space-y-1 px-2 pb-2 text-xs text-muted"
                        >
                          {item.title_match && item.matches.length === 0 && <span>Matched in the title</span>}
                          {item.matches.map((match) => (
                            <span key={match.message_id} className="block leading-snug break-words">
                              <span className="font-medium">
                                {match.role === "user" ? "You" : "Assistant"}:
                              </span>{" "}
                              {highlightNeedle(match.snippet, needle)}
                            </span>
                          ))}
                          {item.match_count > item.matches.length && (
                            <span className="block">
                              +{item.match_count - item.matches.length} more{" "}
                              {item.match_count - item.matches.length === 1 ? "match" : "matches"}
                            </span>
                          )}
                        </a>
                      ),
                    ),
                  )}
                </ul>
                {resultTotal > results.length && (
                  <p className="px-2 pt-2 text-xs text-muted">
                    Showing the first {results.length} of {resultTotal} results.
                  </p>
                )}
              </>
            )}
          </>
        ) : (
          <>
            <h2 className="px-2 pb-1 text-xs font-medium tracking-wide text-muted uppercase">
              {archivedView ? "Archived conversations" : "Conversations"}
            </h2>
            {conversations.length === 0 ? (
              <p className="px-2 py-1 text-sm text-muted">
                {loading
                  ? "Loading…"
                  : archivedView
                    ? "No archived conversations."
                    : "No conversations yet."}
              </p>
            ) : (
              <ul className="space-y-0.5">{conversations.map((c) => row(c))}</ul>
            )}
          </>
        )}
      </nav>

      <div className="border-t border-line p-2">
        <button
          type="button"
          aria-pressed={archivedView}
          onClick={() => onToggleArchived(!archivedView)}
          className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm text-muted transition-colors hover:bg-raised hover:text-fg"
        >
          <Icon name={archivedView ? "chat" : "archive"} size={15} />
          {archivedView ? "Back to active conversations" : "Show archive"}
        </button>
      </div>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete conversation"
        confirmLabel="Delete conversation"
        onConfirm={() => {
          if (deleteTarget) actions.remove(deleteTarget.id);
          setDeleteTarget(null);
        }}
        onClose={() => setDeleteTarget(null)}
      >
        <p>
          <span className="font-medium">“{deleteTarget?.title}”</span> will be permanently
          deleted. Its messages, answer versions, feedback and traces are deleted too. This cannot be
          undone.
        </p>
        <p className="text-muted">If you want to keep it, you can archive it instead.</p>
      </ConfirmDialog>
    </div>
  );
}
