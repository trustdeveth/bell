import type { Metadata } from "next";
import TokenView from "@/components/app/two/TokenView";

export const metadata: Metadata = { title: "$BELL", description: "$BELL token: fixed supply, fair launch on Montra, four holding tiers, fee buyback and burn." };

export default function Page() {
  return <TokenView />;
}
