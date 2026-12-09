// The Board: every live HIP-3 market on the listed venues, with realized vol, last regular-session
// close, weekend/closed-session gap and the oracle-guard state.
//
// Data flow and Hyperliquid budget (all calls go through hl.ts' shared token bucket, 900 of 1200 weight/min):
//  - Snapshot: metaAndAssetCtxs per venue (weight 20 each), cached 10 s, refreshed by visitors and by a
//    15 s background poll (paused after 30 min without visitors). A venue that returns no live market
//    (e.g. every market delisted) is re-checked only every 5 min. Steady state ≈ 80–120 weight/min.
//  - Mark history: every snapshot records mark samples (kept 6 min) → move5m and staleSec for the guard.
//  - Vol: one candleSnapshot of 169 hourly candles per market (weight ≈ 23), cached 30 min, refreshed
//    in the background 4 at a time, highest open interest first; never-computed markets at "warm"
//    priority, refreshes at "low". ≈ 140 markets × 23 / 30 min ≈ 110 weight/min.
//  - lastClose: the close of the candle ending at the home-market close (1h candles when the close is
//    on the hour, else 15m), fetched once per market per session (weight 20) and kept until the next
//    session close. On boot, the hourly vol candles fill it for free when the close is on the hour.

import { PROTOCOL, VENUES } from "@/lib/brand";
import { classify, type Home } from "@/lib/classify";
import { guardTripped, realizedVol } from "@/lib/model";
import { futuresWeekendClose, lastSessionClose, lastWeekdayClose } from "@/lib/session";
import type { BoardMarket } from "@/lib/types";
import { closeAt, fetchCandles } from "./candles";
import { info, num, sleep, type HlAssetCtx, type HlMeta, type Priority } from "./hl";

const SNAP_TTL = 10_000;
const POLL_MS = 15_000;
const EMPTY_DEX_RECHECK = 5 * 60_000;
const STALE_SNAP_OK = 2 * 60_000; // serve the last good snapshot this long if Hyperliquid fails
const VOL_TTL = 30 * 60_000;
const VOL_HOURS = 168;
const MIN_CANDLES = 12;
const CONCURRENCY = 4;
const IDLE_AFTER = 30 * 60_000;
const HISTORY_MS = 6 * 60_000;
const CLOSE_SETTLE_MS = 30_000; // wait this long after a close before reading its candle
const RETRY_MS = 2 * 60_000;
const H = 3_600_000;

type Base = Omit<BoardMarket, "lastClose" | "gap" | "vol" | "guard"> & { home: Home };
type Snap = { at: number; rows: Base[] };
type MarkHist = { s: { t: number; px: number }[]; px: number; ox?: number; changedAt: number };
type CloseEntry = { closeT: number; px: number | null; retryAt: number };

type BoardState = {
  snap: Snap | null;
  snapP: Promise<Snap> | null;
  dex: Map<string, { at: number; rows: Base[]; emptyUntil: number }>;
  marks: Map<string, MarkHist>;
  vol: Map<string, { at: number; vol: number | null }>;
  volP: Map<string, Promise<number | null>>;
  close: Map<string, CloseEntry>;
  closeP: Map<string, Promise<void>>;
  lastDemand: number;
  loops: boolean;
};

const DEFAULTS = (): BoardState => ({
  snap: null,
  snapP: null,
  dex: new Map(),
  marks: new Map(),
  vol: new Map(),
  volP: new Map(),
  close: new Map(),
  closeP: new Map(),
  lastDemand: 0,
  loops: false,
});

// One state per process (survives dev hot reloads, shared by every route bundle). The newest module
// evaluation owns the background loops; loops from an older evaluation see a new token and exit.
const g = globalThis as unknown as { __bellBoard?: BoardState; __bellBoardToken?: number };
const S: BoardState = (g.__bellBoard ??= DEFAULTS());
for (const [k, v] of Object.entries(DEFAULTS())) if (!(k in S)) (S as Record<string, unknown>)[k] = v;
S.loops = false;
let myToken = 0;
const alive = () => g.__bellBoardToken === myToken;

