import type { Metadata } from "next";
import { Suspense } from "react";
import RunDetailView from "@/components/evaluation/RunDetailView";

export const metadata: Metadata = { title: "Çalıştırma" };

// The dynamic [id] parameter is known at request time (cacheComponents is on);
// the component reading useParams must be inside Suspense.
export default function EvaluationRunPage() {
  return (
    <Suspense fallback={null}>
      <RunDetailView />
    </Suspense>
  );
}
