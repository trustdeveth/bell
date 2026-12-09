import { PROTOCOL } from "@/lib/brand";
import type { BoardMarket } from "@/lib/types";

/**
 * Why a market's oracle guard is tripped.
 * - "anomaly": mark vs oracle gap or 5-minute move beyond the limits (red, price anomaly).
 * - "quiet": no price updates for longer than the stale limit (amber; FX and quiet names on weekends).
 * Anomaly wins when both apply.
 */
export type GuardReason = "anomaly" | "quiet" | null;
export function guardReason(m: BoardMarket): GuardReason {
  const g = m.guard;
  if (g.markOracleGap > PROTOCOL.guardMarkOracleGap || Math.abs(g.move5m) > PROTOCOL.guardMove5m) return "anomaly";
  if (g.staleSec > PROTOCOL.guardStaleSec || g.tripped) return g.staleSec > PROTOCOL.guardStaleSec ? "quiet" : "anomaly";
  return null;
}
export const GUARD_LABEL: Record<Exclude<GuardReason, null>, string> = { anomaly: "Paused · oracle guard", quiet: "Paused · no price updates" };
export const guardTone = (r: GuardReason) => (r === "anomaly" ? "down" : r === "quiet" ? "amber" : "up") as "down" | "amber" | "up";
export const fmtStale = (s: number) => (s < 120 ? `${s}s` : s < 7200 ? `${Math.round(s / 60)}m` : `${Math.round(s / 3600)}h`);
