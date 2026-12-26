import { getJson } from "./client";

export type Health = {
  status: string;
  embed_model: string;
  llm_model: string;
  reachable: boolean;
  embed_ready: boolean;
  llm_ready: boolean;
};

export const getHealth = (signal?: AbortSignal) =>
  getJson<Health>("/api/health", { signal });
