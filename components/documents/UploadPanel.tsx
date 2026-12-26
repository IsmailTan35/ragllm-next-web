"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useHealth } from "@/components/shell";
import {
  Alert,
  Button,
  Card,
  Field,
  Input,
  Segmented,
  Select,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  Textarea,
  useToast,
} from "@/components/ui";
import {
  createDocumentFromText,
  errorMessage,
  hasAcceptedExtension,
  importDocumentFromUrl,
  uploadDocuments,
  type Collection,
  type IngestOptions,
  type IngestRequestOptions,
  type OnDuplicate,
  type UploadedDocument,
} from "@/lib/api";
import {
  ChunkingFields,
  chunkingErrors,
  chunkingFormFrom,
  chunkingRequestFrom,
  hasChunkingErrors,
  sameChunking,
  type ChunkingForm,
} from "./ChunkingFields";
import { formatNumber, strategyLabel } from "./labels";
import { TagInput } from "./TagInput";
import UploadDropzone from "./UploadDropzone";

type TextFormat = "text" | "markdown";

const FORMAT_OPTIONS: ReadonlyArray<{ value: TextFormat; label: string; title: string }> = [
  { value: "text", label: "Düz metin", title: ".txt olarak saklanır" },
  { value: "markdown", label: "Markdown", title: ".md olarak saklanır; başlıklar parçalamada kullanılabilir" },
];

/**
 * Document adding area: file upload (drag-and-drop, multiple), import from
 * URL and pasting text. "Gelişmiş seçenekler" are shared by the three tabs.
 */
