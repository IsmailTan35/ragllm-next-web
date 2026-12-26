"use client";

import { useId } from "react";
import { cn } from "@/lib/cn";

/** Single selection with side-by-side buttons for a small number of options (radio group). */
export function Segmented<T extends string>({
  label,
  value,
  onChange,
  options,
  className,
}: {
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: ReadonlyArray<{ value: T; label: string; title?: string }>;
  className?: string;
}) {
  const name = useId();
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn("flex h-9 rounded-md border border-line bg-panel p-0.5", !/(^|\s)w-/.test(className ?? "") && "w-fit", className)}
    >
      {options.map((option) => (
        <label
          key={option.value}
          title={option.title}
          className={cn(
            "relative inline-flex flex-1 items-center justify-center rounded-sm px-3 text-sm font-medium transition-colors",
            "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent",
            option.value === value ? "bg-bg text-fg shadow-sm" : "text-muted hover:text-fg",
          )}
        >
          <input
            type="radio"
            name={name}
            value={option.value}
            checked={option.value === value}
            onChange={() => onChange(option.value)}
            className="sr-only"
          />
          {option.label}
        </label>
      ))}
    </div>
  );
}
