"use client";

import TokenLogo from "@/components/brand/TokenLogo";
import { BASKETS } from "@/lib/brand";
import { fmtPct } from "@/lib/model";
import { Delta, Head, Sky, Src } from "./Bits";
import { sign, useLanding } from "./data";
import type { SkyKey } from "./time";

export default function BasketsSection({ prev, next }: { prev: SkyKey; next: SkyKey }) {
  const { board } = useLanding();
  const by = new Map((board.data?.markets ?? []).map((m) => [m.id, m]));
  return (
    <Sky id="baskets" sky="deep" prev={prev} next={next} scene="tokens" side="left" dim={0.4} hour={25.5} glow={[18, 0]} label="Baskets">
      <div className="ld-in">
        <Head
          phase="deep"
          stamp={<><b>01:30 UTC</b><span>between sessions</span><span>equal weight</span></>}
          title={<>One token,<br />a whole theme.</>}
          sub="Equal-weight baskets, rebalanced with the tokens. Hold a sector long or short at 1x to 3x without picking a single name."
          right={<Src source="Hyperliquid" at={board.data?.at} error={board.error} />}
        />
        <div className="ld-bk" data-reveal>
          {BASKETS.map((b) => {
            const ms = b.markets.map((id) => ({ id, m: by.get(id) }));
            const live = ms.filter((x) => x.m).map((x) => x.m!.change24h);
            const avg = live.length ? live.reduce((s, v) => s + v, 0) / live.length : NaN;
            const span = Math.max(0.01, ...live.map((v) => Math.abs(v)));
            return (
              <article className="ld-bk-c ld-card" key={b.id}>
                <div className="ld-bk-h">
                  <span className="ld-bk-sym num">b{b.id}</span>
                  <h3>{b.name}</h3>
                  <p>{b.blurb}</p>
                </div>
                <div className="ld-bk-avg">
                  <span className="ld-label num">Equal-weight 24h</span>
                  <b className={`num ${Number.isFinite(avg) ? sign(avg) : ""}`}>{Number.isFinite(avg) ? fmtPct(avg) : "—"}</b>
                </div>
                <ul>
                  {ms.map(({ id, m }) => (
                    <li key={id}>
                      <TokenLogo coin={id} size={18} />
                      <span className="num">{id.split(":")[1]}</span>
                      <span className="ld-bk-bar" aria-hidden="true">{m && <i className={m.change24h >= 0 ? "is-up" : "is-down"} style={{ width: `${(Math.abs(m.change24h) / span) * 50}%`, [m.change24h >= 0 ? "left" : "right"]: "50%" }} />}</span>
                      {m ? <Delta v={m.change24h} /> : <span className="num ld-na">{board.data ? "n/a" : "—"}</span>}
                    </li>
                  ))}
                </ul>
                <div className="ld-bk-n num">{b.markets.length} markets · {(100 / b.markets.length).toFixed(1)}% each</div>
              </article>
            );
          })}
        </div>
      </div>
    </Sky>
  );
}
