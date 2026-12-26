import type { SettingsField } from "@/lib/api";

/**
 * Şemadan üretilen form alanlarının ortak mantığı: taslak değer ↔ API değeri
 * dönüşümü, istemci tarafı doğrulama ve Türkçe etiketler. Ayarlar sayfası ve
 * sohbetteki istek seçenekleri paneli aynı kodu kullanır.
 */

/**
 * Bir alanın formdaki hâli. Metin ve sayı alanları yazılırken dize olarak
 * tutulur; `null` yalnızca üç durumlu (devral / açık / kapalı) alanlarda
 * "devral" demektir.
 */
export type FieldDraft = string | boolean | string[] | null;

const LABELS: Record<string, string> = {
  mode: "Arama modu",
  top_k: "Parça sayısı (top_k)",
  candidates: "Aday sayısı",
  temperature: "Sıcaklık",
  model: "Cevap modeli",
  document_ids: "Belge filtresi",
  vector_weight: "Vektör ağırlığı",
  keyword_weight: "Anahtar kelime ağırlığı",
  rrf_k: "RRF k sabiti",
  keyword_ranker: "Anahtar kelime sıralayıcısı",
  rerank: "Yeniden sıralama (reranker)",
  rerank_candidates: "Reranker aday sayısı",
  query_expansion: "Sorgu genişletme",
  expansion_queries: "Ek sorgu sayısı",
  vector_store: "Vektör deposu",
  native_hybrid: "Deponun kendi hibrit araması",
  ef_search: "HNSW arama genişliği",
  template: "Şablon",
  custom_system_prompt: "Özel sistem istemi",
  num_ctx: "Bağlam penceresi (token)",
  max_tokens: "En fazla cevap tokeni",
  top_p: "Çekirdek örnekleme (top_p)",
  seed: "Tohum (seed)",
  history_messages: "Geçmiş mesaj sayısı",
  summarize_history: "Eski mesajları özetle",
  language_reminder: "Dil hatırlatması",
  fidelity_reminder: "Sayı ve kod hatırlatması",
  no_answer_mode: "“Bulunamadı” davranışı",
  min_vector_score: "En düşük vektör benzerliği",
  no_answer_text: "“Bulunamadı” metni",
  verify_citations: "Kaynak doğrulama",
  numeric_check: "Sayısal denetim",
  followups: "Takip soruları",
  followup_count: "Takip sorusu sayısı",
  max_concurrent_generations: "Eşzamanlı üretim sınırı",
  generation_timeout_s: "Üretim zaman aşımı (saniye)",
  auto_title: "Otomatik başlık",
};

const ENUM_LABELS: Record<string, Record<string, string>> = {
  mode: { hybrid: "Hibrit", vector: "Vektör", keyword: "Anahtar kelime" },
  no_answer_mode: { llm: "Model cevaplasın", skip: "Modeli atla, hazır metni ver" },
  query_expansion: { none: "Kapalı", multi_query: "Çoklu sorgu", hyde: "HyDE" },
};

export function fieldLabel(field: SettingsField): string {
  return LABELS[field.name] ?? field.name;
}

export function enumLabel(field: SettingsField, value: string | number): string {
  const key = String(value);
  return field.enum_labels?.[key] ?? ENUM_LABELS[field.name]?.[key] ?? key;
}

export function isNumeric(field: SettingsField): boolean {
  return field.type === "integer" || field.type === "number";
}

/** Değer açık/kapalı/devral seçimiyle mi gösterilir (onay kutusu yerine)? */
export function isTriState(field: SettingsField, inherit: boolean): boolean {
  return field.type === "boolean" && (inherit || field.nullable);
}

export function isLongText(field: SettingsField): boolean {
  return field.widget === "textarea" || (field.type === "string" && (field.max_length ?? 0) > 300);
}

/** API değerini formdaki taslağa çevirir. */
export function toDraft(field: SettingsField, value: unknown): FieldDraft {
  if (field.type === "boolean") return typeof value === "boolean" ? value : null;
  if (field.type === "array") {
    const list = Array.isArray(value) ? value.map(String) : [];
    return field.widget === "documents" ? list : list.join(", ");
  }
  if (value == null) return "";
  return String(value);
}

/** Devral modunda her alanın "seçilmedi" taslağı. */
export function emptyDraft(field: SettingsField): FieldDraft {
  if (field.type === "boolean") return null;
  if (field.type === "array" && field.widget === "documents") return [];
  return "";
}

export function isEmptyDraft(draft: FieldDraft | undefined): boolean {
  return draft == null || draft === "" || (Array.isArray(draft) && draft.length === 0);
}

