"use client";

/**
 * Live Hyperliquid market feed over one shared WebSocket (wss://api.hyperliquid.xyz/ws).
 *
 * - Subscriptions are ref-counted: any number of components can ask for the same stream; one wire subscription.
 * - Reconnects with backoff and re-subscribes everything. Pings every 15 s and reports round-trip latency.
 * - When the socket is down, the hooks fall back to the HTTP routes in /api/mkt so nothing goes blank.
 *
 * Hooks: useConn, useMids, useAssetCtx, useL2, useTrades, useLiveCandles.
 */

import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { usePoll, type Book, type Candle } from "./data";

const URL_WS = "wss://api.hyperliquid.xyz/ws";

export type ConnState = "connecting" | "live" | "down";
export type Conn = { state: ConnState; rtt: number | null; last: number };
export type Trade = { px: number; sz: number; side: "B" | "A"; time: number; tid: number };
export type AssetCtx = {
  coin: string; mark: number; mid: number | null; oracle: number; funding: number; oi: number; oiUsd: number;
  prevDay: number; change: number; dayVol: number; premium: number; impact: [number, number] | null;
};
/** Any Hyperliquid interval the candle stream supports. */
export type Iv = "1m" | "3m" | "5m" | "15m" | "30m" | "1h" | "2h" | "4h" | "8h" | "12h" | "1d" | "1w";
export const IV_MS: Record<Iv, number> = {
  "1m": 6e4, "3m": 18e4, "5m": 3e5, "15m": 9e5, "30m": 18e5, "1h": 36e5, "2h": 72e5, "4h": 144e5, "8h": 288e5, "12h": 432e5, "1d": 864e5, "1w": 6048e5,
};
export const ALL_IV = Object.keys(IV_MS) as Iv[];

type Sub = { type: string; coin?: string; interval?: string; nSigFigs?: number | null };
type Fn = (data: unknown) => void;

class Feed {
  private ws: WebSocket | null = null;
  private subs = new Map<string, { sub: Sub; fns: Set<Fn>; last: unknown }>();
  private connFns = new Set<(c: Conn) => void>();
  private conn: Conn = { state: "connecting", rtt: null, last: 0 };
  private tries = 0;
  private pingAt = 0;
  private timers: ReturnType<typeof setInterval>[] = [];
  private closed = false;

  start() {
    if (typeof window === "undefined") return;
    this.closed = false;
    this.open();
    this.timers.push(setInterval(() => this.ping(), 15000));
    // a socket that stops talking is treated as down
    this.timers.push(setInterval(() => { if (this.conn.state === "live" && Date.now() - this.conn.last > 35000) this.ws?.close(); }, 5000));
  }
  stop() {
    this.closed = true;
    this.timers.forEach(clearInterval);
    this.timers = [];
    this.ws?.close();
  }
  private set(p: Partial<Conn>) {
    this.conn = { ...this.conn, ...p };
    this.connFns.forEach((f) => f(this.conn));
  }
  private open() {
    if (this.closed) return;
    this.set({ state: this.tries ? "down" : "connecting" });
    let ws: WebSocket;
    try { ws = new WebSocket(URL_WS); } catch { this.retry(); return; }
    this.ws = ws;
    ws.onopen = () => {
      this.tries = 0;
      this.set({ state: "live", last: Date.now() });
      this.subs.forEach((s) => this.send({ method: "subscribe", subscription: s.sub }));
      this.ping();
    };
    ws.onmessage = (e) => {
      let j: { channel?: string; data?: unknown };
      try { j = JSON.parse(e.data as string); } catch { return; }
      const now = Date.now();
      if (j.channel === "pong") { this.set({ rtt: now - this.pingAt, last: now }); return; }
      this.conn.last = now;
      this.route(j.channel || "", j.data);
    };
    ws.onclose = () => { if (this.ws === ws) { this.ws = null; this.retry(); } };
    ws.onerror = () => ws.close();
  }
  private retry() {
    if (this.closed) return;
    this.tries++;
    this.set({ state: "down", rtt: null });
    setTimeout(() => this.open(), Math.min(15000, 600 * 2 ** Math.min(this.tries, 5)));
  }
  private send(m: unknown) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(m)); }
  private ping() { this.pingAt = Date.now(); this.send({ method: "ping" }); }

  private route(ch: string, data: unknown) {
    const d = data as Record<string, unknown> & unknown[];
    let match: (s: Sub) => boolean;
    if (ch === "allMids") match = (s) => s.type === "allMids";
    else if (ch === "l2Book") match = (s) => s.type === "l2Book" && s.coin === d.coin;
    else if (ch === "trades") { const c = (d as unknown as { coin: string }[])[0]?.coin; match = (s) => s.type === "trades" && s.coin === c; }
    else if (ch === "candle") match = (s) => s.type === "candle" && s.coin === d.s && s.interval === d.i;
    else if (ch === "activeAssetCtx") match = (s) => s.type === "activeAssetCtx" && s.coin === d.coin;
    else return;
    this.subs.forEach((s) => { if (match(s.sub)) { s.last = data; s.fns.forEach((f) => f(data)); } });
  }

  subscribe(sub: Sub, fn: Fn) {
    const key = JSON.stringify(sub);
    let s = this.subs.get(key);
    if (!s) {
      s = { sub, fns: new Set(), last: undefined };
      this.subs.set(key, s);
      this.send({ method: "subscribe", subscription: sub });
    } else if (s.last !== undefined && sub.type !== "trades" && sub.type !== "candle") {
      // late joiners get the latest snapshot straight away (trades/candles are accumulated by their hooks)
      const last = s.last;
      queueMicrotask(() => fn(last));
    }
    s.fns.add(fn);
    return () => {
      const cur = this.subs.get(key);
      if (!cur) return;
      cur.fns.delete(fn);
      if (!cur.fns.size) {
        this.subs.delete(key);
        this.send({ method: "unsubscribe", subscription: sub });
      }
    };
  }
  onConn(fn: (c: Conn) => void) {
    this.connFns.add(fn);
    fn(this.conn);
    return () => { this.connFns.delete(fn); };
  }
}

