"use client";

import { Field, Input, Select } from "@/components/ui";
import type { EvalDataset, EvalLabeled, EvalRunConfig } from "@/lib/api";
import { Checkbox, labelOf } from "./shared";

/** Shared fields of the run and experiment forms (`RunSettings` in the backend). */
export type RunSettingsDraft = {
  datasetId: string;
  withAnswers: boolean;
  judge: boolean;
  judgeModel: string;
  limit: string;
  questionTypes: string[];
  scopeToDataset: boolean;
};

export const DEFAULT_RUN_SETTINGS: RunSettingsDraft = {
  datasetId: "",
  withAnswers: false,
  judge: true,
  judgeModel: "",
  limit: "",
  questionTypes: [],
  scopeToDataset: false,
};

/** Converts the draft into request fields; returns `error` on failure. */
export function resolveRunSettings(
  draft: RunSettingsDraft,
): { config: EvalRunConfig & { dataset_id: string } } | { error: string } {
  if (!draft.datasetId) return { error: "Select a dataset." };
  let limit: number | null = null;
  if (draft.limit.trim()) {
    limit = Number(draft.limit);
    if (!Number.isInteger(limit) || limit < 1) return { error: "Question limit must be an integer of 1 or more." };
  }
  return {
    config: {
      dataset_id: draft.datasetId,
      with_answers: draft.withAnswers,
      judge: draft.judge,
      judge_model: draft.withAnswers && draft.judge && draft.judgeModel.trim() ? draft.judgeModel.trim() : null,
      limit,
      question_types: draft.questionTypes.length ? draft.questionTypes : null,
      scope_to_dataset: draft.scopeToDataset,
    },
  };
}

export function RunSettingsFields({
  draft,
  onChange,
  datasets,
  questionTypes,
}: {
  draft: RunSettingsDraft;
  onChange: (draft: RunSettingsDraft) => void;
  datasets: EvalDataset[] | null;
  questionTypes: EvalLabeled[] | undefined;
}) {
  const dataset = datasets?.find((d) => d.id === draft.datasetId);
  // Type list: the types present in the selected dataset (otherwise all types the backend knows).
  const typeIds = dataset
    ? Object.keys(dataset.type_counts)
    : (questionTypes ?? []).map((t) => t.id);

  const toggleType = (id: string) =>
    onChange({
      ...draft,
      questionTypes: draft.questionTypes.includes(id)
        ? draft.questionTypes.filter((t) => t !== id)
        : [...draft.questionTypes, id],
    });

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Field
          label="Dataset"
          hint={dataset ? `${dataset.question_count} questions` : datasets?.length === 0 ? "Import a dataset first." : undefined}
        >
          <Select
            required
            value={draft.datasetId}
            onChange={(e) => onChange({ ...draft, datasetId: e.target.value, questionTypes: [] })}
          >
            <option value="">Select…</option>
            {(datasets ?? []).map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} ({d.question_count} questions)
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Question limit" hint="Only the first N questions; all if empty.">
          <Input
            type="number"
            min={1}
            step={1}
            value={draft.limit}
            onChange={(e) => onChange({ ...draft, limit: e.target.value })}
            placeholder="all"
          />
        </Field>
        <Field label="Judge model" hint="If empty, the server's LLM_MODEL. Must be pulled in Ollama.">
          <Input
            value={draft.judgeModel}
            disabled={!draft.withAnswers || !draft.judge}
            onChange={(e) => onChange({ ...draft, judgeModel: e.target.value })}
            placeholder="e.g. gemma3:4b"
          />
        </Field>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Checkbox
          checked={draft.withAnswers}
          onChange={(withAnswers) => onChange({ ...draft, withAnswers })}
          hint="Off: only search is measured (fast, no LLM)."
        >
          Also generate answers
        </Checkbox>
        <Checkbox
          checked={draft.judge}
          disabled={!draft.withAnswers}
          onChange={(judge) => onChange({ ...draft, judge })}
          hint="When off, only rule-based checks run."
        >
          Run the LLM judge
        </Checkbox>
        <Checkbox
          checked={draft.scopeToDataset}
          onChange={(scopeToDataset) => onChange({ ...draft, scopeToDataset })}
          hint="Limits search to the dataset's expected documents."
        >
          Limit to the dataset documents
        </Checkbox>
      </div>

      {typeIds.length > 0 && (
        <fieldset>
          <legend className="text-sm font-medium">Question types</legend>
          <p className="text-xs text-muted">If none are selected, all types are run.</p>
          <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1.5">
            {typeIds.map((id) => (
              <label key={id} className="flex items-center gap-1.5 text-sm">
                <input
                  type="checkbox"
                  checked={draft.questionTypes.includes(id)}
                  onChange={() => toggleType(id)}
                />
                {labelOf(questionTypes, id)}
                {dataset && (
                  <span className="text-xs text-muted">({dataset.type_counts[id]})</span>
                )}
              </label>
            ))}
          </div>
        </fieldset>
      )}
    </div>
  );
}
