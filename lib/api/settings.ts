import { ApiError, getJson, sendJson } from "./client";

export type SettingsFieldType = "string" | "integer" | "number" | "boolean" | "array";

/** `GET /api/settings/schema` içindeki bir alan; arayüz formu bundan üretilir. */
export type SettingsField = {
  name: string;
  type: SettingsFieldType | (string & {});
  nullable: boolean;
  default: unknown;
  description: string;
  enum?: Array<string | number>;
  enum_labels?: Record<string, string>;
  minimum?: number;
  maximum?: number;
  exclusive_minimum?: number;
  exclusive_maximum?: number;
  min_length?: number;
  max_length?: number;
  format?: string;
  items?: { type?: string; format?: string; enum?: Array<string | number> };
  /** "model": sohbet modeli seçici, "documents": belge seçici, "textarea". */
  widget?: "model" | "documents" | "textarea" | (string & {});
};

export type SettingsSection = {
  /** "rag" | "generation" | "server" (backend yeni bölüm ekleyebilir). */
  name: string;
  title: string;
  /** Bölümün istek gövdesinde hangi alanla ezildiği; `server` için null. */
  request_field: string | null;
  fields: SettingsField[];
};

export type SettingsSchema = { sections: SettingsSection[] };

export type SettingsValues = Record<string, unknown>;

export type SettingsState = {
  /** Geçerli değerler (varsayılan + .env + kayıtlı ayar). */
  rag: SettingsValues;
  generation: SettingsValues;
  server: SettingsValues;
  /** Yalnızca veritabanında kayıtlı alanlar. */
  overrides: Record<string, SettingsValues>;
  /** Varsayılana dönünce geçerli olacak değerler. */
  defaults: Record<string, SettingsValues>;
  updated_at: string | null;
};

/** Bölümün geçerli değerleri (bilinmeyen bölüm adında boş nesne). */
export function sectionValues(state: SettingsState, section: string): SettingsValues {
  const values = (state as unknown as Record<string, unknown>)[section];
  return values && typeof values === "object" ? (values as SettingsValues) : {};
}

export type SettingsPatch = Record<string, SettingsValues>;

export const getSettings = (signal?: AbortSignal) =>
  getJson<SettingsState>("/api/settings", { signal });

export const getSettingsSchema = (signal?: AbortSignal) =>
  getJson<SettingsSchema>("/api/settings/schema", { signal });

/** Kısmi güncelleme. Bir alana `null` vermek o alanın kaydını siler (varsayılana döner). */
export const updateSettings = (patch: SettingsPatch) =>
  sendJson<SettingsState>("/api/settings", patch, { method: "PUT" });

/** Gövdesiz: tüm ayarlar; `section`: o bölüm; `keys`: bölümün seçilen alanları. */
export const resetSettings = (body: { section?: string; keys?: string[] } = {}) =>
  sendJson<SettingsState>("/api/settings/reset", body);

export type PromptTemplate = {
  name: string;
  title: string;
  description: string;
  /** `custom` için null. */
  prompt: string | null;
  /** Soruya bitişik yinelenen biçim hatırlatması. */
  reminder: string | null;
};

export const getPromptTemplates = (signal?: AbortSignal) =>
  getJson<PromptTemplate[]>("/api/settings/templates", { signal });