const Ctx = createContext<Feed | null>(null);

export function FeedProvider({ children }: { children: ReactNode }) {
  const feed = useMemo(() => new Feed(), []);
  useEffect(() => { feed.start(); return () => feed.stop(); }, [feed]);
  return <Ctx.Provider value={feed}>{children}</Ctx.Provider>;
}
const useFeed = () => {
  const f = useContext(Ctx);
  if (!f) throw new Error("feed hooks need <FeedProvider>");
  return f;
};

/** Socket state and round-trip latency (ms). */
export function useConn(): Conn {
  const feed = useFeed();
  const [c, setC] = useState<Conn>({ state: "connecting", rtt: null, last: 0 });
  useEffect(() => feed.onConn(setC), [feed]);
  return c;
}

/** Mid price of every Hyperliquid market, batched to at most one render per `ms`. */
export function useMids(ms = 250): Record<string, number> {
  const feed = useFeed();
  const [mids, setMids] = useState<Record<string, number>>({});
  useEffect(() => {
    let pend: Record<string, string> | null = null;
    let t: ReturnType<typeof setTimeout> | null = null;
    const flush = () => {
      t = null;
      if (!pend) return;
      const next: Record<string, number> = {};
      for (const k in pend) if (k[0] !== "@" && k[0] !== "#" && !k.includes(":")) next[k] = +pend[k];
      pend = null;
      setMids(next);
    };
    const off = feed.subscribe({ type: "allMids" }, (d) => {
      pend = { ...(pend ?? {}), ...(d as { mids: Record<string, string> }).mids };
      if (!t) t = setTimeout(flush, ms);
    });
    // Hyperliquid's allMids stream only publishes every several seconds, so also poll the info endpoint
    // (CORS-enabled) to keep marks fresh for the market list and the paper engine.
    let dead = false;
    const poll = async () => {
      if (document.hidden) return;
      try {
        const r = await fetch("https://api.hyperliquid.xyz/info", { method: "POST", headers: { "content-type": "application/json" }, body: '{"type":"allMids"}', signal: AbortSignal.timeout(4000) });
        if (!r.ok || dead) return;
        pend = { ...(pend ?? {}), ...((await r.json()) as Record<string, string>) };
        if (!t) t = setTimeout(flush, ms);
      } catch { /* the socket keeps going */ }
    };
    poll();
    const pid = setInterval(poll, 1500);
    return () => { dead = true; off(); clearInterval(pid); if (t) clearTimeout(t); };
  }, [feed, ms]);
  return mids;
}

