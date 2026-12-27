import type { Metadata } from "next";
import { Suspense } from "react";
import TracesView from "@/components/traces/TracesView";

export const metadata: Metadata = { title: "Traces" };

// TracesView reads the filters and the page from the URL; so it must be inside Suspense.
export default function TracesPage() {
  return (
    <Suspense fallback={null}>
      <TracesView />
    </Suspense>
  );
}
