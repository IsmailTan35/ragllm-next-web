"use client";

import { useState } from "react";

/** İlk tıklama onay ister ("Sil?"), ikinci tıklama siler. Odak kaybında sıfırlanır. */
export default function ConfirmDeleteButton({
  label,
  onConfirm,
}: {
  label: string;
  onConfirm: () => void;
}) {
  const [armed, setArmed] = useState(false);

  return (
    <button
      type="button"
      aria-label={armed ? `${label} — onaylamak için tekrar tıklayın` : label}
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
        armed
          ? "shrink-0 rounded px-1.5 py-0.5 text-xs font-medium text-danger ring-1 ring-danger"
          : "shrink-0 rounded px-1.5 py-0.5 text-sm leading-none text-muted hover:bg-raised hover:text-danger"
      }
    >
      {armed ? "Sil?" : "✕"}
    </button>
  );
}
