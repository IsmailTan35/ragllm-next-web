import { getJson } from "./client";

/**
 * İz görüntüleyicinin (`/traces/[id]`) `traces.ts` içinde olmayan ek çağrıları.
 * Liste, ayrıntı, yeniden çalıştırma ve silme `traces.ts` içindedir.
 * `lib/api/index.ts` üzerinden dışa aktarılmaz; doğrudan içe aktarın:
 * import { fetchTraceAnswer } from "@/lib/api/trace-detail";
 */

/**
 * İz cevabın metnini saklamaz; özgün cevap, izin bağlı olduğu sohbet
 * mesajından okunur. Mesaj bulunamazsa null döner (sohbet silinmişse 404 fırlar).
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
