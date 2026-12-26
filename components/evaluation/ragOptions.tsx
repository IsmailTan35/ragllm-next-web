"use client";

import { Field, Input, Select, Textarea } from "@/components/ui";
import { fmtValue } from "./shared";

/**
 * Generates form fields from the `RagOptions` JSON schema in
 * `GET /api/evaluation/options`. Field names are not hard-coded here: a new option
 * added to the search pipeline shows up automatically. If the schema cannot be fetched, a plain JSON box is used.
 */

export type OptionKind = "enum" | "boolean" | "integer" | "number" | "string" | "list" | "json";

export type OptionField = {
  name: string;
  kind: OptionKind;
  /** Options for `enum`. */
  choices: unknown[];
  min?: number;
  max?: number;
  /** The server's resolved default (otherwise the default in the schema). */
  defaultValue: unknown;
  description?: string;
};

type SchemaNode = Record<string, unknown>;

function isNode(value: unknown): value is SchemaNode {
  return value != null && typeof value === "object" && !Array.isArray(value);
}

/** Unwraps `$ref` and `anyOf: [X, null]` wrappers. */
function unwrap(node: SchemaNode, root: SchemaNode, depth = 0): SchemaNode {
  if (depth > 5) return node;
  if (typeof node.$ref === "string") {
    const target = node.$ref
      .replace(/^#\//, "")
      .split("/")
      .reduce<unknown>((current, part) => (isNode(current) ? current[part] : undefined), root);
    return isNode(target) ? unwrap({ ...target, ...omit(node, "$ref") }, root, depth + 1) : node;
  }
  for (const key of ["anyOf", "oneOf", "allOf"]) {
    const variants = node[key];
    if (!Array.isArray(variants)) continue;
    const real = variants.filter((v): v is SchemaNode => isNode(v) && v.type !== "null");
    if (real.length === 1) return unwrap({ ...omit(node, key), ...real[0] }, root, depth + 1);
  }
  return node;
}

function omit(node: SchemaNode, key: string): SchemaNode {
  const copy = { ...node };
  delete copy[key];
  return copy;
}

function kindOf(node: SchemaNode): OptionKind {
  if (Array.isArray(node.enum)) return "enum";
  switch (node.type) {
    case "boolean":
      return "boolean";
    case "integer":
      return "integer";
    case "number":
      return "number";
    case "string":
      return "string";
    case "array":
      return "list";
    default:
      return "json";
  }
}

const asNumber = (value: unknown) => (typeof value === "number" ? value : undefined);

/** Converts the schema into a field list; returns an empty list if the schema is not in the expected shape. */
export function parseRagSchema(
  schema: Record<string, unknown> | null | undefined,
  defaults: Record<string, unknown> | null | undefined,
): OptionField[] {
  if (!isNode(schema) || !isNode(schema.properties)) return [];
  return Object.entries(schema.properties).flatMap(([name, raw]) => {
    if (!isNode(raw)) return [];
    const node = unwrap(raw, schema);
    return [
      {
        name,
        kind: kindOf(node),
        choices: Array.isArray(node.enum) ? node.enum : [],
        min: asNumber(node.minimum) ?? asNumber(node.exclusiveMinimum),
        max: asNumber(node.maximum) ?? asNumber(node.exclusiveMaximum),
        defaultValue: defaults && name in defaults ? defaults[name] : raw.default,
        description: typeof node.description === "string" ? node.description : undefined,
      },
    ];
  });
}

/** Converts a single text into a value based on the field type. Returns `error` on failure. */
export function parseOptionValue(
  field: OptionField | undefined,
  raw: string,
): { value: unknown } | { error: string } {
  const text = raw.trim();
  if (text === "null") return { value: null };
  if (!field) {
    // No schema: parse as JSON if possible, otherwise text.
    try {
      return { value: JSON.parse(text) };
    } catch {
      return { value: text };
    }
  }
  switch (field.kind) {
    case "enum": {
      const match = field.choices.find((choice) => String(choice) === text);
      return match !== undefined
        ? { value: match }
        : { error: `geçerli değerler: ${field.choices.map(String).join(", ")}` };
    }
    case "boolean":
      if (["true", "evet", "1"].includes(text.toLocaleLowerCase("tr"))) return { value: true };
      if (["false", "hayır", "0"].includes(text.toLocaleLowerCase("tr"))) return { value: false };
      return { error: "true ya da false olmalı" };
    case "integer":
    case "number": {
      const value = Number(text.replace(",", "."));
      if (!Number.isFinite(value)) return { error: "sayı olmalı" };
      if (field.kind === "integer" && !Number.isInteger(value)) return { error: "tam sayı olmalı" };
      if (field.min != null && value < field.min) return { error: `en az ${field.min}` };
      if (field.max != null && value > field.max) return { error: `en fazla ${field.max}` };
      return { value };
    }
    case "list":
      return { value: text.split(/[\s,;]+/).filter(Boolean) };
    case "json":
      try {
        return { value: JSON.parse(text) };
      } catch {
        return { error: "geçerli JSON olmalı" };
      }
    default:
      return { value: text };
  }
}

/** Raw values in the form: field name → text; `json` is the plain JSON used when there is no schema. */
export type OptionsDraft = { values: Record<string, string>; json: string };

export const EMPTY_DRAFT: OptionsDraft = { values: {}, json: "" };

/** Converts the draft into the `options` dictionary. Fields left empty are not sent (server default). */
export function resolveDraft(
  fields: OptionField[],
  draft: OptionsDraft,
): { options: Record<string, unknown>; errors: Record<string, string> } {
  const options: Record<string, unknown> = {};
  const errors: Record<string, string> = {};
  if (!fields.length) {
    const text = draft.json.trim();
    if (text) {
      try {
        const parsed: unknown = JSON.parse(text);
        if (isNode(parsed)) Object.assign(options, parsed);
        else errors.json = "Bir JSON nesnesi olmalı, ör. {\"mode\": \"vector\"}";
      } catch {
        errors.json = "Geçerli JSON değil";
      }
    }
    return { options, errors };
  }
  for (const field of fields) {
    const raw = draft.values[field.name];
    if (raw == null || raw.trim() === "") continue;
    const parsed = parseOptionValue(field, raw);
    if ("error" in parsed) errors[field.name] = parsed.error;
    else options[field.name] = parsed.value;
  }
  return { options, errors };
}

function hint(field: OptionField, defaultLabel: string): string {
  const parts: string[] = [];
  if (field.defaultValue !== undefined) parts.push(`${defaultLabel}: ${fmtValue(field.defaultValue)}`);
  if (field.min != null || field.max != null) {
    parts.push(`aralık: ${field.min ?? "…"}–${field.max ?? "…"}`);
  }
  if (field.kind === "list") parts.push("virgülle ayırın");
  return parts.join(" · ");
}

/** Option fields generated from the schema. A field left empty falls back to the server default. */
export function RagOptionsFields({
  fields,
  draft,
  onChange,
  errors = {},
  exclude = [],
  defaultLabel = "varsayılan",
}: {
  fields: OptionField[];
  draft: OptionsDraft;
  onChange: (draft: OptionsDraft) => void;
  errors?: Record<string, string>;
  /** Fields not to show in the form. */
  exclude?: string[];
  /** Name of the base value in the field hint (e.g. "izdeki" in trace replay). */
  defaultLabel?: string;
}) {
  if (!fields.length) {
    return (
      <Field
        label="Seçenekler (JSON)"
        hint="Seçenek şeması alınamadı; RagOptions alanlarını JSON nesnesi olarak yazın. Boş bırakılırsa varsayılanlar kullanılır."
        error={errors.json}
      >
        <Textarea
          rows={3}
          value={draft.json}
          onChange={(e) => onChange({ ...draft, json: e.target.value })}
          placeholder='{"mode": "hybrid", "top_k": 6}'
          className="font-mono text-xs"
          spellCheck={false}
          aria-invalid={errors.json ? true : undefined}
        />
      </Field>
    );
  }

  const set = (name: string, value: string) =>
    onChange({ ...draft, values: { ...draft.values, [name]: value } });

  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {fields
        .filter((field) => !exclude.includes(field.name))
        .map((field) => {
          const value = draft.values[field.name] ?? "";
          const invalid = errors[field.name] ? true : undefined;
          const label = <code className="font-mono text-[0.8125rem]">{field.name}</code>;
          const title = field.description;
          if (field.kind === "enum" || field.kind === "boolean") {
            const choices = field.kind === "boolean" ? [true, false] : field.choices;
            return (
              <Field key={field.name} label={label} hint={hint(field, defaultLabel)} error={errors[field.name]}>
                <Select
                  value={value}
                  title={title}
                  aria-invalid={invalid}
                  onChange={(e) => set(field.name, e.target.value)}
                >
                  <option value="">({defaultLabel})</option>
                  {choices.map((choice) => (
                    <option key={String(choice)} value={String(choice)}>
                      {field.kind === "boolean" ? (choice ? "true (açık)" : "false (kapalı)") : String(choice)}
                    </option>
                  ))}
                </Select>
              </Field>
            );
          }
          const numeric = field.kind === "integer" || field.kind === "number";
          return (
            <Field key={field.name} label={label} hint={hint(field, defaultLabel)} error={errors[field.name]}>
              <Input
                type={numeric ? "number" : "text"}
                inputMode={numeric ? "decimal" : undefined}
                min={field.min}
                max={field.max}
                step={field.kind === "integer" ? 1 : numeric ? "any" : undefined}
                value={value}
                title={title}
                aria-invalid={invalid}
                placeholder={field.defaultValue == null ? "" : fmtValue(field.defaultValue)}
                onChange={(e) => set(field.name, e.target.value)}
              />
            </Field>
          );
        })}
    </div>
  );
}
