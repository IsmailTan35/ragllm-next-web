import { Badge, Card } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { SearchResult } from "@/lib/api";
import { highlight } from "./highlight";

type Origin = "both" | "vector" | "keyword" | "unknown";

function originOf(result: SearchResult): Origin {
  const vector = result.vector_rank != null;
  const keyword = result.keyword_rank != null;
  if (vector && keyword) return "both";
  if (vector) return "vector";
  if (keyword) return "keyword";
  return "unknown";
}

const ORIGIN_LABEL: Record<Origin, string | null> = {
  both: "İki aramada da",
  vector: "Yalnızca vektör",
  keyword: "Yalnızca anahtar kelime",
  unknown: null,
};

/** Kartın sol kenar rengi kaynağı bir bakışta gösterir. */
const ORIGIN_EDGE: Record<Origin, string> = {
  both: "border-l-ok",
  vector: "border-l-accent",
  keyword: "border-l-warn",
  unknown: "border-l-line",
};

const ORIGIN_TONE = { both: "ok", vector: "accent", keyword: "warn", unknown: "neutral" } as const;

function RankBadge({ label, rank }: { label: string; rank: number | null }) {
  return (
    <Badge
      tone="neutral"
      className={cn("font-mono", rank == null && "text-muted line-through opacity-60")}
      title={rank == null ? `${label} aramasında bulunmadı` : `${label} aramasındaki sıra`}
    >
      {label} {rank == null ? "yok" : `#${rank}`}
    </Badge>
  );
}

export default function ResultCard({
  rank,
  result,
  terms,
}: {
  rank: number;
  result: SearchResult;
  terms: string[];
}) {
  const origin = originOf(result);
  const label = ORIGIN_LABEL[origin];
  return (
    <Card padded={false} className={cn("border-l-4", ORIGIN_EDGE[origin])}>
      <article aria-label={`${rank}. sonuç: ${result.filename}`}>
        <header className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-line px-4 py-2.5">
          <span className="flex size-6 shrink-0 items-center justify-center rounded-sm bg-raised text-xs font-semibold tabular-nums">
            {rank}
          </span>
          <div className="min-w-0 flex-1">
            <span className="font-medium break-all">{result.filename}</span>
            {result.page != null && (
              <span className="ml-2 text-xs text-muted">sayfa {result.page}</span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {label && <Badge tone={ORIGIN_TONE[origin]}>{label}</Badge>}
            <RankBadge label="Vektör" rank={result.vector_rank ?? null} />
            <RankBadge label="Kelime" rank={result.keyword_rank ?? null} />
            <Badge tone="neutral" className="font-mono" title="Birleşik (RRF) puan">
              puan {typeof result.score === "number" ? result.score.toFixed(4) : "-"}
            </Badge>
          </div>
        </header>
        <p className="px-4 py-3 text-sm leading-relaxed break-words whitespace-pre-wrap">
          {highlight(result.content, terms)}
        </p>
      </article>
    </Card>
  );
}
