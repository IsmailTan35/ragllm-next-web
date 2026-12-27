import type { Metadata } from "next";
import { Suspense } from "react";
import DocumentsView from "@/components/documents/DocumentsView";

export const metadata: Metadata = { title: "Documents" };

// DocumentsView reads the ?collection=<id> value from the URL; so it must be inside Suspense.
export default function DocumentsPage() {
  return (
    <Suspense fallback={null}>
      <DocumentsView />
    </Suspense>
  );
}
