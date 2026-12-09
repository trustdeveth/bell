"use client";

import TokenLogo from "@/components/brand/TokenLogo";
import { BRAND } from "@/lib/brand";
import { fmtPx } from "@/lib/model";
import type { Phase } from "@/lib/sky";
import type { BoardMarket } from "@/lib/types";
import { Delta, PhaseGlyph, Sky, Src } from "./Bits";
import { sessionLamp, useLanding, useNow } from "./data";
import { CityTriplet, SunDial } from "./WorldClock";
import type { SkyKey } from "./time";

const PHASE_WORD: Record<Phase, string> = { night: "Night", dawn: "Dawn", morning: "Morning", noon: "Midday", afternoon: "Afternoon", dusk: "Dusk" };

export default function Hero({ phase, next }: { phase: Phase; next: SkyKey }) {
  const { board, top } = useLanding();
  const now = useNow(1000);
  const count = board.data?.markets.length;
  const glow: [number, number] = phase === "noon" ? [76, 4] : phase === "morning" || phase === "afternoon" ? [84, 18] : phase === "night" ? [86, 12] : [80, 42];

  return (
    <Sky id="top" sky={phase} next={next} scene="now" side="right" scale={1} glow={glow} className="ld-hero" label="Now">
      <div className="ld-in ld-hero-in">
        <div className="ld-hero-copy">
          <div className="ld-hero-k num" data-reveal>
            <span className="ld-chip"><PhaseGlyph phase={phase} size={15} />{PHASE_WORD[phase]} in New York</span>
            <span>{count ? `${count} markets live` : "HIP-3 stock perps"} · on Elysium</span>
          </div>
          <h1 className="ld-h1" data-reveal>
            <span>Wall Street closes.</span>
            <span className="is-b">Bell doesn&rsquo;t.</span>
          </h1>
          <p className="ld-hero-sub" data-reveal>{BRAND.sub}</p>
          <div className="ld-ctas" data-reveal>
            <a className="ld-btn is-sun" href={BRAND.links.app}>Open the app <span aria-hidden="true">→</span></a>
            <a className="ld-btn is-ghost" href="#how">How it works</a>
          </div>
          <HeroStats />
        </div>

        <div className="ld-instr ld-card" data-reveal>
          <div className="ld-instr-h">
            <span className="ld-label num">World session clock</span>
            <span className="ld-instr-note num">Real sun position · live sessions</span>
          </div>
          <CityTriplet now={now} />
          <SunDial now={now} />
        </div>
      </div>

      <Ticker rows={top.slice(0, 16)} at={board.data?.at} error={board.error} loading={board.loading} />
    </Sky>
  );
}

const usdShort = (v: number) => (v >= 1e9 ? `$${(v / 1e9).toFixed(2)}B` : v >= 1e6 ? `$${(v / 1e6).toFixed(1)}M` : `$${Math.round(v).toLocaleString("en-US")}`);

/** Live strip under the CTAs: one bar divided by rules, real Hyperliquid numbers only. */
function HeroStats() {
  const { board } = useLanding();
  const ms = board.data?.markets;
  const oi = ms ? ms.reduce((a, m) => a + m.oiUsd, 0) : null;
  const vol = ms ? ms.reduce((a, m) => a + m.volume24hUsd, 0) : null;
  const ca: string = BRAND.ca;
  const lamp = sessionLamp(board.data?.session);
  const cells: [string, string, string?][] = [
    ["Markets", ms ? String(ms.length) : "…"],
    ["Open interest", oi != null ? usdShort(oi) : "…"],
    ["24h volume", vol != null ? usdShort(vol) : "…"],
    ["Wall Street", board.data ? lamp.word : "…", lamp.tone],
  ];
  return (
    <div className="ld-hstats" data-reveal>
      <div className="ld-hstats-row">
        {cells.map(([k, v, t]) => (
          <div key={k} className="ld-hstat">
            <span className="ld-hstat-k">{k}</span>
            <b className={`ld-hstat-v num${t ? ` is-${t}` : ""}`}>{v}</b>
          </div>
        ))}
      </div>
      <div className="ld-hstats-f num">
        <span className="ld-hstats-tk">{BRAND.ticker}</span>
        {ca ? <span>CA {ca.slice(0, 6)}…{ca.slice(-4)}</span> : <span>Fair launch on {BRAND.launchpad} · 0% team</span>}
        <Src source="Hyperliquid" at={board.data?.at} error={board.error} />
      </div>
    </div>
  );
}

function Ticker({ rows, at, error, loading }: { rows: BoardMarket[]; at?: number; error: string | null; loading: boolean }) {
  return (
    <div className="ld-tick" aria-label="Top markets by 24h volume">
      <div className="ld-tick-lab">
        <span className="num">Top by 24h volume</span>
        <Src source="Hyperliquid" at={at} error={error} />
      </div>
      <div className="ld-tick-track">
        {rows.length ? (
          <div className="ld-tick-run">
            {[0, 1].map((k) => (
              <div className="ld-tick-set" key={k} aria-hidden={k === 1}>
                {rows.map((m) => (
                  <a className="ld-tick-i" key={m.id + k} href={`/app/m/${encodeURIComponent(m.id)}`} tabIndex={k === 1 ? -1 : undefined}>
                    <TokenLogo coin={m.id} size={22} />
                    <b className="num">{m.symbol}</b>
                    <span className="num">{fmtPx(m.markPx)}</span>
                    <Delta v={m.change24h} />
                  </a>
                ))}
              </div>
            ))}
          </div>
        ) : (
          <div className="ld-tick-empty num">{error && !loading ? "Feed unavailable · retrying" : "Connecting to Hyperliquid…"}</div>
        )}
      </div>
    </div>
  );
}
