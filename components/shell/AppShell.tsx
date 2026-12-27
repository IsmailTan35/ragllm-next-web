"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Dialog, IconButton, ToastProvider } from "@/components/ui";
import { HealthProvider, healthWarning, useHealth } from "./HealthProvider";
import { NavLinks } from "./NavLinks";
import { StatusIndicator } from "./StatusIndicator";
import { ThemeToggle } from "./ThemeToggle";

function Brand() {
  return (
    <Link href="/" className="rounded-sm px-1 text-base font-semibold">
      RagLLM
    </Link>
  );
}

function NavPanel({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <div className="flex h-full flex-col bg-panel">
      <div className="flex h-12 items-center px-3">
        <Brand />
      </div>
      <nav aria-label="Main navigation" className="min-h-0 flex-1 overflow-y-auto px-2 py-1">
        <NavLinks onNavigate={onNavigate} />
      </nav>
      <div className="space-y-3 border-t border-line p-3">
        <StatusIndicator />
        <ThemeToggle className="w-full" />
      </div>
    </div>
  );
}

function HealthBanner() {
  const { state } = useHealth();
  const warning = healthWarning(state);
  if (!warning) return null;
  return (
    <div
      role="status"
      className="border-b border-warn-line bg-warn-bg px-4 py-2 text-center text-sm text-warn-fg"
    >
      {warning}
    </div>
  );
}

/**
 * Application shell: persistent left navigation (a drawer menu on narrow screens),
 * status indicator, theme selection, notifications and the page area. Used once
 * in app/layout.tsx; pages return only their own content.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <HealthProvider>
      <ToastProvider>
        <div className="flex h-dvh overflow-hidden">
          <aside className="hidden w-56 shrink-0 border-r border-line md:block">
            <NavPanel />
          </aside>

          <Dialog
            open={menuOpen}
            onClose={() => setMenuOpen(false)}
            title="Navigation menu"
            placement="left"
            hideHeader
          >
            <NavPanel onNavigate={() => setMenuOpen(false)} />
          </Dialog>

          <div className="flex min-w-0 flex-1 flex-col">
            <header className="flex h-12 shrink-0 items-center gap-2 border-b border-line bg-panel px-2 md:hidden">
              <IconButton
                icon="menu"
                label="Open navigation menu"
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen(true)}
              />
              <Brand />
              <div className="ml-auto pr-2">
                <StatusIndicator compact />
              </div>
            </header>
            <HealthBanner />
            <main className="min-h-0 flex-1">{children}</main>
          </div>
        </div>
      </ToastProvider>
    </HealthProvider>
  );
}
