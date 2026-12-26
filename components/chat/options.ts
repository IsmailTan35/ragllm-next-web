import { isEmptyDraft, parseDraft, type FieldDraft } from "@/components/settings/schema";
import type { ChatOverrides, SettingsSection } from "@/lib/api";

/**
 * İstek başına seçenekler: sohbet ekranındaki panelde seçilir, tarayıcıda
 * saklanır ve gönderilen her soruya (yeniden üretme ve düzenleme dahil)
 * eklenir. Boş bırakılan alan isteğe hiç yazılmaz; o alan için sohbetin kalıcı
 * seçenekleri ve çalışma zamanı ayarları geçerli olur.
 */
export type ChatOptionsState = {
  /** `options` (RagOptions) alan taslakları. */
  rag: Record<string, FieldDraft>;
  /** `generation` alan taslakları. */
  generation: Record<string, FieldDraft>;
  /** Koleksiyon filtresi: gönderirken `options.document_ids` listesine çevrilir. */
  collections: string[];
};

export const CHAT_OPTIONS_KEY = "ragllm-chat-options";

export const EMPTY_CHAT_OPTIONS: ChatOptionsState = { rag: {}, generation: {}, collections: [] };

function isDraftRecord(value: unknown): value is Record<string, FieldDraft> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

/** localStorage'dan gelen değeri güvenli biçime getirir (eski ya da bozuk kayıtlar için). */
export function normalizeChatOptions(raw: unknown): ChatOptionsState {
  if (!raw || typeof raw !== "object") return EMPTY_CHAT_OPTIONS;
  const value = raw as Partial<ChatOptionsState>;
  return {
    rag: isDraftRecord(value.rag) ? value.rag : {},
    generation: isDraftRecord(value.generation) ? value.generation : {},
    collections: Array.isArray(value.collections) ? value.collections.map(String) : [],
  };
}

/**
 * Backend şemayı vermediğinde (eski sürüm ya da erişilemiyor) kullanılan en
 * küçük alan listesi; adlar ve sınırlar docs/api/chat.md ile aynıdır.
 */
export const FALLBACK_SECTIONS: SettingsSection[] = [
  {
    name: "rag",
    title: "Arama",
    request_field: "options",
    fields: [
      { name: "model", type: "string", nullable: true, default: null, description: "Cevap modeli.", widget: "model" },
      { name: "mode", type: "string", nullable: false, default: "hybrid", description: "Arama modu.", enum: ["hybrid", "vector", "keyword"] },
      { name: "top_k", type: "integer", nullable: true, default: null, description: "Modele verilen parça sayısı.", minimum: 1, maximum: 50 },
      { name: "document_ids", type: "array", nullable: true, default: null, description: "Verilirse arama yalnızca bu belgelerde yapılır.", widget: "documents" },
    ],
  },
  {
    name: "generation",
    title: "Cevap üretimi",
    request_field: "generation",
    fields: [
      {
        name: "template",
        type: "string",
        nullable: false,
        default: "default",
        description: "Sistem istemi şablonu.",
        enum: ["default", "concise", "detailed", "bullets", "quotes", "custom"],
        enum_labels: {
          default: "Varsayılan",
          concise: "Kısa cevap",
          detailed: "Ayrıntılı açıklama",
          bullets: "Madde madde",
          quotes: "Yalnızca alıntı",
          custom: "Kullanıcı tanımlı",
        },
      },
      { name: "custom_system_prompt", type: "string", nullable: true, default: null, description: "Şablon “Kullanıcı tanımlı” iken kullanılan sistem istemi.", max_length: 8000, widget: "textarea" },
      { name: "followups", type: "boolean", nullable: false, default: false, description: "Cevaptan sonra takip soruları önerilir (ek LLM çağrısı)." },
      { name: "followup_count", type: "integer", nullable: false, default: 3, description: "Önerilen takip sorusu sayısı.", minimum: 1, maximum: 5 },
    ],
  },
];

/** Panelin üst kısmında, açıklamalarıyla gösterilen alanlar; gerisi "gelişmiş" altında. */
export const PRIMARY_FIELDS: Record<string, string[]> = {
  rag: ["model", "mode", "top_k", "document_ids"],
  generation: ["template", "custom_system_prompt", "followups", "followup_count"],
};

function requestSections(sections: SettingsSection[]): SettingsSection[] {
  return sections.filter((s) => s.request_field === "options" || s.request_field === "generation");
}

function draftsFor(state: ChatOptionsState, section: SettingsSection): Record<string, FieldDraft> {
  return section.request_field === "options" ? state.rag : state.generation;
}

/** Etkin (boş olmayan) seçenek sayısı; düğmedeki rozet için. */
export function countActiveOptions(state: ChatOptionsState, sections: SettingsSection[]): number {
  let count = state.collections.length > 0 ? 1 : 0;
  for (const section of requestSections(sections)) {
    const drafts = draftsFor(state, section);
    for (const field of section.fields) {
      if (!isEmptyDraft(drafts[field.name])) count += 1;
    }
  }
  return count;
}

export type BuiltOverrides =
  | { ok: true; overrides: ChatOverrides }
  /** Anahtar: "rag.top_k" / "generation.max_tokens". */
  | { ok: false; errors: Record<string, string> };

/**
 * Taslakları istek gövdesindeki `options` ve `generation` nesnelerine çevirir.
 * Yalnızca şemada bulunan ve doldurulmuş alanlar yazılır (bilinmeyen alan 422 verir).
 */
export function buildOverrides(
  state: ChatOptionsState,
  sections: SettingsSection[],
): BuiltOverrides {
  const errors: Record<string, string> = {};
  const overrides: ChatOverrides = {};
  for (const section of requestSections(sections)) {
    const drafts = draftsFor(state, section);
    const values: Record<string, unknown> = {};
    for (const field of section.fields) {
      const draft = drafts[field.name];
      if (isEmptyDraft(draft)) continue;
      const parsed = parseDraft(field, draft);
      if (!parsed.ok) errors[`${section.name}.${field.name}`] = parsed.error;
      else if (parsed.value !== undefined) values[field.name] = parsed.value;
    }
    if (Object.keys(values).length > 0) {
      if (section.request_field === "options") overrides.options = values;
      else overrides.generation = values;
    }
  }
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, overrides };
}