const number = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 6 });

/** Sınırların kısa özeti, ör. "1–50". */
export function boundsHint(field: SettingsField): string | null {
  if (isNumeric(field)) {
    const low =
      field.minimum != null
        ? number.format(field.minimum)
        : field.exclusive_minimum != null
          ? `>${number.format(field.exclusive_minimum)}`
          : null;
    const high =
      field.maximum != null
        ? number.format(field.maximum)
        : field.exclusive_maximum != null
          ? `<${number.format(field.exclusive_maximum)}`
          : null;
    if (low && high) return `${low}–${high}`;
    if (low) return field.minimum != null ? `en az ${low}` : low;
    if (high) return field.maximum != null ? `en fazla ${high}` : high;
    return null;
  }
  if (field.max_length != null) return `en fazla ${number.format(field.max_length)} karakter`;
  return null;
}

/** Varsayılan değerin okunur hâli (yer tutucu ve ipucu için). */
export function formatValue(field: SettingsField, value: unknown): string {
  if (value == null || value === "") return "yok";
  if (typeof value === "boolean") return value ? "Açık" : "Kapalı";
  if (Array.isArray(value)) return value.length ? `${value.length} öğe` : "yok";
  if (field.enum && (typeof value === "string" || typeof value === "number")) {
    return enumLabel(field, value);
  }
  if (typeof value === "number") return number.format(value);
  const text = String(value);
  return text.length > 60 ? `${text.slice(0, 57)}…` : text;
}

export type ParsedDraft =
  | { ok: true; /** `undefined`: alan boş bırakıldı (devral / varsayılana dön). */ value: unknown }
  | { ok: false; error: string };

/** Taslağı API değerine çevirir ve şemadaki sınırlara göre doğrular. */
export function parseDraft(field: SettingsField, draft: FieldDraft | undefined): ParsedDraft {
  if (field.type === "boolean") {
    return { ok: true, value: typeof draft === "boolean" ? draft : undefined };
  }

  if (field.type === "array") {
    const list = Array.isArray(draft)
      ? draft
      : String(draft ?? "")
          .split(",")
          .map((part) => part.trim())
          .filter(Boolean);
    return { ok: true, value: list.length ? list : undefined };
  }

  const raw = typeof draft === "string" ? draft : "";
  // Uzun metinlerde (istem) baştaki ve sondaki boşluklar anlamlı olabilir; yalnızca boşluk kontrolü yapılır.
  const text = isLongText(field) ? raw : raw.trim();
  if (!text.trim()) return { ok: true, value: undefined };

  if (isNumeric(field)) {
    const value = Number(text.replace(",", "."));
    if (!Number.isFinite(value)) return { ok: false, error: "Sayı olmalı." };
    if (field.type === "integer" && !Number.isInteger(value)) {
      return { ok: false, error: "Tam sayı olmalı." };
    }
    if (field.minimum != null && value < field.minimum) {
      return { ok: false, error: `En az ${number.format(field.minimum)} olmalı.` };
    }
    if (field.maximum != null && value > field.maximum) {
      return { ok: false, error: `En fazla ${number.format(field.maximum)} olabilir.` };
    }
    if (field.exclusive_minimum != null && value <= field.exclusive_minimum) {
      return {
        ok: false,
        error: `${number.format(field.exclusive_minimum)} değerinden büyük olmalı.`,
      };
    }
    if (field.exclusive_maximum != null && value >= field.exclusive_maximum) {
      return {
        ok: false,
        error: `${number.format(field.exclusive_maximum)} değerinden küçük olmalı.`,
      };
    }
    return { ok: true, value };
  }

  if (field.min_length != null && text.length < field.min_length) {
    return { ok: false, error: `En az ${field.min_length} karakter olmalı.` };
  }
  if (field.max_length != null && text.length > field.max_length) {
    return { ok: false, error: `En fazla ${number.format(field.max_length)} karakter olabilir.` };
  }
  if (field.enum && !field.enum.map(String).includes(text)) {
    return { ok: false, error: "Listedeki değerlerden biri olmalı." };
  }
  return { ok: true, value: text };
}

/** İki API değeri aynı mı (dizilerde sıra önemsiz)? */
export function sameValue(a: unknown, b: unknown): boolean {
  const norm = (v: unknown) => {
    if (v == null || v === "") return null;
    if (Array.isArray(v)) return v.length ? [...v].map(String).sort() : null;
    return v;
  };
  return JSON.stringify(norm(a)) === JSON.stringify(norm(b));
}
