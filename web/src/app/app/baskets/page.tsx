import type { Metadata } from "next";
import BasketsView from "@/components/app/two/BasketsView";

export const metadata: Metadata = { title: "Baskets", description: "Five equal-weight baskets of Hyperliquid stock perps with live constituents, 7-day index and decay." };

export default function Page() {
  return <BasketsView />;
}
