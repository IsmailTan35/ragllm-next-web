"use client";

import { useState } from "react";
import { useResource } from "@/components/documents/hooks";
import { Alert, Button, Field, Input, Select, Spinner } from "@/components/ui";
import { errorMessage, listCollections, listDocuments } from "@/lib/api";

/** Scope of the search: all documents, one collection, or manually selected documents. */
export type SearchScope =
  | { kind: "all" }
  | { kind: "collection"; collectionId: string }
  | { kind: "documents"; documentIds: string[] };

export function scopeIsValid(scope: SearchScope): boolean {
  if (scope.kind === "collection") return scope.collectionId !== "";
  if (scope.kind === "documents") return scope.documentIds.length > 0;
  return true;
}

/**
 * Document / collection filter. The backend filters the search by document ids;
 * if a collection is selected, the ids are taken from the list at search time.
 */
export default function ScopeFilter({
  value,
  onChange,
}: {
  value: SearchScope;
  onChange: (scope: SearchScope) => void;
}) {
  const [nameFilter, setNameFilter] = useState("");
  const collections = useResource(value.kind === "collection" ? "collections" : null, listCollections);
  const documents = useResource(value.kind === "documents" ? "documents" : null, listDocuments);

  const needle = nameFilter.trim().toLocaleLowerCase("tr");
  const visible = (documents.latest ?? []).filter(
    (d) => !needle || d.filename.toLocaleLowerCase("tr").includes(needle),
  );
  const chosen = new Set(value.kind === "documents" ? value.documentIds : []);

  const toggle = (id: string) => {
    const next = new Set(chosen);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChange({ kind: "documents", documentIds: [...next] });
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-start gap-3">
        <Field label="Scope" className="w-56">
          <Select
            value={value.kind}
            onChange={(e) => {
              const kind = e.target.value as SearchScope["kind"];
              if (kind === "all") onChange({ kind });
              else if (kind === "collection") onChange({ kind, collectionId: "" });
              else onChange({ kind, documentIds: [] });
            }}
          >
            <option value="all">All documents</option>
            <option value="collection">One collection</option>
            <option value="documents">Selected documents</option>
          </Select>
        </Field>

        {value.kind === "collection" && (
          <Field
            label="Collection"
            className="w-64"
            hint="The ids of the documents in the collection are fetched at search time."
            error={collections.error != null ? `Could not load collections: ${errorMessage(collections.error)}` : undefined}
          >
            <Select
              value={value.collectionId}
              onChange={(e) => onChange({ kind: "collection", collectionId: e.target.value })}
            >
              <option value="">Select…</option>
              {(collections.latest ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.document_count})
                </option>
              ))}
            </Select>
          </Field>
        )}
      </div>

      {value.kind === "documents" && (
        <fieldset className="min-w-0 rounded-md border border-line p-3">
          <legend className="px-1 text-xs font-semibold tracking-wide text-muted uppercase">
            Documents ({chosen.size} selected)
          </legend>
          {documents.error != null && !documents.latest ? (
            <Alert tone="danger">Could not load documents: {errorMessage(documents.error)}</Alert>
          ) : !documents.latest ? (
            <p className="flex items-center gap-2 text-sm text-muted">
              <Spinner size={14} label="Loading documents" />
              Loading documents…
            </p>
          ) : documents.latest.length === 0 ? (
            <p className="text-sm text-muted">No documents yet.</p>
          ) : (
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  type="search"
                  value={nameFilter}
                  onChange={(e) => setNameFilter(e.target.value)}
                  placeholder="Filter by name…"
                  aria-label="Filter documents by name"
                  className="h-8 w-56"
                />
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    onChange({
                      kind: "documents",
                      documentIds: [...new Set([...chosen, ...visible.map((d) => d.id)])],
                    })
                  }
                >
                  Select visible
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={chosen.size === 0}
                  onClick={() => onChange({ kind: "documents", documentIds: [] })}
                >
                  Clear selection
                </Button>
              </div>
              <ul className="grid max-h-44 gap-x-4 gap-y-1 overflow-y-auto sm:grid-cols-2">
                {visible.map((doc) => (
                  <li key={doc.id} className="min-w-0">
                    <label className="flex items-center gap-2 text-sm">
                      <input type="checkbox" checked={chosen.has(doc.id)} onChange={() => toggle(doc.id)} />
                      <span className="truncate" title={doc.filename}>
                        {doc.filename}
                      </span>
                      {doc.status !== "ready" && (
                        <span className="shrink-0 text-xs text-muted">
                          ({doc.status === "processing" ? "processing" : "failed"})
                        </span>
                      )}
                    </label>
                  </li>
                ))}
              </ul>
              {chosen.size === 0 && (
                <p className="text-xs text-warn">Select at least one document to search.</p>
              )}
            </div>
          )}
        </fieldset>
      )}
    </div>
  );
}
