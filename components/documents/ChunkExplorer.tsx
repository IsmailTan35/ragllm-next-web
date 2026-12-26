"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useHealth } from "@/components/shell";
import { Alert, Badge, Button, EmptyState, Icon, Input, Spinner } from "@/components/ui";
import { cn } from "@/lib/cn";
import {
  ApiError,
  errorMessage,
  getChunk,
  getDocumentText,
  isAbortError,
  isNotFound,
  listDocumentChunks,
  type DocumentChunk,
  type DocumentText,
} from "@/lib/api";
import { useDebounced, useResource } from "./hooks";
import { formatNumber } from "./labels";
import { Pagination } from "./Pagination";

const LIMIT = 20;
/** For texts longer than this, only the surroundings of the selected chunk are rendered. */
const FULL_RENDER_LIMIT = 60_000;
const CONTEXT_CHARS = 6_000;

type Selection = { kind: "chunk"; chunk: DocumentChunk } | { kind: "first" } | { kind: "last" };

type Range = { start: number; end: number };

/** The chunk's range in the full text; if no range is stored (wave 0) it is searched for in the text. */
function locate(chunk: DocumentChunk, text: string): Range | null {
  if (chunk.char_start != null && chunk.char_end != null && chunk.char_end <= text.length) {
    return { start: chunk.char_start, end: chunk.char_end };
  }
  const at = text.indexOf(chunk.content);
  if (at >= 0) return { start: at, end: at + chunk.content.length };
  const trimmed = chunk.content.trim();
  const loose = trimmed ? text.indexOf(trimmed) : -1;
  return loose >= 0 ? { start: loose, end: loose + trimmed.length } : null;
}

function snippet(content: string): string {
  const flat = content.replace(/\s+/g, " ").trim();
  return flat.length > 140 ? `${flat.slice(0, 140)}…` : flat;
}

function HeadingPath({ path }: { path: string[] | null }) {
  if (!path?.length) return <span className="text-muted">Başlık yok</span>;
  return (
    <span className="break-words">
      {path.map((heading, i) => (
        <span key={`${i}-${heading}`}>
          {i > 0 && <span className="mx-1 text-muted" aria-hidden="true">›</span>}
          {heading}
        </span>
      ))}
    </span>
  );
}

/** Full text; the selected range is highlighted with <mark> and scrolled into view. */
function FullText({ text, range }: { text: string; range: Range | null }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const markRef = useRef<HTMLElement>(null);

  const windowed = text.length > FULL_RENDER_LIMIT;
  const from = windowed && range ? Math.max(0, range.start - CONTEXT_CHARS) : 0;
  const to = windowed
    ? range
      ? Math.min(text.length, range.end + CONTEXT_CHARS)
      : Math.min(text.length, 2 * CONTEXT_CHARS)
    : text.length;

  useEffect(() => {
    const container = containerRef.current;
    const mark = markRef.current;
    if (!container) return;
    // Only the text box is scrolled; the page itself stays in place.
    container.scrollTop = mark ? Math.max(0, mark.offsetTop - container.clientHeight / 4) : 0;
  }, [range?.start, range?.end, text]);

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      role="region"
      aria-label="Belgenin tam metni"
      className="relative max-h-[32rem] overflow-y-auto rounded-md border border-line bg-panel p-3"
    >
      {from > 0 && (
        <p className="mb-2 text-xs text-muted">… metnin başındaki {formatNumber(from)} karakter gösterilmiyor</p>
      )}
      <pre className="font-mono text-xs leading-relaxed break-words whitespace-pre-wrap">
        {range ? (
          <>
            {text.slice(from, range.start)}
            <mark ref={markRef} className="rounded-sm">
              {text.slice(range.start, range.end)}
            </mark>
            {text.slice(range.end, to)}
          </>
        ) : (
          text.slice(from, to)
        )}
      </pre>
      {to < text.length && (
        <p className="mt-2 text-xs text-muted">
          … metnin sonundaki {formatNumber(text.length - to)} karakter gösterilmiyor
        </p>
      )}
    </div>
  );
}

