"use client";

import type { ReactNode } from "react";
import { Button } from "./Button";
import { Dialog } from "./Dialog";

/**
 * Onay penceresi: geri alınamayan ya da etkisi büyük işlemler için. Esc ve
 * "Vazgeç" kapatır; pencere açılınca odak kapatma düğmesine gider, yani
 * Enter yanlışlıkla onaylamaz. Odak tuzağı yerel <dialog>'dan gelir.
 */
export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel = "Onayla",
  cancelLabel = "Vazgeç",
  tone = "danger",
  busy = false,
  confirmDisabled = false,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  /** Neyin olacağını anlatan metin. */
  children?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "danger" | "primary";
  /** İşlem sürerken düğmeler kilitlenir. */
  busy?: boolean;
  /** Onay düğmesini kilitler (ör. seçim yapılmadan onaylanamayan pencereler). */
  confirmDisabled?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Dialog
      open={open}
      onClose={() => {
        if (!busy) onClose();
      }}
      title={title}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            {cancelLabel}
          </Button>
          <Button variant={tone} onClick={onConfirm} loading={busy} disabled={confirmDisabled}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      {children && <div className="space-y-2 px-4 py-3 text-sm break-words">{children}</div>}
    </Dialog>
  );
}
