import { getJson, sendVoid } from "./client";

export const ACCEPTED_EXTENSIONS = [
  ".pdf",
  ".docx",
  ".txt",
  ".md",
  ".markdown",
  ".png",
  ".jpg",
  ".jpeg",
  ".tif",
  ".tiff",
  ".bmp",
  ".webp",
] as const;

export type DocumentStatus = "processing" | "ready" | "failed";

export type DocumentInfo = {
  id: string;
  filename: string;
  size_bytes: number;
  status: DocumentStatus;
  error: string | null;
  page_count: number | null;
  chunk_count: number | null;
  used_ocr: boolean | null;
  created_at: string;
};

export function hasAcceptedExtension(filename: string): boolean {
  const lower = filename.toLowerCase();
  return ACCEPTED_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

export const listDocuments = (signal?: AbortSignal) =>
  getJson<DocumentInfo[]>("/api/documents", { signal });

export function uploadDocuments(files: File[]) {
  const form = new FormData();
  for (const file of files) form.append("files", file);
  return getJson<DocumentInfo[]>("/api/documents", { method: "POST", body: form });
}

export const deleteDocument = (id: string) =>
  sendVoid(`/api/documents/${id}`, { method: "DELETE" });