/**
 * Chunk explorer: on the left the document's chunks (paginated, with text and page filters),
 * on the right the selected chunk's metadata and its highlighted place in the document's full text.
 */
export default function ChunkExplorer({
  documentId,
  version,
  chunkCount,
  pageCount,
  initialChunkId,
}: {
  documentId: string;
  /** Key that changes when the document is reprocessed; chunks and text are reloaded. */
  version: string;
  chunkCount: number | null;
  pageCount: number | null;
  /** `?chunk=<id>` in the address: this chunk is selected on open. */
  initialChunkId: number | null;
}) {
  const { noteFailure } = useHealth();
  const [filter, setFilter] = useState("");
  const [pageFilter, setPageFilter] = useState("");
  const [offset, setOffset] = useState(0);
  const [selection, setSelection] = useState<Selection>({ kind: "first" });
  const [notice, setNotice] = useState<string | null>(null);
  const [stepping, setStepping] = useState(false);

  const q = useDebounced(filter.trim());
  const pageNumber = /^\d+$/.test(pageFilter.trim()) ? Number(pageFilter.trim()) : null;
  const filtered = q !== "" || pageNumber != null;

  const list = useResource(
    `chunks:${documentId}:${version}:${offset}:${q}:${pageNumber ?? ""}`,
    (signal) =>
      listDocumentChunks(
        documentId,
        { limit: LIMIT, offset, q: q || undefined, page: pageNumber ?? undefined },
        signal,
      ),
  );
  const text = useResource<DocumentText>(`text:${documentId}:${version}`, (signal) =>
    getDocumentText(documentId, signal),
  );

  // Chunk in the address: find which page it is on and bring the list there.
  useEffect(() => {
    if (initialChunkId == null) return;
    const controller = new AbortController();
    getChunk(initialChunkId, 0, controller.signal).then(
      (result) => {
        if (controller.signal.aborted) return;
        if (result.chunk.document_id !== documentId) {
          setNotice("Bağlantıdaki parça başka bir belgeye ait.");
          return;
        }
        setSelection({ kind: "chunk", chunk: result.chunk });
        setOffset(Math.floor(result.chunk.idx / LIMIT) * LIMIT);
      },
      (err: unknown) => {
        if (controller.signal.aborted || isAbortError(err)) return;
        noteFailure(err);
        setNotice(
          isNotFound(err)
            ? "Bağlantıdaki parça bulunamadı. Belge yeniden indekslendiyse eski parça kimlikleri geçersiz olur."
            : `Bağlantıdaki parça alınamadı: ${errorMessage(err)}`,
        );
      },
    );
    return () => controller.abort();
  }, [initialChunkId, documentId, noteFailure]);

  const page = list.data ?? list.latest;
  const items = useMemo(() => page?.items ?? [], [page]);
  const total = page?.total ?? 0;

  const selected: DocumentChunk | null =
    selection.kind === "chunk"
      ? selection.chunk
      : list.data
        ? ((selection.kind === "first" ? list.data.items[0] : list.data.items.at(-1)) ?? null)
        : null;

  const fullText = text.data?.text ?? null;
  const range = useMemo(
    () => (selected && fullText != null ? locate(selected, fullText) : null),
    [selected, fullText],
  );

  const lastIdx = chunkCount != null ? chunkCount - 1 : null;
  const canPrev = selected != null && selected.idx > 0;
  const canNext = selected != null && (lastIdx == null || selected.idx < lastIdx);

  /** Moves to the previous/next chunk in document order (independent of the filters). */
  const step = async (direction: -1 | 1) => {
    if (!selected || stepping) return;
    const position = items.findIndex((c) => c.id === selected.id);
    const neighbor = position >= 0 ? items[position + direction] : undefined;
    // Without filters the list is in document order; if the neighbour is at hand no request is needed.
    if (!filtered && neighbor && neighbor.idx === selected.idx + direction) {
      setSelection({ kind: "chunk", chunk: neighbor });
      return;
    }
    setStepping(true);
    try {
      const result = await getChunk(selected.id, 1);
      const target = direction < 0 ? result.previous.at(-1) : result.next[0];
      if (target) {
        setSelection({ kind: "chunk", chunk: target });
        if (!filtered) setOffset(Math.floor(target.idx / LIMIT) * LIMIT);
      }
    } catch (err) {
      noteFailure(err);
      setNotice(
        isNotFound(err)
          ? "Seçili parça artık yok; belge yeniden indekslenmiş olabilir."
          : `Komşu parça alınamadı: ${errorMessage(err)}`,
      );
    } finally {
      setStepping(false);
    }
  };

  const textStatus = text.error instanceof ApiError ? text.error.status : null;
  const textNote =
    text.error == null
      ? null
      : textStatus === 409
        ? "Belge henüz işleniyor; tam metin hazır olunca burada gösterilir."
        : textStatus === 404
          ? "Bu belge için çıkarılmış tam metin yok; yalnızca parçanın kendi metni gösteriliyor."
          : `Tam metin alınamadı: ${errorMessage(text.error)}`;

  const sourcePage =
    selected?.page ??
    (range && text.data
      ? (text.data.pages.find((p) => range.start >= p.char_start && range.start < p.char_end)?.page ?? null)
      : null);

  return (
    <div className="flex flex-col gap-3">
      {notice && (
        <Alert tone="warn" onDismiss={() => setNotice(null)}>
          {notice}
        </Alert>
      )}
      {list.error != null && <Alert tone="danger">Parçalar alınamadı: {errorMessage(list.error)}</Alert>}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
        <section aria-label="Parça listesi" className="flex min-w-0 flex-col gap-2">
          <div className="flex gap-2">
            <Input
              type="search"
              value={filter}
              onChange={(e) => {
                setFilter(e.target.value);
                setOffset(0);
              }}
              placeholder="Parça metninde ara…"
              aria-label="Parça metninde ara"
              maxLength={200}
            />
            {(pageCount ?? 0) > 1 && (
              <Input
                type="number"
                inputMode="numeric"
                min={1}
                max={pageCount ?? undefined}
                value={pageFilter}
                onChange={(e) => {
                  setPageFilter(e.target.value);
                  setOffset(0);
                }}
                placeholder="Sayfa"
                aria-label="Sayfaya göre süz"
                className="w-20"
              />
            )}
          </div>

          {page == null ? (
            list.error == null && (
              <p className="flex items-center gap-2 py-6 text-sm text-muted">
                <Spinner size={14} label="Parçalar yükleniyor" />
                Parçalar yükleniyor…
              </p>
            )
          ) : items.length === 0 ? (
            <EmptyState
              icon="layers"
              title={filtered ? "Süzgeçle eşleşen parça yok" : "Bu belgenin parçası yok"}
              description={
                filtered ? undefined : "Belge işlenmesi bitince parçalar burada listelenir."
              }
              className="py-6"
            />
          ) : (
            <ol
              className={cn(
                "flex max-h-[32rem] flex-col gap-1 overflow-y-auto rounded-md border border-line p-1",
                list.loading && "opacity-60",
              )}
            >
              {items.map((chunk) => {
                const active = selected?.id === chunk.id;
                return (
                  <li key={chunk.id}>
                    <button
                      type="button"
                      aria-current={active ? "true" : undefined}
                      onClick={() => setSelection({ kind: "chunk", chunk })}
                      className={cn(
                        "flex w-full flex-col gap-0.5 rounded-sm px-2 py-1.5 text-left text-xs transition-colors",
                        active ? "bg-bubble" : "hover:bg-panel",
                      )}
                    >
                      <span className="flex flex-wrap items-center gap-x-2 text-muted">
                        <span className="font-semibold text-fg tabular-nums">#{chunk.idx + 1}</span>
                        {chunk.page != null && <span>sayfa {chunk.page}</span>}
                        <span className="tabular-nums">{formatNumber(chunk.char_count)} karakter</span>
                      </span>
                      {(chunk.heading_path?.length ?? 0) > 0 && (
                        <span className="truncate font-medium">{chunk.heading_path?.join(" › ")}</span>
                      )}
                      <span className="line-clamp-2 break-words text-muted">{snippet(chunk.content)}</span>
                    </button>
                  </li>
                );
              })}
            </ol>
          )}
          {page != null && total > 0 && (
            <Pagination
              label="Parça sayfaları"
              total={total}
              limit={LIMIT}
              offset={offset}
              onOffsetChange={(next) => {
                setOffset(next);
                // If the selection was not made by hand, it follows the first chunk of the new page.
                if (selection.kind !== "chunk") setSelection({ kind: "first" });
              }}
            />
          )}
        </section>

        <section aria-label="Seçili parça" className="flex min-w-0 flex-col gap-3">
          {selected == null ? (
            page != null && items.length === 0 ? null : (
              <p className="py-6 text-sm text-muted">Ayrıntısını görmek için listeden bir parça seçin.</p>
            )
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold">
                  Parça #{selected.idx + 1}
                  {chunkCount != null && <span className="font-normal text-muted"> / {chunkCount}</span>}
                </h3>
                <Badge className="font-mono" title="Parça kimliği (arama sonuçlarındaki id)">
                  id {selected.id}
                </Badge>
                <div className="ml-auto flex items-center gap-2">
                  {stepping && <Spinner size={12} label="Parça yükleniyor" />}
                  <Button size="sm" disabled={!canPrev || stepping} onClick={() => void step(-1)}>
                    <Icon name="chevronUp" size={14} />
                    Önceki
                  </Button>
                  <Button size="sm" disabled={!canNext || stepping} onClick={() => void step(1)}>
                    Sonraki
                    <Icon name="chevronDown" size={14} />
                  </Button>
                </div>
              </div>

              <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm">
                <dt className="text-muted">Başlık yolu</dt>
                <dd>
                  <HeadingPath path={selected.heading_path} />
                </dd>
                <dt className="text-muted">Sayfa</dt>
                <dd>{sourcePage ?? <span className="text-muted">-</span>}</dd>
                <dt className="text-muted">Karakter aralığı</dt>
                <dd className="tabular-nums">
                  {selected.char_start != null && selected.char_end != null ? (
                    `${formatNumber(selected.char_start)}–${formatNumber(selected.char_end)}`
                  ) : range ? (
                    <>
                      {formatNumber(range.start)}–{formatNumber(range.end)}{" "}
                      <span className="text-muted">(metinde aranarak bulundu)</span>
                    </>
                  ) : (
                    <span className="text-muted">kayıtlı değil</span>
                  )}
                </dd>
                <dt className="text-muted">Uzunluk</dt>
                <dd className="tabular-nums">
                  {formatNumber(selected.char_count)} karakter · yaklaşık{" "}
                  {formatNumber(selected.token_estimate)} token
                </dd>
              </dl>

              {textNote && <Alert tone={textStatus === 409 || textStatus === 404 ? "info" : "danger"}>{textNote}</Alert>}

              {fullText != null && range ? (
                <FullText text={fullText} range={range} />
              ) : (
                <>
                  {fullText != null && (
                    <Alert tone="info">
                      Parçanın tam metindeki yeri bulunamadı; yalnızca parçanın kendi metni gösteriliyor.
                    </Alert>
                  )}
                  {text.loading && (
                    <p className="flex items-center gap-2 text-xs text-muted">
                      <Spinner size={12} label="Tam metin yükleniyor" />
                      Tam metin yükleniyor… (eski belgelerde ilk istek metni yeniden çıkarır, uzun sürebilir)
                    </p>
                  )}
                  <pre
                    tabIndex={0}
                    aria-label="Parça metni"
                    className="max-h-[32rem] overflow-y-auto rounded-md border border-line bg-panel p-3 font-mono text-xs leading-relaxed break-words whitespace-pre-wrap"
                  >
                    {selected.content}
                  </pre>
                </>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
