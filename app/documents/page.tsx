import type { Metadata } from "next";
import { Suspense } from "react";
import DocumentsView from "@/components/documents/DocumentsView";

export const metadata: Metadata = { title: "Belgeler" };

// DocumentsView adresteki ?collection=<id> değerini okur; bu yüzden Suspense içinde olmalı.
export default function DocumentsPage() {
  return (
    <Suspense fallback={null}>
      <DocumentsView />
    </Suspense>
  );
}
