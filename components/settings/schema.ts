import type { SettingsField } from "@/lib/api";

/**
 * Shared logic of the schema-generated form fields: draft value ↔ API value
 * conversion, client-side validation and English labels. The settings page and
 * the request options panel in the chat use the same code.
 */

/**
 * A field's state in the form. Text and number fields are kept as strings
 * while being typed; `null` means "inherit" only in tri-state
 * (inherit / on / off) fields.
 */
export type FieldDraft = string | boolean | string[] | null;

const LABELS: Record<string, string> = {
  mode: "Search mode",
  top_k: "Chunk count (top_k)",
  candidates: "Candidate count",
  temperature: "Temperature",
  model: "Answer model",
  document_ids: "Document filter",
  vector_weight: "Vector weight",
  keyword_weight: "Keyword weight",
  rrf_k: "RRF k constant",
  keyword_ranker: "Keyword ranker",
  rerank: "Reranking (reranker)",
  rerank_candidates: "Reranker candidate count",
  query_expansion: "Query expansion",
  expansion_queries: "Extra query count",
  vector_store: "Vector store",
  native_hybrid: "Store's native hybrid search",
  ef_search: "HNSW search width",
  template: "Template",
  custom_system_prompt: "Custom system prompt",
  num_ctx: "Context window (tokens)",
  max_tokens: "Max answer tokens",
  top_p: "Nucleus sampling (top_p)",
  seed: "Seed",
  history_messages: "History message count",
  summarize_history: "Summarize old messages",
  language_reminder: "Language reminder",
  fidelity_reminder: "Number and code reminder",
  no_answer_mode: "“Not found” behavior",
  min_vector_score: "Minimum vector similarity",
  no_answer_text: "“Not found” text",
  verify_citations: "Source verification",
  numeric_check: "Numeric check",
  followups: "Follow-up questions",
  followup_count: "Follow-up question count",
  max_concurrent_generations: "Concurrent generation limit",
  generation_timeout_s: "Generation timeout (seconds)",
  auto_title: "Automatic title",
};

const ENUM_LABELS: Record<string, Record<string, string>> = {
  mode: { hybrid: "Hybrid", vector: "Vector", keyword: "Keyword" },
  no_answer_mode: { llm: "Let the model answer", skip: "Skip the model, return the preset text" },
  query_expansion: { none: "Off", multi_query: "Multi-query", hyde: "HyDE" },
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

/** Is the value shown as an on/off/inherit choice (instead of a checkbox)? */
export function isTriState(field: SettingsField, inherit: boolean): boolean {
  return field.type === "boolean" && (inherit || field.nullable);
}

export function isLongText(field: SettingsField): boolean {
  return field.widget === "textarea" || (field.type === "string" && (field.max_length ?? 0) > 300);
}

/** Converts an API value into the form draft. */
export function toDraft(field: SettingsField, value: unknown): FieldDraft {
  if (field.type === "boolean") return typeof value === "boolean" ? value : null;
  if (field.type === "array") {
    const list = Array.isArray(value) ? value.map(String) : [];
    return field.widget === "documents" ? list : list.join(", ");
  }
  if (value == null) return "";
  return String(value);
}

/** The "not selected" draft of each field in inherit mode. */
export function emptyDraft(field: SettingsField): FieldDraft {
  if (field.type === "boolean") return null;
  if (field.type === "array" && field.widget === "documents") return [];
  return "";
}

export function isEmptyDraft(draft: FieldDraft | undefined): boolean {
  return draft == null || draft === "" || (Array.isArray(draft) && draft.length === 0);
}

const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 6 });

/** Short summary of the limits, e.g. "1–50". */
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
    if (low) return field.minimum != null ? `at least ${low}` : low;
    if (high) return field.maximum != null ? `at most ${high}` : high;
    return null;
  }
  if (field.max_length != null) return `at most ${number.format(field.max_length)} characters`;
  return null;
}

/** Readable form of the default value (for the placeholder and the hint). */
export function formatValue(field: SettingsField, value: unknown): string {
  if (value == null || value === "") return "none";
  if (typeof value === "boolean") return value ? "On" : "Off";
  if (Array.isArray(value)) return value.length ? `${value.length} items` : "none";
  if (field.enum && (typeof value === "string" || typeof value === "number")) {
    return enumLabel(field, value);
  }
  if (typeof value === "number") return number.format(value);
  const text = String(value);
  return text.length > 60 ? `${text.slice(0, 57)}…` : text;
}

export type ParsedDraft =
  | { ok: true; /** `undefined`: the field was left empty (inherit / reset to default). */ value: unknown }
  | { ok: false; error: string };

/** Converts the draft into an API value and validates it against the limits in the schema. */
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
  // In long texts (prompt) leading and trailing whitespace can be meaningful; only a whitespace-only check is done.
  const text = isLongText(field) ? raw : raw.trim();
  if (!text.trim()) return { ok: true, value: undefined };

  if (isNumeric(field)) {
    const value = Number(text.replace(",", "."));
    if (!Number.isFinite(value)) return { ok: false, error: "Must be a number." };
    if (field.type === "integer" && !Number.isInteger(value)) {
      return { ok: false, error: "Must be an integer." };
    }
    if (field.minimum != null && value < field.minimum) {
      return { ok: false, error: `Must be at least ${number.format(field.minimum)}.` };
    }
    if (field.maximum != null && value > field.maximum) {
      return { ok: false, error: `Must be at most ${number.format(field.maximum)}.` };
    }
    if (field.exclusive_minimum != null && value <= field.exclusive_minimum) {
      return {
        ok: false,
        error: `Must be greater than ${number.format(field.exclusive_minimum)}.`,
      };
    }
    if (field.exclusive_maximum != null && value >= field.exclusive_maximum) {
      return {
        ok: false,
        error: `Must be less than ${number.format(field.exclusive_maximum)}.`,
      };
    }
    return { ok: true, value };
  }

  if (field.min_length != null && text.length < field.min_length) {
    return { ok: false, error: `Must be at least ${field.min_length} characters.` };
  }
  if (field.max_length != null && text.length > field.max_length) {
    return { ok: false, error: `Must be at most ${number.format(field.max_length)} characters.` };
  }
  if (field.enum && !field.enum.map(String).includes(text)) {
    return { ok: false, error: "Must be one of the listed values." };
  }
  return { ok: true, value: text };
}

/** Are two API values the same (order does not matter in arrays)? */
export function sameValue(a: unknown, b: unknown): boolean {
  const norm = (v: unknown) => {
    if (v == null || v === "") return null;
    if (Array.isArray(v)) return v.length ? [...v].map(String).sort() : null;
    return v;
  };
  return JSON.stringify(norm(a)) === JSON.stringify(norm(b));
}
