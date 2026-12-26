import { Badge, type BadgeTone } from "@/components/ui";
import type { DocumentStatus } from "@/lib/api";

export const STATUS_LABELS: Record<DocumentStatus, string> = {
  ready: "Hazır",
  processing: "İşleniyor",
  failed: "Hata",
};

const TONES: Record<DocumentStatus, BadgeTone> = {
  ready: "ok",
  processing: "accent",
  failed: "danger",
};

export function StatusBadge({ status }: { status: DocumentStatus }) {
  return (
    <Badge tone={TONES[status] ?? "neutral"}>
      {status === "processing" && (
        <span className="typing-dot inline-block size-1.5 rounded-full bg-accent" />
      )}
      {STATUS_LABELS[status] ?? status}
    </Badge>
  );
}
