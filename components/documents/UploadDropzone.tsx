"use client";

import { useRef, useState } from "react";
import { Button, Icon } from "@/components/ui";
import { cn } from "@/lib/cn";
import { ACCEPTED_EXTENSIONS } from "@/lib/api";

/** Dosya seçme düğmesi ve sürükle-bırak alanı. Uzantı denetimini çağıran yapar. */
export default function UploadDropzone({
  uploading,
  onFiles,
}: {
  uploading: boolean;
  onFiles: (files: File[]) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        const files = Array.from(e.dataTransfer.files);
        if (files.length) onFiles(files);
      }}
      className={cn(
        "flex flex-col items-center gap-2 rounded-lg border border-dashed px-4 py-6 text-center text-sm transition-colors sm:flex-row sm:text-left",
        dragging ? "border-accent bg-bubble" : "border-line bg-panel",
      )}
    >
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-raised text-muted">
        <Icon name="upload" size={20} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-medium">
          {dragging ? "Yüklemek için bırakın" : "Dosyaları buraya sürükleyin ya da seçin"}
        </p>
        <p className="mt-0.5 text-xs text-muted">
          PDF, DOCX, TXT, MD ve görseller (OCR). Birden çok dosya seçilebilir.
        </p>
      </div>
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={ACCEPTED_EXTENSIONS.join(",")}
        className="hidden"
        aria-hidden="true"
        tabIndex={-1}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (files.length) onFiles(files);
        }}
      />
      <Button
        variant="primary"
        icon="upload"
        loading={uploading}
        onClick={() => inputRef.current?.click()}
      >
        {uploading ? "Yükleniyor…" : "Dosya seç"}
      </Button>
    </div>
  );
}
