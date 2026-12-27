"use client";

import type { ReactNode } from "react";
import { Button } from "./Button";
import { Dialog } from "./Dialog";

/**
 * Confirmation dialog: for irreversible or high-impact operations. Esc and
 * "Cancel" close it; when the dialog opens focus goes to the close button, so
 * Enter does not confirm by accident. The focus trap comes from the native <dialog>.
 */
export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  tone = "danger",
  busy = false,
  confirmDisabled = false,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  /** Text describing what will happen. */
  children?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "danger" | "primary";
  /** Buttons are locked while the operation is in progress. */
  busy?: boolean;
  /** Locks the confirm button (e.g. dialogs that cannot be confirmed before a choice is made). */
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
