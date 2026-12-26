"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Page, useHealth } from "@/components/shell";
import {
  Alert,
  Badge,
  Button,
  ConfirmDeleteButton,
  EmptyState,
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
  type SortDirection,
} from "@/components/ui";
import {
  deleteDocument,
  errorMessage,
  hasAcceptedExtension,
  isNotFound,
  listDocuments,
  uploadDocuments,
  type DocumentInfo,
  type DocumentStatus,
} from "@/lib/api";
import { fileExtension, formatBytes, formatDateTime } from "@/lib/format";
import DocumentDetail from "./DocumentDetail";
import { STATUS_LABELS, StatusBadge } from "./StatusBadge";
import UploadDropzone from "./UploadDropzone";

const POLL_MS = 2000;

type SortKey =
  | "filename"
  | "type"
  | "size_bytes"
  | "page_count"
  | "chunk_count"
  | "used_ocr"
  | "status"
  | "created_at";

type Sort = { key: SortKey; direction: SortDirection };

type Column = { key: SortKey; label: string; align?: "left" | "right" | "center" };

const COLUMNS: Column[] = [
  { key: "filename", label: "Ad" },
  { key: "type", label: "Tür" },
  { key: "size_bytes", label: "Boyut", align: "right" },
  { key: "page_count", label: "Sayfa", align: "right" },
  { key: "chunk_count", label: "Parça", align: "right" },
  { key: "used_ocr", label: "OCR", align: "center" },
  { key: "status", label: "Durum" },
  { key: "created_at", label: "Yüklenme" },
];

const collator = new Intl.Collator("tr", { numeric: true, sensitivity: "base" });

function sortValue(doc: DocumentInfo, key: SortKey): string | number | null {
  switch (key) {
    case "type":
      return fileExtension(doc.filename);
    case "used_ocr":
      return doc.used_ocr == null ? null : doc.used_ocr ? 1 : 0;
    case "status":
      return STATUS_LABELS[doc.status] ?? doc.status;
    default:
      return doc[key];
  }
}

/** Boş (null) değerler yönden bağımsız olarak sona gider. */
function compareDocuments(a: DocumentInfo, b: DocumentInfo, sort: Sort): number {
  const x = sortValue(a, sort.key);
  const y = sortValue(b, sort.key);
  if (x == null && y == null) return 0;
  if (x == null) return 1;
  if (y == null) return -1;
  const result =
    typeof x === "number" && typeof y === "number" ? x - y : collator.compare(String(x), String(y));
  return sort.direction === "asc" ? result : -result;
}

type LoadResult = { items: DocumentInfo[]; error: null } | { items: null; error: unknown };

/** Listeyi alır; hata fırlatmak yerine sonucu sarmalayıp döndürür. */
function loadDocuments(): Promise<LoadResult> {
  return listDocuments().then(
    (items) => ({ items, error: null }),
    (error: unknown) => ({ items: null, error }),
  );
}

