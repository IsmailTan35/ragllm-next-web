"use client";

import { useState, type ReactNode } from "react";
import { Input, Select, Textarea } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { SettingsField } from "@/lib/api";
import {
  boundsHint,
  enumLabel,
  fieldLabel,
  formatValue,
  isLongText,
  isNumeric,
  isTriState,
  type FieldDraft,
} from "./schema";

export type DocumentOption = { id: string; filename: string };

/** Belge seçici: süzülebilir onay kutusu listesi. Boş seçim "tüm belgeler" demektir. */
function DocumentPicker({
  id,
  selected,
  onChange,
  documents,
  disabled,
  describedBy,
}: {
  id: string;
  selected: string[];
  onChange: (ids: string[]) => void;
  documents: DocumentOption[];
  disabled?: boolean;
  describedBy?: string;
}) {
  const [filter, setFilter] = useState("");
  const needle = filter.trim().toLocaleLowerCase("tr");
  const known = new Set(documents.map((d) => d.id));
  // Listede olmayan (silinmiş ya da henüz yüklenmemiş) seçimler de görünür kalsın ki kaldırılabilsin.
  const missing = selected.filter((value) => !known.has(value));
  const visible = needle
    ? documents.filter((d) => d.filename.toLocaleLowerCase("tr").includes(needle))
    : documents;
  const chosen = new Set(selected);
  const toggle = (value: string) =>
    onChange(chosen.has(value) ? selected.filter((v) => v !== value) : [...selected, value]);

  return (
    <fieldset
      id={id}
      aria-describedby={describedBy}
      disabled={disabled}
      className="rounded-md border border-line"
    >
      <legend className="sr-only">Belgeler</legend>
      <div className="flex items-center gap-2 border-b border-line p-2">
        <Input
          type="search"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Belge adında ara…"
          aria-label="Belge adında ara"
          className="h-8"
        />
        <span className="shrink-0 text-xs text-muted">
          {selected.length === 0 ? "Tümü" : `${selected.length} seçili`}
        </span>
        {selected.length > 0 && (
          <button
            type="button"
            onClick={() => onChange([])}
            className="shrink-0 rounded-sm text-xs text-accent hover:underline"
          >
            Temizle
          </button>
        )}
      </div>
      <ul className="max-h-44 overflow-y-auto p-1 text-sm">
        {missing.map((value) => (
          <li key={value}>
            <label className="flex items-center gap-2 rounded-sm px-1.5 py-1 hover:bg-raised">
              <input type="checkbox" checked onChange={() => toggle(value)} />
              <span className="min-w-0 truncate font-mono text-xs text-muted" title={value}>
                {value} (listede yok)
              </span>
            </label>
          </li>
        ))}
        {visible.map((doc) => (
          <li key={doc.id}>
            <label className="flex items-center gap-2 rounded-sm px-1.5 py-1 hover:bg-raised">
              <input
                type="checkbox"
                checked={chosen.has(doc.id)}
                onChange={() => toggle(doc.id)}
              />
              <span className="min-w-0 truncate" title={doc.filename}>
                {doc.filename}
              </span>
            </label>
          </li>
        ))}
        {visible.length === 0 && missing.length === 0 && (
          <li className="px-1.5 py-1 text-muted">
            {documents.length === 0 ? "Hazır belge yok." : "Eşleşen belge yok."}
          </li>
        )}
      </ul>
    </fieldset>
  );
}

/**
 * Ayar şemasındaki tek bir alanı çizer: etiket, uygun denetim (widget, enum,
 * sınırlar), açıklama ve alan düzeyinde hata.
 *
 * `inherit`: istek seçenekleri panelindeki kip. Her alanın bir "seçilmedi"
 * durumu vardır ve o durumda alan isteğe hiç eklenmez; yer tutucu geçerli
 * varsayılanı gösterir.
 */
