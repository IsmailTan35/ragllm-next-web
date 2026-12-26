export const API_URL = (
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000"
).replace(/\/+$/, "");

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

export type Health = {
  status: string;
  embed_model: string;
  llm_model: string;
  reachable: boolean;
  embed_ready: boolean;
  llm_ready: boolean;
};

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

export type Conversation = {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
};

export type Source = {
  n: number;
  document_id: string;
  filename: string;
  page: number | null;
  snippet: string;
  score: number;
};

export type Message = {
  id: number;
  role: "user" | "assistant";
  content: string;
  sources: Source[] | null;
  created_at: string;
};

export type ConversationDetail = Conversation & { messages: Message[] };

export type ChatEvent =
  | { type: "meta"; conversation_id: string }
  | { type: "sources"; sources: Source[]; query: string }
  | { type: "token"; text: string }
  | { type: "error"; message: string }
  | { type: "done" };

/** status 0: backend'e hiç ulaşılamadı (ağ hatası). */
export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

async function errorFromResponse(res: Response): Promise<ApiError> {
  let message = `İstek başarısız oldu (HTTP ${res.status})`;
  try {
    const body: unknown = await res.json();
    if (body && typeof body === "object" && "detail" in body) {
      const detail = (body as { detail: unknown }).detail;
      if (typeof detail === "string" && detail) message = detail;
    }
  } catch {
    // gövde JSON değil; genel mesaj kalır
  }
  return new ApiError(res.status, message);
}

async function send(path: string, init?: RequestInit): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, { cache: "no-store", ...init });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    throw new ApiError(0, `Sunucuya ulaşılamıyor (${API_URL})`);
  }
  if (!res.ok) throw await errorFromResponse(res);
  return res;
}

async function getJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await send(path, init);
  return (await res.json()) as T;
}

export function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === "AbortError";
}

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : "Beklenmeyen bir hata oluştu";
}

export const getHealth = (signal?: AbortSignal) =>
  getJson<Health>("/api/health", { signal });

export const listDocuments = () => getJson<DocumentInfo[]>("/api/documents");

export function uploadDocuments(files: File[]) {
  const form = new FormData();
  for (const file of files) form.append("files", file);
  return getJson<DocumentInfo[]>("/api/documents", { method: "POST", body: form });
}

export async function deleteDocument(id: string) {
  await send(`/api/documents/${id}`, { method: "DELETE" });
}

export const listConversations = () =>
  getJson<Conversation[]>("/api/conversations");

export const getConversation = (id: string) =>
  getJson<ConversationDetail>(`/api/conversations/${id}`);

export async function deleteConversation(id: string) {
  await send(`/api/conversations/${id}`, { method: "DELETE" });
}

/**
 * /api/chat NDJSON akışını okur ve her olayı sırayla `onEvent`'e verir.
 * Akış bitince (ya da `signal` ile kesilince AbortError fırlatarak) döner.
 */
export async function streamChat(
  body: { message: string; conversation_id: string | null },
  onEvent: (event: ChatEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const res = await send("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.body) throw new ApiError(0, "Sunucudan akış alınamadı");

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  const emit = (line: string) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let event: ChatEvent;
    try {
      event = JSON.parse(trimmed) as ChatEvent;
    } catch {
      return;
    }
    onEvent(event);
  };

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let newline: number;
    while ((newline = buffer.indexOf("\n")) >= 0) {
      emit(buffer.slice(0, newline));
      buffer = buffer.slice(newline + 1);
    }
  }
  emit(buffer + decoder.decode());
}