export default function UploadPanel({
  options,
  collections,
  tagSuggestions,
  initialCollectionId,
  onUploaded,
}: {
  /** `GET /api/documents/options` response (fallback values if unreachable). */
  options: IngestOptions;
  collections: Collection[];
  tagSuggestions: string[];
  /** The collection filtered in the list; new documents are added here by default. */
  initialCollectionId?: string;
  onUploaded: (documents: UploadedDocument[]) => void;
}) {
  const { noteFailure } = useHealth();
  const toast = useToast();

  const [tab, setTab] = useState("file");
  const [busy, setBusy] = useState(false);
  const [rejected, setRejected] = useState<string[]>([]);
  const [duplicates, setDuplicates] = useState<UploadedDocument[]>([]);

  // Advanced options. `chunking` null: backend defaults (not sent with the request).
  const [chunking, setChunking] = useState<ChunkingForm | null>(null);
  const [collectionChoice, setCollectionChoice] = useState<string | null>(null);
  const [tags, setTags] = useState<string[]>([]);
  const [onDuplicate, setOnDuplicate] = useState<OnDuplicate>("return");

  const [url, setUrl] = useState("");
  const [urlFilename, setUrlFilename] = useState("");
  const [text, setText] = useState("");
  const [title, setTitle] = useState("");
  const [format, setFormat] = useState<TextFormat>("text");

  const defaultForm = chunkingFormFrom(options.defaults);
  const form = chunking ?? defaultForm;
  const customChunking = chunking != null && !sameChunking(chunking, defaultForm);
  const chunkingInvalid = customChunking && hasChunkingErrors(chunkingErrors(form, options.limits));
  const collectionId = collectionChoice ?? initialCollectionId ?? "";
  const collectionName = collections.find((c) => c.id === collectionId)?.name;

  const requestOptions = (): IngestRequestOptions => ({
    ...(customChunking ? chunkingRequestFrom(form) : {}),
    ...(collectionId ? { collection_id: collectionId } : {}),
    ...(tags.length ? { tags } : {}),
    ...(onDuplicate === "allow" ? { on_duplicate: "allow" as const } : {}),
  });

  const summary = [
    customChunking ? `${strategyLabel(form.strategy)}, ${form.size}/${form.overlap}` : null,
    customChunking && form.contextual ? "bağlamsal" : null,
    collectionName ? `koleksiyon: ${collectionName}` : null,
    tags.length ? `etiket: ${tags.join(", ")}` : null,
    onDuplicate === "allow" ? "kopyalara izin ver" : null,
  ].filter(Boolean);

  const finish = (documents: UploadedDocument[]) => {
    const copies = documents.filter((d) => d.duplicate);
    const created = documents.length - copies.length;
    setDuplicates(copies);
    if (created > 0) {
      toast({
        tone: "ok",
        title: created === 1 ? "Belge eklendi" : `${created} belge eklendi`,
        description:
          copies.length > 0
            ? `${copies.length} dosya zaten yüklüydü; var olan belge kullanıldı.`
            : "İşleme başladı; ilerleme listede izlenir.",
      });
    } else if (copies.length > 0) {
      toast({
        tone: "info",
        title: copies.length === 1 ? "Bu içerik zaten yüklü" : `${copies.length} içerik zaten yüklü`,
        description: "Yeni belge oluşturulmadı; var olan belge döndürüldü.",
      });
    }
    onUploaded(documents);
  };

  const submit = async (run: () => Promise<UploadedDocument[]>, failTitle: string) => {
    if (busy) return null;
    setBusy(true);
    try {
      const documents = await run();
      finish(documents);
      return documents;
    } catch (err) {
      noteFailure(err);
      toast({ tone: "danger", title: failTitle, description: errorMessage(err) });
      // In a multi-file upload the files before the error may have been saved.
      onUploaded([]);
      return null;
    } finally {
      setBusy(false);
    }
  };

  const handleFiles = (files: File[]) => {
    const limit = options.limits.max_upload_mb * 1024 * 1024;
    const accepted: File[] = [];
    const refused: string[] = [];
    for (const file of files) {
      if (!hasAcceptedExtension(file.name, options.extensions)) {
        refused.push(`${file.name} (desteklenmeyen tür)`);
      } else if (file.size > limit) {
        refused.push(`${file.name} (${options.limits.max_upload_mb} MB sınırını aşıyor)`);
      } else {
        accepted.push(file);
      }
    }
    setRejected(refused);
    if (!accepted.length) return;
    void submit(() => uploadDocuments(accepted, requestOptions()), "Yükleme başarısız");
  };

  const handleUrl = async (e: FormEvent) => {
    e.preventDefault();
    const address = url.trim();
    if (!address) return;
    const added = await submit(
      async () => [
        await importDocumentFromUrl({
          ...requestOptions(),
          url: address,
          ...(urlFilename.trim() ? { filename: urlFilename.trim() } : {}),
        }),
      ],
      "Sayfa içe aktarılamadı",
    );
    // If a duplicate came up the field stays filled: the user can change the duplicate behaviour and retry.
    if (added?.some((d) => !d.duplicate)) {
      setUrl("");
      setUrlFilename("");
    }
  };

  const handleText = async (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    const added = await submit(
      async () => [
        await createDocumentFromText({
          ...requestOptions(),
          text,
          format,
          ...(title.trim() ? { title: title.trim() } : {}),
        }),
      ],
      "Metin eklenemedi",
    );
    if (added?.some((d) => !d.duplicate)) {
      setText("");
      setTitle("");
    }
  };

  const textTooLong = text.length > options.limits.max_text_chars;
  const blocked = busy || chunkingInvalid;

  return (
    <Card padded={false}>
      <Tabs value={tab} onChange={setTab}>
        <TabList label="Belge ekleme yöntemi" className="px-3 pt-2">
          <Tab value="file">Dosya yükle</Tab>
          <Tab value="url">URL&apos;den</Tab>
          <Tab value="text">Metin yapıştır</Tab>
        </TabList>

        <TabPanel value="file" className="p-4">
          <UploadDropzone
            uploading={busy}
            onFiles={chunkingInvalid ? () => setRejected(["Önce gelişmiş seçeneklerdeki hataları düzeltin."]) : handleFiles}
            extensions={options.extensions}
            maxUploadMb={options.limits.max_upload_mb}
          />
        </TabPanel>

        <TabPanel value="url" className="p-4">
          <form onSubmit={handleUrl} className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto] sm:items-start">
            <Field
              label="Sayfa adresi"
              hint={`HTML, düz metin, Markdown ya da PDF; en çok ${options.limits.url_max_mb} MB, ${options.limits.url_timeout_seconds} sn. JavaScript çalıştırılmaz; iç ağ adresleri reddedilir.`}
            >
              <Input
                type="url"
                required
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://example.com/kilavuz"
                maxLength={2000}
              />
            </Field>
            <Field label="Belge adı (isteğe bağlı)" hint="Boşsa sayfa başlığından üretilir.">
              <Input value={urlFilename} onChange={(e) => setUrlFilename(e.target.value)} maxLength={200} />
            </Field>
            <Button
              type="submit"
              variant="primary"
              icon="download"
              loading={busy}
              disabled={blocked || !url.trim()}
              className="sm:mt-6"
            >
              İçe aktar
            </Button>
          </form>
        </TabPanel>

        <TabPanel value="text" className="p-4">
          <form onSubmit={handleText} className="flex flex-col gap-3">
            <div className="flex flex-wrap items-end gap-3">
              <Field label="Başlık (isteğe bağlı)" hint="Boşsa metnin ilk satırından üretilir." className="min-w-60 flex-1">
                <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} />
              </Field>
              <div className="flex flex-col gap-1 text-sm">
                <span className="font-medium" aria-hidden="true">
                  Biçim
                </span>
                <Segmented label="Metin biçimi" value={format} onChange={setFormat} options={FORMAT_OPTIONS} />
                <span className="text-xs text-muted">&nbsp;</span>
              </div>
            </div>
            <Field
              label="Metin"
              error={
                textTooLong
                  ? `Metin en çok ${formatNumber(options.limits.max_text_chars)} karakter olabilir.`
                  : undefined
              }
              hint={`${formatNumber(text.length)} karakter`}
            >
              <Textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                rows={7}
                placeholder={format === "markdown" ? "# Başlık\n\nMetin…" : "Metni buraya yapıştırın…"}
                aria-invalid={textTooLong ? true : undefined}
                className="font-mono text-xs"
              />
            </Field>
            <div>
              <Button
                type="submit"
                variant="primary"
                icon="plus"
                loading={busy}
                disabled={blocked || !text.trim() || textTooLong}
              >
                Belge olarak ekle
              </Button>
            </div>
          </form>
        </TabPanel>
      </Tabs>

      <details className="border-t border-line">
        <summary className="flex flex-wrap items-center gap-x-2 gap-y-1 px-4 py-2.5 text-sm font-medium">
          Gelişmiş seçenekler
          <span className="font-normal text-muted">
            {summary.length ? summary.join(" · ") : "varsayılan ayarlar"}
          </span>
          {chunkingInvalid && <span className="font-normal text-danger">· hatalı değer var</span>}
        </summary>
        <div className="grid gap-5 border-t border-line p-4 lg:grid-cols-2">
          <fieldset className="min-w-0">
            <legend className="mb-2 text-xs font-semibold tracking-wide text-muted uppercase">
              Parçalama
            </legend>
            <ChunkingFields value={form} onChange={setChunking} options={options} disabled={busy} />
            {customChunking && (
              <Button variant="ghost" size="sm" className="mt-2" onClick={() => setChunking(null)}>
                Varsayılana dön
              </Button>
            )}
          </fieldset>
          <fieldset className="flex min-w-0 flex-col gap-3">
            <legend className="mb-2 text-xs font-semibold tracking-wide text-muted uppercase">
              Yerleştirme
            </legend>
            <Field label="Koleksiyon" hint="Seçilmezse belge varsayılan koleksiyona eklenir.">
              <Select
                value={collectionId}
                disabled={busy}
                onChange={(e) => setCollectionChoice(e.target.value)}
              >
                <option value="">Varsayılan koleksiyon</option>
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
                value={tags}
                onChange={setTags}
                suggestions={tagSuggestions}
                disabled={busy}
              />
              <span className="text-xs text-muted">İstekteki tüm dosyalara uygulanır.</span>
            </div>
            <Field
              label="Aynı içerik zaten yüklüyse"
              hint="İçerik SHA-256 özetiyle karşılaştırılır; ad ve koleksiyon fark etmez."
            >
              <Select
                value={onDuplicate}
                disabled={busy}
                onChange={(e) => setOnDuplicate(e.target.value as OnDuplicate)}
              >
                <option value="return">Yeni belge oluşturma, var olanı döndür</option>
                <option value="allow">Yine de yeni belge oluştur</option>
              </Select>
            </Field>
          </fieldset>
        </div>
      </details>

      {(rejected.length > 0 || duplicates.length > 0) && (
        <div className="flex flex-col gap-2 border-t border-line p-4">
          {rejected.length > 0 && (
            <Alert tone="warn" onDismiss={() => setRejected([])}>
              Yüklenmedi: {rejected.join("; ")}
            </Alert>
          )}
          {duplicates.length > 0 && (
            <Alert tone="info" onDismiss={() => setDuplicates([])}>
              <p>
                Aynı içerik daha önce yüklenmiş; yeni belge oluşturulmadı ve bu istekteki etiket,
                koleksiyon ve parçalama ayarları var olan belgeye uygulanmadı:
              </p>
              <ul className="mt-1 list-disc pl-5">
                {duplicates.map((doc) => (
                  <li key={doc.id}>
                    <Link href={`/documents/${doc.id}`} className="font-medium underline underline-offset-2">
                      {doc.filename}
                    </Link>
                  </li>
                ))}
              </ul>
              <p className="mt-1 text-xs text-muted">
                Yine de ayrı bir belge oluşturmak için gelişmiş seçeneklerden kopya davranışını değiştirin.
              </p>
            </Alert>
          )}
        </div>
      )}
    </Card>
  );
}
