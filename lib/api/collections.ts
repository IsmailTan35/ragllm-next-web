import { getJson, sendJson } from "./client";

/** Varsayılan koleksiyonun sabit kimliği (silinemez, yeniden adlandırılabilir). */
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

/** Koleksiyon silinirken içindeki belgelere ne olacağı. */
export type CollectionDocumentsAction = "move" | "delete";

export type CollectionDeleteResult = {
  deleted_collection: string;
  documents_moved: number;
  documents_deleted: number;
};

/** Önce varsayılan, sonra ada göre. */
export const listCollections = (signal?: AbortSignal) =>
  getJson<Collection[]>("/api/collections", { signal });

export const getCollection = (id: string, signal?: AbortSignal) =>
  getJson<Collection>(`/api/collections/${id}`, { signal });

/** 409: aynı adda (büyük/küçük harf ayırmadan) koleksiyon var. */
export const createCollection = (body: { name: string; description?: string }) =>
  sendJson<Collection>("/api/collections", body);

export const updateCollection = (id: string, body: { name?: string; description?: string }) =>
  sendJson<Collection>(`/api/collections/${id}`, body, { method: "PATCH" });

/** Belgeleri bu koleksiyona alır (eskisinden çıkar). Bulunamayan kimlikler `missing` içinde döner. */
export const moveDocumentsToCollection = (collectionId: string, documentIds: string[]) =>
  sendJson<{ moved: number; missing: string[] }>(`/api/collections/${collectionId}/documents`, {
    document_ids: documentIds,
  });

/**
 * Koleksiyonu siler. Koleksiyonda belge varsa `documents` zorunludur (yoksa 409):
 * "move" belgeleri `targetCollectionId` koleksiyonuna (verilmezse varsayılana) taşır,
 * "delete" belgeleri parçaları ve dosyalarıyla birlikte kalıcı olarak siler.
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
