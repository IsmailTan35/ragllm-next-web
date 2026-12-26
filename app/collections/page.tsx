import type { Metadata } from "next";
import CollectionsView from "@/components/collections/CollectionsView";

export const metadata: Metadata = { title: "Koleksiyonlar" };

export default function CollectionsPage() {
  return <CollectionsView />;
}
