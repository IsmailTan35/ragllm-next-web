"use client";

import { useRef, useState } from "react";

const MAX_LENGTH = 4000;

export default function Composer({
  streaming,
  onSend,
  onStop,
}: {
  streaming: boolean;
  onSend: (text: string) => void;
  onStop: () => void;
}) {
  const [text, setText] = useState("");
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const canSend = !streaming && text.trim().length > 0;

  const submit = () => {
    if (!canSend) return;
    onSend(text.trim());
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
          aria-label="Mesaj"
          placeholder="Belgeleriniz hakkında bir soru yazın…"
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
          <button
            type="button"
            onClick={onStop}
            className="h-9 shrink-0 rounded-lg border border-danger px-4 text-sm font-medium text-danger hover:bg-danger/10"
          >
            Durdur
          </button>
        ) : (
          <button
            type="submit"
            disabled={!canSend}
            className="h-9 shrink-0 rounded-lg bg-accent px-4 text-sm font-medium text-accent-fg hover:opacity-90 disabled:opacity-40"
          >
            Gönder
          </button>
        )}
      </div>
      <p className="mt-1.5 text-center text-xs text-muted">
        Enter gönderir, Shift+Enter satır atlar
      </p>
    </form>
  );
}
