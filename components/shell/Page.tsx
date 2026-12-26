import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * Standard page layout: title, description, actions on the right and scrollable
 * content. Pages that build their own layout (e.g. chat) do not have to use
 * this; the <main> area is full height.
 */
export function Page({
  title,
  description,
  actions,
  width = "wide",
  children,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  /** "wide": for tables; "narrow": for form and reading pages. */
  width?: "wide" | "narrow";
  children: ReactNode;
}) {
  return (
    <div className="h-full overflow-y-auto">
      <div
        className={cn(
          "mx-auto flex w-full flex-col gap-5 px-4 py-6 md:px-6",
          width === "wide" ? "max-w-6xl" : "max-w-3xl",
        )}
      >
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-xl font-semibold">{title}</h1>
            {description && <p className="mt-1 text-sm text-muted">{description}</p>}
          </div>
          {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
        </header>
        {children}
      </div>
    </div>
  );
}
