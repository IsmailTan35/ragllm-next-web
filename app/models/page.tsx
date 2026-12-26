import type { Metadata } from "next";
import ModelsView from "@/components/models/ModelsView";

export const metadata: Metadata = { title: "Modeller" };

export default function ModelsPage() {
  return <ModelsView />;
}
