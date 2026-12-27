import { isEmptyDraft, parseDraft, type FieldDraft } from "@/components/settings/schema";
import type { ChatOverrides, SettingsSection } from "@/lib/api";

/**
 * Per-request options: chosen in the panel on the chat screen, stored in the
 * browser and added to every question sent (including regenerate and edit).
 * A field left empty is not written to the request at all; for that field the
 * conversation's persistent options and the runtime settings apply.
 */
export type ChatOptionsState = {
  /** `options` (RagOptions) field drafts. */
  rag: Record<string, FieldDraft>;
  /** `generation` field drafts. */
  generation: Record<string, FieldDraft>;
  /** Collection filter: converted to the `options.document_ids` list when sending. */
  collections: string[];
};

export const CHAT_OPTIONS_KEY = "ragllm-chat-options";

export const EMPTY_CHAT_OPTIONS: ChatOptionsState = { rag: {}, generation: {}, collections: [] };

function isDraftRecord(value: unknown): value is Record<string, FieldDraft> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

/** Normalizes the value read from localStorage into a safe shape (for old or corrupt records). */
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
 * Minimal field list used when the backend does not provide the schema (old
 * version or unreachable); names and limits match docs/api/chat.md.
 */
export const FALLBACK_SECTIONS: SettingsSection[] = [
  {
    name: "rag",
    title: "Search",
    request_field: "options",
    fields: [
      { name: "model", type: "string", nullable: true, default: null, description: "Answer model.", widget: "model" },
      { name: "mode", type: "string", nullable: false, default: "hybrid", description: "Search mode.", enum: ["hybrid", "vector", "keyword"] },
      { name: "top_k", type: "integer", nullable: true, default: null, description: "Number of chunks given to the model.", minimum: 1, maximum: 50 },
      { name: "document_ids", type: "array", nullable: true, default: null, description: "If given, the search runs only in these documents.", widget: "documents" },
    ],
  },
  {
    name: "generation",
    title: "Answer generation",
    request_field: "generation",
    fields: [
      {
        name: "template",
        type: "string",
        nullable: false,
        default: "default",
        description: "System prompt template.",
        enum: ["default", "concise", "detailed", "bullets", "quotes", "custom"],
        enum_labels: {
          default: "Default",
          concise: "Short answer",
          detailed: "Detailed explanation",
          bullets: "Bullet points",
          quotes: "Quotes only",
          custom: "Custom",
        },
      },
      { name: "custom_system_prompt", type: "string", nullable: true, default: null, description: "System prompt used when the template is “Custom”.", max_length: 8000, widget: "textarea" },
      { name: "followups", type: "boolean", nullable: false, default: false, description: "Suggests follow-up questions after the answer (extra LLM call)." },
      { name: "followup_count", type: "integer", nullable: false, default: 3, description: "Number of follow-up questions suggested.", minimum: 1, maximum: 5 },
    ],
  },
];

/** Fields shown at the top of the panel with their descriptions; the rest go under "advanced". */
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

/** Number of active (non-empty) options; for the badge on the button. */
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
  /** Key: "rag.top_k" / "generation.max_tokens". */
  | { ok: false; errors: Record<string, string> };

/**
 * Converts the drafts into the `options` and `generation` objects of the request body.
 * Only fields that exist in the schema and are filled in are written (an unknown field gives 422).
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
