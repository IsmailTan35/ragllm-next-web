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

/** Parçalama ayarlarını seçerek yeniden indeksleme penceresi (tek belge ya da toplu). */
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
  /** Formun başlangıç değerleri: belgenin mevcut ayarı ya da varsayılanlar. */
  initial: ChunkingSettings;
  options: IngestOptions;
  busy: boolean;
  note?: ReactNode;
  onSubmit: (request: ChunkingRequest) => void;
  onClose: () => void;
}) {
  return (
    <Dialog open={open} onClose={busy ? () => {} : onClose} title={title}>
      {/* Dialog içeriği yalnızca açıkken bağlanır; form her açılışta baştan kurulur. */}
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

/** Belgeleri başka bir koleksiyona taşıma penceresi. */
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
  /** Belgelerin şu anki koleksiyonu (biliniyorsa listeden çıkarılır). */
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
