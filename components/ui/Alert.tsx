import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { Icon } from "./Icon";

const TONES = {
  danger: "border-danger/40 bg-danger/8 text-danger",
  warn: "border-warn-line bg-warn-bg text-warn-fg",
  info: "border-line bg-panel text-fg",
} as const;

/** Sayfa içi kalıcı uyarı kutusu (geçici bildirimler için useToast kullanın). */
export function Alert({
  tone = "info",
  children,
  onDismiss,
  className,
}: {
  tone?: keyof typeof TONES;
  children: ReactNode;
  onDismiss?: () => void;
  className?: string;
}) {
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className={cn(
        "flex items-start gap-2 rounded-md border px-3 py-2 text-sm",
        TONES[tone],
        className,
      )}
    >
      <Icon name={tone === "info" ? "info" : "alert"} size={16} className="mt-0.5 shrink-0" />
      <div className="min-w-0 flex-1 break-words">{children}</div>
      {onDismiss && (
        <button
          type="button"
          aria-label="Uyarıyı kapat"
          onClick={onDismiss}
          className="shrink-0 rounded-sm opacity-70 hover:opacity-100"
        >
          <Icon name="close" size={14} />
        </button>
      )}
    </div>
  );
}
