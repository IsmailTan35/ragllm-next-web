import type { Metadata } from "next";
import { Suspense } from "react";
import TraceDetailView from "@/components/traces/TraceDetailView";

export const metadata: Metadata = { title: "Trace" };

// The dynamic [id] parameter is known at request time (cacheComponents is on);
// the component reading useParams must be inside Suspense.
export default function TracePage() {
  return (
    <Suspense fallback={null}>
      <TraceDetailView />
    </Suspense>
  );
}
