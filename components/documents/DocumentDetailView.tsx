"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import { Page, useHealth } from "@/components/shell";
import {
  Alert,
  Badge,
  Button,
  ButtonLink,
  buttonClasses,
  Card,
  CardHeader,
  Dialog,
  EmptyState,
  Field,
  Icon,
  Input,
  Select,
  Spinner,
  useToast,
} from "@/components/ui";
import {
  ApiError,
  deleteDocument,
  documentFileUrl,
  errorMessage,
  getDocument,
  getDocumentStats,
  getIngestOptions,
  listCollections,
  listDocumentTags,
  reindexDocument,
  retryDocument,
  updateDocument,
  type ChunkingRequest,
  type DocumentInfo,
  type DocumentStats,
  type DocumentUpdate,
} from "@/lib/api";
import { formatBytes, formatDateTime } from "@/lib/format";
import ChunkExplorer from "./ChunkExplorer";
import { ConfirmDialog } from "@/components/ui";
import { usePolling, useResource } from "./hooks";
import {
  documentType,
  FALLBACK_INGEST_OPTIONS,
  formatNumber,
  SOURCE_LABELS,
  strategyLabel,
} from "./labels";
import { LengthHistogram } from "./LengthHistogram";
import { ReindexDialog } from "./ReindexDialog";
import { StageProgress } from "./StageProgress";
import { StatusBadge } from "./StatusBadge";
import { TagInput } from "./TagInput";

const POLL_MS = 1000;

const dash = <span className="text-muted">-</span>;

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1.5">
      <dt className="shrink-0 text-muted">{label}</dt>
      <dd className="min-w-0 text-right break-words">{children}</dd>
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="rounded-md border border-line bg-panel px-3 py-2" title={hint}>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-0.5 text-base font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

function RenameForm({
  doc,
  busy,
  onSubmit,
  onClose,
}: {
  doc: DocumentInfo;
  busy: boolean;
  onSubmit: (filename: string) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(doc.filename);
  const trimmed = name.trim();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (trimmed && trimmed !== doc.filename) onSubmit(trimmed);
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-4 p-4">
      <Field
        label="Document name"
        hint="Renaming does not affect the stored file or the chunks; the new name appears in search results."
      >
        <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={200} autoFocus required />
      </Field>
      <div className="flex flex-wrap justify-end gap-2">
        <Button onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" loading={busy} disabled={!trimmed || trimmed === doc.filename}>
          Save
        </Button>
      </div>
    </form>
  );
}

function sameTags(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((tag, i) => tag === b[i]);
}

function StatsCard({ documentId, version }: { documentId: string; version: string }) {
  const stats = useResource<DocumentStats>(`stats:${documentId}:${version}`, (signal) =>
    getDocumentStats(documentId, signal),
  );
  const data = stats.data ?? stats.latest;
  const length = data?.chunk_length ?? null;

  return (
    <Card>
      <CardHeader
        title="Statistics"
        description="Chunk lengths are in characters; token counts are approximate (characters / 4)."
      />
      {stats.error != null && !data ? (
        <Alert tone="danger">Could not load statistics: {errorMessage(stats.error)}</Alert>
      ) : !data ? (
        <p className="flex items-center gap-2 text-sm text-muted">
          <Spinner size={14} label="Loading statistics" />
          Loading statistics…
        </p>
      ) : (
        <div className="flex flex-col gap-4">
          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat label="Chunk count" value={formatNumber(data.chunk_count)} />
            <Stat label="Mean length" value={length ? formatNumber(Math.round(length.mean)) : "-"} />
            <Stat label="Median" value={length ? formatNumber(length.median) : "-"} />
            <Stat
              label="Shortest – longest"
              value={length ? `${formatNumber(length.min)} – ${formatNumber(length.max)}` : "-"}
            />
            <Stat label="90th percentile" value={length ? formatNumber(length.p90) : "-"} />
            <Stat
              label="Overlap ratio"
              value={data.overlap_ratio != null ? `${(data.overlap_ratio * 100).toFixed(1)}%` : "-"}
              hint="The ratio of the chunks' total length to the document text, minus 1; the more overlap, the larger it is."
            />
            <Stat
              label="Document text"
              value={data.char_count != null ? formatNumber(data.char_count) : "-"}
              hint="Character count of the extracted text"
            />
            <Stat
              label="Chunks (tokens)"
              value={`≈ ${formatNumber(data.chunk_token_estimate)}`}
              hint="Approximate token count computed from the chunks' total length"
            />
          </dl>
          {data.histogram.length > 0 ? (
            <LengthHistogram buckets={data.histogram} median={length?.median} />
          ) : (
            <p className="text-sm text-muted">No chunks yet; the distribution could not be drawn.</p>
          )}
        </div>
      )}
    </Card>
  );
}

