import { cn } from "@/lib/cn";

const TONES = {
  accent: "bg-accent",
  ok: "bg-ok",
  warn: "bg-warn",
  danger: "bg-danger",
  muted: "bg-muted",
} as const;

/**
 * Horizontal progress / ratio bar. `value` is between 0 and 1; if `null`,
 * indeterminate progress (unknown percentage) is shown.
 */
export function ProgressBar({
  value,
  label,
  tone = "accent",
  className,
}: {
  value: number | null;
  /** For screen readers, e.g. "İndirme ilerlemesi". */
  label: string;
  tone?: keyof typeof TONES;
  className?: string;
}) {
  const ratio = value == null ? null : Math.min(Math.max(value, 0), 1);
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={ratio == null ? undefined : Math.round(ratio * 100)}
      className={cn("h-2 w-full overflow-hidden rounded-full bg-raised", className)}
    >
      <div
        className={cn(
          "h-full rounded-full transition-[width]",
          TONES[tone],
          ratio == null && "typing-dot w-full opacity-60",
        )}
        style={ratio == null ? undefined : { width: `${ratio * 100}%` }}
      />
    </div>
  );
}
