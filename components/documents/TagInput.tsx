"use client";

import { useId, useState } from "react";
import { Icon } from "@/components/ui";
import { cn } from "@/lib/cn";

const MAX_TAG_LENGTH = 64;
const MAX_TAGS = 50;

/** Adds the tag to the list: trims it and drops case-insensitive duplicates (same rule as the backend). */
export function addTag(tags: string[], raw: string): string[] {
  const tag = raw.trim().slice(0, MAX_TAG_LENGTH);
  if (!tag || tags.length >= MAX_TAGS) return tags;
  const key = tag.toLocaleLowerCase("tr");
  if (tags.some((t) => t.toLocaleLowerCase("tr") === key)) return tags;
  return [...tags, tag];
}

/**
 * Tag editor: Enter or comma adds, Backspace in an empty field deletes the
 * last tag. `suggestions` are offered as suggestions while typing.
 */
export function TagInput({
  label,
  value,
  onChange,
  suggestions = [],
  disabled,
  placeholder = "Etiket yazıp Enter'a basın",
  className,
}: {
  /** Accessible name. */
  label: string;
  value: string[];
  onChange: (tags: string[]) => void;
  suggestions?: string[];
  disabled?: boolean;
  placeholder?: string;
  className?: string;
}) {
  const listId = useId();
  const [draft, setDraft] = useState("");

  const commit = (text: string) => {
    let next = value;
    for (const part of text.split(",")) next = addTag(next, part);
    if (next !== value) onChange(next);
    setDraft("");
  };

  const used = new Set(value.map((t) => t.toLocaleLowerCase("tr")));

  return (
    <div
      className={cn(
        "flex min-h-9 flex-wrap items-center gap-1.5 rounded-md border border-line bg-bg px-2 py-1 text-sm",
        "focus-within:border-accent",
        disabled && "opacity-50",
        className,
      )}
    >
      {value.map((tag) => (
        <span
          key={tag}
          className="inline-flex items-center gap-1 rounded-sm bg-raised py-0.5 pr-1 pl-1.5 text-xs font-medium"
        >
          {tag}
          <button
            type="button"
            disabled={disabled}
            aria-label={`${tag} etiketini kaldır`}
            onClick={() => onChange(value.filter((t) => t !== tag))}
            className="rounded-sm text-muted hover:text-danger"
          >
            <Icon name="close" size={12} />
          </button>
        </span>
      ))}
      <input
        type="text"
        value={draft}
        disabled={disabled}
        aria-label={label}
        list={listId}
        maxLength={MAX_TAG_LENGTH}
        placeholder={value.length ? "" : placeholder}
        onChange={(e) => {
          const text = e.target.value;
          if (text.includes(",")) commit(text);
          else setDraft(text);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            // Let Enter submit the form when the field is empty; when filled it adds the tag.
            if (!draft.trim()) return;
            e.preventDefault();
            commit(draft);
          } else if (e.key === "Backspace" && !draft && value.length) {
            onChange(value.slice(0, -1));
          }
        }}
        onBlur={() => {
          if (draft.trim()) commit(draft);
        }}
        className="h-6 min-w-24 flex-1 bg-transparent text-sm placeholder:text-muted focus-visible:outline-none"
      />
      <datalist id={listId}>
        {suggestions
          .filter((s) => !used.has(s.toLocaleLowerCase("tr")))
          .map((s) => (
            <option key={s} value={s} />
          ))}
      </datalist>
    </div>
  );
}