/** `/documents/[id]`: metadata, actions, statistics and the chunk explorer. */
export default function DocumentDetailView() {
  const { id } = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { noteFailure } = useHealth();
  const toast = useToast();

  const chunkParam = searchParams.get("chunk");
  const initialChunkId = chunkParam && /^\d+$/.test(chunkParam) ? Number(chunkParam) : null;

  const resource = useResource(`document:${id}`, (signal) => getDocument(id, signal));
  const optionsResource = useResource("options", getIngestOptions);
  const collectionsResource = useResource("collections", listCollections);
  const tagsResource = useResource("tags", listDocumentTags);

  const [dialog, setDialog] = useState<"rename" | "reindex" | "delete" | null>(null);
  const [working, setWorking] = useState(false);
  const [tagDraft, setTagDraft] = useState<string[] | null>(null);

  const doc = resource.data ?? null;
  const options = optionsResource.latest ?? FALLBACK_INGEST_OPTIONS;
  const collections = collectionsResource.latest ?? [];

  usePolling(doc?.status === "processing", resource.reload, POLL_MS);

  const errorStatus = resource.error instanceof ApiError ? resource.error.status : null;
  const missing = errorStatus === 404 || errorStatus === 422;

  if (!doc) {
    return (
      <Page
        title="Document"
        actions={
          <ButtonLink href="/documents" variant="ghost" icon="file">
            Documents
          </ButtonLink>
        }
      >
        {missing ? (
          <EmptyState
            icon="file"
            title="Document not found"
            description="The document may have been deleted or the link may be wrong."
            action={<ButtonLink href="/documents">Back to documents</ButtonLink>}
          />
        ) : resource.error != null ? (
          <Alert tone="danger">Could not load the document: {errorMessage(resource.error)}</Alert>
        ) : (
          <p className="flex items-center justify-center gap-2 py-10 text-sm text-muted">
            <Spinner size={14} label="Loading document" />
            Loading document…
          </p>
        )}
      </Page>
    );
  }

  const processing = doc.status === "processing";
  const tags = doc.tags ?? [];
  const tagsDirty = tagDraft != null && !sameTags(tagDraft, tags);
  const type = documentType(doc);
  const metadataEntries = Object.entries(doc.metadata ?? {});
  // To reload chunks, text and statistics when the document is reprocessed.
  const version = `${doc.status}:${doc.processed_at ?? ""}:${doc.chunk_count ?? ""}`;

  /** Runs the request; on success updates the document with the response. */
  const run = async (action: () => Promise<DocumentInfo>, okTitle: string, failTitle: string) => {
    if (working) return false;
    setWorking(true);
    try {
      const updated = await action();
      resource.mutate(() => updated);
      toast({ tone: "ok", title: okTitle });
      return true;
    } catch (err) {
      noteFailure(err);
      toast({ tone: "danger", title: failTitle, description: errorMessage(err) });
      resource.reload();
      return false;
    } finally {
      setWorking(false);
    }
  };

  const patch = (update: DocumentUpdate, okTitle: string, failTitle: string) =>
    run(() => updateDocument(doc.id, update), okTitle, failTitle);

  const dropChunkParam = () => {
    if (chunkParam) router.replace(`/documents/${doc.id}`, { scroll: false });
  };

  const handleReindex = async (request: ChunkingRequest) => {
    const ok = await run(
      () => reindexDocument(doc.id, request),
      "Re-indexing started",
      "Could not start re-indexing",
    );
    if (ok) {
      setDialog(null);
      // The new chunks get different ids; the old chunk link in the address is dropped.
      dropChunkParam();
    }
  };

  const handleRetry = async () => {
    const ok = await run(() => retryDocument(doc.id), "Document is being processed again", "Could not retry");
    if (ok) dropChunkParam();
  };

  const handleDelete = async () => {
    if (working) return;
    setWorking(true);
    try {
      await deleteDocument(doc.id);
      toast({ tone: "ok", title: "Document deleted", description: doc.filename });
      router.push("/documents");
    } catch (err) {
      noteFailure(err);
      toast({ tone: "danger", title: "Could not delete the document", description: errorMessage(err) });
      setWorking(false);
      setDialog(null);
    }
  };

  return (
    <Page
      title={doc.filename}
      description={
        <span className="flex flex-wrap items-center gap-2">
          <Link href="/documents" className="underline underline-offset-2 hover:text-fg">
            Documents
          </Link>
          <span aria-hidden="true">›</span>
          <StatusBadge status={doc.status} />
          {type && <Badge className="uppercase">{type}</Badge>}
          {doc.source_type && doc.source_type !== "file" && (
            <Badge tone="accent">{SOURCE_LABELS[doc.source_type]}</Badge>
          )}
          {doc.used_ocr && <Badge tone="warn">OCR</Badge>}
        </span>
      }
      actions={
        <>
          <Button icon="edit" onClick={() => setDialog("rename")} disabled={working}>
            Rename
          </Button>
          {doc.status === "failed" && (
            <Button icon="refresh" onClick={() => void handleRetry()} loading={working} title="Process again with the settings it was uploaded with">
              Retry
            </Button>
          )}
          <Button
            icon="refresh"
            onClick={() => setDialog("reindex")}
            disabled={processing || working}
            title={processing ? "The document is being processed right now" : "Process again with chunking settings you choose"}
          >
            Re-index
          </Button>
          <a href={documentFileUrl(doc.id)} download className={buttonClasses("secondary", "md")}>
            <Icon name="download" size={16} />
            Download
          </a>
          <Button variant="danger" icon="trash" onClick={() => setDialog("delete")} disabled={working}>
            Delete
          </Button>
        </>
      }
    >
      {doc.status === "failed" && (
        <Alert tone="danger">
          The document could not be processed: {doc.error || "no reason was reported."} &quot;Retry&quot; processes it
          with the same settings, &quot;Re-index&quot; with new settings.
        </Alert>
      )}
      {doc.reindex_error && (
        <Alert tone="warn">
          The last re-indexing failed; the document is still searchable with its old chunks:{" "}
          {doc.reindex_error}
        </Alert>
      )}
      {processing && (
        <Card>
          <StageProgress doc={doc} />
          <p className="mt-2 text-xs text-muted">
            Progress refreshes once a second; polling stops while the tab is in the background.
          </p>
        </Card>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader title="Metadata" />
          <dl className="divide-y divide-line text-sm">
            <Row label="Source">
              {doc.source_type ? SOURCE_LABELS[doc.source_type] : dash}
              {doc.source_url && (
                <a
                  href={doc.source_url}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="ml-2 inline-flex items-center gap-1 break-all text-accent underline underline-offset-2"
                >
                  {doc.source_url}
                  <Icon name="external" size={12} />
                </a>
              )}
            </Row>
            <Row label="Size">{formatBytes(doc.size_bytes)}</Row>
            <Row label="Pages">{doc.page_count ?? dash}</Row>
            <Row label="Chunks">{doc.chunk_count != null ? formatNumber(doc.chunk_count) : dash}</Row>
            <Row label="Text">
              {doc.char_count != null ? (
                <>
                  {formatNumber(doc.char_count)} characters · ≈ {formatNumber(doc.token_estimate)} tokens
                </>
              ) : (
                dash
              )}
            </Row>
            <Row label="OCR">{doc.used_ocr == null ? dash : doc.used_ocr ? "Used" : "Not used"}</Row>
            <Row label="Chunking">
              {doc.chunking ? (
                <>
                  {strategyLabel(doc.chunking.strategy)} · {doc.chunking.size}/{doc.chunking.overlap}
                  {doc.chunking.contextual ? " · contextual" : ""}
                  {doc.chunking.semantic_threshold != null ? ` · threshold ${doc.chunking.semantic_threshold}` : ""}
                </>
              ) : (
                <span className="text-muted">not stored (old document)</span>
              )}
            </Row>
            <Row label="Uploaded">{formatDateTime(doc.created_at)}</Row>
            <Row label="Last processed">{doc.processed_at ? formatDateTime(doc.processed_at) : dash}</Row>
            <Row label="Updated">{doc.updated_at ? formatDateTime(doc.updated_at) : dash}</Row>
            <Row label="ID">
              <code className="font-mono text-xs break-all">{doc.id}</code>
            </Row>
            {doc.content_hash && (
              <Row label="SHA-256">
                <code className="font-mono text-xs break-all" title="Content hash used for duplicate detection">
                  {doc.content_hash}
                </code>
              </Row>
            )}
            {metadataEntries.map(([key, value]) => (
              <Row key={key} label={key}>
                {value == null ? dash : String(value)}
              </Row>
            ))}
          </dl>
        </Card>

        <div className="flex flex-col gap-5">
          <Card>
            <CardHeader title="Collection and tags" />
            <div className="flex flex-col gap-3">
              <Field label="Collection">
                <Select
                  value={doc.collection_id ?? ""}
                  disabled={working || collections.length === 0}
                  onChange={(e) => {
                    const target = collections.find((c) => c.id === e.target.value);
                    if (target) {
                      void patch(
                        { collection_id: target.id },
                        `Document moved to collection "${target.name}"`,
                        "Could not change the collection",
                      );
                    }
                  }}
                >
                  {!collections.some((c) => c.id === doc.collection_id) && (
                    <option value={doc.collection_id ?? ""}>{doc.collection_name ?? "-"}</option>
                  )}
                  {collections.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <div className="flex flex-col gap-1 text-sm">
                <span className="font-medium" aria-hidden="true">
                  Tags
                </span>
                <TagInput
                  label="Tags"
                  value={tagDraft ?? tags}
                  onChange={setTagDraft}
                  suggestions={(tagsResource.latest ?? []).map((t) => t.tag)}
                  disabled={working}
                />
                <div className="flex flex-wrap items-center gap-2">
                  <span className="mr-auto text-xs text-muted">
                    {tagsDirty ? "There are unsaved changes." : "At most 50 tags; each at most 64 characters."}
                  </span>
                  {tagsDirty && (
                    <>
                      <Button size="sm" variant="ghost" onClick={() => setTagDraft(null)} disabled={working}>
                        Revert
                      </Button>
                      <Button
                        size="sm"
                        variant="primary"
                        loading={working}
                        onClick={async () => {
                          const ok = await patch(
                            { tags: tagDraft ?? [] },
                            "Tags updated",
                            "Could not save tags",
                          );
                          if (ok) {
                            setTagDraft(null);
                            tagsResource.reload();
                          }
                        }}
                      >
                        Save tags
                      </Button>
                    </>
                  )}
                </div>
              </div>
            </div>
          </Card>
        </div>
      </div>

      <StatsCard documentId={doc.id} version={version} />

      <Card>
        <CardHeader
          title="Chunk explorer"
          description="When a chunk is selected, the matching range in the document's full text is highlighted."
        />
        <ChunkExplorer
          key={doc.processed_at ?? "first"}
          documentId={doc.id}
          version={version}
          chunkCount={doc.chunk_count}
          pageCount={doc.page_count}
          initialChunkId={initialChunkId}
        />
      </Card>

      <Dialog open={dialog === "rename"} onClose={working ? () => {} : () => setDialog(null)} title="Rename document">
        <RenameForm
          doc={doc}
          busy={working}
          onClose={() => setDialog(null)}
          onSubmit={async (filename) => {
            const ok = await patch({ filename }, "Document renamed", "Could not rename");
            if (ok) setDialog(null);
          }}
        />
      </Dialog>

      <ReindexDialog
        open={dialog === "reindex"}
        title="Re-index document"
        initial={doc.chunking ?? options.defaults}
        options={options}
        busy={working}
        onClose={() => setDialog(null)}
        onSubmit={(request) => void handleReindex(request)}
      />

      <ConfirmDialog
        open={dialog === "delete"}
        title="Delete document?"
        confirmLabel="Delete permanently"
        busy={working}
        onClose={() => setDialog(null)}
        onConfirm={() => void handleDelete()}
      >
        <p>
          <strong className="break-words">{doc.filename}</strong> will be deleted together with its chunks, extracted
          text and stored file. This cannot be undone.
        </p>
      </ConfirmDialog>
    </Page>
  );
}
