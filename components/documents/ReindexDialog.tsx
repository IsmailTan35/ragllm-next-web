"use client";

import { useState, type ReactNode } from "react";
import { Alert, Button, Dialog, Field, Select } from "@/components/ui";
import type { ChunkingRequest, ChunkingSettings, Collection, IngestOptions } from "@/lib/api";
import {
  ChunkingFields,
  chunkingErrors,
  chunkingFormFrom,
  chunkingRequestFrom,
  hasChunkingErrors,
} from "./ChunkingFields";

function ReindexForm({
  initial,
  options,
  busy,
  note,
  onSubmit,
  onClose,
}: {
  initial: ChunkingSettings;
  options: IngestOptions;
  busy: boolean;
  note?: ReactNode;
  onSubmit: (request: ChunkingRequest) => void;
  onClose: () => void;
}) {
  const [form, setForm] = useState(() => chunkingFormFrom(initial));
  const invalid = hasChunkingErrors(chunkingErrors(form, options.limits));
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!invalid) onSubmit(chunkingRequestFrom(form));
      }}
      className="flex flex-col gap-4 p-4"
    >
      {note}
      <ChunkingFields value={form} onChange={setForm} options={options} disabled={busy} />
      <p className="text-xs text-muted">
        Belge saklanan özgün dosyasından yeniden işlenir. Yeni parçalar hazır olana kadar eski parçalar
        aranabilir kalır; işlem bitince parça kimlikleri değişir.
      </p>
      <div className="flex flex-wrap justify-end gap-2">
        <Button onClick={onClose} disabled={busy}>
          Vazgeç
        </Button>
        <Button type="submit" variant="primary" icon="refresh" loading={busy} disabled={invalid}>
          Yeniden indeksle
        </Button>
      </div>
    </form>
  );
}

/** Reindex dialog with a choice of chunking settings (single document or bulk). */
export function ReindexDialog({
  open,
  title,
  initial,
  options,
  busy,
  note,
  onSubmit,
  onClose,
}: {
  open: boolean;
  title: string;
  /** Initial values of the form: the document's current setting or the defaults. */
  initial: ChunkingSettings;
  options: IngestOptions;
  busy: boolean;
  note?: ReactNode;
  onSubmit: (request: ChunkingRequest) => void;
  onClose: () => void;
}) {
  return (
    <Dialog open={open} onClose={busy ? () => {} : onClose} title={title}>
      {/* The dialog content is mounted only while open; the form is rebuilt from scratch on every open. */}
      <ReindexForm
        initial={initial}
        options={options}
        busy={busy}
        note={note}
        onSubmit={onSubmit}
        onClose={onClose}
      />
    </Dialog>
  );
}

function MoveForm({
  collections,
  currentId,
  busy,
  onSubmit,
  onClose,
}: {
  collections: Collection[];
  currentId?: string;
  busy: boolean;
  onSubmit: (collectionId: string) => void;
  onClose: () => void;
}) {
  const choices = collections.filter((c) => c.id !== currentId);
  const [target, setTarget] = useState(choices[0]?.id ?? "");
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (target) onSubmit(target);
      }}
      className="flex flex-col gap-4 p-4"
    >
      {choices.length === 0 ? (
        <Alert tone="info">Taşınacak başka koleksiyon yok. Önce Koleksiyonlar sayfasından bir tane oluşturun.</Alert>
      ) : (
        <Field label="Hedef koleksiyon" hint="Bir belge tek bir koleksiyonda bulunur; eskisinden çıkar.">
          <Select value={target} disabled={busy} onChange={(e) => setTarget(e.target.value)}>
            {choices.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
                {c.is_default ? " (varsayılan)" : ""}
              </option>
            ))}
          </Select>
        </Field>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <Button onClick={onClose} disabled={busy}>
          Vazgeç
        </Button>
        <Button type="submit" variant="primary" icon="folder" loading={busy} disabled={!target}>
          Taşı
        </Button>
      </div>
    </form>
  );
}

/** Dialog for moving documents to another collection. */
export function MoveDialog({
  open,
  title,
  collections,
  currentId,
  busy,
  onSubmit,
  onClose,
}: {
  open: boolean;
  title: string;
  collections: Collection[];
  /** The documents' current collection (removed from the list if known). */
  currentId?: string;
  busy: boolean;
  onSubmit: (collectionId: string) => void;
  onClose: () => void;
}) {
  return (
    <Dialog open={open} onClose={busy ? () => {} : onClose} title={title}>
      <MoveForm
        collections={collections}
        currentId={currentId}
        busy={busy}
        onSubmit={onSubmit}
        onClose={onClose}
      />
    </Dialog>
  );
}
