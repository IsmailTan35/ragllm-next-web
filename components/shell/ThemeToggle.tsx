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
  { value: "light", label: "Açık", title: "Açık tema" },
  { value: "dark", label: "Koyu", title: "Koyu tema" },
  { value: "system", label: "Sistem", title: "İşletim sistemi ayarını izle" },
];

/** Açık / koyu / sistem seçimi. Tercih localStorage'da saklanır. */
export function ThemeToggle({ className }: { className?: string }) {
  const preference = useSyncExternalStore<ThemePreference>(
    subscribe,
    readThemePreference,
    () => "system",
  );

  // Geliştirmede Strict Mode <html> özniteliklerini sıfırlar; yeniden uygula.
  // "system" seçiliyken işletim sistemi teması değişirse de izle.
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
      // depolama kapalı: tercih yalnızca bu oturumda geçerli olmaz
    }
    applyTheme(next);
    listeners.forEach((listener) => listener());
  };

  return (
    <Segmented
      label="Tema"
      value={preference}
      onChange={setPreference}
      options={OPTIONS}
      className={className}
    />
  );
}
