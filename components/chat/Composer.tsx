"use client";

import { useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui";

const MAX_LENGTH = 4000;

export default function Composer({
  streaming,
  disabled = false,
  onSend,
  onStop,
  footer,
}: {
  streaming: boolean;
  disabled?: boolean;
  /** If it returns false (e.g. an invalid value in the options) the text stays in the box. */
  onSend: (text: string) => boolean | void;
  onStop: () => void;
  /** Content added to the hint line below the box (e.g. active options). */
  footer?: ReactNode;
}) {
  const [text, setText] = useState("");
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const canSend = !streaming && !disabled && text.trim().length > 0;

  const submit = () => {
    if (!canSend) return;
    if (onSend(text.trim()) === false) return;
    setText("");
    if (areaRef.current) areaRef.current.style.height = "auto";
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className="mx-auto w-full max-w-3xl px-4 pb-4"
    >
      <div className="flex items-end gap-2 rounded-xl border border-line bg-panel p-2 focus-within:border-accent">
        <textarea
          ref={areaRef}
          value={text}
          rows={1}
          maxLength={MAX_LENGTH}
          aria-label="Message"
          placeholder="Ask a question about your documents…"
          onChange={(e) => {
            setText(e.target.value);
            e.target.style.height = "auto";
            e.target.style.height = `${Math.min(e.target.scrollHeight, 200)}px`;
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              submit();
            }
          }}
          className="max-h-[200px] min-h-9 flex-1 resize-none bg-transparent px-2 py-1.5 outline-none placeholder:text-muted"
        />
        {streaming ? (
          <Button variant="danger" icon="stop" onClick={onStop} aria-label="Stop generating the answer">
            Stop
          </Button>
        ) : (
          <Button type="submit" variant="primary" icon="send" disabled={!canSend}>
            Send
          </Button>
        )}
      </div>
      <p className="mt-1.5 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-center text-xs text-muted">
        <span>Enter sends, Shift+Enter adds a new line</span>
        {footer}
      </p>
    </form>
  );
}
