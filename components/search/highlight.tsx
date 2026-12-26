import type { ReactNode } from "react";

/** Sorgudaki kelimeler (en az 2 karakter, yinelenenler atılır, uzun olan önce). */
export function queryTerms(query: string): string[] {
  const words = query
    .toLocaleLowerCase("tr")
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length >= 2);
  return [...new Set(words)].sort((a, b) => b.length - a.length);
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Metindeki sorgu kelimelerini <mark> ile sarar. Eşleşme büyük/küçük harfe
 * duyarsızdır ve kelime başından aranır ("iade" → "iadeler"); Türkçe ekler
 * yüzünden kelimenin tamamı değil, yalnızca eşleşen kısım vurgulanır.
 */
export function highlight(text: string, terms: string[]): ReactNode {
  if (!terms.length) return text;
  const pattern = new RegExp(
    `(?<![\\p{L}\\p{N}])(${terms.map(escapeRegExp).join("|")})`,
    "giu",
  );
  const parts: ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    const start = match.index;
    if (start > last) parts.push(text.slice(last, start));
    parts.push(<mark key={start}>{match[0]}</mark>);
    last = start + match[0].length;
  }
  if (last === 0) return text;
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}
