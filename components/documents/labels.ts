import {
  ACCEPTED_EXTENSIONS,
  DEFAULT_COLLECTION_ID,
  type ChunkStrategy,
  type DocumentInfo,
  type DocumentSourceType,
  type DocumentStage,
  type IngestOptions,
} from "@/lib/api";
import { fileExtension } from "@/lib/format";

export const STAGE_LABELS: Record<DocumentStage, string> = {
  queued: "Sırada",
  extracting: "Metin çıkarılıyor",
  ocr: "OCR",
  chunking: "Parçalanıyor",
  embedding: "Embedding",
  writing: "Yazılıyor",
  done: "Tamamlandı",
  failed: "Hata",
};

export const STRATEGY_LABELS: Record<ChunkStrategy, string> = {
  recursive: "Sabit boyut (recursive)",
  markdown: "Başlıklara göre (markdown)",
  sentence: "Cümlelere göre (sentence)",
  semantic: "Anlamsal (semantic)",
};

export const STRATEGY_HINTS: Record<ChunkStrategy, string> = {
  recursive: "Sabit boyut; önce paragraf, sonra satır, cümle ve kelime sınırından böler.",
  markdown: "Her başlık yeni parça başlatır; boyutu aşan bölüm kendi içinde bölünür.",
  sentence: "Tam cümleleri boyut dolana kadar birleştirir.",
  semantic:
    "Cümle benzerliğinin düştüğü yerden böler. Her cümle için embedding hesaplanır: uzun belgelerde belirgin biçimde yavaştır; örtüşme kullanılmaz.",
};

export const SOURCE_LABELS: Record<DocumentSourceType, string> = {
  file: "Dosya",
  url: "URL",
  text: "Metin",
};

export function strategyLabel(strategy: string): string {
  return STRATEGY_LABELS[strategy as ChunkStrategy] ?? strategy;
}

/** The document's type: the backend's `file_type` field, otherwise the file name's extension. */
export function documentType(doc: Pick<DocumentInfo, "file_type" | "filename">): string {
  return doc.file_type || fileExtension(doc.filename);
}

/** Values used to build the form when the backend is unreachable (docs/api/ingestion.md). */
export const FALLBACK_INGEST_OPTIONS: IngestOptions = {
  extensions: [...ACCEPTED_EXTENSIONS],
  strategies: ["recursive", "markdown", "sentence", "semantic"],
  defaults: {
    strategy: "recursive",
    size: 1200,
    overlap: 200,
    contextual: false,
    semantic_threshold: null,
  },
  limits: {
    chunk_size_min: 100,
    chunk_size_max: 8000,
    max_upload_mb: 50,
    url_max_mb: 10,
    url_timeout_seconds: 20,
    max_text_chars: 5_000_000,
    ingest_concurrency: 2,
  },
  stages: ["queued", "extracting", "ocr", "chunking", "embedding", "writing", "done", "failed"],
  default_collection_id: DEFAULT_COLLECTION_ID,
};

const numberFormat = new Intl.NumberFormat("tr-TR");

export function formatNumber(value: number | null | undefined): string {
  return value == null ? "-" : numberFormat.format(value);
}