export const touchDemand = () => { S.lastDemand = Date.now(); };
const isIdle = () => Date.now() - S.lastDemand > IDLE_AFTER;

// ---------- snapshot ----------

async function loadDex(dex: string, priority: Priority): Promise<Base[]> {
  const res = await info<[HlMeta, HlAssetCtx[]]>({ type: "metaAndAssetCtxs", dex }, { priority, waitMs: priority === "fg" ? 6_000 : 20_000 });
  if (!Array.isArray(res) || !res[0]?.universe || !Array.isArray(res[1])) return [];
  const [meta, ctxs] = res;
  const rows: Base[] = [];
  meta.universe.forEach((u, i) => {
    const c = ctxs[i];
    if (!c || u.isDelisted) return;
    const markPx = num(c.markPx);
    const oi = num(c.openInterest) || 0;
    const vlm = num(c.dayNtlVlm) || 0;
    if (!(markPx > 0) || (oi <= 0 && vlm <= 0)) return;
    const id = u.name.includes(":") ? u.name : `${dex}:${u.name}`;
    const { cls, name, home } = classify(id);
    const prev = num(c.prevDayPx);
    rows.push({
      id,
      dex,
      symbol: id.slice(id.indexOf(":") + 1),
      name,
      cls,
      home,
      markPx,
      oraclePx: num(c.oraclePx) || markPx,
      change24h: prev > 0 ? markPx / prev - 1 : 0,
      oiUsd: oi * markPx,
      volume24hUsd: vlm,
      funding1h: num(c.funding) || 0,
      maxLeverage: u.maxLeverage,
    });
  });
  return rows;
}

async function loadSnapshot(priority: Priority): Promise<Snap> {
  const now = Date.now();
  const results = await Promise.allSettled(
    VENUES.map(async ({ dex }) => {
      const prev = S.dex.get(dex);
      if (prev && prev.emptyUntil > now) return { dex, rows: prev.rows, fresh: false };
      const rows = await loadDex(dex, priority);
      S.dex.set(dex, { at: Date.now(), rows, emptyUntil: rows.length ? 0 : Date.now() + EMPTY_DEX_RECHECK });
      return { dex, rows, fresh: true };
    }),
  );
  const at = Date.now();
  const rows: Base[] = [];
  let okCount = 0;
  results.forEach((r, i) => {
    if (r.status === "fulfilled") { okCount++; rows.push(...r.value.rows); return; }
    // a venue that failed: keep its last rows briefly
    const prev = S.dex.get(VENUES[i].dex);
    if (prev && at - prev.at < STALE_SNAP_OK) rows.push(...prev.rows);
  });
  if (!okCount) throw (results.find((r) => r.status === "rejected") as PromiseRejectedResult).reason;
  rows.sort((a, b) => b.oiUsd - a.oiUsd);
  recordMarks(rows, at);
  return { at, rows };
}

function recordMarks(rows: Base[], at: number) {
  for (const r of rows) {
    let h = S.marks.get(r.id);
    if (!h) { h = { s: [], px: r.markPx, ox: r.oraclePx, changedAt: at }; S.marks.set(r.id, h); }
    // fresh = the mark OR the oracle moved (a quiet weekend book with a live oracle is not a stale feed)
    if (r.markPx !== h.px || r.oraclePx !== h.ox) { h.px = r.markPx; h.ox = r.oraclePx; h.changedAt = at; }
    h.s.push({ t: at, px: r.markPx });
    while (h.s.length && h.s[0].t < at - HISTORY_MS) h.s.shift();
  }
}

function refresh(priority: Priority): Promise<Snap> {
  S.snapP ??= loadSnapshot(priority)
    .then((s) => { S.snap = s; return s; })
    .finally(() => { S.snapP = null; });
  return S.snapP;
}

async function snapshot(): Promise<Snap> {
  const now = Date.now();
  if (S.snap && now - S.snap.at < SNAP_TTL) return S.snap;
  try {
    return await refresh("fg");
  } catch (e) {
    if (S.snap && now - S.snap.at < STALE_SNAP_OK) return S.snap;
    throw e;
  }
}

