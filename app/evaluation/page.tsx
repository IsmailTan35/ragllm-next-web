import type { Metadata } from "next";
import { Suspense } from "react";
import EvaluationView from "@/components/evaluation/EvaluationView";

export const metadata: Metadata = { title: "Değerlendirme" };

// EvaluationView etkin sekmeyi ve seçimleri adresten okur; bu yüzden Suspense içinde olmalı.
export default function EvaluationPage() {
  return (
    <Suspense fallback={null}>
      <EvaluationView />
    </Suspense>
  );
}
