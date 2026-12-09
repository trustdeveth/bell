"use client";

import TokenLogo from "@/components/brand/TokenLogo";
import { PROTOCOL, tokenSymbol } from "@/lib/brand";
import { fmtPct } from "@/lib/model";
import { Delta, Head, Sky, Src } from "./Bits";
import { useLanding, useNow } from "./data";
import type { SkyKey } from "./time";

const pct = (v: number, d = 2) => `${(v * 100).toFixed(d).replace(/\.?0+$/, "")}%`;
const RB = PROTOCOL.rebalanceUtcHour;

const STEPS = [
  { no: "01", where: "Elysium", t: "Mint at NAV", d: `Send USDC to a token's vault and receive tokens at the current NAV. ${pct(PROTOCOL.mintFee)} fee, ${pct(PROTOCOL.passFee)} with the BELL Pass. No management fee.` },
  { no: "02", where: "HyperCore", t: "The vault holds the perp", d: `The vault's capital sits on HyperCore and holds the matching HIP-3 perp at the target leverage. ${pct(PROTOCOL.marginBuffer, 0)} stays as idle USDC margin buffer.` },
  { no: "03", where: "Keeper", t: "Rebalanced, trade-only", d: `Daily at ${String(RB).padStart(2, "0")}:00 UTC, and whenever leverage drifts more than ±${pct(PROTOCOL.driftBand, 0)} from target. The agent key can place trades. It cannot withdraw.` },
  { no: "04", where: "Elysium", t: "Redeem at NAV", d: `Burn tokens, receive USDC at NAV. ${pct(PROTOCOL.redeemFee)} fee. Mint and redeem refuse a NAV older than ${PROTOCOL.navMaxAgeSec / 60} minutes.` },
];

const EXAMPLES = [
  { side: "long" as const, lev: 1 },
  { side: "long" as const, lev: 3 },
  { side: "short" as const, lev: 2 },
];

export default function HowSection({ prev, next }: { prev: SkyKey; next: SkyKey }) {
  const { board, top } = useLanding();
  const now = useNow(1000);
  const nvda = top.find((m) => m.symbol === "NVDA");
  const utcH = now ? (now % 86_400_000) / 3_600_000 : null;
  const toRb = utcH == null ? null : (RB - utcH + 24) % 24;
  return (
    <Sky id="how" sky="afternoon" prev={prev} next={next} scene="tokens" side="right" dim={0.55} hour={20} glow={[88, 34]} label="Tokens">
      <div className="ld-in">
        <Head
          phase="afternoon"
          stamp={<><b>{String(RB).padStart(2, "0")}:00 UTC</b><span>15:00 New York</span><span>the daily rebalance</span></>}
          title={<>A token for every market.<br />Long or short, 1x to 3x.</>}
          sub="Each BELL token is a claim on a vault that holds a real Hyperliquid perp position. You mint and redeem against that vault at NAV on Elysium, around the clock."
        />

        <div className="ld-toks" data-reveal>
          {EXAMPLES.map((e) => {
            const s = tokenSymbol("NVDA", e.side, e.lev);
            const L = e.side === "long" ? e.lev : -e.lev;
            const day = nvda ? L * nvda.change24h : NaN;
            return (
              <div className={`ld-tokc ld-card is-${e.side}`} key={s}>
                <div className="ld-tokc-anat num" aria-label={s}>
                  <span className="is-p">{s[0]}</span><span className="is-s">NVDA</span>{e.lev > 1 && <span className="is-l">{e.lev}</span>}
                </div>
                <div className="ld-tokc-meta num">
                  <span className={`ld-side is-${e.side}`}>{e.side === "long" ? "LONG" : "SHORT"}</span>
                  <span>{e.lev}x</span>
                  <span className="ld-tokc-u"><TokenLogo coin="xyz:NVDA" size={16} /> xyz:NVDA</span>
                </div>
                <div className="ld-tokc-day">
                  <span className="num">≈ {L > 0 ? "" : "−"}{e.lev} × NVDA 24h {nvda ? <Delta v={nvda.change24h} /> : "—"}</span>
                  <b className={`num ${day > 0 ? "up" : day < 0 ? "down" : ""}`}>{nvda ? fmtPct(day) : "—"}</b>
                </div>
              </div>
            );
          })}
          <div className="ld-toks-key ld-card">
            <dl>
              <div><dt className="is-p num">b / s</dt><dd>b = long, s = short</dd></div>
              <div><dt className="is-s num">SYMBOL</dt><dd>the Hyperliquid market</dd></div>
              <div><dt className="is-l num">2 / 3</dt><dd>leverage; no suffix = 1x</dd></div>
            </dl>
            <p className="num">Daily moves shown are L × the underlying&rsquo;s 24h change, before fees and funding.</p>
            <Src source="Hyperliquid" at={board.data?.at} error={board.error} />
          </div>
        </div>

        <ol className="ld-flow" data-reveal>
          {STEPS.map((s, i) => (
            <li className="ld-flow-s ld-card" key={s.no}>
              <div className="ld-flow-h num"><span className="ld-flow-no">{s.no}</span><span className="ld-flow-w">{s.where}</span></div>
              <h3>{s.t}</h3>
              <p>{s.d}</p>
              {i === 2 && (
                <div className="ld-rb" aria-label={`Next rebalance in about ${toRb?.toFixed(1)} hours`}>
                  <div className="ld-rb-band">
                    <i className="ld-rb-mark" style={{ left: `${(RB / 24) * 100}%` }} />
                    {utcH != null && <i className="ld-rb-now" style={{ left: `${(utcH / 24) * 100}%` }} />}
                  </div>
                  <div className="ld-rb-lab num"><span>00</span><span>12</span><span>{String(RB).padStart(2, "0")}:00 rebalance</span><span>24 UTC</span></div>
                  <span className="ld-rb-next num">{toRb == null ? "—" : `next in ${Math.floor(toRb)}h ${String(Math.floor((toRb % 1) * 60)).padStart(2, "0")}m`}</span>
                </div>
              )}
            </li>
          ))}
        </ol>
      </div>
    </Sky>
  );
}
