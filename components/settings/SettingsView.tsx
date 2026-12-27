"use client";

import { useCallback, useEffect, useState } from "react";
import { Page, useHealth } from "@/components/shell";
import {
  Alert,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  IconButton,
  Spinner,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  useToast,
} from "@/components/ui";
import {
  errorMessage,
  getPromptTemplates,
  getSettings,
  getSettingsSchema,
  listDocuments,
  listModels,
  parseSettingsError,
  resetSettings,
  sectionValues,
  updateSettings,
  type PromptTemplate,
  type SettingsPatch,
  type SettingsSchema,
  type SettingsSection,
  type SettingsState,
} from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { SchemaField, type DocumentOption } from "./SchemaField";
import { fieldLabel, parseDraft, sameValue, toDraft, type FieldDraft } from "./schema";
import TemplatesPanel from "./TemplatesPanel";

const TEMPLATES_TAB = "__templates";

/** Fields that have their own editor are not shown in the section form. */
const HIDDEN_FIELDS: Record<string, string[]> = { generation: ["custom_system_prompt"] };

const SECTION_NOTES: Record<string, string> = {
  rag: "Search and model defaults. A conversation's saved options and the options in a request override them.",
  generation:
    "Answer generation defaults. The custom system prompt is edited in the “Templates” tab.",
  server: "Process-wide settings; they cannot be changed per request or per conversation.",
};

function SectionForm({
  section,
  state,
  models,
  documents,
  onSaved,
}: {
  section: SettingsSection;
  state: SettingsState;
  models: string[];
  documents: DocumentOption[];
  onSaved: (next: SettingsState, message: string) => void;
}) {
  const { noteFailure } = useHealth();
  const current = sectionValues(state, section.name);
  const overrides = state.overrides?.[section.name] ?? {};
  const defaults = state.defaults?.[section.name] ?? {};
  const fields = section.fields.filter(
    (field) => !HIDDEN_FIELDS[section.name]?.includes(field.name),
  );

  const [drafts, setDrafts] = useState<Record<string, FieldDraft>>(() =>
    Object.fromEntries(fields.map((field) => [field.name, toDraft(field, current[field.name])])),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [general, setGeneral] = useState<string | null>(null);
  const [busy, setBusy] = useState<"save" | "reset" | string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const parsed = fields.map((field) => ({ field, result: parseDraft(field, drafts[field.name]) }));
  const changed = parsed.filter(
    ({ field, result }) => !result.ok || !sameValue(result.value, current[field.name]),
  );
  const overrideCount = Object.keys(overrides).length;

  const setDraft = (name: string, draft: FieldDraft) => {
    setDrafts((prev) => ({ ...prev, [name]: draft }));
    setErrors((prev) => {
      if (!(name in prev)) return prev;
      const next = { ...prev };
      delete next[name];
      return next;
    });
  };

  const fail = (err: unknown, sent?: SettingsPatch) => {
    noteFailure(err);
    const result = parseSettingsError(err, sent);
    const prefix = `${section.name}.`;
    const own: Record<string, string> = {};
    const other: string[] = [];
    for (const [key, message] of Object.entries(result.fields)) {
      if (key.startsWith(prefix)) own[key.slice(prefix.length)] = message;
      else other.push(`${key}: ${message}`);
    }
    setErrors(own);
    setGeneral([result.general, ...other].filter(Boolean).join("; ") || null);
  };

  const save = async () => {
    const local: Record<string, string> = {};
    const values: Record<string, unknown> = {};
    for (const { field, result } of changed) {
      if (!result.ok) local[field.name] = result.error;
      // A field left empty is sent as `null`: its record is deleted and it returns to the default.
      else values[field.name] = result.value ?? null;
    }
    if (Object.keys(local).length > 0) {
      setErrors(local);
      setGeneral("Some fields are invalid; nothing was saved.");
      return;
    }
    const patch: SettingsPatch = { [section.name]: values };
    setBusy("save");
    setErrors({});
    setGeneral(null);
    try {
      onSaved(await updateSettings(patch), `${section.title} settings saved`);
    } catch (err) {
      fail(err, patch);
    } finally {
      setBusy(null);
    }
  };

  const reset = async (keys?: string[]) => {
    setBusy(keys ? `field:${keys[0]}` : "reset");
    setGeneral(null);
    try {
      const next = await resetSettings({ section: section.name, ...(keys ? { keys } : {}) });
      onSaved(
        next,
        keys ? `${keys.join(", ")} reset to default` : `${section.title} settings reset to defaults`,
      );
    } catch (err) {
      fail(err);
    } finally {
      setBusy(null);
      setConfirmReset(false);
    }
  };

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
      className="space-y-4 pt-4"
    >
      {SECTION_NOTES[section.name] && (
        <p className="text-sm text-muted">{SECTION_NOTES[section.name]}</p>
      )}
      {general && (
        <Alert tone="danger" onDismiss={() => setGeneral(null)}>
          {general}
        </Alert>
      )}

      <Card className="divide-y divide-line p-0" padded={false}>
        {fields.map((field) => {
          const overridden = field.name in overrides;
          return (
            <div key={field.name} className="px-4 py-3">
              <SchemaField
                id={`setting-${section.name}-${field.name}`}
                field={field}
                draft={drafts[field.name] ?? ""}
                onChange={(draft) => setDraft(field.name, draft)}
                error={errors[field.name]}
                defaultValue={defaults[field.name]}
                models={models}
                documents={documents}
                disabled={busy !== null}
                trailing={
                  overridden && (
                    <>
                      <Badge tone="accent" title="This field is saved in the database; it differs from the default">
                        Changed
                      </Badge>
                      <IconButton
                        icon="undo"
                        size="sm"
                        label={`${fieldLabel(field)}: reset to default`}
                        disabled={busy !== null}
                        onClick={() => void reset([field.name])}
                      />
                    </>
                  )
                }
              />
            </div>
          );
        })}
        {fields.length === 0 && (
          <p className="px-4 py-3 text-sm text-muted">This section has no configurable fields.</p>
        )}
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button
          variant="ghost"
          icon="undo"
          disabled={busy !== null || overrideCount === 0}
          onClick={() => setConfirmReset(true)}
        >
          Reset section to defaults
        </Button>
        <div className="flex items-center gap-3">
          <span className="text-xs text-muted" aria-live="polite">
            {changed.length > 0 ? `${changed.length} unsaved changes` : "No changes"}
          </span>
          <Button
            type="submit"
            variant="primary"
            icon="check"
            loading={busy === "save"}
            disabled={busy !== null || changed.length === 0}
          >
            Save
          </Button>
        </div>
      </div>

      <ConfirmDialog
        open={confirmReset}
        title={`Reset ${section.title} settings to defaults`}
        confirmLabel="Reset to defaults"
        busy={busy === "reset"}
        onConfirm={() => void reset()}
        onClose={() => setConfirmReset(false)}
      >
        <p>
          The {overrideCount} saved fields in this section will be deleted, and the default values (and{" "}
          <code>.env</code> settings) will apply.
        </p>
      </ConfirmDialog>
    </form>
  );
}

