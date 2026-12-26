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
        label="Belge adı"
        hint="Ad değiştirmek saklanan dosyayı ve parçaları etkilemez; arama sonuçlarında yeni ad görünür."
      >
        <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={200} autoFocus required />
      </Field>
      <div className="flex flex-wrap justify-end gap-2">
        <Button onClick={onClose} disabled={busy}>
          Vazgeç
        </Button>
        <Button type="submit" variant="primary" loading={busy} disabled={!trimmed || trimmed === doc.filename}>
          Kaydet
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
        title="İstatistikler"
        description="Parça uzunlukları karakter cinsindendir; token sayıları yaklaşıktır (karakter / 4)."
      />
      {stats.error != null && !data ? (
        <Alert tone="danger">İstatistikler alınamadı: {errorMessage(stats.error)}</Alert>
      ) : !data ? (
        <p className="flex items-center gap-2 text-sm text-muted">
          <Spinner size={14} label="İstatistikler yükleniyor" />
          İstatistikler yükleniyor…
        </p>
      ) : (
        <div className="flex flex-col gap-4">
          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat label="Parça sayısı" value={formatNumber(data.chunk_count)} />
            <Stat label="Ortalama uzunluk" value={length ? formatNumber(Math.round(length.mean)) : "-"} />
            <Stat label="Ortanca" value={length ? formatNumber(length.median) : "-"} />
            <Stat
              label="En kısa – en uzun"
              value={length ? `${formatNumber(length.min)} – ${formatNumber(length.max)}` : "-"}
            />
            <Stat label="90. yüzdelik" value={length ? formatNumber(length.p90) : "-"} />
            <Stat
              label="Örtüşme oranı"
              value={data.overlap_ratio != null ? `%${(data.overlap_ratio * 100).toFixed(1)}` : "-"}
              hint="Parçaların toplam uzunluğunun belge metnine oranından 1 çıkarılır; örtüşme ne kadar fazlaysa o kadar büyür."
            />
            <Stat
              label="Belge metni"
              value={data.char_count != null ? formatNumber(data.char_count) : "-"}
              hint="Çıkarılmış metnin karakter sayısı"
            />
            <Stat
              label="Parçalar (token)"
              value={`≈ ${formatNumber(data.chunk_token_estimate)}`}
              hint="Parçaların toplam uzunluğundan hesaplanan yaklaşık token sayısı"
            />
          </dl>
          {data.histogram.length > 0 ? (
            <LengthHistogram buckets={data.histogram} median={length?.median} />
          ) : (
            <p className="text-sm text-muted">Henüz parça yok; dağılım çizilemedi.</p>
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
        title="Belge"
        actions={
          <ButtonLink href="/documents" variant="ghost" icon="file">
            Belgeler
          </ButtonLink>
        }
      >
        {missing ? (
          <EmptyState
            icon="file"
            title="Belge bulunamadı"
            description="Belge silinmiş ya da bağlantı hatalı olabilir."
            action={<ButtonLink href="/documents">Belgelere dön</ButtonLink>}
          />
        ) : resource.error != null ? (
          <Alert tone="danger">Belge alınamadı: {errorMessage(resource.error)}</Alert>
        ) : (
          <p className="flex items-center justify-center gap-2 py-10 text-sm text-muted">
            <Spinner size={14} label="Belge yükleniyor" />
            Belge yükleniyor…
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
      "Yeniden indeksleme başladı",
      "Yeniden indeksleme başlatılamadı",
    );
    if (ok) {
      setDialog(null);
      // The new chunks get different ids; the old chunk link in the address is dropped.
      dropChunkParam();
    }
  };

  const handleRetry = async () => {
    const ok = await run(() => retryDocument(doc.id), "Belge yeniden işleniyor", "Yeniden denenemedi");
    if (ok) dropChunkParam();
  };

  const handleDelete = async () => {
    if (working) return;
    setWorking(true);
    try {
      await deleteDocument(doc.id);
      toast({ tone: "ok", title: "Belge silindi", description: doc.filename });
      router.push("/documents");
    } catch (err) {
      noteFailure(err);
      toast({ tone: "danger", title: "Belge silinemedi", description: errorMessage(err) });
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
            Belgeler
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
            Yeniden adlandır
          </Button>
          {doc.status === "failed" && (
            <Button icon="refresh" onClick={() => void handleRetry()} loading={working} title="Yüklendiği ayarlarla yeniden işle">
              Yeniden dene
            </Button>
          )}
          <Button
            icon="refresh"
            onClick={() => setDialog("reindex")}
            disabled={processing || working}
            title={processing ? "Belge şu anda işleniyor" : "Parçalama ayarlarını seçerek yeniden işle"}
          >
            Yeniden indeksle
          </Button>
          <a href={documentFileUrl(doc.id)} download className={buttonClasses("secondary", "md")}>
            <Icon name="download" size={16} />
            İndir
          </a>
          <Button variant="danger" icon="trash" onClick={() => setDialog("delete")} disabled={working}>
            Sil
          </Button>
        </>
      }
    >
      {doc.status === "failed" && (
        <Alert tone="danger">
          Belge işlenemedi: {doc.error || "neden bildirilmedi."} &quot;Yeniden dene&quot; aynı ayarlarla,
          &quot;Yeniden indeksle&quot; yeni ayarlarla işler.
        </Alert>
      )}
      {doc.reindex_error && (
        <Alert tone="warn">
          Son yeniden indeksleme başarısız oldu; belge eski parçalarıyla aranabilir durumda:{" "}
          {doc.reindex_error}
        </Alert>
      )}
      {processing && (
        <Card>
          <StageProgress doc={doc} />
          <p className="mt-2 text-xs text-muted">
            İlerleme saniyede bir yenilenir; sekme arka plandayken yoklama durur.
          </p>
        </Card>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader title="Üstveri" />
          <dl className="divide-y divide-line text-sm">
            <Row label="Kaynak">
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
            <Row label="Boyut">{formatBytes(doc.size_bytes)}</Row>
            <Row label="Sayfa">{doc.page_count ?? dash}</Row>
            <Row label="Parça">{doc.chunk_count != null ? formatNumber(doc.chunk_count) : dash}</Row>
            <Row label="Metin">
              {doc.char_count != null ? (
                <>
                  {formatNumber(doc.char_count)} karakter · ≈ {formatNumber(doc.token_estimate)} token
                </>
              ) : (
                dash
              )}
            </Row>
            <Row label="OCR">{doc.used_ocr == null ? dash : doc.used_ocr ? "Kullanıldı" : "Kullanılmadı"}</Row>
            <Row label="Parçalama">
              {doc.chunking ? (
                <>
                  {strategyLabel(doc.chunking.strategy)} · {doc.chunking.size}/{doc.chunking.overlap}
                  {doc.chunking.contextual ? " · bağlamsal" : ""}
                  {doc.chunking.semantic_threshold != null ? ` · eşik ${doc.chunking.semantic_threshold}` : ""}
                </>
              ) : (
                <span className="text-muted">kayıtlı değil (eski belge)</span>
              )}
            </Row>
            <Row label="Yüklenme">{formatDateTime(doc.created_at)}</Row>
            <Row label="Son işleme">{doc.processed_at ? formatDateTime(doc.processed_at) : dash}</Row>
            <Row label="Güncelleme">{doc.updated_at ? formatDateTime(doc.updated_at) : dash}</Row>
            <Row label="Kimlik">
              <code className="font-mono text-xs break-all">{doc.id}</code>
            </Row>
            {doc.content_hash && (
              <Row label="SHA-256">
                <code className="font-mono text-xs break-all" title="Kopya tespitinde kullanılan içerik özeti">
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
            <CardHeader title="Koleksiyon ve etiketler" />
            <div className="flex flex-col gap-3">
              <Field label="Koleksiyon">
                <Select
                  value={doc.collection_id ?? ""}
                  disabled={working || collections.length === 0}
                  onChange={(e) => {
                    const target = collections.find((c) => c.id === e.target.value);
                    if (target) {
                      void patch(
                        { collection_id: target.id },
                        `Belge "${target.name}" koleksiyonuna taşındı`,
                        "Koleksiyon değiştirilemedi",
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
                  Etiketler
                </span>
                <TagInput
                  label="Etiketler"
                  value={tagDraft ?? tags}
                  onChange={setTagDraft}
                  suggestions={(tagsResource.latest ?? []).map((t) => t.tag)}
                  disabled={working}
                />
                <div className="flex flex-wrap items-center gap-2">
                  <span className="mr-auto text-xs text-muted">
                    {tagsDirty ? "Kaydedilmemiş değişiklik var." : "En çok 50 etiket; her biri en çok 64 karakter."}
                  </span>
                  {tagsDirty && (
                    <>
                      <Button size="sm" variant="ghost" onClick={() => setTagDraft(null)} disabled={working}>
                        Geri al
                      </Button>
                      <Button
                        size="sm"
                        variant="primary"
                        loading={working}
                        onClick={async () => {
                          const ok = await patch(
                            { tags: tagDraft ?? [] },
                            "Etiketler güncellendi",
                            "Etiketler kaydedilemedi",
                          );
                          if (ok) {
                            setTagDraft(null);
                            tagsResource.reload();
                          }
                        }}
                      >
                        Etiketleri kaydet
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
          title="Parça gezgini"
          description="Bir parça seçildiğinde belgenin tam metninde karşılık geldiği aralık vurgulanır."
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

      <Dialog open={dialog === "rename"} onClose={working ? () => {} : () => setDialog(null)} title="Belgeyi yeniden adlandır">
        <RenameForm
          doc={doc}
          busy={working}
          onClose={() => setDialog(null)}
          onSubmit={async (filename) => {
            const ok = await patch({ filename }, "Belge yeniden adlandırıldı", "Ad değiştirilemedi");
            if (ok) setDialog(null);
          }}
        />
      </Dialog>

      <ReindexDialog
        open={dialog === "reindex"}
        title="Belgeyi yeniden indeksle"
        initial={doc.chunking ?? options.defaults}
        options={options}
        busy={working}
        onClose={() => setDialog(null)}
        onSubmit={(request) => void handleReindex(request)}
      />

      <ConfirmDialog
        open={dialog === "delete"}
        title="Belge silinsin mi?"
        confirmLabel="Kalıcı olarak sil"
        busy={working}
        onClose={() => setDialog(null)}
        onConfirm={() => void handleDelete()}
      >
        <p>
          <strong className="break-words">{doc.filename}</strong> parçaları, çıkarılmış metni ve saklanan
          dosyasıyla birlikte silinecek. Bu işlem geri alınamaz.
        </p>
      </ConfirmDialog>
    </Page>
  );
}
