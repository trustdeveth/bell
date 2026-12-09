import type { Metadata } from "next";
import DecayView from "@/components/app/two/DecayView";

export const metadata: Metadata = { title: "Decay calculator", description: "Leverage decay calculator and 30-day backtest for BELL long and short tokens." };

export default function Page() {
  return <DecayView />;
}