// ---------- lastClose ----------

/** The close (ms epoch) `lastClose` refers to for this market right now, or null when not applicable. */
export function closeTimeFor(home: Home, now = Date.now()): number | null {
  const t = now - CLOSE_SETTLE_MS;
  let c: number | null;
  switch (home) {
    case "US": c = lastSessionClose(t); break;
    case "KRX": c = lastWeekdayClose(t, "Asia/Seoul", 15, 30); break;
    case "TSE": c = lastWeekdayClose(t, "Asia/Tokyo", 15, 30); break;
    case "HKEX": c = lastWeekdayClose(t, "Asia/Hong_Kong", 16, 0); break;
    case "SSE": c = lastWeekdayClose(t, "Asia/Shanghai", 15, 0); break;
    case "NSE": c = lastWeekdayClose(t, "Asia/Kolkata", 15, 30); break;
    case "FUT": c = futuresWeekendClose(t); break;
    default: c = null;
  }
  return c != null && Number.isFinite(c) ? c : null;
}

function needsClose(r: Base, now: number): number | null {
  const want = closeTimeFor(r.home, now);
  if (want == null) return null;
  const e = S.close.get(r.id);
  if (!e || e.closeT !== want) return want;
  if (e.px == null && now >= e.retryAt) return want;
  return null;
}

function loadClose(id: string, closeT: number, priority: Priority): Promise<void> {
  const k = `${id}@${closeT}`;
  const running = S.closeP.get(k);
  if (running) return running;
  const p = (async () => {
    const step = closeT % H === 0 ? H : 15 * 60_000;
    try {
      const candles = await fetchCandles(id, step === H ? "1h" : "15m", closeT - 3 * H, closeT, priority, 0);
      const px = closeAt(candles, closeT, step);
      S.close.set(id, { closeT, px, retryAt: Date.now() + RETRY_MS });
    } catch {
      const prev = S.close.get(id);
      if (!prev || prev.closeT !== closeT) S.close.set(id, { closeT, px: null, retryAt: Date.now() + RETRY_MS });
      else prev.retryAt = Date.now() + RETRY_MS;
    }
  })();
  S.closeP.set(k, p);
  return p.finally(() => S.closeP.delete(k));
}

// ---------- vol ----------

async function loadVol(r: Base, priority: Priority): Promise<number | null> {
  const running = S.volP.get(r.id);
  if (running) return running;
  const hit = S.vol.get(r.id);
  const p = (async () => {
    const end = Date.now();
    try {
      const candles = await fetchCandles(r.id, "1h", end - (VOL_HOURS + 2) * H, end, priority, 0);
      const closes = candles.map((c) => c.c).slice(-(VOL_HOURS + 1));
      const v = closes.length >= MIN_CANDLES ? realizedVol(closes, 1) : NaN;
      const vol = Number.isFinite(v) && v > 0 ? v : null;
      S.vol.set(r.id, { at: Date.now(), vol });
      // free lastClose from the same hourly candles when the close is on the hour
      const want = needsClose(r, Date.now());
      if (want != null && want % H === 0) {
        const px = closeAt(candles, want, H);
        if (px != null) S.close.set(r.id, { closeT: want, px, retryAt: 0 });
      }
      return vol;
    } catch {
      const vol = hit ? hit.vol : null;
      S.vol.set(r.id, { at: Date.now() - VOL_TTL + RETRY_MS, vol }); // retry in ~2 min
      return vol;
    }
  })();
  S.volP.set(r.id, p);
  try { return await p; } finally { S.volP.delete(r.id); }
}

// ---------- background loops ----------

