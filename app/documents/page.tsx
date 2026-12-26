import type { Metadata } from "next";
import DocumentsView from "@/components/documents/DocumentsView";

export const metadata: Metadata = { title: "Belgeler" };

export default function DocumentsPage() {
  return <DocumentsView />;
}
