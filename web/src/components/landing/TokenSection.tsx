"use client";

import BellMark from "@/components/brand/BellMark";
import { BRAND, FEE_SPLIT, PROTOCOL, TOKEN } from "@/lib/brand";
import { Head, Sky } from "./Bits";
import type { SkyKey } from "./time";

export default function TokenSection({ prev, next }: { prev: SkyKey; next: SkyKey }) {
  const pass = (PROTOCOL.passMinTokens / 1e6).toFixed(0);
  return (
    <Sky id="bell" sky="night" prev={prev} next={next} scene="token" side="right" dim={0.55} hour={27} glow={[78, 40]} label="$BELL">
      <div className="ld-in">
        <Head
          phase="night"
          stamp={<><b>{BRAND.ticker}</b><span>fixed supply</span><span>{TOKEN.launch.toLowerCase()}</span></>}
          title={<>Fees buy back<br />the bell.</>}
          sub="$BELL is the protocol token. Fixed supply, launched fairly, and every mint and redeem fee works for holders."
        />

        <div className="ld-tk">
          <div className="ld-tk-supply ld-card" data-reveal>
            <span className="ld-label num">Total supply · fixed</span>
            <b className="ld-tk-big num">1,000,000,000</b>
            <ul className="ld-tk-rows">
              {TOKEN.rows.map((r) => (
                <li key={r.label}>
                  <span className={`ld-tk-pct num${r.pct ? " is-on" : ""}`}>{r.pct}%</span>
                  <span><b>{r.label}</b>{r.note}</span>
                </li>
              ))}
            </ul>
            <div className="ld-tk-ca num">
              <span>{TOKEN.launch}</span>
              <span>CA · {BRAND.ca ? BRAND.ca : "Coming soon"}</span>
            </div>
          </div>

          <div className="ld-tk-side" data-reveal>
            <div className="ld-tk-fees ld-card">
              <span className="ld-label num">Where every fee goes</span>
              <div className="ld-fee" role="img" aria-label={FEE_SPLIT.map((f) => `${f.pct}% ${f.label}`).join(", ")}>
                {FEE_SPLIT.map((f, i) => (
                  <div key={f.label} className={`ld-fee-s is-${i}`} style={{ flexBasis: `${f.pct}%` }}><b className="num">{f.pct}%</b></div>
                ))}
              </div>
              <ul className="ld-fee-leg">
                {FEE_SPLIT.map((f, i) => <li key={f.label}><i className={`is-${i}`} />{f.label}</li>)}
              </ul>
            </div>

            <div className="ld-pass ld-card">
              <div className="ld-pass-mark"><BellMark size={72} /></div>
              <div>
                <span className="ld-label num">The BELL Pass</span>
                <h3>Hold {pass}M $BELL, halve your fees.</h3>
                <p className="num">Mint / redeem <s>{(PROTOCOL.mintFee * 100).toFixed(2)}%</s> <b>{(PROTOCOL.passFee * 100).toFixed(2)}%</b> each way. No management fee.</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Sky>
  );
}