function startLoops() {
  if (S.loops) return;
  S.loops = true;
  myToken = Math.random();
  g.__bellBoardToken = myToken;

  // 15 s mark poll (feeds move5m / staleSec even between visitors)
  void (async () => {
    while (alive()) {
      try {
        if (!isIdle() && (!S.snap || Date.now() - S.snap.at >= POLL_MS - 1_000)) await refresh("bg");
      } catch { /* next tick */ }
      await sleep(POLL_MS);
    }
  })();

  // vol + lastClose jobs
  void (async () => {
    while (alive()) {
      try {
        if (!S.snap) { await sleep(2_000); continue; }
        const now = Date.now();
        const rows = S.snap.rows; // OI-sorted
        const volCold = rows.filter((r) => !S.vol.has(r.id));
        const closeJobs = rows.map((r) => ({ r, t: needsClose(r, now) })).filter((x) => x.t != null) as { r: Base; t: number }[];
        if (isIdle() && !volCold.length) { await sleep(5_000); continue; }
        const volStale = rows.filter((r) => { const v = S.vol.get(r.id); return v && now - v.at > VOL_TTL; });
        const jobs: Promise<unknown>[] = [];
        const taken = new Set<string>();
        for (const r of volCold) { if (jobs.length >= CONCURRENCY) break; taken.add(r.id); jobs.push(loadVol(r, "warm")); }
        for (const { r, t } of closeJobs) {
          if (jobs.length >= CONCURRENCY) break;
          // a never-filled close is visible as a missing gap: warm; a session roll-over refresh: bg
          if (!taken.has(r.id)) { taken.add(r.id); jobs.push(loadClose(r.id, t, S.close.has(r.id) ? "bg" : "warm")); }
        }
        for (const r of volStale) { if (jobs.length >= CONCURRENCY) break; if (!taken.has(r.id)) { taken.add(r.id); jobs.push(loadVol(r, "low")); } }
        if (!jobs.length) { await sleep(5_000); continue; }
        await Promise.all(jobs);
      } catch {
        await sleep(5_000);
      }
    }
  })();
}

/** Start the snapshot poll and the vol / lastClose fill at server boot (call from instrumentation). */
export function warmBoard() {
  touchDemand();
  startLoops();
  void snapshot().catch(() => null);
}

// ---------- public ----------

function decorate(r: Base, now: number): BoardMarket {
  const { home: _home, ...base } = r; // eslint-disable-line @typescript-eslint/no-unused-vars
  const v = S.vol.get(r.id);
  const want = closeTimeFor(r.home, now);
  const ce = S.close.get(r.id);
  const lastClose = want != null && ce && ce.closeT === want && ce.px != null ? ce.px : null;
  const h = S.marks.get(r.id);
  let move5m = 0;
  let staleSec = 0;
  if (h && h.s.length) {
    const win = h.s.filter((s) => s.t >= now - 5 * 60_000);
    if (win.length >= 2) move5m = win[win.length - 1].px / win[0].px - 1;
    staleSec = Math.max(0, Math.round((now - h.changedAt) / 1000));
  }
  const markOracleGap = r.oraclePx > 0 ? Math.abs(r.markPx - r.oraclePx) / r.oraclePx : Infinity;
  const tripped = guardTripped(
    { mark: r.markPx, oracle: r.oraclePx, move5m, staleSec },
    { gap: PROTOCOL.guardMarkOracleGap, move: PROTOCOL.guardMove5m, stale: PROTOCOL.guardStaleSec },
  );
  return {
    ...base,
    lastClose,
    gap: lastClose != null ? r.markPx / lastClose - 1 : null,
    vol: v && v.vol != null && Number.isFinite(v.vol) ? v.vol : null,
    guard: { tripped, markOracleGap, move5m, staleSec },
  };
}

/** Every live market (OI-sorted) with vol, lastClose, gap and guard. Snapshot cached 10 s. */
export async function getBoard(): Promise<{ at: number; markets: BoardMarket[] }> {
  touchDemand();
  startLoops();
  const s = await snapshot();
  const now = Date.now();
  return { at: s.at, markets: s.rows.map((r) => decorate(r, now)) };
}

/** One market from the board, or null when the id is not listed. */
export async function getBoardMarket(id: string): Promise<BoardMarket | null> {
  const b = await getBoard();
  return b.markets.find((m) => m.id === id) ?? null;
}