/** Mark, oracle, funding, OI and 24h stats for one market, updated as Hyperliquid publishes them. */
export function useAssetCtx(coin: string): AssetCtx | null {
  const feed = useFeed();
  const [v, setV] = useState<AssetCtx | null>(null);
  useEffect(() => {
    setV(null);
    return feed.subscribe({ type: "activeAssetCtx", coin }, (d) => {
      const x = d as { coin: string; ctx: Record<string, string | string[] | null> };
      const c = x.ctx;
      const mark = +(c.markPx as string), prev = +(c.prevDayPx as string), oi = +(c.openInterest as string);
      const imp = c.impactPxs as string[] | null;
      setV({
        coin: x.coin, mark, mid: c.midPx ? +(c.midPx as string) : null, oracle: +(c.oraclePx as string), funding: +(c.funding as string),
        oi, oiUsd: oi * mark, prevDay: prev, change: prev ? mark / prev - 1 : 0, dayVol: +(c.dayNtlVlm as string),
        premium: +((c.premium as string) || 0), impact: imp ? [+imp[0], +imp[1]] : null,
      });
    });
  }, [feed, coin]);
  return v && v.coin === coin ? v : null;
}

/**
 * L2 book. `sig` groups prices to that many significant figures (2–5, Hyperliquid's own aggregation);
 * null is full precision. Falls back to HTTP polling while the socket is down.
 */
export function useL2(coin: string, sig: number | null = null, depth = 20): Book | null {
  const feed = useFeed();
  const conn = useConn();
  const [v, setV] = useState<(Book & { sig: number | null }) | null>(null);
  useEffect(() => {
    setV(null);
    return feed.subscribe({ type: "l2Book", coin, nSigFigs: sig }, (d) => {
      const x = d as { coin: string; time: number; levels: { px: string; sz: string; n: number }[][] };
      const side = (l: { px: string; sz: string; n: number }[] = []) => l.slice(0, depth).map((q) => ({ px: +q.px, sz: +q.sz, n: q.n }));
      setV({ coin: x.coin, time: x.time, bids: side(x.levels[0]), asks: side(x.levels[1]), sig });
    });
  }, [feed, coin, sig, depth]);
  const poll = usePoll<Book>(conn.state === "down" ? `/api/mkt/book?coin=${encodeURIComponent(coin)}` : null, 1500);
  if (v && v.coin === coin && v.sig === sig) return v;
  return poll && poll.coin === coin ? poll : null;
}

/** Public trade tape, newest first. */
export function useTrades(coin: string, max = 80): Trade[] {
  const feed = useFeed();
  const [v, setV] = useState<{ coin: string; list: Trade[] }>({ coin, list: [] });
  useEffect(() => {
    setV({ coin, list: [] });
    return feed.subscribe({ type: "trades", coin }, (d) => {
      const fresh = (d as { px: string; sz: string; side: "B" | "A"; time: number; tid: number }[])
        .map((t) => ({ px: +t.px, sz: +t.sz, side: t.side, time: t.time, tid: t.tid }))
        .sort((a, b) => b.time - a.time);
      setV((cur) => {
        const seen = new Set(cur.coin === coin ? cur.list.map((t) => t.tid) : []);
        const add = fresh.filter((t) => !seen.has(t.tid));
        return { coin, list: [...add, ...(cur.coin === coin ? cur.list : [])].slice(0, max) };
      });
    });
  }, [feed, coin, max]);
  return v.coin === coin ? v.list : [];
}

/** Candles: an HTTP snapshot of the last `n` bars, then the live bar streamed over the socket. */
export function useLiveCandles(coin: string, iv: Iv, n = 300): Candle[] | null {
  const feed = useFeed();
  const key = `${coin}:${iv}:${n}`;
  const [v, setV] = useState<{ key: string; list: Candle[] } | null>(null);
  const live = useRef<Candle[]>([]);
  useEffect(() => {
    let dead = false;
    live.current = [];
    setV(null);
    const merge = (base: Candle[], add: Candle[]) => {
      const m = new Map(base.map((c) => [c.t, c]));
      add.forEach((c) => m.set(c.t, c));
      return [...m.values()].sort((a, b) => a.t - b.t).slice(-n);
    };
    fetch(`/api/mkt/candles?coin=${encodeURIComponent(coin)}&interval=${iv}&n=${n}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { candles: Candle[] } | null) => { if (!dead && j) setV((cur) => ({ key, list: merge(j.candles, cur?.key === key ? cur.list : live.current) })); })
      .catch(() => {});
    const off = feed.subscribe({ type: "candle", coin, interval: iv }, (d) => {
      const k = d as { t: number; o: string; h: string; l: string; c: string; v: string };
      const c = { t: k.t, o: +k.o, h: +k.h, l: +k.l, c: +k.c, v: +k.v };
      live.current = merge(live.current, [c]);
      setV((cur) => (cur && cur.key === key ? { key, list: merge(cur.list, [c]) } : cur));
    });
    return () => { dead = true; off(); };
  }, [feed, coin, iv, n, key]);
  return v && v.key === key ? v.list : null;
}
