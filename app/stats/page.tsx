import type { Metadata } from "next";
import StatsView from "@/components/stats/StatsView";

export const metadata: Metadata = { title: "İstatistikler" };

export default function StatsPage() {
  return <StatsView />;
}
