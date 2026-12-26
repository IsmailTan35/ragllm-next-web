import type { Metadata } from "next";
import { Suspense } from "react";
import TracesView from "@/components/traces/TracesView";

export const metadata: Metadata = { title: "İzler" };

// TracesView süzgeçleri ve sayfayı adresten okur; bu yüzden Suspense içinde olmalı.
export default function TracesPage() {
  return (
    <Suspense fallback={null}>
      <TracesView />
    </Suspense>
  );
}
