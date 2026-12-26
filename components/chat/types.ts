import type {
  AnswerWarning,
  FeedbackInput,
  Interrupted,
  Message,
  MessageFeedback,
  QueueInfo,
  Source,
} from "@/lib/api";

/** Ekrandaki bir mesaj: kayıtlı mesajın alanları + akış sırasındaki geçici durum. */
export type ChatMessage = {
  /** React anahtarı; kayıtlı mesajlarda `db-<id>`, yenilerde `local-<n>`. */
  key: string;
  /** Veritabanı kimliği; akış bitmeden (ya da kayıt başarısızsa) bilinmez. */
  id?: number;
  role: "user" | "assistant";
  content: string;
  sources: Source[] | null;

  // -- akış durumu (asistan)
  /** Cevap hâlâ akıyor. */
  pending?: boolean;
  /** Kullanıcı akışı durdurdu. */
  stopped?: boolean;
  error?: string;
  errorCode?: string;
  /** Üretim sırası bekleniyorsa kuyruk bilgisi. */
  queue?: QueueInfo | null;
  /** Hata ya da durdurma sonrası kısa açıklama (ör. "önceki cevap korundu"). */
  note?: string;

  // -- cevabın denetim sonuçları (asistan)
  traceId?: string | null;
  model?: string | null;
  warnings?: AnswerWarning[];
  invalidCitations?: number[];
  noAnswer?: boolean;
  interrupted?: Interrupted;
  /** Bağlam bütçesine sığmadığı için modele verilmeyen kaynak numaraları. */
  dropped?: number[];
  followups?: string[];
  /** Yeniden üretildiyse 2+. */
  version?: number;
  feedback?: MessageFeedback | null;

  // -- kullanıcı
  edited?: boolean;
  originalContent?: string;
};

export function fromServerMessage(message: Message): ChatMessage {
  const meta = message.meta ?? {};
  const base: ChatMessage = {
    key: `db-${message.id}`,
    id: message.id,
    role: message.role,
    content: message.content,
    sources: message.sources,
  };
  if (message.role === "user") {
    return { ...base, edited: meta.edited, originalContent: meta.original_content };
  }
  return {
    ...base,
    traceId: meta.trace_id ?? null,
    model: meta.model ?? null,
    warnings: meta.warnings,
    invalidCitations: meta.invalid_citations,
    noAnswer: meta.no_answer,
    interrupted: meta.interrupted ?? null,
    followups: meta.followups,
    version: meta.version,
    feedback: message.feedback ?? null,
  };
}

/**
 * Durdurulan bir akıştan sonra sunucudaki kayıtla eşitleme: mesajlara kimlik
 * verir ve yarım kaydedilen cevabın alanlarını alır. Yerel sıra ile sunucu
 * sırası uyuşmadığı yerde durur (yerelde fazladan boş bir cevap olabilir).
 */
export function mergeServerMessages(local: ChatMessage[], server: Message[]): ChatMessage[] {
  const next = [...local];
  for (let i = 0; i < Math.min(local.length, server.length); i++) {
    const mine = local[i];
    const theirs = server[i];
    if (mine.role !== theirs.role) break;
    if (mine.id != null && mine.id !== theirs.id) break;
    if (mine.role === "user") {
      next[i] = { ...mine, id: theirs.id };
      continue;
    }
    const saved = fromServerMessage(theirs);
    next[i] = {
      ...mine,
      id: theirs.id,
      // Sunucu, bağlantı kesilene kadar istemcinin göremediği birkaç token daha kaydetmiş olabilir.
      content: mine.stopped && saved.content ? saved.content : mine.content,
      sources: saved.sources ?? mine.sources,
      traceId: saved.traceId ?? mine.traceId,
      model: saved.model ?? mine.model,
      warnings: saved.warnings ?? mine.warnings,
      invalidCitations: saved.invalidCitations ?? mine.invalidCitations,
      noAnswer: saved.noAnswer ?? mine.noAnswer,
      interrupted: saved.interrupted ?? mine.interrupted,
      version: saved.version ?? mine.version,
      feedback: saved.feedback ?? mine.feedback,
    };
  }
  return next;
}

/** Mesaj listesinin ChatView'a bildirdiği eylemler; başvuruları render'lar arasında sabittir. */
export type MessageActions = {
  /** Son cevabı yeniden üretir (ya da hata veren soruyu yeniden dener). */
  regenerate: () => void;
  /** Kullanıcı mesajını değiştirip oradan devam eder; kabul edilmezse false. */
  edit: (key: string, text: string) => boolean;
  /** Takip sorusunu sorar. */
  ask: (text: string) => void;
  /** `input` null ise geri bildirimi kaldırır. Başarılıysa true. */
  feedback: (key: string, messageId: number, input: FeedbackInput | null) => Promise<boolean>;
  copy: (text: string) => void;
};
