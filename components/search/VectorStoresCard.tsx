"use client";

import { useState, type ReactNode } from "react";
import { ConfirmDialog } from "@/components/documents/ConfirmDialog";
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
  source: { label: "doğruluk kaynağı", tone: "neutral" },
  idle: { label: "henüz eşitlenmedi", tone: "neutral" },
  syncing: { label: "eşitleniyor", tone: "accent" },
  ok: { label: "eşitlendi", tone: "ok" },
  unavailable: { label: "ulaşılamıyor", tone: "warn" },
  error: { label: "eşitleme hatası", tone: "danger" },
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
  if (result.skipped) return `Atlandı: ${result.reason ?? "başka bir örnek eşitliyor"}`;
  const parts = [
    `${formatNumber(result.upserted ?? 0)} parça yazıldı`,
    `${formatNumber(result.deleted ?? 0)} parça silindi`,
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
    <section aria-label={`${store.name} deposu`} className="min-w-0 rounded-md border border-line p-3">
      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        <h3 className="font-mono text-sm font-semibold">{store.name}</h3>
        <Badge tone={store.available ? "ok" : "danger"}>{store.available ? "erişilebilir" : "kapalı"}</Badge>
        {isDefault && <Badge tone="accent">varsayılan</Badge>}
        {state && <Badge tone={state.tone}>{state.label}</Badge>}
        {sync?.in_sync === false && <Badge tone="warn">eşit değil</Badge>}
      </div>
      {store.error && (
        <Alert tone="warn" className="mb-2">
          {store.error}
        </Alert>
      )}
      {sync?.error && sync.error !== store.error && (
        <Alert tone="warn" className="mb-2">
          Eşitleme: {sync.error}
        </Alert>
      )}
      <dl className="divide-y divide-line text-sm">
        <Item label="Parça sayısı">{store.count != null ? formatNumber(store.count) : "-"}</Item>
        {store.url && <Item label="Adres">{store.url}</Item>}
        {store.collection && (
          <Item label="Koleksiyon">
            {store.collection}
            {store.collection_exists === false ? " (yok)" : ""}
          </Item>
        )}
        {index && (
          <>
            <Item label="İndeks">
              {[index.type, index.distance, index.name].filter(Boolean).join(" · ") || "-"}
            </Item>
            <Item label="HNSW m / ef_construction">
              {index.m ?? "-"} / {index.ef_construction ?? "-"}
            </Item>
            <Item
              label="ef_search"
              title="Sorguda verilmezse kullanılan arama genişliği"
            >
              {index.ef_search ?? "deponun varsayılanı"}
            </Item>
            {index.size_bytes != null && <Item label="İndeks boyutu">{formatBytes(index.size_bytes)}</Item>}
            {index.indexed_vectors_count != null && (
              <Item
                label="İndeksli vektör"
                title="Küçük segmentlerde HNSW kurulmaz, tam tarama yapılır; bu yüzden 0 olabilir"
              >
                {formatNumber(index.indexed_vectors_count)}
                {index.segments_count != null ? ` · ${index.segments_count} segment` : ""}
              </Item>
            )}
            {index.full_scan_threshold_kb != null && (
              <Item label="Tam tarama eşiği">{formatNumber(index.full_scan_threshold_kb)} KB</Item>
            )}
            {index.status && <Item label="Durum">{index.status}</Item>}
            {index.sparse && (
              <Item label="Seyrek vektör">
                {[index.sparse.name, index.sparse.modifier, index.sparse.weights].filter(Boolean).join(" · ")}
              </Item>
            )}
          </>
        )}
        {pending && (
          <Item
            label="Bekleyen"
            title="Eksik: PostgreSQL'de olup depoya yazılmamış. Fazla: depoda olup PostgreSQL'den silinmiş."
          >
            {formatNumber(pending.missing)} eksik · {formatNumber(pending.stale)} fazla
            <span className="text-muted"> (PostgreSQL: {formatNumber(pending.postgres_count)})</span>
          </Item>
        )}
        {sync?.last_sync_at && (
          <Item label="Son eşitleme">
            {formatDateTime(sync.last_sync_at)}
            {sync.last_duration_ms != null ? ` · ${formatDuration(sync.last_duration_ms)}` : ""}
          </Item>
        )}
        {sync?.runs != null && (
          <Item label="Eşitleme sayısı" title="Bu backend örneğinin yaptığı eşitlemeler; yeniden başlayınca sıfırlanır">
            {formatNumber(sync.runs)}
            {sync.listening != null ? (sync.listening ? " · değişiklikler dinleniyor" : " · dinlemiyor") : ""}
          </Item>
        )}
      </dl>
    </section>
  );
}

