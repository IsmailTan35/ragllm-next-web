/**
 * Single entry point of the API layer: import { listDocuments } from "@/lib/api";
 * For a new domain, create `lib/api/<domain>.ts` and add an `export *` line here.
 */
export * from "./client";
export * from "./health";
export * from "./documents";
export * from "./conversations";
export * from "./chat";
export * from "./search";
export * from "./collections";
export * from "./chunks";
export * from "./settings";
export * from "./models";
export * from "./feedback";
export * from "./stats";
export * from "./traces";
export * from "./evaluation";
