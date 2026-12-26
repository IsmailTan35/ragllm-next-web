"use client";

import { useRef, useState } from "react";
import { Button, Icon } from "@/components/ui";
import { cn } from "@/lib/cn";
import { ACCEPTED_EXTENSIONS } from "@/lib/api";

/** File picker button and drag-and-drop area. The caller does the extension and size checks. */
export default function UploadDropzone({
  uploading,
  onFiles,
  extensions = ACCEPTED_EXTENSIONS,
  maxUploadMb,
}: {
  uploading: boolean;
  onFiles: (files: File[]) => void;
  /** Accepted extensions, with the dot (".pdf"). */
  extensions?: readonly string[];
  maxUploadMb?: number;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        if (!uploading) setDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        if (uploading) return;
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
          PDF, DOCX, PPTX, XLSX, CSV, HTML, EPUB, EML, TXT, MD ve görseller (OCR). Birden çok dosya
          seçilebilir{maxUploadMb ? `; dosya başına en çok ${maxUploadMb} MB` : ""}.
        </p>
        <p className="mt-0.5 text-xs break-words text-muted">
          <span className="sr-only">Kabul edilen uzantılar: </span>
          {extensions.join(" ")}
        </p>
      </div>
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={extensions.join(",")}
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
