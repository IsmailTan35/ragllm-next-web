/**
 * Shared layer that talks to the backend: base URL, error type, JSON requests
 * and the NDJSON stream. Domain files (documents.ts, chat.ts ...) only use
 * the helpers here; they do not call fetch directly.
 */

export const API_URL = (
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000"
).replace(/\/+$/, "");

/** status 0: the backend could not be reached at all (network error). */
export class ApiError extends Error {
  status: number;
  /** If the backend gave an error code (e.g. model endpoints: "model_too_large"). */
  code?: string;
  /** Raw `detail` value from the error body (for field-level parsing). */
  detail?: unknown;

  constructor(status: number, message: string, extra?: { code?: string; detail?: unknown }) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = extra?.code;
    this.detail = extra?.detail;
  }
}

/** Returns the code if the error is an ApiError and carries one. */
export function errorCode(err: unknown): string | undefined {
  return err instanceof ApiError ? err.code : undefined;
}

export function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === "AbortError";
}

export function isNetworkError(err: unknown): boolean {
  return err instanceof ApiError && err.status === 0;
}

export function isNotFound(err: unknown): boolean {
  return err instanceof ApiError && err.status === 404;
}

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : "An unexpected error occurred";
}

/** Extracts a readable message from a FastAPI error body. */
function detailToMessage(detail: unknown): string | null {
  if (typeof detail === "string" && detail) return detail;
  // Model endpoints: { message: "...", code: "..." }
  if (detail && typeof detail === "object" && !Array.isArray(detail) && "message" in detail) {
    const message = (detail as { message: unknown }).message;
    if (typeof message === "string" && message) return message;
  }
  // Validation errors: [{ loc: [...], msg: "..." }, ...]
  if (Array.isArray(detail)) {
    const parts = detail
      .map((item) =>
        item && typeof item === "object" && "msg" in item
          ? String((item as { msg: unknown }).msg)
          : null,
      )
      .filter(Boolean);
    if (parts.length) return parts.join("; ");
  }
  return null;
}

async function errorFromResponse(res: Response): Promise<ApiError> {
  let message = `Request failed (HTTP ${res.status})`;
  let detail: unknown;
  let code: string | undefined;
  try {
    const body: unknown = await res.json();
    if (body && typeof body === "object" && "detail" in body) {
      detail = (body as { detail: unknown }).detail;
      message = detailToMessage(detail) ?? message;
      if (detail && typeof detail === "object" && "code" in detail) {
        const raw = (detail as { code: unknown }).code;
        if (typeof raw === "string") code = raw;
      }
    }
  } catch {
    // body is not JSON; the generic message stays
  }
  return new ApiError(res.status, message, { code, detail });
}

/** Raw request. Throws ApiError on failed responses. */
export async function request(path: string, init?: RequestInit): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, { cache: "no-store", ...init });
  } catch (err) {
    if (isAbortError(err)) throw err;
    throw new ApiError(0, `Cannot reach the server (${API_URL})`);
  }
  if (!res.ok) throw await errorFromResponse(res);
  return res;
}

export async function getJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await request(path, init);
  return (await res.json()) as T;
}

/** Request with a JSON body (default POST) and a JSON response. */
export function sendJson<T>(
  path: string,
  body: unknown,
  init?: Omit<RequestInit, "body">,
): Promise<T> {
  return getJson<T>(path, {
    method: "POST",
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
    body: JSON.stringify(body),
  });
}

/** Request with no expected response body (e.g. DELETE → 204). */
export async function sendVoid(path: string, init?: RequestInit): Promise<void> {
  await request(path, init);
}

/**
 * Reads an NDJSON stream and passes each line to `onEvent` in order. Returns when
 * the stream ends; throws AbortError if aborted via `signal`. Malformed lines are skipped.
 */
export async function streamNdjson<T>(
  path: string,
  init: RequestInit,
  onEvent: (event: T) => void,
): Promise<void> {
  const res = await request(path, init);
  if (!res.body) throw new ApiError(0, "No stream was received from the server");

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  const emit = (line: string) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let event: T;
    try {
      event = JSON.parse(trimmed) as T;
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

/** Returns a request's duration measured in the browser (ms) together with its result. */
export async function timed<T>(run: () => Promise<T>): Promise<{ value: T; durationMs: number }> {
  const started = performance.now();
  const value = await run();
  return { value, durationMs: performance.now() - started };
}