export function SchemaField({
  field,
  draft,
  onChange,
  id,
  error,
  inherit = false,
  defaultValue,
  models,
  documents,
  disabled,
  trailing,
  hideDescription = false,
}: {
  field: SettingsField;
  draft: FieldDraft;
  onChange: (draft: FieldDraft) => void;
  id: string;
  error?: string | null;
  inherit?: boolean;
  /** Alan boş bırakıldığında geçerli olacak değer (ipucu için). */
  defaultValue?: unknown;
  /** `widget: "model"` için seçilebilir sohbet modelleri. */
  models?: string[];
  /** `widget: "documents"` için belgeler. */
  documents?: DocumentOption[];
  disabled?: boolean;
  /** Etiketin sağına konan öğeler (rozet, "varsayılana dön" düğmesi...). */
  trailing?: ReactNode;
  hideDescription?: boolean;
}) {
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = error ? errorId : hintId;
  const fallback = formatValue(field, defaultValue ?? field.default);
  const emptyLabel = inherit ? `Varsayılan (${fallback})` : `Varsayılan: ${fallback}`;
  const text = typeof draft === "string" ? draft : "";
  const common = {
    id,
    disabled,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": describedBy,
  } as const;

  let control: ReactNode;
  let inline = false;

  if (field.type === "boolean" && !isTriState(field, inherit)) {
    inline = true;
    control = (
      <input
        {...common}
        type="checkbox"
        role="switch"
        checked={draft === true}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 size-4 shrink-0 accent-accent"
      />
    );
  } else if (field.type === "boolean") {
    control = (
      <Select
        {...common}
        value={draft === true ? "true" : draft === false ? "false" : ""}
        onChange={(e) => onChange(e.target.value === "" ? null : e.target.value === "true")}
      >
        <option value="">{emptyLabel}</option>
        <option value="true">Açık</option>
        <option value="false">Kapalı</option>
      </Select>
    );
  } else if (field.widget === "documents") {
    control = (
      <DocumentPicker
        id={id}
        describedBy={describedBy}
        disabled={disabled}
        selected={Array.isArray(draft) ? draft : []}
        onChange={onChange}
        documents={documents ?? []}
      />
    );
  } else if (field.widget === "model" && models && models.length > 0) {
    const options = text && !models.includes(text) ? [text, ...models] : models;
    control = (
      <Select {...common} value={text} onChange={(e) => onChange(e.target.value)}>
        <option value="">{emptyLabel}</option>
        {options.map((name) => (
          <option key={name} value={name}>
            {models.includes(name) ? name : `${name} (indirilmemiş)`}
          </option>
        ))}
      </Select>
    );
  } else if (field.enum && field.enum.length > 0) {
    control = (
      <Select {...common} value={text} onChange={(e) => onChange(e.target.value)}>
        {(inherit || field.nullable) && <option value="">{emptyLabel}</option>}
        {field.enum.map((value) => (
          <option key={String(value)} value={String(value)}>
            {enumLabel(field, value)}
          </option>
        ))}
      </Select>
    );
  } else if (isLongText(field)) {
    control = (
      <Textarea
        {...common}
        rows={field.name === "custom_system_prompt" ? 8 : 3}
        value={text}
        maxLength={field.max_length}
        placeholder={fallback === "yok" ? undefined : fallback}
        onChange={(e) => onChange(e.target.value)}
        className="font-mono text-xs leading-relaxed"
      />
    );
  } else if (isNumeric(field)) {
    control = (
      <Input
        {...common}
        type="number"
        inputMode={field.type === "integer" ? "numeric" : "decimal"}
        step={field.type === "integer" ? 1 : "any"}
        min={field.minimum}
        max={field.maximum}
        value={text}
        placeholder={fallback === "yok" ? "boş" : fallback}
        onChange={(e) => onChange(e.target.value)}
      />
    );
  } else {
    control = (
      <Input
        {...common}
        type="text"
        value={text}
        maxLength={field.type === "string" ? field.max_length : undefined}
        placeholder={
          field.type === "array" ? "virgülle ayırın" : fallback === "yok" ? undefined : fallback
        }
        onChange={(e) => onChange(e.target.value)}
      />
    );
  }

  const bounds = boundsHint(field);
  const hint = (
    <p id={hintId} className="text-xs text-muted">
      {!hideDescription && field.description}
      {!hideDescription && field.description && bounds ? " " : ""}
      {bounds && <span className="whitespace-nowrap">({bounds})</span>}
      {isLongText(field) && field.max_length != null && (
        <span className="ml-1 whitespace-nowrap tabular-nums">
          {text.length}/{field.max_length}
        </span>
      )}
    </p>
  );

  const label = (
    <label htmlFor={id} className="text-sm font-medium">
      {fieldLabel(field)}
      <code className="ml-1.5 font-mono text-xs font-normal text-muted">{field.name}</code>
    </label>
  );

  return (
    <div className={cn("flex flex-col gap-1", inline && "gap-0.5")}>
      {inline ? (
        <div className="flex items-start gap-2">
          {control}
          <div className="min-w-0 flex-1">{label}</div>
          {trailing && <div className="flex shrink-0 items-center gap-1.5">{trailing}</div>}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
            {label}
            {trailing && <div className="flex shrink-0 items-center gap-1.5">{trailing}</div>}
          </div>
          {control}
        </>
      )}
      {hint}
      {error && (
        <p id={errorId} role="alert" className="text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
