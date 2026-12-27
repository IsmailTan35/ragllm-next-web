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
import { formatNumber, plural, strategyLabel } from "./labels";
import { TagInput } from "./TagInput";
import UploadDropzone from "./UploadDropzone";

type TextFormat = "text" | "markdown";

const FORMAT_OPTIONS: ReadonlyArray<{ value: TextFormat; label: string; title: string }> = [
  { value: "text", label: "Plain text", title: "Stored as .txt" },
  { value: "markdown", label: "Markdown", title: "Stored as .md; headings can be used for chunking" },
];

/**
 * Document adding area: file upload (drag-and-drop, multiple), import from
 * URL and pasting text. "Advanced options" are shared by the three tabs.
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
    customChunking && form.contextual ? "contextual" : null,
    collectionName ? `collection: ${collectionName}` : null,
    tags.length ? `tags: ${tags.join(", ")}` : null,
    onDuplicate === "allow" ? "allow duplicates" : null,
  ].filter(Boolean);

  const finish = (documents: UploadedDocument[]) => {
    const copies = documents.filter((d) => d.duplicate);
    const created = documents.length - copies.length;
    setDuplicates(copies);
    if (created > 0) {
      toast({
        tone: "ok",
        title: created === 1 ? "Document added" : `${created} documents added`,
        description:
          copies.length > 0
            ? `${copies.length} ${plural(copies.length, "file")} already uploaded; the existing document was used.`
            : "Processing started; progress is shown in the list.",
      });
    } else if (copies.length > 0) {
      toast({
        tone: "info",
        title: copies.length === 1 ? "This content is already uploaded" : `${copies.length} items are already uploaded`,
        description: "No new document was created; the existing document was returned.",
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
        refused.push(`${file.name} (unsupported type)`);
      } else if (file.size > limit) {
        refused.push(`${file.name} (exceeds the ${options.limits.max_upload_mb} MB limit)`);
      } else {
        accepted.push(file);
      }
    }
    setRejected(refused);
    if (!accepted.length) return;
    void submit(() => uploadDocuments(accepted, requestOptions()), "Upload failed");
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
      "Could not import the page",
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
      "Could not add the text",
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
        <TabList label="How to add a document" className="px-3 pt-2">
          <Tab value="file">Upload file</Tab>
          <Tab value="url">From URL</Tab>
          <Tab value="text">Paste text</Tab>
        </TabList>

        <TabPanel value="file" className="p-4">
          <UploadDropzone
            uploading={busy}
            onFiles={chunkingInvalid ? () => setRejected(["Fix the errors in the advanced options first."]) : handleFiles}
            extensions={options.extensions}
            maxUploadMb={options.limits.max_upload_mb}
          />
        </TabPanel>

        <TabPanel value="url" className="p-4">
          <form onSubmit={handleUrl} className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto] sm:items-start">
            <Field
              label="Page address"
              hint={`HTML, plain text, Markdown or PDF; at most ${options.limits.url_max_mb} MB, ${options.limits.url_timeout_seconds} s. JavaScript is not run; internal network addresses are rejected.`}
            >
              <Input
                type="url"
                required
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://example.com/guide"
                maxLength={2000}
              />
            </Field>
            <Field label="Document name (optional)" hint="If empty, it is generated from the page title.">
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
              Import
            </Button>
          </form>
        </TabPanel>

        <TabPanel value="text" className="p-4">
          <form onSubmit={handleText} className="flex flex-col gap-3">
            <div className="flex flex-wrap items-end gap-3">
              <Field label="Title (optional)" hint="If empty, it is generated from the first line of the text." className="min-w-60 flex-1">
                <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} />
              </Field>
              <div className="flex flex-col gap-1 text-sm">
                <span className="font-medium" aria-hidden="true">
                  Format
                </span>
                <Segmented label="Text format" value={format} onChange={setFormat} options={FORMAT_OPTIONS} />
                <span className="text-xs text-muted">&nbsp;</span>
              </div>
            </div>
            <Field
              label="Text"
              error={
                textTooLong
                  ? `The text can be at most ${formatNumber(options.limits.max_text_chars)} characters.`
                  : undefined
              }
              hint={`${formatNumber(text.length)} characters`}
            >
              <Textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                rows={7}
                placeholder={format === "markdown" ? "# Heading\n\nText…" : "Paste the text here…"}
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
                Add as document
              </Button>
            </div>
          </form>
        </TabPanel>
      </Tabs>

      <details className="border-t border-line">
        <summary className="flex flex-wrap items-center gap-x-2 gap-y-1 px-4 py-2.5 text-sm font-medium">
          Advanced options
          <span className="font-normal text-muted">
            {summary.length ? summary.join(" · ") : "default settings"}
          </span>
          {chunkingInvalid && <span className="font-normal text-danger">· has invalid values</span>}
        </summary>
        <div className="grid gap-5 border-t border-line p-4 lg:grid-cols-2">
          <fieldset className="min-w-0">
            <legend className="mb-2 text-xs font-semibold tracking-wide text-muted uppercase">
              Chunking
            </legend>
            <ChunkingFields value={form} onChange={setChunking} options={options} disabled={busy} />
            {customChunking && (
              <Button variant="ghost" size="sm" className="mt-2" onClick={() => setChunking(null)}>
                Reset to default
              </Button>
            )}
          </fieldset>
          <fieldset className="flex min-w-0 flex-col gap-3">
            <legend className="mb-2 text-xs font-semibold tracking-wide text-muted uppercase">
              Placement
            </legend>
            <Field label="Collection" hint="If none is selected, the document is added to the default collection.">
              <Select
                value={collectionId}
                disabled={busy}
                onChange={(e) => setCollectionChoice(e.target.value)}
              >
                <option value="">Default collection</option>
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
                value={tags}
                onChange={setTags}
                suggestions={tagSuggestions}
                disabled={busy}
              />
              <span className="text-xs text-muted">Applied to all files in the request.</span>
            </div>
            <Field
              label="If the same content is already uploaded"
              hint="Content is compared by its SHA-256 hash; name and collection do not matter."
            >
              <Select
                value={onDuplicate}
                disabled={busy}
                onChange={(e) => setOnDuplicate(e.target.value as OnDuplicate)}
              >
                <option value="return">Do not create a new document, return the existing one</option>
                <option value="allow">Create a new document anyway</option>
              </Select>
            </Field>
          </fieldset>
        </div>
      </details>

      {(rejected.length > 0 || duplicates.length > 0) && (
        <div className="flex flex-col gap-2 border-t border-line p-4">
          {rejected.length > 0 && (
            <Alert tone="warn" onDismiss={() => setRejected([])}>
              Not uploaded: {rejected.join("; ")}
            </Alert>
          )}
          {duplicates.length > 0 && (
            <Alert tone="info" onDismiss={() => setDuplicates([])}>
              <p>
                The same content was uploaded before; no new document was created and the tag, collection
                and chunking settings in this request were not applied to the existing document:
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
                To create a separate document anyway, change the duplicate behavior in the advanced options.
              </p>
            </Alert>
          )}
        </div>
      )}
    </Card>
  );
}
