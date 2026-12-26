import { cn } from "@/lib/cn";
import type { DocumentInfo, DocumentStage } from "@/lib/api";
import { STAGE_LABELS } from "./labels";

/** Stage, detail and progress bar of the document being processed. */
export function StageProgress({
  doc,
  className,
}: {
  doc: Pick<DocumentInfo, "stage" | "progress" | "stage_detail" | "filename">;
  className?: string;
}) {
  const stage = doc.stage ? (STAGE_LABELS[doc.stage as DocumentStage] ?? doc.stage) : "İşleniyor";
  const known = typeof doc.progress === "number";
  const percent = known ? Math.max(0, Math.min(100, doc.progress ?? 0)) : 0;
  return (
    <div className={cn("min-w-32", className)}>
      <div className="flex items-baseline justify-between gap-2 text-xs text-muted">
        <span className="truncate">
          {/* If the detail starts with the stage name ("OCR: sayfa 2/3") the name is not repeated. */}
          {doc.stage_detail?.toLocaleLowerCase("tr").startsWith(stage.toLocaleLowerCase("tr"))
            ? doc.stage_detail
            : `${stage}${doc.stage_detail ? ` · ${doc.stage_detail}` : ""}`}
        </span>
        {known && <span className="shrink-0 tabular-nums">%{percent}</span>}
      </div>
      <div
        role="progressbar"
        aria-label={`${doc.filename}: ${stage}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={known ? percent : undefined}
        aria-valuetext={known ? `${stage}, yüzde ${percent}` : stage}
        className="mt-1 h-1.5 overflow-hidden rounded-full bg-raised"
      >
        <div
          className={cn(
            "h-full rounded-full bg-accent transition-[width] duration-300",
            !known && "typing-dot w-full",
          )}
          style={known ? { width: `${Math.max(percent, 2)}%` } : undefined}
        />
      </div>
    </div>
  );
}
