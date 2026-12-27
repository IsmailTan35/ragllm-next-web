"use client";

import Link from "next/link";
import { useId, useState, type FormEvent } from "react";
import { ConfirmDialog } from "@/components/ui";
import { useResource } from "@/components/documents/hooks";
import { formatNumber, plural } from "@/components/documents/labels";
import { Page, useHealth } from "@/components/shell";
import {
  Alert,
  Badge,
  Button,
  Dialog,
  EmptyState,
  Field,
  IconButton,
  Input,
  Select,
  Spinner,
  Table,
  TBody,
  Td,
  Textarea,
  Th,
  THead,
  Tr,
  useToast,
} from "@/components/ui";
import {
  createCollection,
  deleteCollection,
  errorMessage,
  listCollections,
  updateCollection,
  type Collection,
  type CollectionDocumentsAction,
} from "@/lib/api";
import { formatDateTime } from "@/lib/format";

const NAME_MAX = 100;
const DESCRIPTION_MAX = 1000;

type DialogState =
  | { kind: "create" }
  | { kind: "edit"; collection: Collection }
  | { kind: "delete"; collection: Collection }
  | null;

function CollectionForm({
  initial,
  busy,
  submitLabel,
  onSubmit,
  onClose,
}: {
  initial?: Collection;
  busy: boolean;
  submitLabel: string;
  onSubmit: (body: { name: string; description: string }) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (name.trim()) onSubmit({ name: name.trim(), description: description.trim() });
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-4 p-4">
      <Field label="Name" hint="Names are unique regardless of letter case.">
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={NAME_MAX}
          required
          autoFocus
          placeholder="e.g. Contracts"
        />
      </Field>
      <Field label="Description (optional)">
        <Textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          maxLength={DESCRIPTION_MAX}
          rows={3}
        />
      </Field>
      <div className="flex flex-wrap justify-end gap-2">
        <Button onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" loading={busy} disabled={!name.trim()}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}

/**
 * Body of the delete confirmation. If the collection has documents, the confirm
 * button stays disabled until what happens to the documents is chosen.
 */
function DeleteChoice({
  collection,
  others,
  action,
  target,
  onAction,
  onTarget,
  disabled,
}: {
  collection: Collection;
  others: Collection[];
  action: CollectionDocumentsAction | null;
  target: string;
  onAction: (action: CollectionDocumentsAction) => void;
  onTarget: (id: string) => void;
  disabled: boolean;
}) {
  const group = useId();
  if (collection.document_count === 0) {
    return (
      <p>
        <strong className="break-words">{collection.name}</strong> is empty and will be deleted. This
        cannot be undone.
      </p>
    );
  }
  return (
    <>
      <p>
        <strong className="break-words">{collection.name}</strong> contains{" "}
        <strong>{formatNumber(collection.document_count)} {plural(collection.document_count, "document")}</strong> (
        {formatNumber(collection.chunk_count)} {plural(collection.chunk_count, "chunk")}). Choose what happens to the documents:
      </p>
      <fieldset disabled={disabled} className="flex flex-col gap-2">
        <legend className="sr-only">What should happen to the documents in the collection?</legend>
        <label className="flex items-start gap-2 rounded-md border border-line p-3 has-[:checked]:border-accent has-[:checked]:bg-bubble/50">
          <input
            type="radio"
            name={group}
            className="mt-0.5"
            checked={action === "move"}
            onChange={() => onAction("move")}
          />
          <span className="flex min-w-0 flex-1 flex-col gap-2">
            <span>
              <span className="font-medium">Move the documents to another collection</span>
              <span className="block text-xs text-muted">The documents and their chunks are kept.</span>
            </span>
            {action === "move" && (
              <Select value={target} onChange={(e) => onTarget(e.target.value)} aria-label="Target collection">
                {others.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                    {c.is_default ? " (default)" : ""}
                  </option>
                ))}
              </Select>
            )}
          </span>
        </label>
        <label className="flex items-start gap-2 rounded-md border border-line p-3 has-[:checked]:border-danger has-[:checked]:bg-danger/8">
          <input
            type="radio"
            name={group}
            className="mt-0.5"
            checked={action === "delete"}
            onChange={() => onAction("delete")}
          />
          <span>
            <span className="font-medium text-danger">Delete the documents too</span>
            <span className="block text-xs text-muted">
              {formatNumber(collection.document_count)} {plural(collection.document_count, "document")} will be permanently deleted
              together with chunks and stored files. This cannot be undone.
            </span>
          </span>
        </label>
      </fieldset>
    </>
  );
}

