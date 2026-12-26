"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { fmtNum, fmtValue } from "@/components/evaluation/shared";
import { Page, useHealth } from "@/components/shell";
import {
  Alert,
  Badge,
  ButtonLink,
  Card,
  CardHeader,
  ConfirmDeleteButton,
  EmptyState,
  Spinner,
  Table,
  TBody,
  Td,
  Th,
  THead,
  Tr,
  useToast,
} from "@/components/ui";
import {
  deleteTrace,
  errorMessage,
  feedbackReasonLabel,
  getTrace,
  isAbortError,
  isNotFound,
  traceHref,
  type TraceDetail,
} from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import JsonTree from "./JsonTree";
import ReplayPanel, { usedSources } from "./ReplayPanel";
import Waterfall from "./Waterfall";

/** Preferred order of numeric columns in the chunk table; the rest come after, `score` comes last. */
const SCORE_ORDER = ["vector_rank", "keyword_rank", "vector_score", "keyword_score"];
const SCORE_LABELS: Record<string, string> = {
  vector_rank: "Vektör sırası",
  keyword_rank: "Kelime sırası",
  vector_score: "Vektör puanı",
  keyword_score: "Kelime puanı",
  rerank_score: "Rerank puanı",
  score: "Birleşik puan",
};

function scoreColumns(hits: Array<Record<string, unknown>>): string[] {
  const found = new Set<string>();
  for (const hit of hits) {
    for (const [key, value] of Object.entries(hit)) {
      if (typeof value === "number" && !["n", "page", "chunk_id"].includes(key)) found.add(key);
    }
  }
  const rest = [...found].filter((key) => !SCORE_ORDER.includes(key) && key !== "score").sort();
  return [...SCORE_ORDER.filter((key) => found.has(key)), ...rest, ...(found.has("score") ? ["score"] : [])];
}

function generationOf(trace: TraceDetail): Record<string, unknown> {
  const generation = trace.extra?.generation;
  return generation && typeof generation === "object" ? (generation as Record<string, unknown>) : {};
}

function HitsTable({ trace }: { trace: TraceDetail }) {
  const hits = trace.hits ?? [];
  if (!hits.length) return <p className="text-sm text-muted">Bu istekte parça getirilmedi.</p>;
  const columns = scoreColumns(hits);
  const used = new Set(usedSources(trace.extra));
  return (
    <Table caption="Getirilen parçalar ve puanları">
      <THead>
        <tr>
          <Th align="right">#</Th>
          <Th>Belge</Th>
          <Th align="right">Sayfa</Th>
          <Th align="right">Parça no</Th>
          {columns.map((key) => (
            <Th key={key} align="right" title={key}>
              {SCORE_LABELS[key] ?? key}
            </Th>
          ))}
        </tr>
      </THead>
      <TBody>
        {hits.map((hit, index) => {
          const n = typeof hit.n === "number" ? hit.n : index + 1;
          return (
            <Tr key={n}>
              <Td align="right" className="font-mono tabular-nums">[{n}]</Td>
              <Td className="max-w-sm">
                <span className="break-all">{typeof hit.filename === "string" ? hit.filename : "?"}</span>
                {used.has(n) && (
                  <Badge tone="accent" className="ml-1.5">
                    atıf yapıldı
                  </Badge>
                )}
              </Td>
              <Td align="right" className="tabular-nums">
                {typeof hit.page === "number" ? hit.page : <span className="text-muted">–</span>}
              </Td>
              <Td align="right" className="font-mono text-xs tabular-nums">
                {hit.chunk_id == null ? "–" : String(hit.chunk_id)}
              </Td>
              {columns.map((key) => {
                const value = hit[key];
                return (
                  <Td key={key} align="right" className="tabular-nums">
                    {typeof value === "number" ? (
                      Number.isInteger(value) ? (
                        value
                      ) : (
                        fmtNum(value, 4)
                      )
                    ) : (
                      <span className="text-muted">–</span>
                    )}
                  </Td>
                );
              })}
            </Tr>
          );
        })}
      </TBody>
    </Table>
  );
}

