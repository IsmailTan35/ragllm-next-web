"use client";

import { useState, type ReactNode } from "react";
import {
  Alert,
  Badge,
  ConfirmDeleteButton,
  Dialog,
  EmptyState,
  Tab,
  TabList,
  TabPanel,
  Tabs,
} from "@/components/ui";
import type { DocumentInfo } from "@/lib/api";
import { fileExtension, formatBytes, formatDateTime } from "@/lib/format";
import { StatusBadge } from "./StatusBadge";

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2">
      <dt className="shrink-0 text-muted">{label}</dt>
      <dd className="min-w-0 text-right break-words">{children}</dd>
    </div>
  );
}

function Overview({ doc }: { doc: DocumentInfo }) {
  const dash = <span className="text-muted">-</span>;
  return (
    <div className="space-y-3 p-4">
      {doc.status === "failed" && (
        <Alert tone="danger">{doc.error || "Belge işlenemedi."}</Alert>
      )}
      {doc.status === "processing" && (
        <Alert tone="info">Belge işleniyor; bilgiler hazır olunca kendiliğinden güncellenir.</Alert>
      )}
      <dl className="divide-y divide-line text-sm">
        <Row label="Durum">
          <StatusBadge status={doc.status} />
        </Row>
        <Row label="Tür">
          {fileExtension(doc.filename) ? (
            <Badge className="uppercase">{fileExtension(doc.filename)}</Badge>
          ) : (
            dash
          )}
        </Row>
        <Row label="Boyut">{formatBytes(doc.size_bytes)}</Row>
        <Row label="Sayfa">{doc.page_count ?? dash}</Row>
        <Row label="Parça sayısı">{doc.chunk_count ?? dash}</Row>
        <Row label="OCR">{doc.used_ocr == null ? dash : doc.used_ocr ? "Kullanıldı" : "Kullanılmadı"}</Row>
        <Row label="Yüklenme zamanı">{formatDateTime(doc.created_at)}</Row>
        <Row label="Kimlik">
          <code className="font-mono text-xs break-all">{doc.id}</code>
        </Row>
      </dl>
    </div>
  );
}

/**
 * Belge ayrıntı paneli (sağdan açılır). Sekmeli kuruldu: parça içeriği API'si
 * geldiğinde "Parçalar" sekmesinin gövdesi doldurulacak; yeni sekme eklemek
 * için bir <Tab> ve bir <TabPanel> yeterli.
 */
export default function DocumentDetail({
  doc,
  onClose,
  onDelete,
}: {
  doc: DocumentInfo | null;
  onClose: () => void;
  onDelete: (id: string) => void;
}) {
  const [tab, setTab] = useState("overview");

  return (
    <Dialog
      open={doc !== null}
      onClose={onClose}
      title={doc?.filename ?? "Belge"}
      description="Belge ayrıntıları"
      placement="right"
      footer={
        doc && (
          <ConfirmDeleteButton
            label="Belgeyi sil"
            confirmText="Silmek için tekrar tıklayın"
            onConfirm={() => onDelete(doc.id)}
          >
            Belgeyi sil
          </ConfirmDeleteButton>
        )
      }
    >
      {doc && (
        <Tabs value={tab} onChange={setTab}>
          <TabList label="Belge ayrıntıları" className="px-3 pt-2">
            <Tab value="overview">Genel</Tab>
            <Tab value="chunks">
              Parçalar{doc.chunk_count != null ? ` (${doc.chunk_count})` : ""}
            </Tab>
          </TabList>
          <TabPanel value="overview">
            <Overview doc={doc} />
          </TabPanel>
          <TabPanel value="chunks">
            <EmptyState
              icon="layers"
              title="Parça içeriği yakında"
              description={
                doc.chunk_count != null
                  ? `Bu belge ${doc.chunk_count} parçaya bölündü. Parçaların metni, ilgili API eklendiğinde burada listelenecek.`
                  : "Parçaların metni, ilgili API eklendiğinde burada listelenecek."
              }
            />
          </TabPanel>
        </Tabs>
      )}
    </Dialog>
  );
}
