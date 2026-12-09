import type { Metadata } from "next";
import GapsView from "@/components/app/two/GapsView";

export const metadata: Metadata = { title: "Gaps", description: "Live weekend and closed-session gap of every Hyperliquid stock perp vs the last regular close." };

export default function Page() {
  return <GapsView />;
}
