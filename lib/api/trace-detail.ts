import { getJson } from "./client";

/**
 * Extra calls of the trace viewer (`/traces/[id]`) that are not in `traces.ts`.
 * List, detail, replay and delete are in `traces.ts`.
 * Not exported through `lib/api/index.ts`; import it directly:
 * import { fetchTraceAnswer } from "@/lib/api/trace-detail";
 */

/**
 * The trace does not store the answer text; the original answer is read from the
 * conversation message the trace is linked to. Returns null if the message is not found (throws 404 if the conversation was deleted).
 */
export async function fetchTraceAnswer(
  conversationId: string,
  messageId: number,
  signal?: AbortSignal,
): Promise<string | null> {
  const conversation = await getJson<{ messages?: { id?: number; content?: string }[] }>(
    `/api/conversations/${encodeURIComponent(conversationId)}`,
    { signal },
  );
  const message = conversation.messages?.find((m) => m.id === messageId);
  return typeof message?.content === "string" ? message.content : null;
}
