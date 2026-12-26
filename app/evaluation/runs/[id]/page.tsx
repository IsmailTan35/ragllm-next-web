import type { Metadata } from "next";
import { Suspense } from "react";
import RunDetailView from "@/components/evaluation/RunDetailView";

export const metadata: Metadata = { title: "Çalıştırma" };

// Dinamik [id] parametresi istek anında bilinir (cacheComponents açık);
// useParams okuyan bileşen Suspense içinde olmalı.
export default function EvaluationRunPage() {
  return (
    <Suspense fallback={null}>
      <RunDetailView />
    </Suspense>
  );
}