export default function DocumentsView() {
  const { online, noteFailure } = useHealth();
  const toast = useToast();

  const [documents, setDocuments] = useState<DocumentInfo[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [rejected, setRejected] = useState<string[]>([]);
  const [nameFilter, setNameFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<DocumentStatus | "all">("all");
  const [sort, setSort] = useState<Sort>({ key: "created_at", direction: "desc" });
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [detailId, setDetailId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const applyLoad = useCallback(
    (result: LoadResult) => {
      if (result.items) {
        setDocuments(result.items);
        setLoadError(null);
      } else {
        noteFailure(result.error);
        setLoadError(errorMessage(result.error));
      }
    },
    [noteFailure],
  );

  const refresh = useCallback(() => loadDocuments().then(applyLoad), [applyLoad]);

  // İlk yükleme ve backend yeniden erişilebilir olduğunda yenileme.
  useEffect(() => {
    void loadDocuments().then(applyLoad);
  }, [online, applyLoad]);

  // İşlenen belge varken 2 saniyede bir yenile.
  const hasProcessing = documents?.some((d) => d.status === "processing") ?? false;
  useEffect(() => {
    if (!hasProcessing) return;
    const timer = setInterval(() => void refresh(), POLL_MS);
    return () => clearInterval(timer);
  }, [hasProcessing, refresh]);

  const visible = useMemo(() => {
    const needle = nameFilter.trim().toLocaleLowerCase("tr");
    return (documents ?? [])
      .filter((d) => statusFilter === "all" || d.status === statusFilter)
      .filter((d) => !needle || d.filename.toLocaleLowerCase("tr").includes(needle))
      .sort((a, b) => compareDocuments(a, b, sort));
  }, [documents, nameFilter, statusFilter, sort]);

  // Seçim yalnızca hâlâ var olan belgeleri kapsar (liste yenilenince eskiler düşer).
  const selectedIds = useMemo(
    () => (documents ?? []).filter((d) => selected.has(d.id)).map((d) => d.id),
    [documents, selected],
  );
  const visibleSelected = visible.filter((d) => selected.has(d.id)).length;
  const allVisibleSelected = visible.length > 0 && visibleSelected === visible.length;
  const detail = documents?.find((d) => d.id === detailId) ?? null;

  const toggleSort = (key: SortKey) =>
    setSort((prev) =>
      prev.key === key
        ? { key, direction: prev.direction === "asc" ? "desc" : "asc" }
        : { key, direction: key === "filename" || key === "type" || key === "status" ? "asc" : "desc" },
    );

  const toggleSelected = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const toggleAllVisible = () =>
    setSelected((prev) => {
      const next = new Set(prev);
      for (const d of visible) {
        if (allVisibleSelected) next.delete(d.id);
        else next.add(d.id);
      }
      return next;
    });

  const handleFiles = async (files: File[]) => {
    const accepted = files.filter((f) => hasAcceptedExtension(f.name));
    setRejected(files.filter((f) => !hasAcceptedExtension(f.name)).map((f) => f.name));
    if (!accepted.length) return;

    setUploading(true);
    try {
      const created = await uploadDocuments(accepted);
      setDocuments((prev) => {
        const ids = new Set(created.map((d) => d.id));
        return [...created, ...(prev ?? []).filter((d) => !ids.has(d.id))];
      });
      toast({
        tone: "ok",
        title: created.length === 1 ? "Belge yüklendi" : `${created.length} belge yüklendi`,
        description: "İşleme başladı; hazır olunca durum güncellenir.",
      });
    } catch (err) {
      noteFailure(err);
      toast({ tone: "danger", title: "Yükleme başarısız", description: errorMessage(err) });
      // Çoklu yüklemede hata öncesi dosyalar kaydedilmiş olabilir.
      void refresh();
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (ids: string[]) => {
    if (!ids.length || deleting) return;
    setDeleting(true);
    const results = await Promise.allSettled(ids.map((id) => deleteDocument(id)));
    // 404: belge zaten yok; silinmiş sayılır.
    const failed = results.filter(
      (r): r is PromiseRejectedResult => r.status === "rejected" && !isNotFound(r.reason),
    );
    const removed = new Set(
      ids.filter((_, i) => {
        const r = results[i];
        return r.status === "fulfilled" || isNotFound(r.reason);
      }),
    );
    setDocuments((prev) => prev?.filter((d) => !removed.has(d.id)) ?? prev);
    setSelected((prev) => new Set([...prev].filter((id) => !removed.has(id))));
    if (detailId && removed.has(detailId)) setDetailId(null);
    setDeleting(false);

    if (failed.length) {
      noteFailure(failed[0].reason);
      toast({
        tone: "danger",
        title:
          ids.length === 1 ? "Belge silinemedi" : `${failed.length} belge silinemedi`,
        description: errorMessage(failed[0].reason),
      });
    } else {
      toast({
        tone: "ok",
        title: removed.size === 1 ? "Belge silindi" : `${removed.size} belge silindi`,
      });
    }
  };

  const total = documents?.length ?? 0;
  const filtered = nameFilter.trim() !== "" || statusFilter !== "all";

  return (
    <Page
      title="Belgeler"
      description="Yüklenen belgeler parçalara bölünür ve aranabilir hâle getirilir. Sohbet ve arama yalnızca hazır belgeleri kullanır."
    >
      <UploadDropzone uploading={uploading} onFiles={handleFiles} />

      {rejected.length > 0 && (
        <Alert tone="warn" onDismiss={() => setRejected([])}>
          Desteklenmeyen dosya türü, yüklenmedi: {rejected.join(", ")}
        </Alert>
      )}
      {loadError && <Alert tone="danger">Belgeler alınamadı: {loadError}</Alert>}

      <div className="flex flex-wrap items-center gap-2">
        <Input
          type="search"
          value={nameFilter}
          onChange={(e) => setNameFilter(e.target.value)}
          placeholder="Ada göre filtrele…"
          aria-label="Ada göre filtrele"
          className="max-w-xs"
        />
        <Select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as DocumentStatus | "all")}
          aria-label="Duruma göre süz"
          className="w-auto"
        >
          <option value="all">Tüm durumlar</option>
          <option value="ready">{STATUS_LABELS.ready}</option>
          <option value="processing">{STATUS_LABELS.processing}</option>
          <option value="failed">{STATUS_LABELS.failed}</option>
        </Select>
        <p className="text-sm text-muted" aria-live="polite">
          {documents == null
            ? ""
            : filtered
              ? `${visible.length} / ${total} belge`
              : `${total} belge`}
        </p>
        <div className="ml-auto flex items-center gap-2">
          {hasProcessing && (
            <span className="flex items-center gap-1.5 text-xs text-muted">
              <Spinner size={12} label="Liste yenileniyor" />
              İşlenen belgeler izleniyor
            </span>
          )}
          {selectedIds.length > 0 && (
            <>
              <Button variant="ghost" size="sm" onClick={() => setSelected(new Set())}>
                Seçimi temizle
              </Button>
              <ConfirmDeleteButton
                label={`Seçili ${selectedIds.length} belgeyi sil`}
                confirmText={`${selectedIds.length} belge silinsin mi?`}
                disabled={deleting}
                onConfirm={() => void handleDelete(selectedIds)}
              >
                Seçilenleri sil ({selectedIds.length})
              </ConfirmDeleteButton>
            </>
          )}
        </div>
      </div>

      {documents == null ? (
        !loadError && (
          <p className="flex items-center justify-center gap-2 py-10 text-sm text-muted">
            <Spinner size={14} label="Belgeler yükleniyor" />
            Belgeler yükleniyor…
          </p>
        )
      ) : total === 0 ? (
        <EmptyState
          icon="file"
          title="Henüz belge yok"
          description="Yukarıdaki alandan bir ya da birden çok dosya yükleyin."
        />
      ) : visible.length === 0 ? (
        <EmptyState
          icon="search"
          title="Filtreyle eşleşen belge yok"
          action={
            <Button
              onClick={() => {
                setNameFilter("");
                setStatusFilter("all");
              }}
            >
              Filtreleri temizle
            </Button>
          }
        />
      ) : (
        <Table caption="Yüklenen belgeler">
          <THead>
            <tr>
              <Th className="w-9">
                <input
                  type="checkbox"
                  aria-label="Görünen tüm belgeleri seç"
                  checked={allVisibleSelected}
                  ref={(el) => {
                    if (el) el.indeterminate = visibleSelected > 0 && !allVisibleSelected;
                  }}
                  onChange={toggleAllVisible}
                />
              </Th>
              {COLUMNS.map((column) => (
                <Th
                  key={column.key}
                  align={column.align}
                  sort={sort.key === column.key ? sort.direction : null}
                  onSort={() => toggleSort(column.key)}
                >
                  {column.label}
                </Th>
              ))}
              <Th className="w-10">
                <span className="sr-only">İşlemler</span>
              </Th>
            </tr>
          </THead>
          <TBody>
            {visible.map((doc) => {
              const ext = fileExtension(doc.filename);
              return (
                <Tr
                  key={doc.id}
                  interactive
                  selected={selected.has(doc.id)}
                  onClick={() => setDetailId(doc.id)}
                >
                  <Td onClick={(e) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      aria-label={`${doc.filename} belgesini seç`}
                      checked={selected.has(doc.id)}
                      onChange={() => toggleSelected(doc.id)}
                    />
                  </Td>
                  <Td className="max-w-xs">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setDetailId(doc.id);
                      }}
                      title={`${doc.filename}: ayrıntıları aç`}
                      className="block max-w-full truncate rounded-sm text-left font-medium hover:underline"
                    >
                      {doc.filename}
                    </button>
                    {doc.status === "failed" && doc.error && (
                      <p className="mt-0.5 text-xs break-words whitespace-normal text-danger">
                        {doc.error}
                      </p>
                    )}
                  </Td>
                  <Td>{ext ? <Badge className="uppercase">{ext}</Badge> : "-"}</Td>
                  <Td align="right" className="whitespace-nowrap tabular-nums">
                    {formatBytes(doc.size_bytes)}
                  </Td>
                  <Td align="right" className="tabular-nums">
                    {doc.page_count ?? <span className="text-muted">-</span>}
                  </Td>
                  <Td align="right" className="tabular-nums">
                    {doc.chunk_count ?? <span className="text-muted">-</span>}
                  </Td>
                  <Td align="center">
                    {doc.used_ocr ? (
                      <Badge tone="accent">OCR</Badge>
                    ) : (
                      <span className="text-muted">-</span>
                    )}
                  </Td>
                  <Td>
                    <StatusBadge status={doc.status} />
                  </Td>
                  <Td className="whitespace-nowrap text-muted">{formatDateTime(doc.created_at)}</Td>
                  <Td align="right" onClick={(e) => e.stopPropagation()}>
                    <ConfirmDeleteButton
                      label={`${doc.filename} belgesini sil`}
                      disabled={deleting}
                      onConfirm={() => void handleDelete([doc.id])}
                    />
                  </Td>
                </Tr>
              );
            })}
          </TBody>
        </Table>
      )}

      <DocumentDetail
        doc={detail}
        onClose={() => setDetailId(null)}
        onDelete={(id) => void handleDelete([id])}
      />
    </Page>
  );
}
