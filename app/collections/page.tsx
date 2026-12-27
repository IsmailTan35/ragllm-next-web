import type { Metadata } from "next";
import CollectionsView from "@/components/collections/CollectionsView";

export const metadata: Metadata = { title: "Collections" };

export default function CollectionsPage() {
  return <CollectionsView />;
}
