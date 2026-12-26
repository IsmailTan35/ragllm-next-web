import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/cn";
import { Icon, type IconName } from "./Icon";

/** Icon-only button. `label` is required: it becomes the aria-label and the tooltip. */
export function IconButton({
  icon,
  label,
  size = "md",
  tone = "neutral",
  className,
  type = "button",
  ...rest
}: {
  icon: IconName;
  label: string;
  size?: "sm" | "md";
  tone?: "neutral" | "danger";
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "aria-label" | "children">) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-md text-muted transition-colors",
        "hover:bg-raised disabled:cursor-not-allowed disabled:opacity-50",
        tone === "danger" ? "hover:text-danger" : "hover:text-fg",
        size === "sm" ? "size-7" : "size-9",
        className,
      )}
      {...rest}
    >
      <Icon name={icon} size={size === "sm" ? 15 : 18} />
    </button>
  );
}
