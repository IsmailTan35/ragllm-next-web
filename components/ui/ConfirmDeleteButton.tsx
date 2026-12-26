"use client";

import { useEffect, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { buttonClasses } from "./Button";
import { Icon } from "./Icon";

const DISARM_MS = 4000;

/**
 * İki tıklamalı silme onayı. İlk tıklama düğmeyi "kurar" ve onay metnini
 * gösterir, ikinci tıklama `onConfirm` çağırır. Odak kaybında ya da birkaç
 * saniye sonra kendiliğinden sıfırlanır.
 *
 * `children` verilmezse yalnızca çöp kutusu simgesi (satır içi kullanım),
 * verilirse metinli düğme (ör. "Seçilenleri sil") olur.
 */
export function ConfirmDeleteButton({
  label,
  onConfirm,
  confirmText = "Sil?",
  disabled,
  children,
  className,
}: {
  /** Erişilebilir ad, ör. "Belgeyi sil". */
  label: string;
  onConfirm: () => void;
  confirmText?: string;
  disabled?: boolean;
  children?: ReactNode;
  className?: string;
}) {
  const [armed, setArmed] = useState(false);

  useEffect(() => {
    if (!armed) return;
    const timer = setTimeout(() => setArmed(false), DISARM_MS);
    return () => clearTimeout(timer);
  }, [armed]);

  const compact = children == null;

  return (
    <button
      type="button"
      disabled={disabled}
      aria-label={armed ? `${label}: onaylamak için tekrar tıklayın` : label}
      title={armed ? "Onaylamak için tekrar tıklayın" : label}
      onClick={(e) => {
        e.stopPropagation();
        if (armed) {
          setArmed(false);
          onConfirm();
        } else {
          setArmed(true);
        }
      }}
      onBlur={() => setArmed(false)}
      className={
        compact
          ? cn(
              "inline-flex h-7 shrink-0 items-center justify-center rounded-md text-xs font-medium transition-colors",
              "disabled:cursor-not-allowed disabled:opacity-50",
              armed
                ? "bg-danger/10 px-2 text-danger ring-1 ring-danger"
                : "w-7 text-muted hover:bg-raised hover:text-danger",
              className,
            )
          : buttonClasses("danger", "sm", cn(armed && "bg-danger/10 ring-1 ring-danger", className))
      }
    >
      {armed ? confirmText : compact ? <Icon name="trash" size={15} /> : children}
    </button>
  );
}
