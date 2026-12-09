"use client";

import { useEffect, useState } from "react";
import type { Phase } from "@/lib/sky";

/** Ticking clock (ms epoch); null until mounted so server and client markup agree. Pauses while the tab is hidden. */
export function useTick(stepMs = 1000): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => { if (document.visibilityState !== "hidden") setNow(Date.now()); }, stepMs);
    return () => clearInterval(id);
  }, [stepMs]);
  return now;
}

/** Sun-phase glyph: a full sun by day, a sun on the horizon at dawn and dusk, a moon at night. Uses currentColor. */
export function PhaseIcon({ phase, size = 16, className = "" }: { phase: Phase | "auto"; size?: number; className?: string }) {
  const s = { fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round" as const };
  return (
    <svg className={`sk-ico ${className}`} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      {phase === "night" && <path {...s} fill="currentColor" fillOpacity={0.14} d="M19.5 14.6A7.6 7.6 0 0 1 9.4 4.5a7.6 7.6 0 1 0 10.1 10.1z" />}
      {(phase === "noon" || phase === "morning" || phase === "afternoon") && (
        <>
          <circle {...s} fill="currentColor" fillOpacity={0.18} cx="12" cy="12" r="4.2" />
          {Array.from({ length: 8 }, (_, i) => {
            const a = (i * Math.PI) / 4, r0 = 7.2, r1 = phase === "noon" ? 9.8 : 9;
            return <line key={i} {...s} x1={+(12 + r0 * Math.cos(a)).toFixed(3)} y1={+(12 + r0 * Math.sin(a)).toFixed(3)} x2={+(12 + r1 * Math.cos(a)).toFixed(3)} y2={+(12 + r1 * Math.sin(a)).toFixed(3)} />;
          })}
        </>
      )}
      {(phase === "dawn" || phase === "dusk") && (
        <>
          <path {...s} fill="currentColor" fillOpacity={0.18} d="M7.2 16a4.8 4.8 0 0 1 9.6 0" />
          <line {...s} x1="3" y1="16" x2="21" y2="16" />
          <line {...s} x1="5.5" y1="19.5" x2="18.5" y2="19.5" opacity={0.45} />
          <line {...s} x1="12" y1="6.2" x2="12" y2="8.2" />
          <line {...s} x1="5.6" y1="9.6" x2="7" y2="11" />
          <line {...s} x1="18.4" y1="9.6" x2="17" y2="11" />
        </>
      )}
      {phase === "auto" && (
        <>
          <circle {...s} cx="12" cy="12" r="8" />
          <path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor" />
        </>
      )}
    </svg>
  );
}
