"use client";

import type { ReactNode } from "react";
import { Button, Dialog } from "@/components/ui";

/**
 * Yıkıcı ya da geri alınamayan işlemler için onay penceresi. Esc ve
 * arka plana tıklama vazgeçer; odak "Vazgeç" düğmesinde başlar ki Enter
 * yanlışlıkla onaylamasın.
 */
export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel,
  tone = "danger",
  busy = false,
  confirmDisabled = false,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  children?: ReactNode;
  confirmLabel: string;
  tone?: "danger" | "primary";
  busy?: boolean;
  confirmDisabled?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Dialog
      open={open}
      onClose={busy ? () => {} : onClose}
      title={title}
      footer={
        <>
          <Button autoFocus onClick={onClose} disabled={busy}>
            Vazgeç
          </Button>
          <Button
            variant={tone === "danger" ? "danger" : "primary"}
            loading={busy}
            disabled={confirmDisabled}
            onClick={onConfirm}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="space-y-3 p-4 text-sm">{children}</div>
    </Dialog>
  );
}
