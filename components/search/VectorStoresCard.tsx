"use client";

import { useState, type ReactNode } from "react";
import { ConfirmDialog } from "@/components/ui";
import { useResource } from "@/components/documents/hooks";
import { formatNumber } from "@/components/documents/labels";
import { useHealth } from "@/components/shell";
import { Alert, Badge, Button, Card, CardHeader, Spinner, useToast, type BadgeTone } from "@/components/ui";
import {
  errorMessage,
  getVectorStores,
  rebuildQdrant,
  syncQdrant,
  type QdrantSyncResult,
  type VectorStoreStatus,
} from "@/lib/api";
import { formatBytes, formatDateTime, formatDuration } from "@/lib/format";

const SYNC_STATE: Record<string, { label: string; tone: BadgeTone }> = {
  source: { label: "source of truth", tone: "neutral" },
  idle: { label: "not synced yet", tone: "neutral" },
  syncing: { label: "syncing", tone: "accent" },
  ok: { label: "synced", tone: "ok" },
  unavailable: { label: "unreachable", tone: "warn" },
  error: { label: "sync error", tone: "danger" },
};

function Item({ label, children, title }: { label: string; children: ReactNode; title?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1" title={title}>
      <dt className="shrink-0 text-muted">{label}</dt>
      <dd className="min-w-0 text-right break-words tabular-nums">{children}</dd>
    </div>
  );
}

function describeSync(result: QdrantSyncResult): string {
  if (result.skipped) return `Skipped: ${result.reason ?? "another instance is syncing"}`;
  const parts = [
    `${formatNumber(result.upserted ?? 0)} chunks written`,
    `${formatNumber(result.deleted ?? 0)} chunks deleted`,
  ];
  if (result.duration_ms != null) parts.push(formatDuration(result.duration_ms));
  return parts.join(", ");
}

function StoreColumn({ store, isDefault }: { store: VectorStoreStatus; isDefault: boolean }) {
  const index = store.index;
  const sync = store.sync;
  const state = sync?.state ? (SYNC_STATE[sync.state] ?? { label: sync.state, tone: "neutral" as const }) : null;
  const pending = typeof sync?.pending === "object" && sync.pending !== null ? sync.pending : null;

  return (
    <section aria-label={`${store.name} store`} className="min-w-0 rounded-md border border-line p-3">
      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        <h3 className="font-mono text-sm font-semibold">{store.name}</h3>
        <Badge tone={store.available ? "ok" : "danger"}>{store.available ? "available" : "off"}</Badge>
        {isDefault && <Badge tone="accent">default</Badge>}
        {state && <Badge tone={state.tone}>{state.label}</Badge>}
        {sync?.in_sync === false && <Badge tone="warn">out of sync</Badge>}
      </div>
      {store.error && (
        <Alert tone="warn" className="mb-2">
          {store.error}
        </Alert>
      )}
      {sync?.error && sync.error !== store.error && (
        <Alert tone="warn" className="mb-2">
          Sync: {sync.error}
        </Alert>
      )}
      <dl className="divide-y divide-line text-sm">
        <Item label="Chunk count">{store.count != null ? formatNumber(store.count) : "-"}</Item>
        {store.url && <Item label="Address">{store.url}</Item>}
        {store.collection && (
          <Item label="Collection">
            {store.collection}
            {store.collection_exists === false ? " (missing)" : ""}
          </Item>
        )}
        {index && (
          <>
            <Item label="Index">
              {[index.type, index.distance, index.name].filter(Boolean).join(" · ") || "-"}
            </Item>
            <Item label="HNSW m / ef_construction">
              {index.m ?? "-"} / {index.ef_construction ?? "-"}
            </Item>
            <Item
              label="ef_search"
              title="Search width used when the query does not set one"
            >
              {index.ef_search ?? "the store's default"}
            </Item>
            {index.size_bytes != null && <Item label="Index size">{formatBytes(index.size_bytes)}</Item>}
            {index.indexed_vectors_count != null && (
              <Item
                label="Indexed vectors"
                title="HNSW is not built for small segments, a full scan is done instead; so this can be 0"
              >
                {formatNumber(index.indexed_vectors_count)}
                {index.segments_count != null ? ` · ${index.segments_count} segments` : ""}
              </Item>
            )}
            {index.full_scan_threshold_kb != null && (
              <Item label="Full scan threshold">{formatNumber(index.full_scan_threshold_kb)} KB</Item>
            )}
            {index.status && <Item label="Status">{index.status}</Item>}
            {index.sparse && (
              <Item label="Sparse vector">
                {[index.sparse.name, index.sparse.modifier, index.sparse.weights].filter(Boolean).join(" · ")}
              </Item>
            )}
          </>
        )}
        {pending && (
          <Item
            label="Pending"
            title="Missing: in PostgreSQL but not written to the store. Stale: in the store but deleted from PostgreSQL."
          >
            {formatNumber(pending.missing)} missing · {formatNumber(pending.stale)} stale
            <span className="text-muted"> (PostgreSQL: {formatNumber(pending.postgres_count)})</span>
          </Item>
        )}
        {sync?.last_sync_at && (
          <Item label="Last sync">
            {formatDateTime(sync.last_sync_at)}
            {sync.last_duration_ms != null ? ` · ${formatDuration(sync.last_duration_ms)}` : ""}
          </Item>
        )}
        {sync?.runs != null && (
          <Item label="Sync count" title="Syncs done by this backend instance; resets on restart">
            {formatNumber(sync.runs)}
            {sync.listening != null ? (sync.listening ? " · listening for changes" : " · not listening") : ""}
          </Item>
        )}
      </dl>
    </section>
  );
}

