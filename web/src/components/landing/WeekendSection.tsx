"use client";

import TokenLogo from "@/components/brand/TokenLogo";
import { PROTOCOL } from "@/lib/brand";
import { fmtPct, fmtPx } from "@/lib/model";
import { lastSessionClose } from "@/lib/session";
import { Head, Sky, Src } from "./Bits";
import { countdown, useLanding, useNow } from "./data";
import type { SkyKey } from "./time";

const pct = (v: number) => `${+(v * 100).toFixed(2)}%`;

export default function WeekendSection({ prev, next }: { prev: SkyKey; next: SkyKey }) {
  const { gaps, board } = useLanding();
  const now = useNow(1000);
  const session = gaps.data?.session ?? board.data?.session;
  const open = session?.state === "open";
  const rows = (gaps.data?.rows ?? []).slice(0, 10);
  const max = Math.max(0.005, ...rows.map((r) => Math.abs(r.gap)));
  const last = now ? lastSessionClose(now) : NaN;
  const dark = session && !open && Number.isFinite(last) ? (session.nextOpen - last) / 3_600_000 : NaN;
  const since = now && Number.isFinite(last) ? (now - last) / 3_600_000 : NaN;

  return (
    <Sky id="weekend" sky="night" prev={prev} next={next} scene="weekend" side="right" dim={0.6} scale={0.8} hour={24} glow={[82, 6]} label="Weekend">
      <div className="ld-in">
        <Head
          phase="night"
          stamp={<><b>Fri 16:00 → Mon 09:30</b><span>New York</span><span>{Number.isFinite(dark) ? `${dark.toFixed(1)} hours without a bell` : "the weekend"}</span></>}
          title={<>Friday&rsquo;s close is<br />not the last word.</>}
          sub="When Wall Street stops, the perps keep trading. News lands on a Saturday and the price moves on Saturday. The weekend gap is how far each perp mark has moved since its last regular-session close, ranked live."
        />

        <div className="ld-wk" data-reveal>
          <div className="ld-wk-clock ld-card">
            <span className="ld-label num">{open ? "Wall Street closes in" : "Wall Street opens in"}</span>
            <div className="ld-wk-cd num">{session ? countdown(open ? session.nextClose : session.nextOpen, now) : "--:--:--"}</div>
            <dl className="num">
              <div><dt>Session</dt><dd>{session?.label ?? "—"}</dd></div>
              <div><dt>Since the last close</dt><dd>{Number.isFinite(since) ? `${since.toFixed(1)} h` : "—"}</dd></div>
              <div><dt>Perps</dt><dd className="up">Trading · 24/7</dd></div>
            </dl>
          </div>

          <div className="ld-gl ld-card">
            <div className="ld-gl-top">
              <span className="ld-label num">Biggest moves since the last close</span>
              <Src source="Hyperliquid" at={gaps.data?.at} error={gaps.error} />
            </div>
            {open && <p className="ld-note num">Wall Street is open now: the gap is measured against the previous regular-session close.</p>}
            <ol>
              {rows.length ? rows.map((r, i) => (
                <li key={r.id}>
                  <span className="ld-gl-n num">{String(i + 1).padStart(2, "0")}</span>
                  <TokenLogo coin={r.id} size={24} />
                  <b className="num ld-gl-s">{r.symbol}</b>
                  <span className="ld-gl-px num"><em>{fmtPx(r.lastClose)}</em> → {fmtPx(r.markPx)}</span>
                  <span className="ld-gl-bar" aria-hidden="true"><i className={r.gap >= 0 ? "is-up" : "is-down"} style={{ width: `${(Math.abs(r.gap) / max) * 100}%` }} /></span>
                  <b className={`num ld-gl-v ${r.gap >= 0 ? "up" : "down"}`}>{fmtPct(r.gap)}</b>
                </li>
              )) : <li className="ld-wait num">{gaps.error && !gaps.loading ? "The gap feed is unavailable right now. It retries every 15 seconds." : "Reading Hyperliquid marks and the last close…"}</li>}
            </ol>
          </div>
        </div>

        <Guard />
      </div>
    </Sky>
  );
}