export default function CollectionsView() {
  const { noteFailure } = useHealth();
  const toast = useToast();
  const resource = useResource("collections", listCollections);
  const collections = resource.latest;

  const [dialog, setDialog] = useState<DialogState>(null);
  const [working, setWorking] = useState(false);
  const [deleteAction, setDeleteAction] = useState<CollectionDocumentsAction | null>(null);
  const [deleteTarget, setDeleteTarget] = useState("");

  const doomed = dialog?.kind === "delete" ? dialog.collection : null;
  const others = (collections ?? []).filter((c) => c.id !== doomed?.id);
  const defaultTarget = others.find((c) => c.is_default)?.id ?? others[0]?.id ?? "";
  const target = deleteTarget || defaultTarget;

  const openDelete = (collection: Collection) => {
    setDeleteAction(null);
    setDeleteTarget("");
    setDialog({ kind: "delete", collection });
  };

  const save = async (
    action: () => Promise<Collection>,
    okTitle: (saved: Collection) => string,
    failTitle: string,
  ) => {
    if (working) return;
    setWorking(true);
    try {
      const saved = await action();
      toast({ tone: "ok", title: okTitle(saved) });
      setDialog(null);
    } catch (err) {
      noteFailure(err);
      toast({ tone: "danger", title: failTitle, description: errorMessage(err) });
    } finally {
      setWorking(false);
      resource.reload();
    }
  };

  const handleDelete = async () => {
    if (!doomed || working) return;
    const hasDocuments = doomed.document_count > 0;
    if (hasDocuments && !deleteAction) return;
    setWorking(true);
    try {
      const result = await deleteCollection(doomed.id, {
        documents: hasDocuments ? (deleteAction ?? undefined) : undefined,
        targetCollectionId: deleteAction === "move" ? target : undefined,
      });
      const detail =
        result.documents_deleted > 0
          ? `${result.documents_deleted} ${plural(result.documents_deleted, "document")} deleted.`
          : result.documents_moved > 0
            ? `${result.documents_moved} ${plural(result.documents_moved, "document")} moved.`
            : undefined;
      toast({ tone: "ok", title: `Collection "${doomed.name}" deleted`, description: detail });
      setDialog(null);
    } catch (err) {
      noteFailure(err);
      // 409: documents may have been added to the collection in the meantime; the list is refreshed and a choice is requested.
      toast({ tone: "danger", title: "Could not delete the collection", description: errorMessage(err) });
    } finally {
      setWorking(false);
      resource.reload();
    }
  };

  return (
    <Page
      title="Collections"
      description="Organize documents into named groups. A document is in a single collection; documents uploaded without choosing a collection go into the default collection."
      actions={
        <Button variant="primary" icon="plus" onClick={() => setDialog({ kind: "create" })}>
          New collection
        </Button>
      }
    >
      {resource.error != null && (
        <Alert tone="danger">Could not load collections: {errorMessage(resource.error)}</Alert>
      )}

      {collections == null ? (
        resource.error == null && (
          <p className="flex items-center justify-center gap-2 py-10 text-sm text-muted">
            <Spinner size={14} label="Loading collections" />
            Loading collections…
          </p>
        )
      ) : collections.length === 0 ? (
        <EmptyState
          icon="folder"
          title="No collections yet"
          action={
            <Button variant="primary" icon="plus" onClick={() => setDialog({ kind: "create" })}>
              New collection
            </Button>
          }
        />
      ) : (
        <Table caption="Collections">
          <THead>
            <tr>
              <Th>Name</Th>
              <Th align="right">Documents</Th>
              <Th align="right">Chunks</Th>
              <Th>Created</Th>
              <Th className="w-24">
                <span className="sr-only">Actions</span>
              </Th>
            </tr>
          </THead>
          <TBody>
            {collections.map((collection) => (
              <Tr key={collection.id}>
                <Td className="max-w-md min-w-48">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/documents?collection=${collection.id}`}
                      title={`List the documents in collection "${collection.name}"`}
                      className="rounded-sm font-medium break-words hover:underline"
                    >
                      {collection.name}
                    </Link>
                    {collection.is_default && <Badge tone="accent">Default</Badge>}
                  </div>
                  {collection.description && (
                    <p className="mt-0.5 text-xs break-words whitespace-pre-wrap text-muted">
                      {collection.description}
                    </p>
                  )}
                </Td>
                <Td align="right" className="tabular-nums">
                  <Link href={`/documents?collection=${collection.id}`} className="rounded-sm hover:underline">
                    {formatNumber(collection.document_count)}
                  </Link>
                </Td>
                <Td align="right" className="tabular-nums">
                  {formatNumber(collection.chunk_count)}
                </Td>
                <Td className="whitespace-nowrap text-muted">{formatDateTime(collection.created_at)}</Td>
                <Td align="right" className="whitespace-nowrap">
                  <IconButton
                    icon="edit"
                    size="sm"
                    label={`Edit collection ${collection.name}`}
                    onClick={() => setDialog({ kind: "edit", collection })}
                  />
                  <IconButton
                    icon="trash"
                    size="sm"
                    tone="danger"
                    label={
                      collection.is_default
                        ? "The default collection cannot be deleted"
                        : `Delete collection ${collection.name}`
                    }
                    disabled={collection.is_default}
                    onClick={() => openDelete(collection)}
                  />
                </Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      )}

      <Dialog
        open={dialog?.kind === "create"}
        onClose={working ? () => {} : () => setDialog(null)}
        title="New collection"
      >
        <CollectionForm
          busy={working}
          submitLabel="Create"
          onClose={() => setDialog(null)}
          onSubmit={(body) =>
            void save(
              () => createCollection(body),
              (saved) => `Collection "${saved.name}" created`,
              "Could not create the collection",
            )
          }
        />
      </Dialog>

      <Dialog
        open={dialog?.kind === "edit"}
        onClose={working ? () => {} : () => setDialog(null)}
        title="Edit collection"
      >
        {dialog?.kind === "edit" && (
          <CollectionForm
            initial={dialog.collection}
            busy={working}
            submitLabel="Save"
            onClose={() => setDialog(null)}
            onSubmit={(body) =>
              void save(
                () => updateCollection(dialog.collection.id, body),
                (saved) => `Collection "${saved.name}" updated`,
                "Could not update the collection",
              )
            }
          />
        )}
      </Dialog>

      <ConfirmDialog
        open={doomed != null}
        title="Delete collection?"
        confirmLabel={
          doomed && doomed.document_count > 0 && deleteAction === "delete"
            ? "Delete collection and documents"
            : doomed && doomed.document_count > 0 && deleteAction === "move"
              ? "Move documents and delete collection"
              : "Delete collection"
        }
        busy={working}
        confirmDisabled={
          doomed != null &&
          doomed.document_count > 0 &&
          (deleteAction == null || (deleteAction === "move" && !target))
        }
        onClose={() => setDialog(null)}
        onConfirm={() => void handleDelete()}
      >
        {doomed && (
          <DeleteChoice
            collection={doomed}
            others={others}
            action={deleteAction}
            target={target}
            onAction={setDeleteAction}
            onTarget={setDeleteTarget}
            disabled={working}
          />
        )}
      </ConfirmDialog>
    </Page>
  );
}
