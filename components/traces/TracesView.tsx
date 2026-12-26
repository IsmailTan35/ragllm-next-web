"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { fmtMs, Pager } from "@/components/evaluation/shared";
import { Page, useHealth } from "@/components/shell";
import {
  Alert,
  Badge,
  Button,
  Card,
  ConfirmDeleteButton,
  EmptyState,
  Field,
  Input,
  Select,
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
  isAbortError,
  isNotFound,
  listTraceModels,
  listTraces,
  traceHref,
  type TraceListParams,
  type TraceSummary,
} from "@/lib/api";
import { formatDateTime } from "@/lib/format";

const PAGE_SIZE = 20;

/** Filter parameters in the URL (all text). `offset` is pagination and is not in the form. */
const FILTER_KEYS = [
  "q",
  "model",
  "has_error",
  "feedback",
  "no_answer",
  "min_total_ms",
  "max_total_ms",
  "date_from",
  "date_to",
  "conversation_id",
] as const;
type FilterKey = (typeof FILTER_KEYS)[number];
type FilterDraft = Record<FilterKey, string>;

function readDraft(params: URLSearchParams): FilterDraft {
  return Object.fromEntries(FILTER_KEYS.map((key) => [key, params.get(key) ?? ""])) as FilterDraft;
}

/** `datetime-local` value (local time) → ISO 8601; undefined if invalid. */
function toIso(local: string): string | undefined {
  if (!local) return undefined;
  const date = new Date(local);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

const toBool = (value: string) => (value === "true" ? true : value === "false" ? false : undefined);
const toNumber = (value: string) => {
  const number = Number(value);
  return value !== "" && Number.isFinite(number) && number >= 0 ? number : undefined;
};

function toParams(draft: FilterDraft, offset: number): TraceListParams {
  return {
    limit: PAGE_SIZE,
    offset,
    q: draft.q.trim() || undefined,
    model: draft.model || undefined,
    has_error: toBool(draft.has_error),
    feedback: (["up", "down", "any", "none"] as const).find((v) => v === draft.feedback),
    no_answer: toBool(draft.no_answer),
    min_total_ms: toNumber(draft.min_total_ms),
    max_total_ms: toNumber(draft.max_total_ms),
    date_from: toIso(draft.date_from),
    date_to: toIso(draft.date_to),
    conversation_id: draft.conversation_id || undefined,
  };
}

function FilterForm({
  initial,
  models,
  onApply,
}: {
  initial: FilterDraft;
  models: { model: string; count: number }[];
  onApply: (draft: FilterDraft) => void;
}) {
  const [draft, setDraft] = useState(initial);
  const set = (key: FilterKey, value: string) => setDraft((prev) => ({ ...prev, [key]: value }));
  const active = FILTER_KEYS.some((key) => initial[key] !== "");

  const submit = (e: FormEvent) => {
    e.preventDefault();
    onApply(draft);
  };

  return (
    <Card>
      <form onSubmit={submit} className="flex flex-col gap-3" aria-label="İz süzgeçleri">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Soru metni" className="sm:col-span-2">
            <Input
              type="search"
              maxLength={200}
              value={draft.q}
              onChange={(e) => set("q", e.target.value)}
              placeholder="Soruda ara…"
            />
          </Field>
          <Field label="Model">
            <Select value={draft.model} onChange={(e) => set("model", e.target.value)}>
              <option value="">Tüm modeller</option>
              {draft.model && !models.some((m) => m.model === draft.model) && (
                <option value={draft.model}>{draft.model}</option>
              )}
              {models.map((m) => (
                <option key={m.model} value={m.model}>
                  {m.model} ({m.count})
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Hata">
            <Select value={draft.has_error} onChange={(e) => set("has_error", e.target.value)}>
              <option value="">Hepsi</option>
              <option value="true">Yalnızca hatalı</option>
              <option value="false">Yalnızca hatasız</option>
            </Select>
          </Field>
          <Field label="Geri bildirim">
            <Select value={draft.feedback} onChange={(e) => set("feedback", e.target.value)}>
              <option value="">Hepsi</option>
              <option value="up">Beğenilen</option>
              <option value="down">Beğenilmeyen</option>
              <option value="any">Geri bildirimi olan</option>
              <option value="none">Geri bildirimi olmayan</option>
            </Select>
          </Field>
          <Field label="Cevap">
            <Select value={draft.no_answer} onChange={(e) => set("no_answer", e.target.value)}>
              <option value="">Hepsi</option>
              <option value="true">“Belgelerde yok” denenler</option>
              <option value="false">Cevap verilenler</option>
            </Select>
          </Field>
          <Field label="En az süre (ms)">
            <Input
              type="number"
              min={0}
              value={draft.min_total_ms}
              onChange={(e) => set("min_total_ms", e.target.value)}
              placeholder="ör. 2000"
            />
          </Field>
          <Field label="En çok süre (ms)">
            <Input
              type="number"
              min={0}
              value={draft.max_total_ms}
              onChange={(e) => set("max_total_ms", e.target.value)}
            />
          </Field>
          <Field label="Başlangıç tarihi">
            <Input
              type="datetime-local"
              value={draft.date_from}
              onChange={(e) => set("date_from", e.target.value)}
            />
          </Field>
          <Field label="Bitiş tarihi">
            <Input
              type="datetime-local"
              value={draft.date_to}
              onChange={(e) => set("date_to", e.target.value)}
            />
          </Field>
        </div>
        {draft.conversation_id && (
          <p className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-muted">Sohbet süzgeci:</span>
            <code className="font-mono text-xs break-all">{draft.conversation_id}</code>
            <Button size="sm" variant="ghost" onClick={() => onApply({ ...draft, conversation_id: "" })}>
              Kaldır
            </Button>
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" variant="primary" icon="search">
            Süz
          </Button>
          <Button
            variant="ghost"
            disabled={!active && FILTER_KEYS.every((key) => draft[key] === "")}
            onClick={() => onApply(readDraft(new URLSearchParams()))}
          >
            Süzgeçleri temizle
          </Button>
        </div>
      </form>
    </Card>
  );
}

function TraceBadges({ trace }: { trace: TraceSummary }) {
  return (
    <span className="flex flex-wrap gap-1">
      {trace.error && (
        <Badge tone="danger" title={trace.error}>
          hata
        </Badge>
      )}
      {trace.warning_count > 0 && (
        <Badge tone="warn" title="Kaynak doğrulama uyarıları">
          {trace.warning_count} uyarı
        </Badge>
      )}
      {trace.feedback === "up" && <Badge tone="ok">▲ beğenildi</Badge>}
      {trace.feedback === "down" && <Badge tone="danger">▼ beğenilmedi</Badge>}
      {trace.no_answer && <Badge title="Model “belgelerde yok” dedi">cevap yok</Badge>}
      {trace.interrupted && (
        <Badge tone="warn" title={trace.interrupted}>
          kesildi
        </Badge>
      )}
      {trace.replay_of && (
        <Badge tone="accent" title={`Özgün iz: ${trace.replay_of}`}>
          yeniden çalıştırma
        </Badge>
      )}
    </span>
  );
}

/**
 * Trace list. Filters and the page are kept in the URL; that is why the page
 * renders it inside `<Suspense>`.
 */
export default function TracesView() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { online, noteFailure } = useHealth();
  const toast = useToast();

  const queryString = searchParams.toString();
  const draft = useMemo(() => readDraft(new URLSearchParams(queryString)), [queryString]);
  const offset = Math.max(0, Number(searchParams.get("offset")) || 0);

  const [page, setPage] = useState<{ key: string; items: TraceSummary[]; total: number } | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [models, setModels] = useState<{ model: string; count: number }[]>([]);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const navigate = useCallback(
    (next: FilterDraft, nextOffset: number) => {
      const params = new URLSearchParams();
      for (const key of FILTER_KEYS) if (next[key]) params.set(key, next[key]);
      if (nextOffset > 0) params.set("offset", String(nextOffset));
      const query = params.toString();
      router.push(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [router, pathname],
  );

  const load = useCallback(
    (signal?: AbortSignal) =>
      listTraces(toParams(draft, offset), signal).then(
        (value) => {
          setPage({ key: queryString, items: value.items, total: value.total });
          setLoadError(null);
        },
        (err: unknown) => {
          if (isAbortError(err)) return;
          noteFailure(err);
          setLoadError(errorMessage(err));
        },
      ),
    [draft, offset, queryString, noteFailure],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [online, load]);

  useEffect(() => {
    const controller = new AbortController();
    listTraceModels(controller.signal).then(setModels, (err: unknown) => {
      if (!isAbortError(err)) noteFailure(err);
    });
    return () => controller.abort();
  }, [online, noteFailure]);

  const handleDelete = async (trace: TraceSummary) => {
    setDeletingId(trace.id);
    try {
      await deleteTrace(trace.id);
      toast({ tone: "ok", title: "İz silindi" });
    } catch (err) {
      if (!isNotFound(err)) {
        noteFailure(err);
        toast({ tone: "danger", title: "İz silinemedi", description: errorMessage(err) });
      }
    } finally {
      setDeletingId(null);
      void load();
    }
  };

  const stale = page != null && page.key !== queryString;
  const filtered = FILTER_KEYS.some((key) => draft[key] !== "");

  return (
    <Page
      title="İzler"
      description="Her sohbet isteğinin kaydı: aşama süreleri, bulunan parçalar, uyarılar ve geri bildirim. Bir izi açıp aynı ya da değiştirilmiş seçeneklerle yeniden çalıştırabilirsiniz."
    >
      {/* When the URL changes (including back/forward) the form is rebuilt from the values in the URL. */}
      <FilterForm key={queryString} initial={draft} models={models} onApply={(next) => navigate(next, 0)} />

      {loadError && <Alert tone="danger">İzler alınamadı: {loadError}</Alert>}

      <p className="flex items-center gap-2 text-sm text-muted" aria-live="polite">
        {page && !stale ? `${page.total} iz${filtered ? " (süzülmüş)" : ""}` : ""}
        {(stale || (!page && !loadError)) && (
          <>
            <Spinner size={14} label="İzler yükleniyor" />
            İzler yükleniyor…
          </>
        )}
      </p>

      {page == null ? null : page.items.length === 0 ? (
        <EmptyState
          icon="activity"
          title={filtered ? "Süzgeçle eşleşen iz yok" : "Henüz iz yok"}
          description={
            filtered
              ? "Süzgeçleri gevşetin ya da temizleyin."
              : "Sohbette bir soru sorduğunuzda isteğin izi burada görünür."
          }
        />
      ) : (
        <Table caption="İzler" className={stale ? "opacity-60" : undefined}>
          <THead>
            <tr>
              <Th>Zaman</Th>
              <Th>Soru</Th>
              <Th>Model</Th>
              <Th align="right">Parça</Th>
              <Th align="right">Arama</Th>
              <Th align="right">LLM</Th>
              <Th align="right">Toplam</Th>
              <Th>Durum</Th>
              <Th>
                <span className="sr-only">İşlemler</span>
              </Th>
            </tr>
          </THead>
          <TBody>
            {page.items.map((trace) => (
              <Tr key={trace.id}>
                <Td className="whitespace-nowrap text-muted">{formatDateTime(trace.created_at)}</Td>
                <Td className="max-w-md min-w-56">
                  <Link href={traceHref(trace.id)} className="font-medium break-words hover:underline">
                    {trace.question}
                  </Link>
                  {trace.rewritten_query && trace.rewritten_query !== trace.question && (
                    <p className="mt-0.5 text-xs break-words text-muted">
                      yeniden yazıldı: {trace.rewritten_query}
                    </p>
                  )}
                </Td>
                <Td className="font-mono text-xs whitespace-nowrap">{trace.model ?? "–"}</Td>
                <Td align="right" className="tabular-nums">{trace.hit_count}</Td>
                <Td align="right" className="whitespace-nowrap tabular-nums">
                  {fmtMs(trace.timings?.search_ms)}
                </Td>
                <Td align="right" className="whitespace-nowrap tabular-nums">
                  {fmtMs(trace.timings?.llm_ms)}
                </Td>
                <Td align="right" className="whitespace-nowrap tabular-nums">
                  {fmtMs(trace.timings?.total_ms)}
                </Td>
                <Td>
                  <TraceBadges trace={trace} />
                </Td>
                <Td align="right">
                  <ConfirmDeleteButton
                    label="İzi sil"
                    disabled={deletingId === trace.id}
                    onConfirm={() => void handleDelete(trace)}
                  />
                </Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      )}

      {page && page.total > PAGE_SIZE && (
        <Pager
          offset={offset}
          limit={PAGE_SIZE}
          total={page.total}
          onChange={(next) => navigate(draft, next)}
        />
      )}
    </Page>
  );
}
