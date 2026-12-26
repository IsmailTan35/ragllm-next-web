import type { Metadata } from "next";
import { Suspense } from "react";
import DocumentDetailView from "@/components/documents/DocumentDetailView";

export const metadata: Metadata = { title: "Belge ayrıntısı" };

// Belge kimliği (useParams) ve ?chunk=<id> (useSearchParams) istek anında bilinir;
// cacheComponents açıkken bunları okuyan bileşen Suspense içinde olmalı.
export default function DocumentDetailPage() {
  return (
    <Suspense fallback={null}>
      <DocumentDetailView />
    </Suspense>
  );
}
