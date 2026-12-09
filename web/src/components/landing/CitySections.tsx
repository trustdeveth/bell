"use client";

import TokenLogo from "@/components/brand/TokenLogo";
import { BRAND } from "@/lib/brand";
import { classify } from "@/lib/classify";
import { fmtPx, fmtUsd } from "@/lib/model";
import type { BoardMarket } from "@/lib/types";
import { Delta, Guard, Head, MarketTile, Pending, Sky, Src } from "./Bits";
import { useLanding, useNow } from "./data";
import { CityClock } from "./WorldClock";
import { cityById, elevAtLocal, fmtElev, tzName, utcHHMM, type City, type SkyKey } from "./time";

/** "09:00 JST · 00:00 UTC · sun +17.9° at Tokyo" — computed for today from the real sun. */
export function Stamp({ city, at, tzLabel, word }: { city: City; at: string; tzLabel: string; word: string }) {
  const now = useNow(60_000);
  const e = now ? elevAtLocal(now, city, at) : null;
  return (
    <>
      <b>{at} {tzLabel}</b>
      <span>{e ? `${utcHHMM(e.t)} UTC` : "—"}</span>
      <span>{word}</span>
      <span className="ld-stamp-sun">sun {e ? fmtElev(e.elev) : "—"} at {city.name} today</span>
    </>
  );
}

const ASIA_FEATURED = ["SKHX", "SMSN", "KIOXIA", "JP225", "SOFTBANK"];
const ASIA = new Set(["KRX", "TSE", "HKEX", "SSE", "NSE"]);

export function TokyoSection({ prev, next }: { prev: SkyKey; next: SkyKey }) {
  const { board, top } = useLanding();
  const now = useNow(1000);
  const city = cityById("tokyo");
  const by = new Map(top.map((m) => [m.symbol, m]));
  const feat = ASIA_FEATURED.map((s) => by.get(s)).filter(Boolean) as BoardMarket[];
  const rest = top.filter((m) => ASIA.has(classify(m.id).home) && !ASIA_FEATURED.includes(m.symbol)).slice(0, 10);
  const asiaVol = top.filter((m) => ASIA.has(classify(m.id).home)).reduce((s, m) => s + (m.volume24hUsd || 0), 0);
  return (
    <Sky id="tokyo" sky="dawn" prev={prev} next={next} scene="tokyo" side="right" scale={0.85} hour={0} glow={[14, 92]} label="Tokyo">
      <div className="ld-in">
        <div className="ld-row2">
          <div className="ld-row2-copy">
            <Head
              phase="dawn"
              stamp={<Stamp city={city} at="09:00" tzLabel="JST" word="Asia opens" />}
              title={<>The day starts<br />in Tokyo.</>}
              sub="The first bell rings in Asia while New York sleeps. Korean memory makers, Japanese chips and the Japan 225 move first, and their Hyperliquid perps move with them, every hour of the week."
            />
            <div className="ld-city-side" data-reveal>
              <CityClock city={city} now={now} big />
              <div className="ld-kv ld-card">
                <div><span>Asian markets on the board</span><b className="num">{board.data ? top.filter((m) => ASIA.has(classify(m.id).home)).length : "—"}</b></div>
                <div><span>Their 24h volume</span><b className="num">{board.data ? fmtUsd(asiaVol) : "—"}</b></div>
              </div>
            </div>
          </div>
        </div>
        <div className="ld-tiles is-5" data-reveal>
            {feat.length ? feat.map((m, i) => <MarketTile key={m.id} m={m} size={i < 2 ? "lg" : "md"} />) : <Pending n={5} error={board.error} loading={board.loading} />}
        </div>
        <div className="ld-chips" data-reveal>
          <span className="ld-label num">Also live from Asia</span>
          {rest.map((m) => (
            <a key={m.id} className="ld-chipm" href={`/app/m/${encodeURIComponent(m.id)}`}>
              <TokenLogo coin={m.id} size={18} /><b className="num">{m.symbol}</b><Delta v={m.change24h} />
            </a>
          ))}
          <Src source="Hyperliquid" at={board.data?.at} error={board.error} />
        </div>
      </div>
    </Sky>
  );
}

