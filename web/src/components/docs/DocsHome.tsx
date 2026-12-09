import Link from "next/link";
import { BRAND, TIERS } from "@/lib/brand";
import { DOCS, DOCS_EDITED, DOC_GROUPS, DOC_SLUGS, boardNo } from "./content";
import { N, TIER_RANGE, pct, short } from "./content/numbers";
import { HomeSearchButton } from "./HomeSearch";
import TimeBar from "@/components/sky/TimeBar";

const GROUP_BLURB: Record<string, string> = {
  start: "What BELL is, the first mint, and the words used everywhere.",
  markets: "HIP-3 stock perps, the live board and the weekend gap.",
  tokens: "Long and short tokens, vaults, mint and redeem, decay.",
  safety: "The oracle guard, NAV posts, caps and the trust model.",
  token: "Supply, the four holding tiers, the fee burn and what $BELL is not.",
  dev: "Public JSON routes, the contracts and the network.",
  help: "Short answers to the questions people ask first.",
};

const HOW = [
  { t: "Pick a market", d: "Stocks, indices, metals, energy or FX, live on Hyperliquid's HIP-3 perps, open every hour of the week." },
  { t: "Mint a long or short token", d: `Pay USDC, get tokens at NAV. Long or short, ${N.levs}. Fee ${TIER_RANGE} each way by $BELL tier.` },
  { t: "Hold 24/7, redeem anytime", d: `The vault keeps the perp at target leverage, rebalancing daily at ${N.rebalance}. Redeem for USDC at NAV whenever you want.` },
];

export default function DocsHome() {
  return (
    <div className="dh">
      <section className="dh-hero">
        <div className="dh-intro">
          <div className="dh-k num">
            <span className="dh-k-sec">Docs</span>
            <span className="dh-k-r">{DOC_SLUGS.length} pages · updated {DOCS_EDITED}</span>
          </div>
          <h1 className="dh-title" aria-label={`What is ${BRAND.project}?`}>{`What is ${BRAND.project}?`.split(" ").map((w, i) => <span key={i} className="dh-w" aria-hidden="true" style={{ "--i": i } as React.CSSProperties}>{w}{" "}</span>)}</h1>
          <div className="dh-what">
            <p><b>{BRAND.project} gives you long or short exposure to stocks, indices, metals and FX at 1x, 2x or 3x, 24 hours a day, 7 days a week.</b></p>
            <p>Each exposure is a plain ERC-20 token on {BRAND.chain}, backed by a vault that holds a real Hyperliquid perp position, and you mint or redeem it with USDC at its fair value (NAV).</p>
            <p>Use it to act on news when Wall Street is closed, to short as easily as you go long, and to hold leverage without a margin account or a liquidation price.</p>
          </div>
          <div className="dh-cta">
            <Link href="/docs/overview" className="dh-btn is-sun">Read the overview</Link>
            <Link href="/docs/quickstart" className="dh-btn">Quickstart</Link>
            <Link href="/docs/tokenomics" className="dh-btn">Tokenomics</Link>
            <HomeSearchButton />
          </div>
        </div>
        <aside className="dh-card" aria-label="Key numbers">
          <div className="dh-card-k num"><span>Key numbers</span><span>{BRAND.chain} · {BRAND.chainId}</span></div>
          <dl className="dh-card-grid">
            <div><dt>Leverage</dt><dd className="num">{N.levs}</dd></div>
            <div><dt>Management fee</dt><dd className="num">{N.mgmtFee}</dd></div>
            <div><dt>Rebalance</dt><dd className="num">{N.rebalance}</dd></div>
            <div><dt>Drift band</dt><dd className="num">{N.drift}</dd></div>
            <div><dt>Guard gap</dt><dd className="num">{N.guardGap}</dd></div>
            <div><dt>Cap per token</dt><dd className="num">{N.cap}</dd></div>
          </dl>
          <div className="dh-tiers">
            <div className="dh-tiers-k"><span>$BELL tier</span><span>Hold</span><span>Fee</span><span>Max</span></div>
            {TIERS.map((t) => (
              <div key={t.id} className="dh-tier"><b>{t.name}</b><span className="num">{short(t.hold)}</span><span className="num">{pct(t.fee)}</span><span className="num">{t.maxLev}x</span></div>
            ))}
            <Link href="/docs/tokenomics#tiers" className="dh-tiers-more">How tiers work →</Link>
          </div>
        </aside>
      </section>

      <section className="dh-how" aria-label="How it works">
        <h2 className="dh-sec-t">How it works</h2>
        <ol className="dh-how-l">
          {HOW.map((h, i) => (
            <li key={h.t}>
              <span className="dh-how-n num">{i + 1}</span>
              <b>{h.t}</b>
              <p>{h.d}</p>
            </li>
          ))}
        </ol>
      </section>

      <TimeBar className="dh-dial" />

      <h2 className="dh-sec-t">Browse the docs</h2>
      <section className="dh-groups" aria-label="Sections">
        {DOC_GROUPS.map((g) => (
          <div key={g.id} className="dh-g">
            <Link href={`/docs/${g.slugs[0]}`} className="dh-g-h">
              <span className="dh-g-n num">§ {boardNo(g.slugs[0])}</span>
              <span className="dh-g-c num">{g.slugs.length} {g.slugs.length === 1 ? "page" : "pages"}</span>
              <b className="dh-g-t">{g.label}</b>
              <span className="dh-g-s">{GROUP_BLURB[g.id]}</span>
            </Link>
            <ul className="dh-g-pages">
              {g.slugs.map((s) => <li key={s}><Link href={`/docs/${s}`}><span className="num">{boardNo(s)}</span>{DOCS[s].title}</Link></li>)}
            </ul>
          </div>
        ))}
      </section>

      <section className="dh-api">
        <div>
          <div className="dh-api-k num">For builders</div>
          <h2 className="dh-api-t">Public JSON for every number on the site</h2>
          <p className="dh-api-s">Markets, the weekend gap, candles, token NAV paths and chain status. Each route can be called live from the API reference.</p>
        </div>
        <div className="dh-api-r">
          {["/api/board", "/api/market/[id]", "/api/gaps", "/api/candles", "/api/status"].map((r) => (
            <Link key={r} href={`/docs/api#${r.split("/")[2]}`} className="dh-route num"><span>GET</span>{r}<i aria-hidden="true">→</i></Link>
          ))}
        </div>
      </section>
    </div>
  );
}
