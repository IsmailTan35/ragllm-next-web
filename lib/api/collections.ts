import { getJson, sendJson } from "./client";

/** Fixed id of the default collection (cannot be deleted, can be renamed). */
export const DEFAULT_COLLECTION_ID = "00000000-0000-0000-0000-000000000001";

export type Collection = {
  id: string;
  name: string;
  description: string;
  is_default: boolean;
  created_at: string;
  document_count: number;
  chunk_count: number;
};

/** What happens to the documents inside when a collection is deleted. */
export type CollectionDocumentsAction = "move" | "delete";

export type CollectionDeleteResult = {
  deleted_collection: string;
  documents_moved: number;
  documents_deleted: number;
};

/** Default first, then by name. */
export const listCollections = (signal?: AbortSignal) =>
  getJson<Collection[]>("/api/collections", { signal });

export const getCollection = (id: string, signal?: AbortSignal) =>
  getJson<Collection>(`/api/collections/${id}`, { signal });

/** 409: a collection with the same name (case-insensitive) exists. */
export const createCollection = (body: { name: string; description?: string }) =>
  sendJson<Collection>("/api/collections", body);

export const updateCollection = (id: string, body: { name?: string; description?: string }) =>
  sendJson<Collection>(`/api/collections/${id}`, body, { method: "PATCH" });

/** Moves the documents into this collection (out of the old one). Ids not found are returned in `missing`. */
export const moveDocumentsToCollection = (collectionId: string, documentIds: string[]) =>
  sendJson<{ moved: number; missing: string[] }>(`/api/collections/${collectionId}/documents`, {
    document_ids: documentIds,
  });

/**
 * Deletes the collection. If the collection has documents, `documents` is required (otherwise 409):
 * "move" moves the documents to the `targetCollectionId` collection (to the default if not given),
 * "delete" permanently deletes the documents together with their chunks and files.
 */
export function deleteCollection(
  id: string,
  options: { documents?: CollectionDocumentsAction; targetCollectionId?: string } = {},
) {
  const params = new URLSearchParams();
  if (options.documents) params.set("documents", options.documents);
  if (options.documents === "move" && options.targetCollectionId) {
    params.set("target_collection_id", options.targetCollectionId);
  }
  const text = params.toString();
  return getJson<CollectionDeleteResult>(`/api/collections/${id}${text ? `?${text}` : ""}`, {
    method: "DELETE",
  });
}
