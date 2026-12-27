"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { cn } from "@/lib/cn";
import { Icon, type IconName } from "./Icon";

export type MenuItem =
  | {
      key: string;
      label: string;
      icon?: IconName;
      tone?: "danger";
      disabled?: boolean;
      onSelect: () => void;
    }
  | { key: string; separator: true };

const MENU_WIDTH = 216;
const ITEM_HEIGHT = 34;
const EDGE = 8;

/**
 * Dropdown action menu. The button carries `aria-haspopup="menu"`; on open the first
 * item is focused. Arrow keys, Home and End move between items; Esc or an outside
 * click closes it and returns focus to the button. The menu is rendered with
 * `position: fixed`, so scrollable lists do not clip it.
 */
export function Menu({
  label,
  icon = "more",
  items,
  size = "sm",
  className,
}: {
  /** Accessible name of the button, e.g. "Conversation actions". */
  label: string;
  icon?: IconName;
  items: MenuItem[];
  size?: "sm" | "md";
  className?: string;
}) {
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const open = position !== null;

  const close = (refocus: boolean) => {
    setPosition(null);
    if (refocus) buttonRef.current?.focus();
  };

  const toggle = () => {
    if (open) {
      close(false);
      return;
    }
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) return;
    const height = items.reduce((sum, item) => sum + ("separator" in item ? 9 : ITEM_HEIGHT), 10);
    const left = Math.min(
      Math.max(EDGE, rect.right - MENU_WIDTH),
      window.innerWidth - MENU_WIDTH - EDGE,
    );
    const below = rect.bottom + 4;
    const top =
      below + height > window.innerHeight - EDGE ? Math.max(EDGE, rect.top - height - 4) : below;
    setPosition({ top, left });
  };

  useEffect(() => {
    if (!open) return;
    menuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')?.focus();

    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (menuRef.current?.contains(target) || buttonRef.current?.contains(target)) return;
      setPosition(null);
    };
    const dismiss = () => setPosition(null);
    document.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("resize", dismiss);
    window.addEventListener("scroll", dismiss, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("resize", dismiss);
      window.removeEventListener("scroll", dismiss, true);
    };
  }, [open]);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      // Inside a <dialog>, Esc should not close the dialog as well.
      e.preventDefault();
      e.stopPropagation();
      close(true);
      return;
    }
    if (e.key === "Tab") {
      close(false);
      return;
    }
    const entries = Array.from(
      e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)'),
    );
    if (entries.length === 0) return;
    const index = entries.indexOf(document.activeElement as HTMLButtonElement);
    let next = index;
    if (e.key === "ArrowDown") next = (index + 1) % entries.length;
    else if (e.key === "ArrowUp") next = (index - 1 + entries.length) % entries.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = entries.length - 1;
    else return;
    e.preventDefault();
    entries[next].focus();
  };

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={(e) => {
          e.stopPropagation();
          toggle();
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && !open) {
            e.preventDefault();
            toggle();
          }
        }}
        className={cn(
          "inline-flex shrink-0 items-center justify-center rounded-md text-muted transition-colors",
          "hover:bg-raised hover:text-fg aria-expanded:bg-raised aria-expanded:text-fg",
          size === "sm" ? "size-7" : "size-9",
          className,
        )}
      >
        <Icon name={icon} size={size === "sm" ? 16 : 18} />
      </button>
      {position && (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label={label}
          onKeyDown={onKeyDown}
          style={{ top: position.top, left: position.left, width: MENU_WIDTH }}
          className="fixed z-50 rounded-lg border border-line bg-bg p-1 text-fg shadow-pop"
        >
          {items.map((item) =>
            "separator" in item ? (
              <div key={item.key} role="separator" className="my-1 border-t border-line" />
            ) : (
              <button
                key={item.key}
                type="button"
                role="menuitem"
                tabIndex={-1}
                disabled={item.disabled}
                onClick={(e) => {
                  e.stopPropagation();
                  close(true);
                  item.onSelect();
                }}
                className={cn(
                  "flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-sm",
                  "hover:bg-raised focus-visible:bg-raised disabled:cursor-not-allowed disabled:opacity-50",
                  item.tone === "danger" && "text-danger",
                )}
              >
                {item.icon && <Icon name={item.icon} size={15} className="shrink-0" />}
                <span className="min-w-0 flex-1 truncate">{item.label}</span>
              </button>
            ),
          )}
        </div>
      )}
    </>
  );
}
