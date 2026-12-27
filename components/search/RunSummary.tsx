import { Alert, Badge } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { SearchDetail, SearchQueryInfo } from "@/lib/api";
import { formatDuration } from "@/lib/format";

const STAGES: ReadonlyArray<{ key: string; label: string; bar: string }> = [
  { key: "expand_ms", label: "Query expansion", bar: "bg-warn" },
  { key: "embed_ms", label: "Embedding", bar: "bg-accent" },
  { key: "search_ms", label: "Search", bar: "bg-ok" },
  { key: "rerank_ms", label: "Reranker", bar: "bg-fg" },
];

const KIND_LABEL: Record<SearchQueryInfo["kind"], string> = {
  original: "Original",
  variant: "Derived",
  hyde: "HyDE",
};

/** Stage durations: stacked bar + each stage's value (does not rely on color alone). */
function Timings({ detail, durationMs }: { detail: SearchDetail; durationMs: number }) {
  const timings = detail.timings ?? {};
  const known = new Set(STAGES.map((s) => s.key).concat("total_ms"));
  const stages = [
    ...STAGES.filter((s) => typeof timings[s.key] === "number"),
    // Also show stages the backend may add in the future.
    ...Object.keys(timings)
      .filter((key) => !known.has(key) && key.endsWith("_ms") && typeof timings[key] === "number")
      .map((key) => ({ key, label: key.replace(/_ms$/, ""), bar: "bg-muted" })),
  ];
  const sum = stages.reduce((total, s) => total + (timings[s.key] ?? 0), 0);
  const total = typeof timings.total_ms === "number" ? timings.total_ms : sum;
  const other = Math.max(0, total - sum);

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-xs">
        <span className="font-medium text-fg">Server: {formatDuration(total)}</span>
        <span className="text-muted" title="Total duration of the request measured in the browser (including network)">
          Browser: {formatDuration(durationMs)}
        </span>
      </div>
      {total > 0 && stages.length > 0 && (
        <div
          className="flex h-2 overflow-hidden rounded-full bg-raised"
          role="img"
          aria-label={`Stage durations: ${stages
            .map((s) => `${s.label} ${formatDuration(timings[s.key] ?? 0)}`)
            .join(", ")}`}
        >
          {stages.map((s) => (
            <div
              key={s.key}
              className={cn("h-full border-r border-bg last:border-r-0", s.bar)}
              style={{ width: `${((timings[s.key] ?? 0) / total) * 100}%` }}
            />
          ))}
        </div>
      )}
      <dl className="flex flex-wrap gap-x-4 gap-y-0.5 text-xs">
        {stages.map((s) => (
          <div key={s.key} className="flex items-center gap-1.5">
            <span className={cn("size-2 shrink-0 rounded-full", s.bar)} aria-hidden="true" />
            <dt className="text-muted">{s.label}</dt>
            <dd className="font-mono tabular-nums">{formatDuration(timings[s.key] ?? 0)}</dd>
          </div>
        ))}
        {other >= 0.5 && stages.length > 0 && (
          <div className="flex items-center gap-1.5">
            <span className="size-2 shrink-0 rounded-full bg-raised" aria-hidden="true" />
            <dt className="text-muted">Other</dt>
            <dd className="font-mono tabular-nums">{formatDuration(other)}</dd>
          </div>
        )}
      </dl>
    </div>
  );
}

/**
 * Trace summary of a search (`POST /api/search/detail`): stage durations,
 * queries used, reranker and vector store status, resolved options.
 */
export default function RunSummary({
  detail,
  durationMs,
}: {
  detail: SearchDetail;
  durationMs: number;
}) {
  const { expansion, vector_store: store, rerank } = detail.extra ?? {};
  const queries = detail.queries ?? [];
  const generated = queries.filter((q) => q.kind !== "original");

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-line bg-panel/60 p-3">
      <Timings detail={detail} durationMs={durationMs} />

      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        {store && (
          <Badge
            tone={store.error ? "danger" : store.used && store.requested && store.used !== store.requested ? "warn" : "neutral"}
            title="The store the vector candidates were taken from"
          >
            store: {store.used ?? "-"}
            {store.requested && store.used !== store.requested ? ` (requested: ${store.requested})` : ""}
            {store.native_hybrid ? " · native hybrid" : ""}
            {store.lists != null ? ` · ${store.lists} lists` : ""}
          </Badge>
        )}
        {rerank && (
          <Badge tone={rerank.applied ? "ok" : "warn"} title="Reranker status">
            {rerank.applied
              ? `rerank: ${rerank.candidates} candidates, ${rerank.changed ?? 0} changes in the top ranks`
              : "rerank could not be applied"}
          </Badge>
        )}
        {expansion && (
          <Badge
            tone={expansion.error || expansion.skipped ? "warn" : "accent"}
            title="Query expansion"
          >
            expansion: {expansion.mode}
            {expansion.error || expansion.skipped ? " (not applied)" : ` · ${generated.length} extra ${generated.length === 1 ? "query" : "queries"}`}
          </Badge>
        )}
      </div>

      {store?.error && <Alert tone="warn">Vector store error; fell back to the backup store: {store.error}</Alert>}
      {store?.note && <Alert tone="info">{store.note}</Alert>}
      {rerank?.error && <Alert tone="warn">Reranker skipped: {rerank.error}</Alert>}
      {expansion?.error && (
        <Alert tone="warn">The query could not be expanded; the search ran with the original question: {expansion.error}</Alert>
      )}
      {expansion?.skipped && <Alert tone="info">Query expansion skipped: {expansion.skipped}</Alert>}

      {queries.length > 1 && (
        <div>
          <h4 className="mb-1 text-xs font-semibold text-muted">Queries used in the search</h4>
          <ol className="flex flex-col gap-1 text-sm">
            {queries.map((q, i) => (
              <li key={`${i}-${q.text}`} className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <Badge tone={q.kind === "original" ? "neutral" : "accent"}>{KIND_LABEL[q.kind] ?? q.kind}</Badge>
                <span className="min-w-0 flex-1 break-words">{q.text}</span>
                <span className="shrink-0 text-xs text-muted">
                  {[q.vector && "vector", q.keyword && "keyword"].filter(Boolean).join(" + ") || "not used"}
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}

      <details className="text-xs">
        <summary className="w-fit rounded-sm font-medium text-muted hover:text-fg">
          Resolved options (JSON)
        </summary>
        <pre className="mt-1 max-h-60 overflow-auto rounded-md border border-line bg-bg p-2 font-mono leading-relaxed">
          {JSON.stringify(detail.options ?? {}, null, 2)}
        </pre>
      </details>
    </div>
  );
}
