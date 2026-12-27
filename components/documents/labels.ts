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
  queued: "Queued",
  extracting: "Extracting text",
  ocr: "OCR",
  chunking: "Chunking",
  embedding: "Embedding",
  writing: "Writing",
  done: "Done",
  failed: "Failed",
};

export const STRATEGY_LABELS: Record<ChunkStrategy, string> = {
  recursive: "Fixed size (recursive)",
  markdown: "By headings (markdown)",
  sentence: "By sentences (sentence)",
  semantic: "Semantic (semantic)",
};

export const STRATEGY_HINTS: Record<ChunkStrategy, string> = {
  recursive: "Fixed size; splits at paragraph boundaries first, then at line, sentence and word boundaries.",
  markdown: "Each heading starts a new chunk; a section over the size is split within itself.",
  sentence: "Joins whole sentences until the size is reached.",
  semantic:
    "Splits where sentence similarity drops. An embedding is computed for every sentence: noticeably slow on long documents; overlap is not used.",
};

export const SOURCE_LABELS: Record<DocumentSourceType, string> = {
  file: "File",
  url: "URL",
  text: "Text",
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

const numberFormat = new Intl.NumberFormat("en-US");

export function formatNumber(value: number | null | undefined): string {
  return value == null ? "-" : numberFormat.format(value);
}

/** The noun in singular or plural form for the count ("1 document", "3 documents"). */
export function plural(count: number, noun: string): string {
  return count === 1 ? noun : `${noun}s`;
}
