"use client";

import { Field, Input, Select } from "@/components/ui";
import type {
  ChunkingRequest,
  ChunkingSettings,
  ChunkStrategy,
  IngestOptions,
} from "@/lib/api";
import { STRATEGY_HINTS, strategyLabel } from "./labels";

/** Form state: kept as text so that numbers can be empty while being typed. */
export type ChunkingForm = {
  strategy: ChunkStrategy;
  size: string;
  overlap: string;
  contextual: boolean;
  /** Empty: the threshold is chosen from the document's own distribution. */
  semanticThreshold: string;
};

export function chunkingFormFrom(settings: ChunkingSettings): ChunkingForm {
  return {
    strategy: settings.strategy,
    size: String(settings.size),
    overlap: String(settings.overlap),
    contextual: settings.contextual,
    semanticThreshold: settings.semantic_threshold == null ? "" : String(settings.semantic_threshold),
  };
}

export type ChunkingErrors = { size?: string; overlap?: string; semanticThreshold?: string };

export function chunkingErrors(form: ChunkingForm, limits: IngestOptions["limits"]): ChunkingErrors {
  const errors: ChunkingErrors = {};
  const size = Number(form.size);
  const overlap = Number(form.overlap);
  if (!form.size.trim() || !Number.isInteger(size)) {
    errors.size = "Enter a whole number.";
  } else if (size < limits.chunk_size_min || size > limits.chunk_size_max) {
    errors.size = `Must be between ${limits.chunk_size_min} and ${limits.chunk_size_max}.`;
  }
  if (!form.overlap.trim() || !Number.isInteger(overlap) || overlap < 0) {
    errors.overlap = "Enter a whole number of 0 or more.";
  } else if (!errors.size && overlap > Math.floor(size / 2)) {
    errors.overlap = `Can be at most half the size (${Math.floor(size / 2)}).`;
  }
  if (form.strategy === "semantic" && form.semanticThreshold.trim()) {
    const threshold = Number(form.semanticThreshold.replace(",", "."));
    if (!(threshold > 0 && threshold < 1)) {
      errors.semanticThreshold = "Enter a number between 0 and 1 (exclusive).";
    }
  }
  return errors;
}

export function hasChunkingErrors(errors: ChunkingErrors): boolean {
  return Object.keys(errors).length > 0;
}

/** Converts to request fields when the form is valid. */
export function chunkingRequestFrom(form: ChunkingForm): ChunkingRequest {
  const request: ChunkingRequest = {
    strategy: form.strategy,
    chunk_size: Number(form.size),
    chunk_overlap: Number(form.overlap),
    contextual: form.contextual,
  };
  if (form.strategy === "semantic" && form.semanticThreshold.trim()) {
    request.semantic_threshold = Number(form.semanticThreshold.replace(",", "."));
  }
  return request;
}

export function sameChunking(a: ChunkingForm, b: ChunkingForm): boolean {
  return (
    a.strategy === b.strategy &&
    Number(a.size) === Number(b.size) &&
    Number(a.overlap) === Number(b.overlap) &&
    a.contextual === b.contextual &&
    (a.strategy !== "semantic" || a.semanticThreshold.trim() === b.semanticThreshold.trim())
  );
}

/** Chunking settings: strategy, size, overlap, contextual chunk, semantic threshold. */
export function ChunkingFields({
  value,
  onChange,
  options,
  disabled,
}: {
  value: ChunkingForm;
  onChange: (next: ChunkingForm) => void;
  options: IngestOptions;
  disabled?: boolean;
}) {
  const errors = chunkingErrors(value, options.limits);
  const semantic = value.strategy === "semantic";
  // Show the document's stored strategy even if it is not in the list (old record).
  const strategies = options.strategies.includes(value.strategy)
    ? options.strategies
    : [...options.strategies, value.strategy];

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Chunking strategy" hint={STRATEGY_HINTS[value.strategy]} className="sm:col-span-2">
        <Select
          value={value.strategy}
          disabled={disabled}
          onChange={(e) => onChange({ ...value, strategy: e.target.value as ChunkStrategy })}
        >
          {strategies.map((strategy) => (
            <option key={strategy} value={strategy}>
              {strategyLabel(strategy)}
            </option>
          ))}
        </Select>
      </Field>
      <Field
        label="Chunk size (characters)"
        hint={`${options.limits.chunk_size_min}–${options.limits.chunk_size_max}`}
        error={errors.size}
      >
        <Input
          type="number"
          inputMode="numeric"
          min={options.limits.chunk_size_min}
          max={options.limits.chunk_size_max}
          step={50}
          value={value.size}
          disabled={disabled}
          aria-invalid={errors.size ? true : undefined}
          onChange={(e) => {
            const size = e.target.value;
            const half = Math.floor(Number(size) / 2);
            // When the size shrinks, the overlap is halved so that it stays valid.
            const overlap =
              Number.isFinite(half) && half >= 0 && Number(value.overlap) > half && Number(size) >= options.limits.chunk_size_min
                ? String(half)
                : value.overlap;
            onChange({ ...value, size, overlap });
          }}
        />
      </Field>
      <Field
        label="Overlap (characters)"
        hint={semantic ? "Not used with the semantic strategy." : "Characters shared by neighboring chunks; at most half the size."}
        error={errors.overlap}
      >
        <Input
          type="number"
          inputMode="numeric"
          min={0}
          step={10}
          value={value.overlap}
          disabled={disabled}
          aria-invalid={errors.overlap ? true : undefined}
          onChange={(e) => onChange({ ...value, overlap: e.target.value })}
        />
      </Field>
      {semantic && (
        <Field
          label="Semantic threshold"
          hint="Cosine similarity between 0 and 1. If left empty, the lowest 30% of the document's own distribution is used."
          error={errors.semanticThreshold}
          className="sm:col-span-2"
        >
          <Input
            type="text"
            inputMode="decimal"
            placeholder="automatic"
            value={value.semanticThreshold}
            disabled={disabled}
            aria-invalid={errors.semanticThreshold ? true : undefined}
            onChange={(e) => onChange({ ...value, semanticThreshold: e.target.value })}
            className="w-40"
          />
        </Field>
      )}
      <label className="flex items-start gap-2 text-sm sm:col-span-2">
        <input
          type="checkbox"
          className="mt-0.5"
          checked={value.contextual}
          disabled={disabled}
          onChange={(e) => onChange({ ...value, contextual: e.target.checked })}
        />
        <span>
          <span className="font-medium">Contextual chunk</span>
          <span className="block text-xs text-muted">
            When the embedding is computed, the document name and heading path are added before the chunk.
            The stored text and keyword search do not change.
          </span>
        </span>
      </label>
    </div>
  );
}
