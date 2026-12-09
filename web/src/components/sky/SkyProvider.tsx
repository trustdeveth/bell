"use client";

// Day/night for BELL's SOLAR theme. The interface is lit by New York's real sun: day while it is dawn, morning, midday or
// afternoon in New York, night at dusk and night. A manual mode (auto / day / night) persists in localStorage.
// Sets html[data-sky="day"|"night"] and html[data-phase=<phase>]. Reusable by the app and the docs.
//
//   <SkyScript />   put it first in the layout: sets data-sky before paint (no flash).
//   <SkyProvider>   keeps it in sync every minute and exposes useSky().

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { skyPhase, type Phase } from "@/lib/sky";

export type SkyMode = "auto" | "day" | "night";
export type Sky = "day" | "night";
type Ctx = { sky: Sky; phase: Phase; auto: boolean; mode: SkyMode; setMode: (m: SkyMode) => void };

const KEY = "bell-sky";
const NY = { lat: 40.71, lon: -74.01 };
const DAY_PHASES: Phase[] = ["dawn", "morning", "noon", "afternoon"];
export const skyOf = (p: Phase): Sky => (DAY_PHASES.includes(p) ? "day" : "night");

const SkyCtx = createContext<Ctx>({ sky: "day", phase: "noon", auto: true, mode: "auto", setMode: () => {} });
export const useSky = () => useContext(SkyCtx);

function readMode(): SkyMode {
  try { const v = localStorage.getItem(KEY); return v === "day" || v === "night" ? v : "auto"; } catch { return "auto"; }
}

function apply(sky: Sky, phase: Phase) {
  const el = document.documentElement;
  el.dataset.sky = sky;
  el.dataset.phase = phase;
}

export function SkyProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<SkyMode>("auto");
  const [phase, setPhase] = useState<Phase>("noon");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setModeState(readMode());
    const tick = () => setPhase(skyPhase(new Date(), NY.lat, NY.lon));
    tick();
    setReady(true);
    const id = setInterval(tick, 60_000);
    const onStorage = (e: StorageEvent) => { if (e.key === KEY) setModeState(readMode()); };
    window.addEventListener("storage", onStorage);
    return () => { clearInterval(id); window.removeEventListener("storage", onStorage); };
  }, []);

  const sky: Sky = mode === "auto" ? skyOf(phase) : mode;
  // the tint phase follows the real sun in auto; a forced theme uses a representative phase
  const tint: Phase = mode === "auto" ? phase : mode === "night" ? "night" : "noon";

  useEffect(() => { if (ready) apply(sky, tint); }, [ready, sky, tint]);
  useEffect(() => () => {
    // leaving the app: hand the document back to the default (the landing sets its own skies)
    const el = document.documentElement;
    el.dataset.sky = "day";
    delete el.dataset.phase;
  }, []);

  const setMode = useCallback((m: SkyMode) => {
    setModeState(m);
    try { if (m === "auto") localStorage.removeItem(KEY); else localStorage.setItem(KEY, m); } catch { /* private mode */ }
  }, []);

  const value = useMemo(() => ({ sky, phase, auto: mode === "auto", mode, setMode }), [sky, phase, mode, setMode]);
  return <SkyCtx.Provider value={value}>{children}</SkyCtx.Provider>;
}

// Inline, dependency-free copy of the sun-elevation math in lib/sky.ts (NOAA low precision), run before paint.
const SCRIPT = `(function(){try{var R=Math.PI/180;function el(t,la,lo){var n=t/864e5+2440587.5-2451545,L=(280.46+.9856474*n)%360,g=((357.528+.9856003*n)%360)*R,l=(L+1.915*Math.sin(g)+.02*Math.sin(2*g))*R,e=(23.439-4e-7*n)*R,d=Math.asin(Math.sin(e)*Math.sin(l)),ra=Math.atan2(Math.cos(e)*Math.sin(l),Math.cos(l)),gm=(280.46061837+360.98564736629*n)%360,slo=(ra/R-gm)%360;if(slo>180)slo-=360;if(slo<-180)slo+=360;var a=la*R,c=(lo-slo)*R;return Math.asin(Math.sin(a)*Math.sin(d)+Math.cos(a)*Math.cos(d)*Math.cos(c))/R}var t=Date.now(),e=el(t,${NY.lat},${NY.lon}),up=el(t+6e5,${NY.lat},${NY.lon})>e,p=e<-6?"night":e<6?(up?"dawn":"dusk"):e<30?(up?"morning":"afternoon"):"noon",m=null;try{m=localStorage.getItem("${KEY}")}catch(x){}var s=m==="day"||m==="night"?m:(p==="night"||p==="dusk"?"night":"day"),h=document.documentElement;h.dataset.sky=s;h.dataset.phase=m==="night"?"night":m==="day"?"noon":p}catch(x){}})();`;

/**
 * Sets data-sky before first paint. On the server it renders an executable inline script; on the client (navigation) it
 * renders an inert data block, because React never runs inline scripts it creates and SkyProvider takes over anyway.
 */
export function SkyScript() {
  const server = typeof window === "undefined";
  return <script suppressHydrationWarning type={server ? undefined : "text/x-bell-sky"} dangerouslySetInnerHTML={{ __html: SCRIPT }} />;
}
