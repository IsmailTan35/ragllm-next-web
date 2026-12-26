import Link from "next/link";
import type { ReactNode } from "react";
import { Badge, Card, Icon } from "@/components/ui";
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

/** The card's left border color shows the source at a glance. */
const ORIGIN_EDGE: Record<Origin, string> = {
  both: "border-l-ok",
  vector: "border-l-accent",
  keyword: "border-l-warn",
  unknown: "border-l-line",
};

const ORIGIN_TONE = { both: "ok", vector: "accent", keyword: "warn", unknown: "neutral" } as const;

function formatScore(value: number | null | undefined, digits = 4): string {
  return typeof value === "number" ? value.toFixed(digits) : "-";
}

/** Rank difference indicator: a positive value means the chunk moved up. */
export function RankDelta({ delta, title }: { delta: number; title?: string }) {
  if (delta === 0) {
    return (
      <span className="text-muted" title={title}>
        = <span className="sr-only">sıra değişmedi</span>
      </span>
    );
  }
  const up = delta > 0;
  return (
    <span className={cn("font-semibold", up ? "text-ok" : "text-danger")} title={title}>
      <span aria-hidden="true">{up ? "↑" : "↓"}</span>
      {Math.abs(delta)}
      <span className="sr-only">{up ? " sıra yükseldi" : " sıra düştü"}</span>
    </span>
  );
}

function Score({ label, title, children, dim }: { label: string; title: string; children: ReactNode; dim?: boolean }) {
  return (
    <div className={cn("flex items-baseline gap-1.5", dim && "opacity-55")} title={title}>
      <dt className="text-muted">{label}</dt>
      <dd className="font-mono tabular-nums">{children}</dd>
    </div>
  );
}

/** The chunk's status in the other configuration of the comparison. */
export type CompareMark = {
  /** Name of the other configuration, e.g. "B". */
  otherLabel: string;
  /** Rank in the other list; null if the chunk is not there. */
  otherRank: number | null;
};

export default function ResultCard({
  rank,
  result,
  terms,
  fusionRank,
  compare,
  compact = false,
}: {
  rank: number;
  result: SearchResult;
  terms: string[];
  /**
   * The chunk's rank by RRF score among the returned chunks. If the reranker
   * was applied, its difference from `rank` gives the rank change.
   */
  fusionRank?: number | null;
  compare?: CompareMark;
  /** In side-by-side comparison: the text box has a limited height. */
  compact?: boolean;
}) {
  const origin = originOf(result);
  const label = ORIGIN_LABEL[origin];
  const reranked = result.rerank_rank != null || result.rerank_score != null;
  const explorerHref = `/documents/${result.document_id}?chunk=${result.id}`;

  return (
    <Card padded={false} className={cn("border-l-4", ORIGIN_EDGE[origin])}>
      <article aria-label={`${rank}. sonuç: ${result.filename}`}>
        <header className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-line px-4 py-2.5">
          <span className="flex size-6 shrink-0 items-center justify-center rounded-sm bg-raised text-xs font-semibold tabular-nums">
            {rank}
          </span>
          <div className="min-w-0 flex-1">
            <span className="font-medium break-all">{result.filename}</span>
            {result.page != null && <span className="ml-2 text-xs text-muted">sayfa {result.page}</span>}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {compare &&
              (compare.otherRank == null ? (
                <Badge tone="warn" title={`Bu parça ${compare.otherLabel} sonuçlarında yok`}>
                  Yalnızca burada
                </Badge>
              ) : (
                <Badge
                  tone="ok"
                  title={`Bu parça ${compare.otherLabel} sonuçlarında ${compare.otherRank}. sırada`}
                >
                  Ortak · {compare.otherLabel} #{compare.otherRank}{" "}
                  <RankDelta delta={compare.otherRank - rank} />
                </Badge>
              ))}
            {label && <Badge tone={ORIGIN_TONE[origin]}>{label}</Badge>}
            <Link
              href={explorerHref}
              title="Parçayı belge içinde, parça gezgininde aç"
              className="inline-flex items-center gap-1 rounded-sm text-xs font-medium text-accent hover:underline"
            >
              <Icon name="layers" size={13} />
              Parça gezgini
            </Link>
          </div>
        </header>

        <dl className="flex flex-wrap gap-x-4 gap-y-1 border-b border-line bg-panel px-4 py-2 text-xs">
          <Score
            label="Vektör"
            title="Vektör aramasındaki sıra ve kosinüs benzerliği"
            dim={result.vector_rank == null}
          >
            {result.vector_rank == null
              ? "yok"
              : `#${result.vector_rank} · ${formatScore(result.vector_score, 3)}`}
          </Score>
          <Score
            label="Kelime"
            title="Anahtar kelime aramasındaki sıra ve ham puan (ts_rank_cd ya da BM25)"
            dim={result.keyword_rank == null}
          >
            {result.keyword_rank == null
              ? "yok"
              : `#${result.keyword_rank} · ${formatScore(result.keyword_score, 3)}`}
          </Score>
          <Score label="RRF" title="Birleştirme (RRF) puanı">
            {formatScore(result.score)}
            {reranked && fusionRank != null && <span className="text-muted"> (#{fusionRank})</span>}
          </Score>
          <Score
            label="Rerank"
            title="Cross-encoder ilgililik puanı (0–1) ve reranker sonrası sıra"
            dim={!reranked}
          >
            {reranked ? (
              <>
                {formatScore(result.rerank_score, 3)}
                {result.rerank_rank != null && ` · #${result.rerank_rank}`}
              </>
            ) : (
              "uygulanmadı"
            )}
          </Score>
          {reranked && fusionRank != null && (
            <Score
              label="Sıra değişimi"
              title="Dönen parçalar içinde RRF puanına göre sıradan reranker sonrası sıraya"
            >
              #{fusionRank} → #{rank} <RankDelta delta={fusionRank - rank} />
            </Score>
          )}
          <Score label="id" title="Parça kimliği">
            {result.id}
          </Score>
        </dl>

        <p
          tabIndex={compact ? 0 : undefined}
          className={cn(
            "px-4 py-3 text-sm leading-relaxed break-words whitespace-pre-wrap",
            compact && "max-h-44 overflow-y-auto",
          )}
        >
          {highlight(result.content, terms)}
        </p>
      </article>
    </Card>
  );
}
