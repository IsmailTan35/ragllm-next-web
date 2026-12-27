"use client";

import { Alert, Button, Dialog } from "@/components/ui";
import { SchemaField, type DocumentOption } from "@/components/settings/SchemaField";
import { emptyDraft, isEmptyDraft, type FieldDraft } from "@/components/settings/schema";
import {
  sectionValues,
  type ChatCollection,
  type SettingsField,
  type SettingsSection,
  type SettingsState,
} from "@/lib/api";
import { PRIMARY_FIELDS, type ChatOptionsState } from "./options";

function CollectionPicker({
  collections,
  selected,
  onChange,
}: {
  collections: ChatCollection[];
  selected: string[];
  onChange: (ids: string[]) => void;
}) {
  const chosen = new Set(selected);
  const known = new Set(collections.map((c) => c.id));
  const stale = selected.filter((id) => !known.has(id));
  const toggle = (id: string) =>
    onChange(chosen.has(id) ? selected.filter((v) => v !== id) : [...selected, id]);

  return (
    <fieldset className="flex flex-col gap-1">
      <legend className="mb-1 text-sm font-medium">Collection filter</legend>
      <ul className="max-h-40 overflow-y-auto rounded-md border border-line p-1 text-sm">
        {collections.map((collection) => (
          <li key={collection.id}>
            <label className="flex items-center gap-2 rounded-sm px-1.5 py-1 hover:bg-raised">
              <input
                type="checkbox"
                checked={chosen.has(collection.id)}
                onChange={() => toggle(collection.id)}
              />
              <span className="min-w-0 flex-1 truncate" title={collection.name}>
                {collection.name}
              </span>
              {collection.document_count != null && (
                <span className="shrink-0 text-xs text-muted">{collection.document_count} {collection.document_count === 1 ? "document" : "documents"}</span>
              )}
            </label>
          </li>
        ))}
        {stale.map((id) => (
          <li key={id}>
            <label className="flex items-center gap-2 rounded-sm px-1.5 py-1 hover:bg-raised">
              <input type="checkbox" checked onChange={() => toggle(id)} />
              <span className="min-w-0 truncate font-mono text-xs text-muted">{id} (deleted)</span>
            </label>
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted">
        Ready documents in the selected collections are added to the document filter. If none is
        selected, results are not filtered by collection.
      </p>
    </fieldset>
  );
}

/**
 * Per-request options panel (slides in from the right). Fields come from the
 * settings schema; every field has a "default" state (not written to the request).
 */
export default function ChatOptionsPanel({
  open,
  onClose,
  value,
  onChange,
  sections,
  usingFallback,
  settings,
  models,
  documents,
  collections,
  errors,
  activeCount,
}: {
  open: boolean;
  onClose: () => void;
  value: ChatOptionsState;
  onChange: (next: ChatOptionsState) => void;
  sections: SettingsSection[];
  /** The schema could not be fetched from the backend; only the basic fields are shown. */
  usingFallback: boolean;
  /** Current runtime settings (to show the default); otherwise the default from the schema. */
  settings: SettingsState | null;
  models: string[];
  documents: DocumentOption[];
  /** null: the collections endpoint is missing or unreachable; the field is hidden. */
  collections: ChatCollection[] | null;
  errors: Record<string, string>;
  activeCount: number;
}) {
  const rag = sections.find((s) => s.request_field === "options");
  const generation = sections.find((s) => s.request_field === "generation");

  const setDraft = (section: SettingsSection, name: string, draft: FieldDraft) => {
    const key = section.request_field === "options" ? "rag" : "generation";
    const next = { ...value[key] };
    if (isEmptyDraft(draft)) delete next[name];
    else next[name] = draft;
    onChange({ ...value, [key]: next });
  };

  const renderField = (section: SettingsSection, field: SettingsField, compact = false) => {
    const drafts = section.request_field === "options" ? value.rag : value.generation;
    const current = settings ? sectionValues(settings, section.name)[field.name] : undefined;
    return (
      <SchemaField
        key={`${section.name}.${field.name}`}
        id={`chat-option-${section.name}-${field.name}`}
        field={field}
        inherit
        hideDescription={compact}
        draft={drafts[field.name] ?? emptyDraft(field)}
        onChange={(draft) => setDraft(section, field.name, draft)}
        error={errors[`${section.name}.${field.name}`]}
        defaultValue={current ?? field.default}
        models={models}
        documents={documents}
      />
    );
  };

  const split = (section: SettingsSection | undefined) => {
    if (!section) return { primary: [], rest: [] };
    const names = PRIMARY_FIELDS[section.name] ?? [];
    const primary = names
      .map((name) => section.fields.find((f) => f.name === name))
      .filter((f): f is SettingsField => f !== undefined);
    return { primary, rest: section.fields.filter((f) => !names.includes(f.name)) };
  };

  const ragFields = split(rag);
  const generationFields = split(generation);
  const template = value.generation.template;
  const followups = value.generation.followups;
  // Fields that are only meaningful while the related choice is selected.
  const visibleGeneration = generationFields.primary.filter((field) => {
    if (field.name === "custom_system_prompt") {
      return template === "custom" || !isEmptyDraft(value.generation.custom_system_prompt);
    }
    if (field.name === "followup_count") {
      return followups === true || !isEmptyDraft(value.generation.followup_count);
    }
    return true;
  });

  const errorCount = Object.keys(errors).length;
  const restHasError = (section: SettingsSection | undefined, fields: SettingsField[]) =>
    !!section && fields.some((f) => errors[`${section.name}.${f.name}`]);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Question options"
      description="The choices here are added to every question you send and are stored in this browser. Fields left empty use the value from the conversation and the settings."
      placement="right"
      footer={
        <>
          <Button
            variant="ghost"
            icon="undo"
            disabled={activeCount === 0}
            onClick={() => onChange({ rag: {}, generation: {}, collections: [] })}
          >
            Clear all
          </Button>
          <Button variant="primary" onClick={onClose}>
            OK
          </Button>
        </>
      }
    >
      <div className="space-y-5 p-4">
        {errorCount > 0 && (
          <Alert tone="danger">
            {errorCount} {errorCount === 1 ? "field has" : "fields have"} an invalid value; questions are not sent until this is fixed.
          </Alert>
        )}
        {usingFallback && (
          <Alert tone="info">
            The settings schema could not be loaded from the backend; only the basic options are shown.
          </Alert>
        )}

        <section aria-label="Search" className="space-y-4">
          <h3 className="text-xs font-medium tracking-wide text-muted uppercase">Search</h3>
          {rag && ragFields.primary.map((field) => renderField(rag, field))}
          {collections && collections.length > 0 && (
            <CollectionPicker
              collections={collections}
              selected={value.collections}
              onChange={(ids) => onChange({ ...value, collections: ids })}
            />
          )}
        </section>

        <section aria-label="Answer generation" className="space-y-4">
          <h3 className="text-xs font-medium tracking-wide text-muted uppercase">Answer generation</h3>
          {generation && visibleGeneration.map((field) => renderField(generation, field))}
        </section>

        {rag && ragFields.rest.length > 0 && (
          <details className="rounded-md border border-line" open={restHasError(rag, ragFields.rest) || undefined}>
            <summary className="rounded-md px-3 py-2 text-sm font-medium select-none hover:bg-raised">
              Advanced search options ({ragFields.rest.length})
            </summary>
            <div className="space-y-4 border-t border-line p-3">
              {ragFields.rest.map((field) => renderField(rag, field))}
            </div>
          </details>
        )}

        {generation && generationFields.rest.length > 0 && (
          <details
            className="rounded-md border border-line"
            open={restHasError(generation, generationFields.rest) || undefined}
          >
            <summary className="rounded-md px-3 py-2 text-sm font-medium select-none hover:bg-raised">
              Advanced generation options ({generationFields.rest.length})
            </summary>
            <div className="space-y-4 border-t border-line p-3">
              {generationFields.rest.map((field) => renderField(generation, field))}
            </div>
          </details>
        )}
      </div>
    </Dialog>
  );
}
