import type { Metadata } from "next";
import { Suspense } from "react";
import TraceDetailView from "@/components/traces/TraceDetailView";

export const metadata: Metadata = { title: "İz" };

// Dinamik [id] parametresi istek anında bilinir (cacheComponents açık);
// useParams okuyan bileşen Suspense içinde olmalı.
export default function TracePage() {
  return (
    <Suspense fallback={null}>
      <TraceDetailView />
    </Suspense>
  );
}
