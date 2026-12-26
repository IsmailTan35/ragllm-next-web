import type { Metadata } from "next";
import { Suspense } from "react";
import EvaluationView from "@/components/evaluation/EvaluationView";

export const metadata: Metadata = { title: "Değerlendirme" };

// EvaluationView reads the active tab and selections from the URL; so it must be inside Suspense.
export default function EvaluationPage() {
  return (
    <Suspense fallback={null}>
      <EvaluationView />
    </Suspense>
  );
}
