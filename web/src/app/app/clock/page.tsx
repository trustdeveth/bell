import type { Metadata } from "next";
import ClockView from "@/components/app/two/ClockView";

export const metadata: Metadata = { title: "Session clock", description: "NYSE sessions vs the 24/7 perp session, holidays and the BELL rebalance time." };

export default function Page() {
  return <ClockView />;
}