export default function TraceDetailView() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const { online, noteFailure } = useHealth();

  const [trace, setTrace] = useState<TraceDetail | null>(null);
  const [error, setError] = useState<{ id: string; message: string; notFound: boolean } | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    getTrace(id, controller.signal).then(
      (value) => {
        setTrace(value);
        setError(null);
      },
      (err: unknown) => {
        if (isAbortError(err)) return;
        noteFailure(err);
        setError({ id, message: errorMessage(err), notFound: isNotFound(err) });
      },
    );
    return () => controller.abort();
  }, [id, online, noteFailure]);

  const shown = trace && trace.id === id ? trace : null;
  const shownError = error && error.id === id ? error : null;

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await deleteTrace(id);
      toast({ tone: "ok", title: "İz silindi" });
      router.push("/traces");
    } catch (err) {
      noteFailure(err);
      toast({ tone: "danger", title: "İz silinemedi", description: errorMessage(err) });
      setDeleting(false);
    }
  };

  const back = (
    <ButtonLink href="/traces" size="sm" variant="ghost">
      ← İzler
    </ButtonLink>
  );

  if (!shown) {
    return (
      <Page title="İz" actions={back}>
        {shownError ? (
          shownError.notFound ? (
            <EmptyState icon="search" title="İz bulunamadı" description="Silinmiş olabilir ya da adres hatalı." />
          ) : (
            <Alert tone="danger">İz alınamadı: {shownError.message}</Alert>
          )
        ) : (
          <p className="flex items-center justify-center gap-2 py-10 text-sm text-muted">
            <Spinner size={14} label="İz yükleniyor" />
            İz yükleniyor…
          </p>
        )}
      </Page>
    );
  }

  const generation = generationOf(shown);
  const warnings = Array.isArray(generation.warnings) ? (generation.warnings as unknown[]) : [];
  const replayOf = typeof shown.extra?.replay_of === "string" ? shown.extra.replay_of : null;
  const options = Object.entries(shown.options ?? {});
  const rewritten = shown.rewritten_query && shown.rewritten_query !== shown.question;

  return (
    <Page
      title="İz"
      description={
        <span className="flex flex-wrap items-center gap-2">
          <span>{formatDateTime(shown.created_at)}</span>
          <span className="font-mono text-xs">{shown.model ?? "model yok"}</span>
          {shown.error && <Badge tone="danger">hata</Badge>}
          {warnings.length > 0 && <Badge tone="warn">{warnings.length} uyarı</Badge>}
          {generation.no_answer === true && <Badge>cevap yok</Badge>}
          {typeof generation.interrupted === "string" && (
            <Badge tone="warn" title={generation.interrupted}>
              kesildi
            </Badge>
          )}
          {shown.feedback?.rating === "up" && <Badge tone="ok">▲ beğenildi</Badge>}
          {shown.feedback?.rating === "down" && <Badge tone="danger">▼ beğenilmedi</Badge>}
          {replayOf && <Badge tone="accent">yeniden çalıştırma</Badge>}
        </span>
      }
      actions={
        <>
          {back}
          {shown.conversation_id && (
            <ButtonLink href={`/?c=${encodeURIComponent(shown.conversation_id)}`} size="sm" icon="chat">
              Sohbeti aç
            </ButtonLink>
          )}
          <ConfirmDeleteButton
            label="İzi sil"
            disabled={deleting}
            onConfirm={() => void handleDelete()}
          >
            Sil
          </ConfirmDeleteButton>
        </>
      }
    >
      {shownError && <Alert tone="warn">İz yenilenemedi: {shownError.message}</Alert>}
      {shown.error && <Alert tone="danger">İstek hata verdi: {shown.error}</Alert>}

      <Card>
        <CardHeader title="Sorgu" />
        <dl className="flex flex-col gap-2 text-sm">
          <div>
            <dt className="text-xs text-muted">Soru</dt>
            <dd className="break-words whitespace-pre-wrap">{shown.question}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Yeniden yazılmış arama sorgusu</dt>
            <dd className="break-words whitespace-pre-wrap">
              {rewritten ? (
                shown.rewritten_query
              ) : (
                <span className="text-muted">Soru yeniden yazılmadı; aramada olduğu gibi kullanıldı.</span>
              )}
            </dd>
          </div>
          {replayOf && (
            <div>
              <dt className="text-xs text-muted">Özgün iz</dt>
              <dd>
                <Link href={traceHref(replayOf)} className="font-mono text-xs text-accent hover:underline">
                  {replayOf}
                </Link>
              </dd>
            </div>
          )}
          <div>
            <dt className="text-xs text-muted">İz kimliği</dt>
            <dd className="font-mono text-xs break-all">{shown.id}</dd>
          </div>
        </dl>
      </Card>

      <Card>
        <CardHeader title="Aşama süreleri" description="Yatay eksen: isteğin başından geçen süre." />
        <Waterfall timings={shown.timings} />
      </Card>

      <section aria-label="Parçalar" className="flex flex-col gap-2">
        <h2 className="text-sm font-semibold">Parçalar ({shown.hits?.length ?? 0})</h2>
        <p className="text-xs text-muted">
          Modele verilen sırayla. İz parça metnini saklamaz; metin için yeniden çalıştırın ya da parça
          numarasıyla belgede arayın.
        </p>
        <HitsTable trace={shown} />
      </section>

      {warnings.length > 0 && (
        <Alert tone="warn">
          <p className="font-medium">Kaynak doğrulama uyarıları</p>
          <ul className="mt-1 list-disc pl-5">
            {warnings.map((warning, index) => (
              <li key={index}>
                {warning && typeof warning === "object" && "message" in warning
                  ? String((warning as { message: unknown }).message)
                  : fmtValue(warning)}
              </li>
            ))}
          </ul>
        </Alert>
      )}

      {shown.feedback && (
        <Card>
          <CardHeader title="Geri bildirim" />
          <p className="text-sm">
            {shown.feedback.rating === "up" ? "▲ Beğenildi" : "▼ Beğenilmedi"}
            {shown.feedback.reason && ` · neden: ${feedbackReasonLabel(shown.feedback.reason)}`}
            {shown.feedback.updated_at && (
              <span className="text-muted"> · {formatDateTime(shown.feedback.updated_at)}</span>
            )}
          </p>
          {shown.feedback.comment && (
            <p className="mt-1 text-sm break-words whitespace-pre-wrap text-muted">{shown.feedback.comment}</p>
          )}
        </Card>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        <section aria-label="Seçenekler" className="flex min-w-0 flex-col gap-2">
          <h2 className="text-sm font-semibold">Seçenekler (çözülmüş RagOptions)</h2>
          {options.length === 0 ? (
            <p className="text-sm text-muted">Kayıtlı seçenek yok.</p>
          ) : (
            <Table caption="İsteğin çözülmüş seçenekleri">
              <THead>
                <tr>
                  <Th>Seçenek</Th>
                  <Th>Değer</Th>
                </tr>
              </THead>
              <TBody>
                {options.map(([key, value]) => (
                  <Tr key={key}>
                    <Td className="font-mono text-xs">{key}</Td>
                    <Td className="font-mono text-xs break-all">{fmtValue(value)}</Td>
                  </Tr>
                ))}
              </TBody>
            </Table>
          )}
        </section>
        <section aria-label="Ek iz verisi" className="flex min-w-0 flex-col gap-2">
          <h2 className="text-sm font-semibold">Ek veri (extra)</h2>
          <JsonTree value={shown.extra} label="İzin ek verisi (extra)" />
        </section>
      </div>

      {/* Reset the form and the result when switching to another trace. */}
      <ReplayPanel key={shown.id} trace={shown} />
    </Page>
  );
}
