import { getJson, sendJson, streamNdjson } from "./client";

export type ModelKind = "chat" | "embedding";

export type ModelInfo = {
  name: string;
  kind: ModelKind | (string & {});
  size_bytes: number | null;
  family?: string | null;
  parameter_size?: string | null;
  quantization?: string | null;
  context_length?: number | null;
  embedding_length?: number | null;
  capabilities?: string[];
  modified_at?: string | null;
  digest?: string | null;
  /** Model şu an bellekte mi. */
  loaded: boolean;
  /** Bellekteyse Ollama'nın bildirdiği değer; değilse dosya boyutundan tahmin (`vram_estimated`). */
  vram_bytes: number | null;
  vram_estimated?: boolean;
  loaded_context_length?: number | null;
  expires_at?: string | null;
  fits_gpu: boolean;
  is_default_chat: boolean;
  is_embedding_model: boolean;
  /** Sohbet için seçilebilir mi (`options.model` ya da varsayılan). */
  selectable: boolean;
};

export type ModelDefaults = {
  chat_model: string;
  /** "settings": çalışma zamanı ayarı; "env": LLM_MODEL ortam değişkeni. */
  chat_model_source: "settings" | "env" | (string & {});
  env_chat_model: string;
  embedding_model: string;
  embedding_dim: number;
  embedding_locked: boolean;
  embedding_locked_reason: string;
};

export type GenerationQueue = { active: number; waiting: number; limit: number };

export type ModelsResponse = {
  models: ModelInfo[];
  chat: string[];
  embedding: string[];
  defaults: ModelDefaults;
  gpu_vram_bytes: number;
  loaded_vram_bytes: number;
  generation_queue: GenerationQueue;
};

/** Hata: 503 `ollama_unreachable` (ApiError.code). */
export const listModels = (kind?: ModelKind, signal?: AbortSignal) =>
  getJson<ModelsResponse>(`/api/models${kind ? `?kind=${kind}` : ""}`, { signal });

export const getDefaultModels = (signal?: AbortSignal) =>
  getJson<ModelDefaults>("/api/models/default", { signal });

/**
 * Varsayılan sohbet modelini seçer. Hatalar (ApiError.code): 404 `model_not_found`,
 * 409 `not_a_chat_model`, 409 `model_too_large` (`force: true` ile yine de seçilir).
 */
export const setDefaultChatModel = (name: string, force = false) =>
  sendJson<ModelDefaults>("/api/models/default", { chat_model: name, force }, { method: "PUT" });

/** Varsayılan sohbet modelini LLM_MODEL ortam değişkenine döndürür. */
export const resetDefaultChatModel = () =>
  getJson<ModelDefaults>("/api/models/default", { method: "DELETE" });

export type PullEvent =
  | {
      type: "progress";
      status: string | null;
      digest: string | null;
      total: number | null;
      completed: number | null;
      percent: number | null;
    }
  | { type: "done"; model: string; info: ModelInfo | null }
  | { type: "error"; message: string; code?: string };

const PULL_EVENTS: ReadonlySet<string> = new Set(["progress", "done", "error"]);

/**
 * Modeli indirir; ilerlemeyi NDJSON olarak akıtır. `signal` ile kesilirse
 * indirme durur; aynı adla yeniden istek kaldığı yerden sürdürür.
 */
export function pullModel(
  name: string,
  onEvent: (event: PullEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  return streamNdjson<unknown>(
    "/api/models/pull",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
      signal,
    },
    (raw) => {
      if (!raw || typeof raw !== "object") return;
      const type = (raw as { type?: unknown }).type;
      if (typeof type !== "string" || !PULL_EVENTS.has(type)) return;
      onEvent(raw as PullEvent);
    },
  );
}

/** Model adındaki ":" ve "/" yol içinde kalır (`/api/models/{name:path}`). */
function modelPath(name: string): string {
  return name.split("/").map(encodeURIComponent).join("/");
}

/**
 * Hatalar (ApiError.code): 409 `embedding_model_locked`, 409 `default_model_in_use`,
 * 404 `model_not_found`, 503 `ollama_unreachable`.
 */
export const deleteModel = (name: string) =>
  getJson<{ deleted: string; freed_bytes: number | null }>(`/api/models/${modelPath(name)}`, {
    method: "DELETE",
  });

const MODEL_ERROR_TEXT: Record<string, string> = {
  ollama_unreachable: "Model sunucusuna (Ollama) ulaşılamıyor.",
  model_not_found: "Model bulunamadı. Adı ve etiketi denetleyin (ör. gemma3:4b).",
  not_a_chat_model: "Bu bir embedding modelidir; cevap üretemez.",
  embedding_model_locked: "Embedding modeli değiştirilemez ve silinemez.",
  default_model_in_use: "Varsayılan sohbet modeli silinemez. Önce başka bir modeli varsayılan yapın.",
  ollama_error: "Ollama bir hata döndürdü.",
};

/** Model uç noktası hata kodunun kısa Türkçe başlığı (ayrıntı için sunucu mesajını da gösterin). */
export function modelErrorTitle(code: string | null | undefined): string | null {
  return code ? (MODEL_ERROR_TEXT[code] ?? null) : null;
}
