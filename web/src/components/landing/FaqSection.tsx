"use client";

import { PROTOCOL, ROADMAP } from "@/lib/brand";
import { Head, Sky } from "./Bits";
import type { SkyKey } from "./time";

const pct = (v: number) => `${+(v * 100).toFixed(2)}%`;

const FAQ = [
  { q: "Do I own the stock?", a: "No. A BELL token is exposure to a Hyperliquid perpetual future on that stock, index, metal or currency, held by the token's vault. You get the price exposure. You do not get shares, votes or dividends." },
  { q: "Why does a 3x token lose value in a sideways market?", a: "Because it rebalances daily. It returns about three times each day's move, and losses compound faster than gains when the price chops back and forth. Over time that costs roughly ½(L²−L)σ²T. The decay calculator above shows the number for any market." },
  { q: "What happens over a weekend?", a: "The perps keep trading while Wall Street is closed, so the token NAV keeps moving too. On Monday the stock may open far from Friday's close; BELL holders have already been exposed to that move all weekend. The weekend gap board shows it live." },
  { q: "What is the oracle guard?", a: `A circuit breaker per market. Mint and redeem pause when the mark is more than ${pct(PROTOCOL.guardMarkOracleGap)} from the oracle, when the mark moves more than ${pct(PROTOCOL.guardMove5m)} in five minutes, or when prices go stale for ${PROTOCOL.guardStaleSec} seconds. It resumes on its own once prices are sane again.` },
  { q: "What happens if a venue has an incident?", a: "The guard pauses mint and redeem for the affected markets first. The vault keeps a 25% idle USDC buffer against margin calls, and 30% of all fees go to a reserve that covers tracking and oracle incidents. If a venue halts or delists a market, its tokens stop minting and holders redeem at the last valid NAV once the keeper can unwind the position." },
  { q: "Who controls the vault funds?", a: "The keeper's agent key can only trade. It cannot withdraw. In v1 the keeper posts NAV and moves USDC between Elysium and HyperCore; in v2 NAV is read on-chain through the HyperCore precompile." },
  { q: "What does it cost?", a: `${pct(PROTOCOL.mintFee)} to mint and ${pct(PROTOCOL.redeemFee)} to redeem, ${pct(PROTOCOL.passFee)} each way with the BELL Pass. No management fee. Perp funding and trading costs are paid inside the vault and show up in NAV.` },
];

export default function FaqSection({ prev, next }: { prev: SkyKey; next: SkyKey }) {
  return (
    <Sky id="faq" sky="predawn" prev={prev} next={next} scene="token" side="left" dim={0.25} hour={28.5} glow={[50, 100]} label="FAQ">
      <div className="ld-in">
        <Head phase="night" stamp={<><b>Before first light</b><span>the schedule</span><span>straight answers</span></>} title={<>The schedule.</>} />
        <ol className="ld-rm" data-reveal>
          {ROADMAP.map((p, i) => (
            <li key={p.phase} className={`ld-card${i === 0 ? " is-now" : ""}`}>
              <div className="ld-rm-h">
                <span className="ld-rm-no num">{p.phase}</span>
                <h3>{p.name}</h3>
                {i === 0 && <span className="ld-rm-now num"><i />Next up</span>}
              </div>
              <ul>{p.items.map((it) => <li key={it}>{it}</li>)}</ul>
            </li>
          ))}
        </ol>

        <div className="ld-faq">
          <h3 className="ld-h3" data-reveal>Questions,<br />answered straight.</h3>
          <div className="ld-faq-list" data-reveal>
            {FAQ.map((f, i) => (
              <details key={f.q} open={i === 0} className="ld-card">
                <summary><span className="num">{String(i + 1).padStart(2, "0")}</span>{f.q}<i aria-hidden="true" /></summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </div>
    </Sky>
  );
}
