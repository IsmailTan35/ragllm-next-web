import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * Standart sayfa düzeni: başlık, açıklama, sağda eylemler ve kaydırılabilir
 * içerik. Kendi düzenini kuran sayfalar (ör. sohbet) bunu kullanmak zorunda
 * değil; <main> alanı tam yüksekliktedir.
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
  /** "wide": tablolar için; "narrow": form ve okuma sayfaları için. */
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