function Guard() {
  const { board } = useLanding();
  const ms = board.data?.markets ?? [];
  const isQuiet = (m: (typeof ms)[number]) => m.guard.staleSec > PROTOCOL.guardStaleSec;
  const isGap = (m: (typeof ms)[number]) => m.guard.markOracleGap > PROTOCOL.guardMarkOracleGap;
  const isMove = (m: (typeof ms)[number]) => Math.abs(m.guard.move5m) > PROTOCOL.guardMove5m;
  const anomaly = ms.filter((m) => isGap(m) || isMove(m));
  const quiet = ms.filter((m) => isQuiet(m) && !isGap(m) && !isMove(m));
  const breakers = [
    { k: "Mark vs oracle", v: pct(PROTOCOL.guardMarkOracleGap), d: "Pause when the venue's mark drifts more than this from its oracle price.", n: ms.filter(isGap).length, tone: "down" },
    { k: "5-minute move", v: pct(PROTOCOL.guardMove5m), d: "Pause when the mark moves more than this within five minutes.", n: ms.filter(isMove).length, tone: "down" },
    { k: "Stale price", v: `${PROTOCOL.guardStaleSec}s`, d: "Pause when the price has not updated for this long. Quiet markets over the weekend land here.", n: ms.filter(isQuiet).length, tone: "amber" },
  ];
  return (
    <div className="ld-guard" id="safety">
      <header className="ld-subhead" data-reveal>
        <span className="ld-label num">Oracle guard · checked on every board refresh</span>
        <h3 className="ld-h3">Built for the bad night,<br />not the good day.</h3>
        <p className="ld-sub">HIP-3 venues set their own oracle prices. One oracle anomaly has already liquidated about $57M in seconds. BELL refuses to mint or redeem a market the moment its prices look wrong, so nobody trades against a broken price.</p>
      </header>

      <div className="ld-brk" data-reveal>
        {breakers.map((b, i) => (
          <div className="ld-brk-c ld-card" key={b.k}>
            <span className="ld-label num">Breaker {i + 1} · {b.k}</span>
            <b className="ld-brk-v num">{b.v}</b>
            <p>{b.d}</p>
            <span className="ld-brk-live num">
              <i className={`ld-dot is-${!board.data ? "muted" : b.n ? b.tone : "up"}`} aria-hidden="true" />
              {board.data ? `${b.n === 0 ? "No" : b.n} ${b.n === 1 ? "market" : "markets"} paused by this now` : "—"}
            </span>
          </div>
        ))}
        <div className="ld-brk-sum ld-card">
          <div className="ld-brk-top">
            <span className="ld-label num">Paused right now</span>
            <Src source="Hyperliquid" at={board.data?.at} error={board.error} />
          </div>
          <div className="ld-brk-pair">
            <div>
              <b className={`num ${!board.data ? "" : anomaly.length ? "down" : "up"}`}>{board.data ? anomaly.length : "—"}</b>
              <span><i className={`ld-dot is-${anomaly.length ? "down" : "up"}`} />Price anomaly<em>mark vs oracle, or a fast move</em></span>
            </div>
            <div>
              <b className="num is-amber">{board.data ? quiet.length : "—"}</b>
              <span><i className="ld-dot is-amber" />Quiet<em>no price updates</em></span>
            </div>
          </div>
          <span className="num ld-brk-of">{board.data ? `of ${ms.length} markets on the board` : board.error ? "feed unavailable" : "loading"}</span>
          <p className="ld-brk-foot">A frozen price is not a safe price. When a market stops updating, as many do while Wall Street is shut, BELL pauses its mint and redeem until fresh prices arrive. That pause is the guard doing its job.</p>
        </div>
      </div>

      <div className="ld-trust" data-reveal>
        <div className="ld-spec ld-card">
          <h4>NAV oracle bounds</h4>
          <dl className="num">
            <div><dt>Max NAV change per update</dt><dd>{pct(PROTOCOL.navMaxStep)}</dd></div>
            <div><dt>Max NAV age for mint / redeem</dt><dd>{PROTOCOL.navMaxAgeSec / 60} min</dd></div>
          </dl>
          <h4>Caps at launch</h4>
          <dl className="num">
            <div><dt>TVL cap per token</dt><dd>${(PROTOCOL.tokenTvlCapUsd / 1000).toFixed(0)}k</dd></div>
            <div><dt>Max leverage</dt><dd>{PROTOCOL.maxLeverage}x</dd></div>
            <div><dt>Idle margin buffer</dt><dd>{pct(PROTOCOL.marginBuffer)}</dd></div>
          </dl>
        </div>
        <div className="ld-spec ld-card is-wide">
          <h4>Trust model, plainly</h4>
          <ul>
            <li><b>v1 keeper.</b> A keeper posts NAV and runs vault trades with a trade-only agent key. That key can open and close positions. It cannot withdraw funds.</li>
            <li><b>v1 bridging.</b> Moving USDC between Elysium and HyperCore is keeper-operated.</li>
            <li><b>v2 on-chain NAV.</b> NAV is read on-chain through the HyperCore precompile, removing the keeper from pricing.</li>
            <li><b>Real risks.</b> Smart-contract, keeper, oracle and venue risk all exist. Tokens are exposure to Hyperliquid perps, not shares.</li>
          </ul>
        </div>
      </div>
    </div>
  );
}