type Loaded = { schema: SettingsSchema; state: SettingsState };

type Fetched = {
  loaded: Loaded | null;
  error: unknown;
  templates: PromptTemplate[] | null;
  models: string[] | null;
  documents: DocumentOption[] | null;
};

/** Schema and settings are required; if the helper lists fail to load the form still works (model and document fields are simplified). */
async function fetchAll(): Promise<Fetched> {
  const [schema, state, templates, models, documents] = await Promise.allSettled([
    getSettingsSchema(),
    getSettings(),
    getPromptTemplates(),
    listModels("chat"),
    listDocuments(),
  ]);
  const failed =
    schema.status === "rejected" ? schema.reason : state.status === "rejected" ? state.reason : null;
  return {
    loaded:
      schema.status === "fulfilled" && state.status === "fulfilled"
        ? { schema: schema.value, state: state.value }
        : null,
    error: failed,
    templates: templates.status === "fulfilled" ? templates.value : null,
    models:
      models.status === "fulfilled"
        ? models.value.models.filter((m) => m.selectable).map((m) => m.name)
        : null,
    documents:
      documents.status === "fulfilled"
        ? documents.value
            .filter((d) => d.status === "ready")
            .map((d) => ({ id: d.id, filename: d.filename }))
        : null,
  };
}

/**
 * Runtime settings. The form is generated from the `GET /api/settings/schema` response:
 * every field added to the backend shows up automatically.
 */
