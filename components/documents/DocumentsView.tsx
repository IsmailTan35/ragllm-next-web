"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { Page, useHealth } from "@/components/shell";
import {
  Alert,
  Badge,
  Button,
  ButtonLink,
  EmptyState,
  Icon,
  IconButton,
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
  getIngestOptions,
  isNotFound,
  listCollections,
  listDocumentTags,
  moveDocumentsToCollection,
  queryDocuments,
  reindexDocuments,
  retryDocument,
  type ChunkingRequest,
  type DocumentInfo,
  type DocumentQuery,
  type DocumentSortKey,
  type DocumentStatus,
} from "@/lib/api";
import { formatBytes, formatDateTime } from "@/lib/format";
import { ConfirmDialog } from "@/components/ui";
import { useDebounced, usePolling, useResource } from "./hooks";
import { documentType, FALLBACK_INGEST_OPTIONS, formatNumber, plural, SOURCE_LABELS } from "./labels";
import { Pagination } from "./Pagination";
import { MoveDialog, ReindexDialog } from "./ReindexDialog";
import { StageProgress } from "./StageProgress";
import { STATUS_LABELS, StatusBadge } from "./StatusBadge";
import UploadPanel from "./UploadPanel";

/** The backend updates the record at most every 0.3 seconds; polling a bit slower than once a second is enough. */
const POLL_MS = 1500;
const PAGE_SIZES = [20, 50, 100];
const BULK_REINDEX_LIMIT = 200;
const MOVE_LIMIT = 1000;

type Sort = { key: DocumentSortKey; direction: SortDirection };

type Column = {
  key: string;
  label: string;
  sort?: DocumentSortKey;
  align?: "left" | "right" | "center";
};

const COLUMNS: Column[] = [
  { key: "filename", label: "Name", sort: "filename" },
  { key: "type", label: "Type" },
  { key: "collection", label: "Collection" },
  { key: "size", label: "Size", sort: "size_bytes", align: "right" },
  { key: "pages", label: "Pages", sort: "page_count", align: "right" },
  { key: "chunks", label: "Chunks", sort: "chunk_count", align: "right" },
  { key: "status", label: "Status", sort: "status" },
  { key: "created", label: "Uploaded", sort: "created_at" },
];

type DialogState =
  | { kind: "delete"; ids: string[]; label: string }
  | { kind: "reindex"; ids: string[] }
  | { kind: "move"; ids: string[] }
  | null;

function chunked<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