/** Vektör depolarının durumu (`GET /api/vector-stores`) ve Qdrant eşitleme düğmeleri. */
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
        title: kind === "sync" ? "Qdrant eşitlendi" : "Qdrant koleksiyonu yeniden kuruldu",
        description: describeSync(result),
      });
      setConfirm(null);
    } catch (err) {
      noteFailure(err);
      toast({
        tone: "danger",
        title: kind === "sync" ? "Qdrant eşitlenemedi" : "Qdrant yeniden kurulamadı",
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
        title="Vektör depoları"
        description="PostgreSQL'deki parçalar doğruluk kaynağıdır; Qdrant onlardan kendiliğinden eşitlenir. Düğmeler elle tetiklemek içindir."
        actions={
          <>
            <Button size="sm" variant="ghost" icon="refresh" onClick={resource.reload}>
              Yenile
            </Button>
            <Button
              size="sm"
              disabled={!qdrant?.available || working}
              title={qdrant?.available ? "Eksikleri yazar, fazlaları siler" : "Qdrant'a ulaşılamıyor"}
              onClick={() => setConfirm("sync")}
            >
              Qdrant&apos;ı eşitle
            </Button>
            <Button
              size="sm"
              variant="danger"
              disabled={!qdrant?.available || working}
              title={qdrant?.available ? "Koleksiyonu silip baştan kurar" : "Qdrant'a ulaşılamıyor"}
              onClick={() => setConfirm("rebuild")}
            >
              Yeniden kur
            </Button>
          </>
        }
      />
      {resource.error != null && (
        <Alert tone="danger" className="mb-3">
          Depo durumu alınamadı: {errorMessage(resource.error)}
        </Alert>
      )}
      {!data ? (
        resource.error == null && (
          <p className="flex items-center gap-2 text-sm text-muted">
            <Spinner size={14} label="Depo durumu yükleniyor" />
            Depo durumu yükleniyor…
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
        title="Qdrant şimdi eşitlensin mi?"
        confirmLabel="Eşitle"
        tone="primary"
        busy={working}
        onClose={() => setConfirm(null)}
        onConfirm={() => void run("sync")}
      >
        <p>
          PostgreSQL&apos;de olup Qdrant&apos;ta eksik olan parçalar yazılır, PostgreSQL&apos;den silinmiş
          olanlar Qdrant&apos;tan kaldırılır. Embedding yeniden hesaplanmaz. Normalde bu işlem
          kendiliğinden yapılır.
        </p>
      </ConfirmDialog>

      <ConfirmDialog
        open={confirm === "rebuild"}
        title="Qdrant koleksiyonu yeniden kurulsun mu?"
        confirmLabel="Sil ve yeniden kur"
        busy={working}
        onClose={() => setConfirm(null)}
        onConfirm={() => void run("rebuild")}
      >
        <p>
          Qdrant koleksiyonu <strong>silinir</strong> ve tüm parçalar PostgreSQL&apos;den yeniden kopyalanır
          (embedding yeniden hesaplanmaz). İşlem sürerken Qdrant ile yapılan aramalar pgvector&apos;e düşer.
        </p>
        <p className="text-muted">
          HNSW ayarları (QDRANT_HNSW_M, QDRANT_HNSW_EF_CONSTRUCT) ya da seyrek vektör formülü değiştiğinde
          gerekir.
        </p>
      </ConfirmDialog>
    </Card>
  );
}
