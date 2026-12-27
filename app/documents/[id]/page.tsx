import type { Metadata } from "next";
import { Suspense } from "react";
import DocumentDetailView from "@/components/documents/DocumentDetailView";

export const metadata: Metadata = { title: "Document details" };

// The document id (useParams) and ?chunk=<id> (useSearchParams) are known at request time;
// with cacheComponents on, the component reading them must be inside Suspense.
export default function DocumentDetailPage() {
  return (
    <Suspense fallback={null}>
      <DocumentDetailView />
    </Suspense>
  );
}