export default function SettingsView() {
  const { online, noteFailure } = useHealth();
  const toast = useToast();

  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [templates, setTemplates] = useState<PromptTemplate[] | null>(null);
  const [models, setModels] = useState<string[]>([]);
  const [documents, setDocuments] = useState<DocumentOption[]>([]);
  const [tab, setTab] = useState<string | null>(null);
  /** Increments whenever new state arrives from the server; forms reset their drafts with it. */
  const [version, setVersion] = useState(0);
  const [confirmResetAll, setConfirmResetAll] = useState(false);
  const [resettingAll, setResettingAll] = useState(false);

  const apply = useCallback(
    (result: Fetched) => {
      if (result.loaded) {
        setLoaded(result.loaded);
        setVersion((n) => n + 1);
        setLoadError(null);
      } else {
        noteFailure(result.error);
        setLoadError(errorMessage(result.error));
      }
      if (result.templates) setTemplates(result.templates);
      if (result.models) setModels(result.models);
      if (result.documents) setDocuments(result.documents);
    },
    [noteFailure],
  );

  const load = useCallback(() => fetchAll().then(apply), [apply]);

  // Initial load, and refresh when the backend becomes reachable again.
  useEffect(() => {
    void fetchAll().then(apply);
  }, [online, apply]);

  const applyState = (state: SettingsState, message: string) => {
    setLoaded((prev) => (prev ? { ...prev, state } : prev));
    setVersion((n) => n + 1);
    toast({ title: message, tone: "ok" });
  };

  const resetAll = async () => {
    setResettingAll(true);
    try {
      applyState(await resetSettings(), "All settings reset to defaults");
    } catch (err) {
      noteFailure(err);
      toast({ title: "Could not reset settings", description: errorMessage(err), tone: "danger" });
    } finally {
      setResettingAll(false);
      setConfirmResetAll(false);
    }
  };

  const sections = loaded?.schema.sections ?? [];
  const activeTab = tab ?? sections[0]?.name ?? TEMPLATES_TAB;
  const overrideTotal = loaded
    ? Object.values(loaded.state.overrides ?? {}).reduce(
        (sum, values) => sum + Object.keys(values ?? {}).length,
        0,
      )
    : 0;

  return (
    <Page
      title="Settings"
      description="Default search and answer generation options. Changes take effect without a restart."
      width="narrow"
      actions={
        loaded && (
          <Button
            variant="secondary"
            icon="undo"
            disabled={overrideTotal === 0}
            onClick={() => setConfirmResetAll(true)}
          >
            Reset all to defaults
          </Button>
        )
      }
    >
      {loadError && (
        <Alert tone="danger">
          Could not load settings: {loadError}{" "}
          <button type="button" onClick={() => void load()} className="rounded-sm underline">
            Retry
          </button>
        </Alert>
      )}

      {!loaded ? (
        !loadError ? (
          <p className="flex items-center gap-2 text-sm text-muted">
            <Spinner size={14} label="Loading settings" />
            Loading settings…
          </p>
        ) : (
          <EmptyState
            icon="settings"
            title="Settings cannot be shown"
            description="The form is generated from the settings schema provided by the backend. The page refreshes on its own once the backend is reachable."
          />
        )
      ) : (
        <>
          <p className="text-xs text-muted">
            {overrideTotal === 0
              ? "No saved changes; all fields are at their default values."
              : `${overrideTotal} fields differ from the default.`}
            {loaded.state.updated_at &&
              ` Last change: ${formatDateTime(loaded.state.updated_at)}.`}
          </p>
          <Tabs value={activeTab} onChange={setTab}>
            <TabList label="Settings sections" className="overflow-x-auto">
              {sections.map((section) => (
                <Tab key={section.name} value={section.name}>
                  {section.title}
                </Tab>
              ))}
              <Tab value={TEMPLATES_TAB}>Templates</Tab>
            </TabList>
            {sections.map((section) => (
              <TabPanel key={section.name} value={section.name}>
                <SectionForm
                  key={`${section.name}-${version}`}
                  section={section}
                  state={loaded.state}
                  models={models}
                  documents={documents}
                  onSaved={applyState}
                />
              </TabPanel>
            ))}
            <TabPanel value={TEMPLATES_TAB}>
              <TemplatesPanel
                key={`templates-${version}`}
                templates={templates}
                state={loaded.state}
                schema={loaded.schema}
                onSaved={applyState}
              />
            </TabPanel>
          </Tabs>
        </>
      )}

      <ConfirmDialog
        open={confirmResetAll}
        title="Reset all settings to defaults"
        confirmLabel="Reset all"
        busy={resettingAll}
        onConfirm={() => void resetAll()}
        onClose={() => setConfirmResetAll(false)}
      >
        <p>
          All {overrideTotal} saved fields will be deleted: search, answer generation and server settings
          will return to their default values (and <code>.env</code> settings). This includes the default
          chat model selection and the custom system prompt.
        </p>
      </ConfirmDialog>
    </Page>
  );
}