const LONDON_GROUPS = [
  { k: "Metals", cls: "metal", order: ["GOLD", "SILVER", "PLATINUM", "PALLADIUM", "COPPER"] },
  { k: "Energy", cls: "energy", order: ["CL", "BRENTOIL", "NATGAS", "HO"] },
  { k: "Currencies", cls: "fx", order: ["EUR", "GBP", "JPY"] },
] as const;

export function LondonSection({ prev, next }: { prev: SkyKey; next: SkyKey }) {
  const { board, top } = useLanding();
  const now = useNow(1000);
  const city = cityById("london");
  return (
    <Sky id="london" sky="morning" prev={prev} next={next} scene="london" side="left" scale={0.85} hour={8} glow={[22, 30]} label="London">
      <div className="ld-in">
        <div className="ld-row2 is-rev">
          <div className="ld-row2-copy">
            <Head
              phase="morning"
              stamp={<Stamp city={city} at="08:00" tzLabel={tzName(now, city.tz, "GMT")} word="London opens" />}
              title={<>London sets<br />the price of things.</>}
              sub="Mid-morning in Europe is when metals, energy and currencies trade deepest. Gold, crude and the euro run on the same 24/7 perps, so the same token logic covers them: long or short, 1x to 3x."
            />
            <div className="ld-city-side" data-reveal>
              <CityClock city={city} now={now} big />
              <p className="ld-note num">Metals, energy and FX underlyings pause only from Friday 17:00 to Sunday 18:00 New York time. Their perps do not pause at all.</p>
            </div>
          </div>
        </div>
        <div className="ld-grp3" data-reveal>
          {LONDON_GROUPS.map((g) => {
            const ms = top.filter((m) => m.cls === g.cls).sort((a, b) => idx(g.order, a.symbol) - idx(g.order, b.symbol));
            return (
              <div className="ld-grp ld-card" key={g.k}>
                <div className="ld-grp-h"><span className="ld-label num">{g.k}</span><span className="num">{ms.length || "—"} live</span></div>
                <ul>
                  {ms.length ? ms.map((m) => (
                    <li key={m.id}>
                      <a href={`/app/m/${encodeURIComponent(m.id)}`}>
                        <TokenLogo coin={m.id} size={24} />
                        <span className="ld-grp-n"><b className="num">{m.symbol}</b><em>{m.name}</em></span>
                        <span className="ld-grp-px num">{fmtPx(m.markPx)}</span>
                        <Delta v={m.change24h} />
                      </a>
                    </li>
                  )) : <li className="ld-wait num">{board.error && !board.loading ? "Feed unavailable · retrying" : "Reading Hyperliquid…"}</li>}
                </ul>
              </div>
            );
          })}
        </div>
      </div>
    </Sky>
  );
}
const idx = (arr: readonly string[], s: string) => { const i = arr.indexOf(s); return i < 0 ? 99 : i; };

const N_ROWS = 14;

