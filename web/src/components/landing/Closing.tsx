"use client";

import BellMark from "@/components/brand/BellMark";
import { BRAND } from "@/lib/brand";
import { useLanding, useNow } from "./data";
import { Sky, Src } from "./Bits";
import { SunDial } from "./WorldClock";
import type { SkyKey } from "./time";

export default function Closing({ prev }: { prev: SkyKey }) {
  const { status } = useLanding();
  const now = useNow(1000);
  const st = status.data;
  const links = [
    { label: "X", href: BRAND.links.x },
    { label: "Telegram", href: BRAND.links.telegram },
    { label: "GitHub", href: BRAND.links.github },
  ].filter((l) => l.href);
  return (
    <Sky id="close" sky="dawn" prev={prev} scene="now" side="center" dim={0.55} scale={0.9} hour={30} glow={[50, 70]} label="Dawn" className="ld-close">
      <div className="ld-in ld-close-in">
        <span className="ld-label num" data-reveal>And the sun comes up on Tokyo again</span>
        <h2 className="ld-close-t" data-reveal>The market<br />never closes.</h2>
        <div className="ld-ctas is-center" data-reveal>
          <a className="ld-btn is-sun" href={BRAND.links.app}>Open the app <span aria-hidden="true">→</span></a>
          <a className="ld-btn is-ghost" href={BRAND.links.docs}>Read the docs</a>
        </div>
        <div className="ld-close-dial ld-card" data-reveal><SunDial now={now} compact /></div>
      </div>

      <footer className="ld-foot">
        <div className="ld-in ld-foot-in">
          <div className="ld-foot-brand">
            <BellMark size={40} />
            <div>
              <b>{BRAND.project}</b>
              <span>{BRAND.slogan}</span>
            </div>
          </div>
          <div className="ld-foot-st num">
            <span className={`ld-st is-${!st ? (status.error ? "down" : "muted") : st.elysium.ok ? "up" : "down"}`}><i />Elysium {!st ? (status.error ? "unavailable" : "checking") : st.elysium.ok ? "online" : "degraded"}</span>
            <span>Block {st?.elysium.block != null ? st.elysium.block.toLocaleString("en-US") : "—"}</span>
            <span>Chain {st?.elysium.chainId ?? BRAND.chainId}</span>
            <span className={`ld-st is-${!st ? "muted" : st.hyperliquid.ok ? "up" : "down"}`}><i />Hyperliquid {!st ? "" : st.hyperliquid.ok ? "online" : "degraded"}</span>
            <Src source="Status" at={st?.at} error={status.error} />
          </div>
          <nav className="ld-foot-map" aria-label="Footer">
            <div><h4>Product</h4><a href={BRAND.links.app}>The Board</a><a href="/app/gaps">Weekend gap</a><a href="/app/baskets">Baskets</a><a href="/app/decay">Decay calculator</a></div>
            <div><h4>Protocol</h4><a href="/app/token">{BRAND.ticker}</a><a href="/app/clock">Session clock</a><a href="/app/portfolio">Portfolio</a><a href={BRAND.explorer} target="_blank" rel="noreferrer">Explorer</a></div>
            <div><h4>Resources</h4><a href={BRAND.links.docs}>Docs</a>{links.map((l) => <a key={l.label} href={l.href} target="_blank" rel="noreferrer">{l.label}</a>)}</div>
          </nav>
          <p className="ld-foot-legal">
            BELL tokens give leveraged exposure to Hyperliquid perpetual futures. They are not shares and carry no ownership, voting or dividend rights. Leveraged tokens lose value through daily rebalancing, can lose most of their value quickly, and carry smart-contract, keeper, oracle and venue risk. Market data from Hyperliquid. Sun positions from the NOAA solar formulas. Not available where prohibited.
          </p>
        </div>
      </footer>
    </Sky>
  );
}
