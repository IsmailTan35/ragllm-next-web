"use client";

import { useRef, useState } from "react";
import { useHealth } from "@/components/shell";
import { Alert, Badge, Button, Card, CardHeader, Spinner, Textarea } from "@/components/ui";
import {
  parseSettingsError,
  updateSettings,
  type PromptTemplate,
  type SettingsPatch,
  type SettingsSchema,
  type SettingsState,
} from "@/lib/api";

const CUSTOM = "custom";
const FALLBACK_MAX_LENGTH = 8000;

/**
 * Built-in system prompt templates and the user-defined template editor.
 * The default template is the `generation.template` setting, the custom prompt
 * is the `generation.custom_system_prompt` setting.
 */
export default function TemplatesPanel({
  templates,
  state,
  schema,
  onSaved,
}: {
  /** null: the list has not arrived yet or could not be fetched. */
  templates: PromptTemplate[] | null;
  state: SettingsState;
  schema: SettingsSchema;
  onSaved: (next: SettingsState, message: string) => void;
}) {
  const { noteFailure } = useHealth();
  const activeTemplate = String(state.generation?.template ?? "default");
  const savedPrompt =
    typeof state.generation?.custom_system_prompt === "string"
      ? state.generation.custom_system_prompt
      : "";
  const promptField = schema.sections
    .find((s) => s.name === "generation")
    ?.fields.find((f) => f.name === "custom_system_prompt");
  const maxLength = promptField?.max_length ?? FALLBACK_MAX_LENGTH;

  const [prompt, setPrompt] = useState(savedPrompt);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [promptError, setPromptError] = useState<string | null>(null);
  const editorRef = useRef<HTMLTextAreaElement>(null);

  const dirty = prompt !== savedPrompt;

  const save = async (key: string, generation: Record<string, unknown>, message: string) => {
    const patch: SettingsPatch = { generation };
    setBusy(key);
    setError(null);
    setPromptError(null);
    try {
      onSaved(await updateSettings(patch), message);
    } catch (err) {
      noteFailure(err);
      const parsed = parseSettingsError(err, patch);
      setPromptError(parsed.fields["generation.custom_system_prompt"] ?? null);
      const rest = Object.entries(parsed.fields)
        .filter(([name]) => name !== "generation.custom_system_prompt")
        .map(([name, text]) => `${name}: ${text}`);
      setError([parsed.general, ...rest].filter(Boolean).join("; ") || null);
    } finally {
      setBusy(null);
    }
  };

  const validPrompt = () => {
    if (prompt.length > maxLength) {
      setPromptError(`Must be at most ${maxLength} characters.`);
      return false;
    }
    return true;
  };

  const copyToEditor = (template: PromptTemplate) => {
    if (!template.prompt) return;
    setPrompt(template.prompt);
    setPromptError(null);
    editorRef.current?.focus();
    editorRef.current?.scrollIntoView({ block: "center" });
  };

  return (
    <div className="space-y-4 pt-4">
      <p className="text-sm text-muted">
        The template determines the system prompt given to the model. The default template applies to all
        conversations; another template can be chosen for a single question from the options panel on the
        Chat screen.
      </p>
      {error && (
        <Alert tone="danger" onDismiss={() => setError(null)}>
          {error}
        </Alert>
      )}

      {templates === null ? (
        <p className="flex items-center gap-2 text-sm text-muted">
          <Spinner size={14} label="Loading templates" />
          Waiting for the template list…
        </p>
      ) : (
        <ul className="space-y-3">
          {templates.map((template) => {
            const active = template.name === activeTemplate;
            return (
              <li key={template.name}>
                <Card>
                  <CardHeader
                    title={
                      <span className="flex flex-wrap items-center gap-2">
                        {template.title}
                        <code className="font-mono text-xs font-normal text-muted">
                          {template.name}
                        </code>
                        {active && <Badge tone="ok">Default</Badge>}
                      </span>
                    }
                    description={template.description}
                    actions={
                      <>
                        {template.prompt && (
                          <Button
                            size="sm"
                            variant="ghost"
                            icon="copy"
                            onClick={() => copyToEditor(template)}
                          >
                            Copy to editor
                          </Button>
                        )}
                        {!active && (
                          <Button
                            size="sm"
                            variant="secondary"
                            loading={busy === `use:${template.name}`}
                            disabled={busy !== null}
                            onClick={() =>
                              void save(
                                `use:${template.name}`,
                                { template: template.name },
                                `Default template: ${template.title}`,
                              )
                            }
                          >
                            Set as default
                          </Button>
                        )}
                      </>
                    }
                  />
                  {template.prompt ? (
                    <details className="text-sm">
                      <summary className="rounded-sm text-muted select-none hover:text-fg">
                        Show system prompt
                      </summary>
                      <pre className="mt-2 overflow-x-auto rounded-md border border-line bg-panel p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap">
                        {template.prompt}
                      </pre>
                      {template.reminder && (
                        <p className="mt-2 text-xs text-muted">
                          Reminder appended to the question:{" "}
                          <span className="font-mono">{template.reminder}</span>
                        </p>
                      )}
                    </details>
                  ) : (
                    template.name === CUSTOM && (
                      <p className="text-sm text-muted">
                        The text in the editor below is used
                        {savedPrompt ? "." : "; it is empty right now, so the default prompt applies."}
                      </p>
                    )
                  )}
                </Card>
              </li>
            );
          })}
          {templates.length === 0 && (
            <li className="text-sm text-muted">The backend returned no templates.</li>
          )}
        </ul>
      )}

      <Card>
        <CardHeader
          title="Custom template editor"
          description="Your own system prompt. Used when the custom template (custom) is selected."
          actions={
            activeTemplate === CUSTOM ? <Badge tone="ok">In use</Badge> : <Badge>Not in use</Badge>
          }
        />
        <label htmlFor="custom-system-prompt" className="sr-only">
          Custom system prompt
        </label>
        <Textarea
          ref={editorRef}
          id="custom-system-prompt"
          rows={12}
          value={prompt}
          onChange={(e) => {
            setPrompt(e.target.value);
            setPromptError(null);
          }}
          aria-invalid={promptError ? true : undefined}
          aria-describedby="custom-system-prompt-hint"
          placeholder="You are an assistant that answers questions based on the documents the user uploaded…"
          className="font-mono text-xs leading-relaxed"
        />
        <div id="custom-system-prompt-hint" className="mt-1 space-y-1 text-xs text-muted">
          <p className="flex flex-wrap justify-between gap-2">
            <span>
              If you do not write the source number rule yourself (“write [1], [2] after each piece of
              information”), source verification returns nothing.
            </span>
            <span className={prompt.length > maxLength ? "text-danger" : undefined}>
              {prompt.length}/{maxLength}
            </span>
          </p>
          {promptError && (
            <p role="alert" className="text-danger">
              {promptError}
            </p>
          )}
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
          <Button
            variant="ghost"
            disabled={busy !== null || (!savedPrompt && !prompt)}
            loading={busy === "clear"}
            onClick={() =>
              void save("clear", { custom_system_prompt: null }, "Custom system prompt cleared")
            }
          >
            Clear
          </Button>
          <Button
            variant="secondary"
            disabled={busy !== null || !dirty}
            loading={busy === "save"}
            onClick={() => {
              if (!validPrompt()) return;
              void save(
                "save",
                { custom_system_prompt: prompt.trim() ? prompt : null },
                "Custom system prompt saved",
              );
            }}
          >
            Save
          </Button>
          <Button
            variant="primary"
            disabled={busy !== null || !prompt.trim() || (!dirty && activeTemplate === CUSTOM)}
            loading={busy === "save-use"}
            onClick={() => {
              if (!validPrompt()) return;
              void save(
                "save-use",
                { custom_system_prompt: prompt, template: CUSTOM },
                "Custom template saved and set as default",
              );
            }}
          >
            Save and set as default
          </Button>
        </div>
      </Card>
    </div>
  );
}
