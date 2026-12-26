"use client";

import { useEffect, useRef, useState } from "react";
import { Page, useHealth } from "@/components/shell";
import {
  Alert,
  Button,
  EmptyState,
  Field,
  Input,
  Segmented,
  Select,
  Spinner,
} from "@/components/ui";
import {
  errorMessage,
  isAbortError,
  searchChunks,
  timed,
  type SearchMode,
  type SearchResult,
} from "@/lib/api";
import { formatDuration } from "@/lib/format";
import { useLocalStorage } from "@/lib/storage";
import { queryTerms } from "./highlight";
import ResultCard from "./ResultCard";

const TOP_K_OPTIONS = [3, 5, 10, 20, 50];
const HISTORY_KEY = "ragllm-search-history";
const HISTORY_LIMIT = 10;

const MODE_OPTIONS: ReadonlyArray<{ value: SearchMode; label: string; title: string }> = [
  { value: "hybrid", label: "Hibrit", title: "Vektör ve anahtar kelime aramasını birleştirir (RRF)" },
  { value: "vector", label: "Vektör", title: "Yalnızca anlam benzerliği (embedding)" },
  { value: "keyword", label: "Anahtar kelime", title: "Yalnızca tam metin araması" },
];

const MODE_LABEL: Record<SearchMode, string> = {
  hybrid: "Hibrit",
  vector: "Vektör",
  keyword: "Anahtar kelime",
};

type HistoryEntry = { query: string; mode: SearchMode; top_k: number };
const EMPTY_HISTORY: HistoryEntry[] = [];

type Outcome = {
  query: string;
  mode: SearchMode;
  topK: number;
  results: SearchResult[];
  durationMs: number;
};

export default function SearchView() {
  const { noteFailure } = useHealth();
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<SearchMode>("hybrid");
  const [topK, setTopK] = useState(5);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [history, setHistory] = useLocalStorage<HistoryEntry[]>(HISTORY_KEY, EMPTY_HISTORY);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  const run = async (entry: HistoryEntry) => {
    const text = entry.query.trim();
    if (!text) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(null);
    setHistory(
      [
        { ...entry, query: text },
        ...history.filter((h) => h.query !== text || h.mode !== entry.mode || h.top_k !== entry.top_k),
      ].slice(0, HISTORY_LIMIT),
    );

    try {
      const { value: results, durationMs } = await timed(() =>
        searchChunks({ query: text, top_k: entry.top_k, mode: entry.mode }, controller.signal),
      );
      if (controller.signal.aborted) return;
      setOutcome({
        query: text,
        mode: entry.mode,
        topK: entry.top_k,
        results,
        durationMs,
      });
    } catch (err) {
      if (isAbortError(err) || controller.signal.aborted) return;
      noteFailure(err);
      setError(errorMessage(err));
      setOutcome(null);
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setLoading(false);
      }
    }
  };

  const rerun = (entry: HistoryEntry) => {
    setQuery(entry.query);
    setMode(entry.mode);
    setTopK(entry.top_k);
    void run(entry);
  };

  const terms = outcome ? queryTerms(outcome.query) : [];
  const counts = outcome
    ? {
        both: outcome.results.filter((r) => r.vector_rank != null && r.keyword_rank != null).length,
        vector: outcome.results.filter((r) => r.vector_rank != null && r.keyword_rank == null).length,
        keyword: outcome.results.filter((r) => r.vector_rank == null && r.keyword_rank != null).length,
      }
    : null;

  return (
    <Page
      title="Arama deneme alanı"
      description="Bir sorgunun hangi parçaları getirdiğini ve her parçanın vektör ile anahtar kelime aramasındaki sırasını inceleyin. Dil modeli çağrılmaz."
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run({ query, mode, top_k: topK });
        }}
        className="flex flex-wrap items-end gap-3"
      >
        <Field label="Sorgu" className="min-w-60 flex-1">
          <Input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            maxLength={2000}
            placeholder="ör. iade süresi kaç gün?"
            autoFocus
          />
        </Field>
        <div className="flex flex-col gap-1 text-sm">
          <span className="font-medium" aria-hidden="true">
            Mod
          </span>
          <Segmented label="Arama modu" value={mode} onChange={setMode} options={MODE_OPTIONS} />
        </div>
        <Field label="Sonuç sayısı">
          <Select value={topK} onChange={(e) => setTopK(Number(e.target.value))} className="w-24">
            {TOP_K_OPTIONS.map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </Select>
        </Field>
        <Button type="submit" variant="primary" icon="search" loading={loading} disabled={!query.trim()}>
          Ara
        </Button>
      </form>

      {history.length > 0 && (
        <section aria-label="Son sorgular" className="flex flex-wrap items-center gap-1.5">
          <h2 className="mr-1 text-xs font-medium text-muted">Son sorgular</h2>
          {history.map((entry) => (
            <button
              key={`${entry.mode}-${entry.top_k}-${entry.query}`}
              type="button"
              onClick={() => rerun(entry)}
              title={`${MODE_LABEL[entry.mode] ?? entry.mode}, ${entry.top_k} sonuç: yeniden çalıştır`}
              className="inline-flex max-w-64 items-center gap-1.5 rounded-full border border-line bg-panel px-2.5 py-1 text-xs hover:bg-raised"
            >
              <span className="truncate">{entry.query}</span>
              <span className="shrink-0 text-muted">
                {MODE_LABEL[entry.mode] ?? entry.mode} · {entry.top_k}
              </span>
            </button>
          ))}
          <Button variant="ghost" size="sm" onClick={() => setHistory([])}>
            Temizle
          </Button>
        </section>
      )}

      {error && <Alert tone="danger">Arama başarısız: {error}</Alert>}

      {loading && !outcome && (
        <p className="flex items-center justify-center gap-2 py-10 text-sm text-muted">
          <Spinner size={14} label="Aranıyor" />
          Aranıyor…
        </p>
      )}

      {outcome && counts && (
        <section aria-label="Sonuçlar" className="flex flex-col gap-3" aria-busy={loading}>
          <p role="status" className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
            <span className="font-medium text-fg">{outcome.results.length} sonuç</span>
            <span aria-hidden="true">·</span>
            <span title="İsteğin tarayıcıda ölçülen toplam süresi">
              {formatDuration(outcome.durationMs)}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {MODE_LABEL[outcome.mode]}, en çok {outcome.topK}
            </span>
            {outcome.results.length > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  {counts.both} iki aramada, {counts.vector} yalnızca vektör, {counts.keyword} yalnızca
                  anahtar kelime
                </span>
              </>
            )}
          </p>
          {outcome.results.length === 0 ? (
            <EmptyState
              icon="search"
              title="Eşleşen parça bulunamadı"
              description="Farklı kelimeler deneyin ya da hazır durumda belge olduğundan emin olun."
            />
          ) : (
            <ol className="flex flex-col gap-3">
              {outcome.results.map((result, index) => (
                <li key={result.id}>
                  <ResultCard rank={index + 1} result={result} terms={terms} />
                </li>
              ))}
            </ol>
          )}
        </section>
      )}

      {!outcome && !loading && !error && (
        <EmptyState
          icon="search"
          title="Bir sorgu yazın"
          description="Sonuçlar sıra, kaynak belge, birleşik puan ve her iki aramadaki sırayla birlikte listelenir."
        />
      )}
    </Page>
  );
}
