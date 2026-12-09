"use client";

import { useEffect, useRef } from "react";
import { CITIES } from "@/lib/sky";
import { LandingData, useNow } from "./data";
import { Motion } from "./Motion";
import Nav from "./Nav";
import { CxFooter, CxHero, CxHow, CxSessions, CxStack, CxTokenomics, CxTokens, CxWhy } from "./Compact";
import { phaseAt } from "./time";

/**
 * Compact landing, "high-altitude" theme: night-to-mist sky hero with drifting cloud fog and the live dashboard,
 * six short sections on mist paper (why, sessions, tokens, how, architecture, tokenomics), and the deep-blue footer with the 3D bell.
 * The cloud texture is preloaded; `.cx-ready` on the root fades the fog in and blurs the hero copy up.
 */
export default function Landing() {
  const now = useNow(60_000);
  const hero = now ? phaseAt(now, CITIES[2]) : "morning";
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    let done = false;
    const ready = () => {
      if (done) return;
      done = true;
      requestAnimationFrame(() => el.classList.add("cx-ready"));
    };
    const img = new Image();
    img.onload = ready;
    img.onerror = ready;
    img.src = "/textures/bell-clouds.webp";
    const t = window.setTimeout(ready, 1200);
    return () => window.clearTimeout(t);
  }, []);

  return (
    <LandingData>
      <div className="ld" ref={root}>
        <Nav />
        <CxHero phase={hero} />
        <main className="cx-main" data-dark="0">
          <CxWhy />
          <CxSessions />
          <CxTokens />
          <CxHow />
          <CxStack />
          <CxTokenomics />
        </main>
        <CxFooter />
        <Motion />
      </div>
    </LandingData>
  );
}
