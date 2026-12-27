"use client";

import { useLayoutEffect, useSyncExternalStore } from "react";
import { Segmented } from "@/components/ui";
import {
  applyTheme,
  readThemePreference,
  THEME_STORAGE_KEY,
  type ThemePreference,
} from "@/lib/theme";

const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

const OPTIONS: ReadonlyArray<{ value: ThemePreference; label: string; title: string }> = [
  { value: "light", label: "Light", title: "Light theme" },
  { value: "dark", label: "Dark", title: "Dark theme" },
  { value: "system", label: "System", title: "Follow the operating system setting" },
];

/** Light / dark / system selection. The preference is stored in localStorage. */
export function ThemeToggle({ className }: { className?: string }) {
  const preference = useSyncExternalStore<ThemePreference>(
    subscribe,
    readThemePreference,
    () => "system",
  );

  // In development Strict Mode resets the <html> attributes; reapply.
  // Also watch for OS theme changes while "system" is selected.
  useLayoutEffect(() => {
    applyTheme(preference);
    if (preference !== "system") return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => applyTheme("system");
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, [preference]);

  const setPreference = (next: ThemePreference) => {
    try {
      if (next === "system") window.localStorage.removeItem(THEME_STORAGE_KEY);
      else window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // storage unavailable: the preference only applies to this session
    }
    applyTheme(next);
    listeners.forEach((listener) => listener());
  };

  return (
    <Segmented
      label="Theme"
      value={preference}
      onChange={setPreference}
      options={OPTIONS}
      className={className}
    />
  );
}
