import { streamNdjson } from "./client";
import type { Source } from "./conversations";

export type ChatRequest = { message: string; conversation_id: string | null };

export type ChatEvent =
  | { type: "meta"; conversation_id: string }
  | { type: "sources"; sources: Source[]; query: string }
  | { type: "token"; text: string }
  | { type: "error"; message: string }
  | { type: "done" };

/**
 * /api/chat NDJSON akışını okur ve her olayı sırayla `onEvent`'e verir.
 * Akış bitince (ya da `signal` ile kesilince AbortError fırlatarak) döner.
 */
export function streamChat(
  body: ChatRequest,
  onEvent: (event: ChatEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  return streamNdjson<ChatEvent>(
    "/api/chat",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal,
    },
    onEvent,
  );
}