/** pydantic'in İngilizce doğrulama mesajlarından sık görülenlerin Türkçesi. */
const MESSAGE_RULES: Array<[RegExp, (m: RegExpMatchArray) => string]> = [
  [/^Input should be less than or equal to (.+)$/i, (m) => `En fazla ${m[1]} olabilir.`],
  [/^Input should be greater than or equal to (.+)$/i, (m) => `En az ${m[1]} olmalı.`],
  [/^Input should be less than (.+)$/i, (m) => `${m[1]} değerinden küçük olmalı.`],
  [/^Input should be greater than (.+)$/i, (m) => `${m[1]} değerinden büyük olmalı.`],
  [/^Input should be a valid integer/i, () => "Tam sayı olmalı."],
  [/^Input should be a valid number/i, () => "Sayı olmalı."],
  [/^Input should be a valid boolean/i, () => "Açık ya da kapalı olmalı."],
  [/^Input should be a valid string/i, () => "Metin olmalı."],
  [/^Input should be a valid (list|array)/i, () => "Liste olmalı."],
  [/^Input should be a valid UUID/i, () => "Geçerli bir kimlik (UUID) olmalı."],
  [/^Input should be (.+)$/i, (m) => `Şunlardan biri olmalı: ${m[1]}.`],
  [/^String should have at most (\d+) characters?$/i, (m) => `En fazla ${m[1]} karakter olabilir.`],
  [/^String should have at least (\d+) characters?$/i, (m) => `En az ${m[1]} karakter olmalı.`],
  [/^Extra inputs are not permitted$/i, () => "Bu alan tanınmıyor."],
  [/^Field required$/i, () => "Bu alan zorunlu."],
];

export function translateValidationMessage(message: string): string {
  const text = message.trim();
  for (const [pattern, render] of MESSAGE_RULES) {
    const match = text.match(pattern);
    if (match) return render(match);
  }
  return text;
}

export type SettingsErrors = {
  /** "bölüm.alan" → mesaj */
  fields: Record<string, string>;
  /** Bir alana bağlanamayan mesaj. */
  general: string | null;
};

/**
 * `PUT /api/settings` 422 cevabını alan düzeyine ayırır. Backend mesajı
 * "bölüm: alan: mesaj; alan: mesaj" biçimindedir; bu kalıba uymayan mesajlar
 * (bilinmeyen bölüm, indirilmemiş model...) `general` olarak döner. `sent`,
 * gönderilen gövdedir: model hatası gibi alan adı taşımayan mesajları doğru
 * alana bağlamak için kullanılır.
 */
export function parseSettingsError(err: unknown, sent?: SettingsPatch): SettingsErrors {
  const result: SettingsErrors = { fields: {}, general: null };
  const message = err instanceof Error ? err.message : "Beklenmeyen bir hata oluştu";
  if (!(err instanceof ApiError) || err.status !== 422) {
    result.general = message;
    return result;
  }

  // FastAPI'nin kendi doğrulaması: [{ loc: ["body", "rag", "top_k"], msg }]
  if (Array.isArray(err.detail)) {
    const rest: string[] = [];
    for (const item of err.detail) {
      const loc = (item as { loc?: unknown[] })?.loc;
      const msg = String((item as { msg?: unknown })?.msg ?? "");
      const path = Array.isArray(loc) ? loc.filter((p) => p !== "body").map(String) : [];
      if (path.length >= 2) result.fields[`${path[0]}.${path[1]}`] = translateValidationMessage(msg);
      else rest.push(msg);
    }
    if (rest.length) result.general = rest.join("; ");
    return result;
  }

  const section = message.match(/^([a-z_]+): ([\s\S]+)$/);
  if (section) {
    const [, name, body] = section;
    const rest: string[] = [];
    for (const part of body.split("; ")) {
      const field = part.match(/^([A-Za-z_][\w.]*): ([\s\S]+)$/);
      // "bilinmeyen alan: x" gibi alan adı olmayan kalıplar genel mesaja gider.
      if (field && !field[1].includes(" ")) {
        result.fields[`${name}.${field[1].split(".")[0]}`] = translateValidationMessage(field[2]);
      } else {
        rest.push(part);
      }
    }
    if (rest.length) result.general = `${name}: ${rest.join("; ")}`;
    return result;
  }

  // "…modeli Ollama'da indirilmemiş" / "…bir embedding modelidir": rag.model denetimi.
  if (sent?.rag && typeof sent.rag.model === "string" && message.includes(sent.rag.model)) {
    result.fields["rag.model"] = message;
    return result;
  }
  result.general = message;
  return result;
}