export function NewYorkSection({ prev, next }: { prev: SkyKey; next: SkyKey }) {
  const { board, top } = useLanding();
  const now = useNow(1000);
  const city = cityById("newyork");
  const us = top.filter((m) => classify(m.id).home === "US" && (m.cls === "stock" || m.cls === "index"));
  const idxs = ["SP500", "XYZ100"].map((s) => us.find((m) => m.symbol === s)).filter(Boolean) as BoardMarket[];
  const rows = us.filter((m) => !idxs.includes(m)).slice(0, N_ROWS);
  const vol = us.reduce((s, m) => s + (m.volume24hUsd || 0), 0);
  const oi = us.reduce((s, m) => s + (m.oiUsd || 0), 0);
  return (
    <Sky id="newyork" sky="noon" prev={prev} next={next} scene="newyork" side="right" scale={0.7} dim={0.5} hour={17} glow={[50, 0]} label="New York">
      <div className="ld-in">
        <div className="ld-row2">
          <div className="ld-row2-copy">
          <Head
            phase="noon"
            stamp={<Stamp city={city} at="12:00" tzLabel={tzName(now, city.tz, "ET")} word="New York midday" />}
            title={<>High noon<br />on Wall Street.</>}
            sub="The deepest hours of the day: Tokyo has closed, London is closing, and US stocks and indices carry the volume. Here is the US board right now, from Hyperliquid, ranked by 24h volume."
          />
          <div className="ld-city-side" data-reveal>
            <CityClock city={city} now={now} big />
            <div className="ld-kv ld-card">
              <div><span>US stocks and indices</span><b className="num">{board.data ? us.length : "—"}</b></div>
              <div><span>24h volume</span><b className="num">{board.data ? fmtUsd(vol) : "—"}</b></div>
              <div><span>Open interest</span><b className="num">{board.data ? fmtUsd(oi) : "—"}</b></div>
            </div>
          </div>
          </div>
        </div>

        <div className="ld-nyb ld-card is-solid" data-reveal>
          <div className="ld-nyb-top">
            <span className="ld-label num">US board · top {N_ROWS} by 24h volume</span>
            <Src source="Hyperliquid" at={board.data?.at} error={board.error} />
          </div>
          {idxs.length > 0 && (
            <div className="ld-nyb-idx">
              {idxs.map((m) => (
                <a key={m.id} href={`/app/m/${encodeURIComponent(m.id)}`} className="ld-nyb-ix">
                  <TokenLogo coin={m.id} size={28} />
                  <span><b className="num">{m.symbol}</b><em>{m.name}</em></span>
                  <span className="num ld-nyb-ixpx">{fmtPx(m.markPx)}</span>
                  <Delta v={m.change24h} />
                  <span className="ld-nyb-ixg num">gap <Delta v={m.gap} /></span>
                </a>
              ))}
            </div>
          )}
          <div className="ld-tbl" role="table" aria-label="US markets">
            <div className="ld-tbl-r is-h num" role="row">
              <span role="columnheader">Market</span>
              <span role="columnheader" className="r">Mark</span>
              <span role="columnheader" className="r">24h</span>
              <span role="columnheader" className="r c-gap">vs last close</span>
              <span role="columnheader" className="r c-oi">Open interest</span>
              <span role="columnheader" className="r c-vol">Volume 24h</span>
              <span role="columnheader" className="c-st">Status</span>
            </div>
            {rows.length ? rows.map((m) => (
              <a className="ld-tbl-r" role="row" key={m.id} href={`/app/m/${encodeURIComponent(m.id)}`}>
                <span role="cell" className="c-sym"><TokenLogo coin={m.id} size={24} /><b className="num">{m.symbol}</b><em>{m.name !== m.symbol ? m.name : ""}</em></span>
                <span role="cell" className="r num">{fmtPx(m.markPx)}</span>
                <span role="cell" className="r"><Delta v={m.change24h} /></span>
                <span role="cell" className="r c-gap"><Delta v={m.gap} /></span>
                <span role="cell" className="r c-oi num">{fmtUsd(m.oiUsd)}</span>
                <span role="cell" className="r c-vol num">{fmtUsd(m.volume24hUsd)}</span>
                <span role="cell" className="c-st"><Guard m={m} /></span>
              </a>
            )) : <Pending n={6} error={board.error} loading={board.loading} cls="ld-tbl-r" />}
          </div>
          <div className="ld-nyb-foot">
            <span className="num">Mark = Hyperliquid perp mark · vs last close = mark against the last NYSE regular-session close · GUARD = mint and redeem paused by the oracle guard</span>
            <a className="ld-btn is-sun is-sm" href={BRAND.links.app}>Open the full board →</a>
          </div>
        </div>
      </div>
    </Sky>
  );
}
