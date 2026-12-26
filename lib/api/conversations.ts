import { getJson, sendVoid } from "./client";

export type Conversation = {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
};

export type Source = {
  n: number;
  document_id: string;
  filename: string;
  page: number | null;
  snippet: string;
  score: number;
};

export type Message = {
  id: number;
  role: "user" | "assistant";
  content: string;
  sources: Source[] | null;
  created_at: string;
};

export type ConversationDetail = Conversation & { messages: Message[] };

export const listConversations = (signal?: AbortSignal) =>
  getJson<Conversation[]>("/api/conversations", { signal });

export const getConversation = (id: string, signal?: AbortSignal) =>
  getJson<ConversationDetail>(`/api/conversations/${id}`, { signal });

export const deleteConversation = (id: string) =>
  sendVoid(`/api/conversations/${id}`, { method: "DELETE" });