/** Status of the vector stores (`GET /api/vector-stores`) and the Qdrant sync buttons. */
export default function VectorStoresCard() {
  const { noteFailure } = useHealth();
  const toast = useToast();
  const resource = useResource("vector-stores", getVectorStores);
  const [confirm, setConfirm] = useState<"sync" | "rebuild" | null>(null);
  const [working, setWorking] = useState(false);

  const data = resource.latest;
  const qdrant = data?.stores.find((s) => s.name === "qdrant");

  const run = async (kind: "sync" | "rebuild") => {
    if (working) return;
    setWorking(true);
    try {
      const result = kind === "sync" ? await syncQdrant() : await rebuildQdrant();
      toast({
        tone: result.skipped ? "info" : "ok",
        title: kind === "sync" ? "Qdrant synced" : "Qdrant collection rebuilt",
        description: describeSync(result),
      });
      setConfirm(null);
    } catch (err) {
      noteFailure(err);
      toast({
        tone: "danger",
        title: kind === "sync" ? "Could not sync Qdrant" : "Could not rebuild Qdrant",
        description: errorMessage(err),
      });
    } finally {
      setWorking(false);
      resource.reload();
    }
  };

  return (
    <Card>
      <CardHeader
        title="Vector stores"
        description="The chunks in PostgreSQL are the source of truth; Qdrant is synced from them automatically. The buttons are for triggering it by hand."
        actions={
          <>
            <Button size="sm" variant="ghost" icon="refresh" onClick={resource.reload}>
              Refresh
            </Button>
            <Button
              size="sm"
              disabled={!qdrant?.available || working}
              title={qdrant?.available ? "Writes the missing chunks, deletes the stale ones" : "Qdrant is unreachable"}
              onClick={() => setConfirm("sync")}
            >
              Sync Qdrant
            </Button>
            <Button
              size="sm"
              variant="danger"
              disabled={!qdrant?.available || working}
              title={qdrant?.available ? "Deletes the collection and builds it from scratch" : "Qdrant is unreachable"}
              onClick={() => setConfirm("rebuild")}
            >
              Rebuild
            </Button>
          </>
        }
      />
      {resource.error != null && (
        <Alert tone="danger" className="mb-3">
          Could not load store status: {errorMessage(resource.error)}
        </Alert>
      )}
      {!data ? (
        resource.error == null && (
          <p className="flex items-center gap-2 text-sm text-muted">
            <Spinner size={14} label="Loading store status" />
            Loading store status…
          </p>
        )
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {data.stores.map((store) => (
            <StoreColumn key={store.name} store={store} isDefault={store.name === data.default} />
          ))}
        </div>
      )}

      <ConfirmDialog
        open={confirm === "sync"}
        title="Sync Qdrant now?"
        confirmLabel="Sync"
        tone="primary"
        busy={working}
        onClose={() => setConfirm(null)}
        onConfirm={() => void run("sync")}
      >
        <p>
          Chunks that are in PostgreSQL but missing in Qdrant are written, and chunks deleted from PostgreSQL
          are removed from Qdrant. Embeddings are not recomputed. Normally this happens
          automatically.
        </p>
      </ConfirmDialog>

      <ConfirmDialog
        open={confirm === "rebuild"}
        title="Rebuild the Qdrant collection?"
        confirmLabel="Delete and rebuild"
        busy={working}
        onClose={() => setConfirm(null)}
        onConfirm={() => void run("rebuild")}
      >
        <p>
          The Qdrant collection is <strong>deleted</strong> and all chunks are copied again from PostgreSQL
          (embeddings are not recomputed). While it runs, searches using Qdrant fall back to pgvector.
        </p>
        <p className="text-muted">
          Needed when the HNSW settings (QDRANT_HNSW_M, QDRANT_HNSW_EF_CONSTRUCT) or the sparse vector formula
          change.
        </p>
      </ConfirmDialog>
    </Card>
  );
}
