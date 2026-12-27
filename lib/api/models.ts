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
  /** Whether the model is currently in memory. */
  loaded: boolean;
  /** If in memory, the value reported by Ollama; otherwise an estimate from the file size (`vram_estimated`). */
  vram_bytes: number | null;
  vram_estimated?: boolean;
  loaded_context_length?: number | null;
  expires_at?: string | null;
  fits_gpu: boolean;
  is_default_chat: boolean;
  is_embedding_model: boolean;
  /** Whether it can be selected for chat (`options.model` or the default). */
  selectable: boolean;
};

export type ModelDefaults = {
  chat_model: string;
  /** "settings": runtime setting; "env": the LLM_MODEL environment variable. */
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

/** Error: 503 `ollama_unreachable` (ApiError.code). */
export const listModels = (kind?: ModelKind, signal?: AbortSignal) =>
  getJson<ModelsResponse>(`/api/models${kind ? `?kind=${kind}` : ""}`, { signal });

export const getDefaultModels = (signal?: AbortSignal) =>
  getJson<ModelDefaults>("/api/models/default", { signal });

/**
 * Selects the default chat model. Errors (ApiError.code): 404 `model_not_found`,
 * 409 `not_a_chat_model`, 409 `model_too_large` (still selected with `force: true`).
 */
export const setDefaultChatModel = (name: string, force = false) =>
  sendJson<ModelDefaults>("/api/models/default", { chat_model: name, force }, { method: "PUT" });

/** Resets the default chat model to the LLM_MODEL environment variable. */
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
 * Downloads the model; streams progress as NDJSON. If aborted via `signal`
 * the download stops; a new request with the same name resumes where it left off.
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

/** The ":" and "/" in the model name stay in the path (`/api/models/{name:path}`). */
function modelPath(name: string): string {
  return name.split("/").map(encodeURIComponent).join("/");
}

/**
 * Errors (ApiError.code): 409 `embedding_model_locked`, 409 `default_model_in_use`,
 * 404 `model_not_found`, 503 `ollama_unreachable`.
 */
export const deleteModel = (name: string) =>
  getJson<{ deleted: string; freed_bytes: number | null }>(`/api/models/${modelPath(name)}`, {
    method: "DELETE",
  });

const MODEL_ERROR_TEXT: Record<string, string> = {
  ollama_unreachable: "The model server (Ollama) cannot be reached.",
  model_not_found: "Model not found. Check the name and tag (e.g. gemma3:4b).",
  not_a_chat_model: "This is an embedding model; it cannot generate answers.",
  embedding_model_locked: "The embedding model cannot be changed or deleted.",
  default_model_in_use: "The default chat model cannot be deleted. Make another model the default first.",
  ollama_error: "Ollama returned an error.",
};

/** Short Turkish title for a model endpoint error code (also show the server message for details). */
export function modelErrorTitle(code: string | null | undefined): string | null {
  return code ? (MODEL_ERROR_TEXT[code] ?? null) : null;
}