export default function DocumentsView() {
  const { noteFailure } = useHealth();
  const toast = useToast();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  // The collection filter is kept in the address: the Collections page links here.
  const collectionFilter = searchParams.get("collection") ?? "";

  const [nameFilter, setNameFilter] = useState("");
  const [tagFilter, setTagFilter] = useState<string[]>([]);
  const [typeFilter, setTypeFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<DocumentStatus | "">("");
  const [sort, setSort] = useState<Sort>({ key: "created_at", direction: "desc" });
  const [pageSize, setPageSize] = useState(PAGE_SIZES[0]);
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [dialog, setDialog] = useState<DialogState>(null);
  const [working, setWorking] = useState(false);

  const q = useDebounced(nameFilter.trim());

  const query = useMemo<DocumentQuery>(
    () => ({
      q: q || undefined,
      tags: tagFilter.length ? tagFilter : undefined,
      collection_id: collectionFilter || undefined,
      types: typeFilter ? [typeFilter] : undefined,
      status: statusFilter || undefined,
      sort: sort.key,
      order: sort.direction,
    }),
    [q, tagFilter, collectionFilter, typeFilter, statusFilter, sort],
  );

  const list = useResource(JSON.stringify([query, pageSize, offset]), (signal) =>
    queryDocuments(query, { limit: pageSize, offset }, signal),
  );
  const optionsResource = useResource("options", getIngestOptions);
  const collectionsResource = useResource("collections", listCollections);
  const tagsResource = useResource("tags", listDocumentTags);

  const options = optionsResource.latest ?? FALLBACK_INGEST_OPTIONS;
  const collections = collectionsResource.latest ?? [];
  const tagCounts = tagsResource.latest ?? [];
  const tagNames = tagCounts.map((t) => t.tag);

  // The previous list stays on screen while a new page loads.
  const page = list.data ?? list.latest;
  const documents = page?.items ?? null;
  const total = page?.total ?? 0;
  const loadError = list.error ? errorMessage(list.error) : null;

  const hasProcessing = documents?.some((d) => d.status === "processing") ?? false;
  usePolling(hasProcessing, list.reload, POLL_MS);

  const filtered =
    nameFilter.trim() !== "" ||
    tagFilter.length > 0 ||
    typeFilter !== "" ||
    statusFilter !== "" ||
    collectionFilter !== "";
  const activeCollection = collections.find((c) => c.id === collectionFilter);

  const setCollectionFilter = (id: string) => {
    const params = new URLSearchParams(searchParams);
    if (id) params.set("collection", id);
    else params.delete("collection");
    const text = params.toString();
    router.replace(text ? `${pathname}?${text}` : pathname, { scroll: false });
    setOffset(0);
  };

  const clearFilters = () => {
    setNameFilter("");
    setTagFilter([]);
    setTypeFilter("");
    setStatusFilter("");
    setOffset(0);
    if (collectionFilter) setCollectionFilter("");
  };

  const toggleSort = (key: DocumentSortKey) => {
    setSort((prev) =>
      prev.key === key
        ? { key, direction: prev.direction === "asc" ? "desc" : "asc" }
        : { key, direction: key === "filename" || key === "status" ? "asc" : "desc" },
    );
    setOffset(0);
  };

  const toggleTag = (tag: string) => {
    setTagFilter((prev) => (prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]));
    setOffset(0);
  };

  const selectedIds = useMemo(() => [...selected], [selected]);
  const visibleIds = documents?.map((d) => d.id) ?? [];
  const visibleSelected = visibleIds.filter((id) => selected.has(id)).length;
  const allVisibleSelected = visibleIds.length > 0 && visibleSelected === visibleIds.length;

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
      for (const id of visibleIds) {
        if (allVisibleSelected) next.delete(id);
        else next.add(id);
      }
      return next;
    });

  const refreshAll = () => {
    list.reload();
    tagsResource.reload();
    collectionsResource.reload();
  };

  const handleDelete = async (ids: string[]) => {
    if (!ids.length || working) return;
    setWorking(true);
    const results = await Promise.allSettled(ids.map((id) => deleteDocument(id)));
    // 404: the document is already gone; treated as deleted.
    const failed = results.filter(
      (r): r is PromiseRejectedResult => r.status === "rejected" && !isNotFound(r.reason),
    );
    const removed = new Set(
      ids.filter((_, i) => {
        const r = results[i];
        return r.status === "fulfilled" || isNotFound(r.reason);
      }),
    );
    setSelected((prev) => new Set([...prev].filter((id) => !removed.has(id))));
    // If the last page became empty, go back to the previous non-empty page.
    const remaining = Math.max(0, total - removed.size);
    setOffset((prev) => Math.min(prev, Math.max(0, Math.ceil(remaining / pageSize) - 1) * pageSize));
    setWorking(false);
    setDialog(null);
    refreshAll();

    if (failed.length) {
      noteFailure(failed[0].reason);
      toast({
        tone: "danger",
        title: ids.length === 1 ? "Could not delete the document" : `Could not delete ${failed.length} ${plural(failed.length, "document")}`,
        description: errorMessage(failed[0].reason),
      });
    } else {
      toast({
        tone: "ok",
        title: removed.size === 1 ? "Document deleted" : `${removed.size} documents deleted`,
      });
    }
  };

  const handleReindex = async (ids: string[], chunking: ChunkingRequest) => {
    if (!ids.length || working) return;
    setWorking(true);
    try {
      const counts = { queued: 0, busy: 0, not_found: 0, missing_file: 0 };
      for (const batch of chunked(ids, BULK_REINDEX_LIMIT)) {
        const response = await reindexDocuments(batch, chunking);
        for (const item of response.results) counts[item.result] += 1;
      }
      const skipped = [
        counts.busy ? `${counts.busy} being processed right now` : null,
        counts.not_found ? `${counts.not_found} not found` : null,
        counts.missing_file ? `${counts.missing_file} without a stored file` : null,
      ].filter(Boolean);
      toast({
        tone: counts.queued > 0 ? "ok" : "danger",
        title:
          counts.queued > 0
            ? `${counts.queued} ${plural(counts.queued, "document")} queued for re-indexing`
            : "No documents could be queued",
        description: skipped.length ? `Skipped: ${skipped.join(", ")}.` : undefined,
      });
      setDialog(null);
    } catch (err) {
      noteFailure(err);
      toast({ tone: "danger", title: "Could not start re-indexing", description: errorMessage(err) });
    } finally {
      setWorking(false);
      list.reload();
    }
  };

  const handleMove = async (ids: string[], collectionId: string) => {
    if (!ids.length || working) return;
    setWorking(true);
    try {
      let moved = 0;
      let missing = 0;
      for (const batch of chunked(ids, MOVE_LIMIT)) {
        const response = await moveDocumentsToCollection(collectionId, batch);
        moved += response.moved;
        missing += response.missing.length;
      }
      const name = collections.find((c) => c.id === collectionId)?.name ?? "collection";
      toast({
        tone: "ok",
        title: `${moved} ${plural(moved, "document")} moved to collection "${name}"`,
        description: missing ? `${missing} not found.` : undefined,
      });
      setDialog(null);
      setSelected(new Set());
    } catch (err) {
      noteFailure(err);
      toast({ tone: "danger", title: "Could not move the documents", description: errorMessage(err) });
    } finally {
      setWorking(false);
      refreshAll();
    }
  };

  const handleRetry = async (doc: DocumentInfo) => {
    try {
      const updated = await retryDocument(doc.id);
      list.mutate((prev) => ({
        ...prev,
        items: prev.items.map((d) => (d.id === updated.id ? updated : d)),
      }));
      toast({ tone: "ok", title: "Document is being processed again", description: doc.filename });
    } catch (err) {
      noteFailure(err);
      toast({ tone: "danger", title: "Could not retry", description: errorMessage(err) });
      list.reload();
    }
  };

  // Type filter: the extensions the backend supports, without the dot.
  const typeChoices = [...new Set(options.extensions.map((ext) => ext.replace(/^\./, "")))].sort();

  return (
    <Page
      title="Documents"
      description="Uploaded documents are split into chunks and made searchable. Chat and search use only ready documents."
      actions={
        <ButtonLink href="/collections" icon="folder">
          Collections
        </ButtonLink>
      }
    >
      <UploadPanel
        options={options}
        collections={collections}
        tagSuggestions={tagNames}
        initialCollectionId={collectionFilter || undefined}
        onUploaded={() => {
          setOffset(0);
          refreshAll();
        }}
      />

      {optionsResource.error != null && !optionsResource.latest && (
        <Alert tone="warn">
          Upload options could not be loaded from the server; the documented defaults are shown.
        </Alert>
      )}
      {loadError && <Alert tone="danger">Could not load documents: {loadError}</Alert>}

      <section aria-label="Filters" className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Input
            type="search"
            value={nameFilter}
            onChange={(e) => {
              setNameFilter(e.target.value);
              setOffset(0);
            }}
            placeholder="Filter by name…"
            aria-label="Filter by name"
            maxLength={200}
            className="w-56"
          />
          <Select
            value={collectionFilter}
            onChange={(e) => setCollectionFilter(e.target.value)}
            aria-label="Filter by collection"
            className="w-auto max-w-56"
          >
            <option value="">All collections</option>
            {collections.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.document_count})
              </option>
            ))}
            {collectionFilter && !activeCollection && (
              <option value={collectionFilter}>Selected collection</option>
            )}
          </Select>
          <Select
            value={typeFilter}
            onChange={(e) => {
              setTypeFilter(e.target.value);
              setOffset(0);
            }}
            aria-label="Filter by type"
            className="w-auto"
          >
            <option value="">All types</option>
            {typeChoices.map((type) => (
              <option key={type} value={type}>
                {type.toUpperCase()}
              </option>
            ))}
          </Select>
          <Select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as DocumentStatus | "");
              setOffset(0);
            }}
            aria-label="Filter by status"
            className="w-auto"
          >
            <option value="">All statuses</option>
            <option value="ready">{STATUS_LABELS.ready}</option>
            <option value="processing">{STATUS_LABELS.processing}</option>
            <option value="failed">{STATUS_LABELS.failed}</option>
          </Select>
          <Select
            value=""
            onChange={(e) => {
              if (e.target.value) toggleTag(e.target.value);
            }}
            aria-label="Filter by tag"
            disabled={tagCounts.length === 0}
            className="w-auto max-w-48"
          >
            <option value="">{tagCounts.length ? "Add tag…" : "No tags"}</option>
            {tagCounts
              .filter((t) => !tagFilter.includes(t.tag))
              .map((t) => (
                <option key={t.tag} value={t.tag}>
                  {t.tag} ({t.count})
                </option>
              ))}
          </Select>
          {filtered && (
            <Button variant="ghost" size="sm" onClick={clearFilters}>
              Clear filters
            </Button>
          )}
          <div className="ml-auto flex items-center gap-2 text-xs text-muted">
            {list.loading && documents != null && <Spinner size={12} label="Refreshing list" />}
            {hasProcessing && <span>Watching documents being processed</span>}
          </div>
        </div>
        {tagFilter.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-muted">Tags (documents with all of them):</span>
            {tagFilter.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => toggleTag(tag)}
                aria-label={`Remove tag filter ${tag}`}
                className="inline-flex items-center gap-1 rounded-sm bg-accent/12 px-1.5 py-0.5 font-medium text-accent hover:bg-accent/20"
              >
                {tag}
                <Icon name="close" size={11} />
              </button>
            ))}
          </div>
        )}
      </section>

      {selectedIds.length > 0 && (
        <section
          aria-label="Bulk actions"
          className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-panel px-3 py-2 text-sm"
        >
          <span className="font-medium" aria-live="polite">
            {selectedIds.length} {plural(selectedIds.length, "document")} selected
          </span>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <Button size="sm" icon="refresh" onClick={() => setDialog({ kind: "reindex", ids: selectedIds })}>
              Re-index
            </Button>
            <Button size="sm" icon="folder" onClick={() => setDialog({ kind: "move", ids: selectedIds })}>
              Move to collection
            </Button>
            <Button
              size="sm"
              variant="danger"
              icon="trash"
              onClick={() =>
                setDialog({ kind: "delete", ids: selectedIds, label: `${selectedIds.length} ${plural(selectedIds.length, "document")}` })
              }
            >
              Delete
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
              Clear selection
            </Button>
          </div>
        </section>
      )}

      {documents == null ? (
        !loadError && (
          <p className="flex items-center justify-center gap-2 py-10 text-sm text-muted">
            <Spinner size={14} label="Loading documents" />
            Loading documents…
          </p>
        )
      ) : total === 0 ? (
        filtered ? (
          <EmptyState
            icon="search"
            title="No documents match the filters"
            action={<Button onClick={clearFilters}>Clear filters</Button>}
          />
        ) : (
          <EmptyState
            icon="file"
            title="No documents yet"
            description="Upload files in the area above, import a page from its address, or paste text."
          />
        )
      ) : (
        <>
          <Table caption="Documents">
            <THead>
              <tr>
                <Th className="w-9">
                  <input
                    type="checkbox"
                    aria-label="Select all documents on this page"
                    checked={allVisibleSelected}
                    ref={(el) => {
                      if (el) el.indeterminate = visibleSelected > 0 && !allVisibleSelected;
                    }}
                    onChange={toggleAllVisible}
                  />
                </Th>
                {COLUMNS.map((column) => {
                  const sortKey = column.sort;
                  return (
                    <Th
                      key={column.key}
                      align={column.align}
                      sort={sortKey && sort.key === sortKey ? sort.direction : null}
                      onSort={sortKey ? () => toggleSort(sortKey) : undefined}
                    >
                      {column.label}
                    </Th>
                  );
                })}
                <Th className="w-20">
                  <span className="sr-only">Actions</span>
                </Th>
              </tr>
            </THead>
            <TBody>
              {documents.map((doc) => {
                const type = documentType(doc);
                const source = doc.source_type && doc.source_type !== "file" ? doc.source_type : null;
                return (
                  <Tr key={doc.id} selected={selected.has(doc.id)}>
                    <Td>
                      <input
                        type="checkbox"
                        aria-label={`Select ${doc.filename}`}
                        checked={selected.has(doc.id)}
                        onChange={() => toggleSelected(doc.id)}
                      />
                    </Td>
                    <Td className="max-w-sm min-w-48">
                      <Link
                        href={`/documents/${doc.id}`}
                        title={`${doc.filename}: open details and chunks`}
                        className="block max-w-full truncate rounded-sm font-medium hover:underline"
                      >
                        {doc.filename}
                      </Link>
                      {(doc.tags?.length ?? 0) > 0 && (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {doc.tags?.map((tag) => (
                            <button
                              key={tag}
                              type="button"
                              onClick={() => {
                                if (!tagFilter.includes(tag)) toggleTag(tag);
                              }}
                              title={`Filter by tag "${tag}"`}
                              className="rounded-sm bg-raised px-1.5 py-0.5 text-xs hover:bg-accent/12 hover:text-accent"
                            >
                              {tag}
                            </button>
                          ))}
                        </div>
                      )}
                      {doc.status === "processing" && <StageProgress doc={doc} className="mt-1.5" />}
                      {doc.status === "failed" && doc.error && (
                        <p className="mt-0.5 text-xs break-words whitespace-normal text-danger">
                          {doc.error}
                        </p>
                      )}
                      {doc.reindex_error && (
                        <p className="mt-0.5 flex items-start gap-1 text-xs break-words whitespace-normal text-warn">
                          <Icon name="alert" size={13} className="mt-px shrink-0" />
                          <span>
                            The last re-indexing failed; the old chunks are in use:{" "}
                            {doc.reindex_error}
                          </span>
                        </p>
                      )}
                    </Td>
                    <Td>
                      <div className="flex flex-wrap items-center gap-1">
                        {type ? <Badge className="uppercase">{type}</Badge> : <span className="text-muted">-</span>}
                        {source && (
                          <Badge
                            tone="accent"
                            title={source === "url" ? (doc.source_url ?? "Imported from URL") : "Pasted text"}
                          >
                            {SOURCE_LABELS[source]}
                          </Badge>
                        )}
                        {doc.used_ocr && (
                          <Badge tone="warn" title="Text extracted with OCR">
                            OCR
                          </Badge>
                        )}
                      </div>
                    </Td>
                    <Td className="max-w-40">
                      {doc.collection_id ? (
                        <button
                          type="button"
                          onClick={() => setCollectionFilter(doc.collection_id ?? "")}
                          title={`Filter by collection "${doc.collection_name ?? ""}"`}
                          className="block max-w-full truncate rounded-sm text-left hover:underline"
                        >
                          {doc.collection_name ?? "-"}
                        </button>
                      ) : (
                        <span className="text-muted">-</span>
                      )}
                    </Td>
                    <Td align="right" className="whitespace-nowrap tabular-nums">
                      {formatBytes(doc.size_bytes)}
                    </Td>
                    <Td align="right" className="tabular-nums">
                      {doc.page_count ?? <span className="text-muted">-</span>}
                    </Td>
                    <Td align="right" className="tabular-nums">
                      {doc.chunk_count != null ? formatNumber(doc.chunk_count) : <span className="text-muted">-</span>}
                    </Td>
                    <Td>
                      <StatusBadge status={doc.status} />
                    </Td>
                    <Td className="whitespace-nowrap text-muted">{formatDateTime(doc.created_at)}</Td>
                    <Td align="right" className="whitespace-nowrap">
                      {doc.status === "failed" && (
                        <IconButton
                          icon="refresh"
                          size="sm"
                          label={`Retry ${doc.filename}`}
                          onClick={() => void handleRetry(doc)}
                        />
                      )}
                      <IconButton
                        icon="trash"
                        size="sm"
                        tone="danger"
                        label={`Delete ${doc.filename}`}
                        disabled={working}
                        onClick={() => setDialog({ kind: "delete", ids: [doc.id], label: doc.filename })}
                      />
                    </Td>
                  </Tr>
                );
              })}
            </TBody>
          </Table>
          <Pagination
            label="Document pages"
            total={total}
            limit={pageSize}
            offset={offset}
            onOffsetChange={setOffset}
            pageSizes={PAGE_SIZES}
            onLimitChange={(size) => {
              setPageSize(size);
              setOffset(0);
            }}
          />
        </>
      )}

      <ConfirmDialog
        open={dialog?.kind === "delete"}
        title={dialog?.kind === "delete" && dialog.ids.length > 1 ? "Delete documents?" : "Delete document?"}
        confirmLabel="Delete permanently"
        busy={working}
        onClose={() => setDialog(null)}
        onConfirm={() => {
          if (dialog?.kind === "delete") void handleDelete(dialog.ids);
        }}
      >
        <p>
          <strong className="break-words">{dialog?.kind === "delete" ? dialog.label : ""}</strong>{" "}
          will be deleted, including chunks, extracted text and stored files. This cannot be undone.
        </p>
      </ConfirmDialog>

      <ReindexDialog
        open={dialog?.kind === "reindex"}
        title={`Re-index selected documents (${dialog?.kind === "reindex" ? dialog.ids.length : 0})`}
        initial={options.defaults}
        options={options}
        busy={working}
        note={
          <Alert tone="warn">
            All selected documents are chunked again with the settings below and their embeddings are
            recomputed. If evaluation documents are selected, the baseline measurements change.
          </Alert>
        }
        onClose={() => setDialog(null)}
        onSubmit={(request) => {
          if (dialog?.kind === "reindex") void handleReindex(dialog.ids, request);
        }}
      />

      <MoveDialog
        open={dialog?.kind === "move"}
        title={`Move selected documents to a collection (${dialog?.kind === "move" ? dialog.ids.length : 0})`}
        collections={collections}
        busy={working}
        onClose={() => setDialog(null)}
        onSubmit={(collectionId) => {
          if (dialog?.kind === "move") void handleMove(dialog.ids, collectionId);
        }}
      />
    </Page>
  );
}
