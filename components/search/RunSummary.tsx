import { Alert, Badge } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { SearchDetail, SearchQueryInfo } from "@/lib/api";
import { formatDuration } from "@/lib/format";

const STAGES: ReadonlyArray<{ key: string; label: string; bar: string }> = [
  { key: "expand_ms", label: "Sorgu genişletme", bar: "bg-warn" },
  { key: "embed_ms", label: "Embedding", bar: "bg-accent" },
  { key: "search_ms", label: "Arama", bar: "bg-ok" },
  { key: "rerank_ms", label: "Reranker", bar: "bg-fg" },
];

const KIND_LABEL: Record<SearchQueryInfo["kind"], string> = {
  original: "Özgün",
  variant: "Türetilmiş",
  hyde: "HyDE",
};

/** Aşama süreleri: yığılmış çubuk + her aşamanın değeri (yalnızca renge dayanmaz). */
function Timings({ detail, durationMs }: { detail: SearchDetail; durationMs: number }) {
  const timings = detail.timings ?? {};
  const known = new Set(STAGES.map((s) => s.key).concat("total_ms"));
  const stages = [
    ...STAGES.filter((s) => typeof timings[s.key] === "number"),
    // Backend'in ileride ekleyebileceği aşamalar da gösterilsin.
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
        <span className="font-medium text-fg">Sunucu: {formatDuration(total)}</span>
        <span className="text-muted" title="İsteğin tarayıcıda ölçülen toplam süresi (ağ dahil)">
          Tarayıcı: {formatDuration(durationMs)}
        </span>
      </div>
      {total > 0 && stages.length > 0 && (
        <div
          className="flex h-2 overflow-hidden rounded-full bg-raised"
          role="img"
          aria-label={`Aşama süreleri: ${stages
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
            <dt className="text-muted">Diğer</dt>
            <dd className="font-mono tabular-nums">{formatDuration(other)}</dd>
          </div>
        )}
      </dl>
    </div>
  );
}

/**
 * Bir aramanın izleme özeti (`POST /api/search/detail`): aşama süreleri,
 * kullanılan sorgular, reranker ve vektör deposu durumu, çözülmüş seçenekler.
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
            title="Vektör adaylarının alındığı depo"
          >
            depo: {store.used ?? "-"}
            {store.requested && store.used !== store.requested ? ` (istenen: ${store.requested})` : ""}
            {store.native_hybrid ? " · native hybrid" : ""}
            {store.lists != null ? ` · ${store.lists} liste` : ""}
          </Badge>
        )}
        {rerank && (
          <Badge tone={rerank.applied ? "ok" : "warn"} title="Reranker durumu">
            {rerank.applied
              ? `rerank: ${rerank.candidates} aday, ilk sıralarda ${rerank.changed ?? 0} değişiklik`
              : "rerank uygulanamadı"}
          </Badge>
        )}
        {expansion && (
          <Badge
            tone={expansion.error || expansion.skipped ? "warn" : "accent"}
            title="Sorgu genişletme"
          >
            genişletme: {expansion.mode}
            {expansion.error || expansion.skipped ? " (uygulanmadı)" : ` · ${generated.length} ek sorgu`}
          </Badge>
        )}
      </div>

      {store?.error && <Alert tone="warn">Vektör deposu hatası; yedek depoya dönüldü: {store.error}</Alert>}
      {store?.note && <Alert tone="info">{store.note}</Alert>}
      {rerank?.error && <Alert tone="warn">Reranker atlandı: {rerank.error}</Alert>}
      {expansion?.error && (
        <Alert tone="warn">Sorgu genişletilemedi; arama özgün soruyla yapıldı: {expansion.error}</Alert>
      )}
      {expansion?.skipped && <Alert tone="info">Sorgu genişletme atlandı: {expansion.skipped}</Alert>}

      {queries.length > 1 && (
        <div>
          <h4 className="mb-1 text-xs font-semibold text-muted">Aramada kullanılan sorgular</h4>
          <ol className="flex flex-col gap-1 text-sm">
            {queries.map((q, i) => (
              <li key={`${i}-${q.text}`} className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <Badge tone={q.kind === "original" ? "neutral" : "accent"}>{KIND_LABEL[q.kind] ?? q.kind}</Badge>
                <span className="min-w-0 flex-1 break-words">{q.text}</span>
                <span className="shrink-0 text-xs text-muted">
                  {[q.vector && "vektör", q.keyword && "anahtar kelime"].filter(Boolean).join(" + ") || "kullanılmadı"}
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}

      <details className="text-xs">
        <summary className="w-fit rounded-sm font-medium text-muted hover:text-fg">
          Çözülmüş seçenekler (JSON)
        </summary>
        <pre className="mt-1 max-h-60 overflow-auto rounded-md border border-line bg-bg p-2 font-mono leading-relaxed">
          {JSON.stringify(detail.options ?? {}, null, 2)}
        </pre>
      </details>
    </div>
  );
}
