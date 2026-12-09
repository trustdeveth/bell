"use client";

/**
 * Chart panel: live Hyperliquid candles on one canvas, toolbar, levels from the ticket, alerts and quick actions.
 *
 * Site rule: no grid lines and no crosshair lines. Hovering shows the OHLC readout, a price pill on the right axis and a
 * time pill on the bottom axis, and lifts the hovered candle. Lines drawn: the live price, ticket levels, price alerts.
 *
 * Drawing runs outside React: a small engine object holds the view (zoom/pan), the series and the hover point, and
 * repaints on requestAnimationFrame only when something changed. React renders the toolbar, readout and menus.
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { emit, useOn, type Level } from "./bus";
import { fpx, fsz, type Candle } from "./data";
import { ALL_IV, IV_MS, useConn, useLiveCandles, useTrades, type Iv, type Trade } from "./feed";
import { usePrefs, type Alert, type ChartType, type Indicator } from "./prefs";
import { useTick } from "./tick";
import { useToast } from "./toast";
import "@/styles/term-chart.css";

export type { Level } from "./bus";

/* ---------------- constants ---------------- */

const N = 400;
/** Chart intervals: every Hyperliquid interval plus 1s, which is built here from the live trade stream. */
type TIv = "1s" | Iv;
const ALL_TIV: TIv[] = [...ALL_IV]; // BELL: no 1s live interval
const ivMsOf = (i: TIv) => (i === "1s" ? 1000 : IV_MS[i]);
const FAV: TIv[] = ["1m", "5m", "15m", "1h", "4h", "1d"];
const CAP = 5000; // most bars kept when paging back into history
const PAGE = 500;
const MAX_VIEW = 1500; // most bars on screen at once
const RM = 5; // empty bars kept right of the latest candle while following
const TB = 24; // time axis height
const MIN_BARS = 12;
const IV_KEY = "dp-iv";

const TYPES: { id: ChartType; label: string }[] = [
  { id: "candles", label: "Candles" },
  { id: "hollow", label: "Hollow candles" },
  { id: "bars", label: "Bars (OHLC)" },
  { id: "line", label: "Line" },
  { id: "area", label: "Area" },
  { id: "heikin", label: "Heikin-Ashi" },
];

const INDS: { id: Indicator; label: string; short: string; color: string }[] = [
  { id: "vol", label: "Volume", short: "Vol", color: "#8e8e96" },
  { id: "ma20", label: "Moving average 20", short: "MA20", color: "#6fa8ff" },
  { id: "ma50", label: "Moving average 50", short: "MA50", color: "#e58fd6" },
  { id: "ema21", label: "Exponential MA 21", short: "EMA21", color: "#4fd1c5" },
  { id: "vwap", label: "VWAP (session)", short: "VWAP", color: "#e9e4c8" },
  { id: "bb", label: "Bollinger bands 20, 2", short: "BB", color: "#9a92c9" },
];

const IV_NAME: Record<TIv, string> = {
  "1s": "1 second", "1m": "1 minute", "3m": "3 minutes", "5m": "5 minutes", "15m": "15 minutes", "30m": "30 minutes", "1h": "1 hour", "2h": "2 hours",
  "4h": "4 hours", "8h": "8 hours", "12h": "12 hours", "1d": "1 day", "1w": "1 week",
};

/* ---------------- series maths ---------------- */

type Line = { id: Indicator; color: string; v: number[] };
type Series = { k: Candle[]; raw: Candle[]; lines: Line[]; bb: { u: number[]; m: number[]; l: number[] } | null };

function sma(x: number[], p: number) {
  const out = new Array<number>(x.length).fill(NaN);
  let s = 0;
  for (let i = 0; i < x.length; i++) {
    s += x[i];
    if (i >= p) s -= x[i - p];
    if (i >= p - 1) out[i] = s / p;
  }
  return out;
}
function ema(x: number[], p: number) {
  const out = new Array<number>(x.length).fill(NaN);
  const k = 2 / (p + 1);
  let e = NaN, s = 0;
  for (let i = 0; i < x.length; i++) {
    if (i < p) { s += x[i]; if (i === p - 1) { e = s / p; out[i] = e; } continue; }
    e = x[i] * k + e * (1 - k);
    out[i] = e;
  }
  return out;
}
function boll(x: number[], p = 20, m = 2) {
  const mid = sma(x, p), u = new Array<number>(x.length).fill(NaN), l = new Array<number>(x.length).fill(NaN);
  for (let i = p - 1; i < x.length; i++) {
    let q = 0;
    for (let j = i - p + 1; j <= i; j++) q += (x[j] - mid[i]) ** 2;
    const sd = Math.sqrt(q / p);
    u[i] = mid[i] + m * sd;
    l[i] = mid[i] - m * sd;
  }
  return { u, m: mid, l };
}
/** VWAP that restarts each session: UTC day for intraday bars, UTC month for daily, UTC year for weekly. */
function vwap(k: Candle[], iv: TIv) {
  const ms = ivMsOf(iv);
  const key = (t: number) => {
    if (ms < 864e5) return Math.floor(t / 864e5);
    const d = new Date(t);
    return ms < 6048e5 ? d.getUTCFullYear() * 12 + d.getUTCMonth() : d.getUTCFullYear();
  };
  const out = new Array<number>(k.length).fill(NaN);
  let pv = 0, vv = 0, cur = NaN;
  for (let i = 0; i < k.length; i++) {
    const s = key(k[i].t);
    if (s !== cur) { cur = s; pv = 0; vv = 0; }
    const tp = (k[i].h + k[i].l + k[i].c) / 3;
    pv += tp * k[i].v;
    vv += k[i].v;
    out[i] = vv > 0 ? pv / vv : tp;
  }
  return out;
}
function heikin(k: Candle[]) {
  const out: Candle[] = [];
  for (let i = 0; i < k.length; i++) {
    const c = k[i];
    const hc = (c.o + c.h + c.l + c.c) / 4;
    const ho = i ? (out[i - 1].o + out[i - 1].c) / 2 : (c.o + c.c) / 2;
    out.push({ t: c.t, o: ho, c: hc, h: Math.max(c.h, ho, hc), l: Math.min(c.l, ho, hc), v: c.v });
  }
  return out;
}
function build(raw: Candle[], type: ChartType, inds: Indicator[], iv: TIv): Series {
  const k = type === "heikin" ? heikin(raw) : raw;
  const cl = raw.map((c) => c.c);
  const lines: Line[] = [];
  const col = (id: Indicator) => INDS.find((d) => d.id === id)!.color;
  if (inds.includes("ma20")) lines.push({ id: "ma20", color: col("ma20"), v: sma(cl, 20) });
  if (inds.includes("ma50")) lines.push({ id: "ma50", color: col("ma50"), v: sma(cl, 50) });
  if (inds.includes("ema21")) lines.push({ id: "ema21", color: col("ema21"), v: ema(cl, 21) });
  if (inds.includes("vwap")) lines.push({ id: "vwap", color: col("vwap"), v: vwap(raw, iv) });
  return { k, raw, lines, bb: inds.includes("bb") ? boll(cl) : null };
}

/* ---------------- formatting ---------------- */

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const p2 = (n: number) => String(n).padStart(2, "0");
const hm = (d: Date) => `${p2(d.getHours())}:${p2(d.getMinutes())}`;
const plain = (px: number) => fpx(px).replace(/,/g, "");
const roundPx = (px: number) => +plain(px);

function fmtFull(t: number, ivMs: number) {
  const d = new Date(t);
  const day = `${DAY[d.getDay()]} ${p2(d.getDate())} ${MON[d.getMonth()]} '${String(d.getFullYear()).slice(2)}`;
  return ivMs >= 864e5 ? day : ivMs < 6e4 ? `${day}  ${hm(d)}:${p2(d.getSeconds())}` : `${day}  ${hm(d)}`;
}
function fmtLeft(ms: number) {
  if (ms <= 0) return "00:00";
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  if (d) return `${d}d ${p2(h)}h`;
  if (h) return `${p2(h)}:${p2(m)}:${p2(x)}`;
  return `${p2(m)}:${p2(x)}`;
}
function niceStep(raw: number) {
  const e = Math.pow(10, Math.floor(Math.log10(raw)));
  const f = raw / e;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * e;
}
const T_STEPS = [1e3, 2e3, 5e3, 1e4, 15e3, 3e4, 6e4, 12e4, 3e5, 6e5, 9e5, 18e5, 36e5, 72e5, 108e5, 144e5, 216e5, 432e5, 864e5, 1728e5, 2592e5, 6048e5, 12096e5, 2592e6, 7776e6, 31536e6];
function timeKey(t: number, step: number) {
  const d = new Date(t);
  if (step >= 31536e6) return d.getFullYear();
  if (step >= 7776e6) return d.getFullYear() * 4 + Math.floor(d.getMonth() / 3);
  if (step >= 2592e6) return d.getFullYear() * 12 + d.getMonth();
  const local = t - d.getTimezoneOffset() * 6e4;
  if (step >= 6048e5) return Math.floor((local - 3 * 864e5) / step); // weeks start Monday
  return Math.floor(local / step);
}
function timeLabel(t: number, prev: number | null, ivMs: number, tStep: number) {
  const d = new Date(t), p = prev != null ? new Date(prev) : null;
  if (p && p.getFullYear() !== d.getFullYear()) return { s: String(d.getFullYear()), strong: true };
  if (ivMs >= 864e5) {
    if (!p || p.getMonth() !== d.getMonth()) return { s: MON[d.getMonth()], strong: true };
    return { s: String(d.getDate()), strong: false };
  }
  if (!p || p.toDateString() !== d.toDateString()) return { s: `${d.getDate()} ${MON[d.getMonth()]}`, strong: true };
  return { s: tStep < 6e4 ? `${hm(d)}:${p2(d.getSeconds())}` : hm(d), strong: false };
}

/* ---------------- engine ---------------- */

type View = { bars: number; end: number; follow: boolean; auto: boolean; lo: number; hi: number; init: boolean; axW: number };
type Geo = { W: number; H: number; plotW: number; plotH: number; pt: number; pB: number; step: number; axW: number };
type Mark = { px: number; kind: Level["kind"]; label: string; hidden?: boolean; alert?: boolean };
type Eng = {
  cv: HTMLCanvasElement | null;
  root: HTMLDivElement | null;
  tag: HTMLDivElement | null;
  size: { w: number; h: number; dpr: number };
  v: View;
  geo: Geo | null;
  s: Series | null;
  type: ChartType;
  inds: Indicator[];
  iv: TIv;
  marks: Mark[];
  hov: { x: number; y: number } | null;
  pt: number;
  raf: number;
  reduced: boolean;
  font: string;
  col: Record<"long" | "short" | "liq" | "q" | "q2" | "ink" | "ink2" | "muted" | "pan", string>;
  lastIdx: number | null;
  lastFollow: boolean;
  lastAuto: boolean;
  onIdx: (i: number | null) => void;
  onFollow: (f: boolean) => void;
  onAuto: (a: boolean) => void;
  /** Older history is fully loaded (or not available, as for 1s). */
  histDone: boolean;
  /** The user's own fills on this coin (buy = long side). */
  fills: { time: number; px: number; buy: boolean; liq: boolean }[];
  /** 1s mode only: real 1m candles older than the 1s recording, drawn as a dimmed line. */
  ghost: Candle[];
  /** Tween of the live price (last close) so the line, tag and mark ease to each new value. */
  tw: { from: number; to: number; start: number; shown: number | null };
  onOlder: () => void;
};

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

function rrect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function lockGlyph(ctx: CanvasRenderingContext2D, x: number, y: number, c: string) {
  ctx.save();
  ctx.fillStyle = c; ctx.strokeStyle = c; ctx.lineWidth = 1.2;
  ctx.fillRect(x - 3.5, y - 0.5, 7, 5);
  ctx.beginPath(); ctx.arc(x, y - 1, 2.3, Math.PI, 0); ctx.stroke();
  ctx.restore();
}
function bellGlyph(ctx: CanvasRenderingContext2D, x: number, y: number, c: string) {
  ctx.save();
  ctx.fillStyle = c;
  ctx.beginPath();
  ctx.moveTo(x - 3.6, y + 2.4);
  ctx.quadraticCurveTo(x - 3, y - 3.8, x, y - 3.8);
  ctx.quadraticCurveTo(x + 3, y - 3.8, x + 3.6, y + 2.4);
  ctx.closePath(); ctx.fill();
  ctx.fillRect(x - 1, y + 3, 2, 1.3);
  ctx.restore();
}

/** Monotone cubic (Fritsch–Carlson) path through the points: smooth, never overshoots a real high or low. */
function monoPath(ctx: CanvasRenderingContext2D, xs: number[], ys: number[]) {
  const n = xs.length;
  if (!n) return;
  ctx.moveTo(xs[0], ys[0]);
  if (n === 1) return;
  if (n === 2) { ctx.lineTo(xs[1], ys[1]); return; }
  const d = new Array<number>(n - 1), m = new Array<number>(n);
  for (let i = 0; i < n - 1; i++) { const dx = xs[i + 1] - xs[i]; d[i] = dx ? (ys[i + 1] - ys[i]) / dx : 0; }
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
    const a = m[i] / d[i], b = m[i + 1] / d[i], q = a * a + b * b;
    if (q > 9) { const t = 3 / Math.sqrt(q); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
  }
  for (let i = 0; i < n - 1; i++) {
    const h = (xs[i + 1] - xs[i]) / 3;
    ctx.bezierCurveTo(xs[i] + h, ys[i] + m[i] * h, xs[i + 1] - h, ys[i + 1] - m[i + 1] * h, xs[i + 1], ys[i + 1]);
  }
}

/** Zoom/pan limits: bar count range and the leftmost index (negative when 1m history sits before the 1s recording). */
function limits(e: Eng) {
  const n = e.s?.k.length ?? 0;
  const left = e.iv === "1s" && e.ghost.length && n ? (e.ghost[0].t - e.s!.k[0].t) / 1000 : 0;
  const maxBars = e.iv === "1s" ? 14400 : Math.min(MAX_VIEW, Math.max(60, n + RM + 40));
  return { n, left, maxBars };
}

const LV_COL = (k: Level["kind"], c: Eng["col"]) =>
  k === "liq" ? c.liq : k === "tp" ? c.long : k === "sl" ? c.short : k === "alert" ? c.muted : k === "order" ? c.ink2 : c.q;

function paint(e: Eng): boolean {
  const cv = e.cv;
  const ctx = cv?.getContext("2d");
  const { w: W, h: H, dpr } = e.size;
  if (!cv || !ctx || !W || !H) return false;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  const S = e.s, v = e.v, c = e.col;
  if (!S || !S.k.length) { if (e.tag) e.tag.style.visibility = "hidden"; e.geo = null; return false; }
  const K = S.k, n = K.length, last = K[n - 1], lastRaw = S.raw[n - 1];
  const volOn = e.inds.includes("vol");
  const axW = v.axW || 64;
  const plotW = Math.max(40, W - axW), plotH = H - TB;
  const volH = volOn ? clamp(plotH * 0.16, 30, 96) : 0;
  const pt = e.pt, pB = plotH - (volOn ? volH * 0.85 : 12);

  const now = Date.now();
  const is1s = e.iv === "1s";
  const G = is1s ? e.ghost : [];
  const gIdx = (t: number) => (t - K[0].t) / 1000;
  const leftIdx = G.length ? gIdx(G[0].t) : 0;
  if (!v.init) {
    v.bars = is1s ? clamp(Math.round(plotW / 7), 90, 300) : clamp(Math.round(plotW / 8.5), 40, 180);
    v.follow = true; v.auto = true;
    e.tw = { from: last.c, to: last.c, start: 0, shown: last.c };
  }
  // 1s: glide the time axis continuously inside the current second instead of jumping once per second
  if (v.follow) v.end = n - 1 + RM + (is1s && !e.reduced ? clamp((now - last.t) / 1000, 0, 1) : 0);
  const step = plotW / v.bars;
  const X = (i: number) => plotW - (v.end - i) * step;
  const i0 = Math.max(0, Math.floor(v.end - v.bars)), i1 = Math.min(n - 1, Math.ceil(v.end));
  if (v.end - v.bars < leftIdx + Math.max(30, v.bars * 0.15) && !e.histDone) e.onOlder();

  /* --- y range --- */
  let animating = false;
  if (v.auto) {
    let lo = Infinity, hi = -Infinity;
    for (let i = i0; i <= i1; i++) { if (K[i].l < lo) lo = K[i].l; if (K[i].h > hi) hi = K[i].h; }
    for (const g of G) {
      const gi = gIdx(g.t);
      if (gi < v.end - v.bars - 60 || gi > v.end || g.t + 6e4 > K[0].t) continue;
      if (g.l < lo) lo = g.l; if (g.h > hi) hi = g.h;
    }
    if (!isFinite(lo)) { lo = last.l; hi = last.h; }
    for (const ln of S.lines) for (let i = i0; i <= i1; i++) { const x = ln.v[i]; if (x === x) { if (x < lo) lo = x; if (x > hi) hi = x; } }
    if (S.bb) for (let i = i0; i <= i1; i++) { const u = S.bb.u[i], l = S.bb.l[i]; if (u === u) { if (u > hi) hi = u; if (l < lo) lo = l; } }
    const span0 = hi - lo || hi * 0.01 || 1;
    for (const m of e.marks) if (m.px > lo - span0 * 0.35 && m.px < hi + span0 * 0.35) { lo = Math.min(lo, m.px); hi = Math.max(hi, m.px); }
    const pad = (hi - lo || hi * 0.01 || 1) * 0.07;
    const tlo = lo - pad, thi = hi + pad;
    if (!v.init || e.reduced || !(v.hi > v.lo)) { v.lo = tlo; v.hi = thi; }
    else {
      const a = 0.28;
      v.lo += (tlo - v.lo) * a; v.hi += (thi - v.hi) * a;
      const eps = (thi - tlo) * 0.0008;
      if (Math.abs(tlo - v.lo) > eps || Math.abs(thi - v.hi) > eps) animating = true;
      else { v.lo = tlo; v.hi = thi; }
    }
  }
  v.init = true;
  const Y = (p: number) => pt + ((v.hi - p) / (v.hi - v.lo)) * (pB - pt);
  e.geo = { W, H, plotW, plotH, pt, pB, step, axW };

  /* --- live price tween --- */
  if (e.tw.to !== last.c) e.tw = { from: e.tw.shown ?? last.c, to: last.c, start: now, shown: e.tw.shown };
  const twp = e.reduced ? 1 : clamp((now - e.tw.start) / 320, 0, 1);
  const shown = e.tw.from + (e.tw.to - e.tw.from) * (1 - (1 - twp) ** 3);
  e.tw.shown = shown;
  if (twp < 1) animating = true;

  /* --- hover --- */
  let hIdx = -1, gh = -1;
  if (e.hov && e.hov.x < plotW && e.hov.y < plotH) {
    const i = Math.round(v.end - (plotW - e.hov.x) / step);
    if (i >= 0 && i < n) hIdx = i;
    else if (i < 0 && G.length) {
      const t = K[0].t + i * 1000;
      for (let j = G.length - 1; j >= 0; j--) if (G[j].t <= t) { if (t < G[j].t + 6e4 && G[j].t + 6e4 <= K[0].t) gh = j; break; }
    }
  }
  // the readout gets a candle index, or -(j + 1) for 1m candle j before the 1s recording
  const hi2 = hIdx >= 0 ? hIdx : gh >= 0 ? -(gh + 1) : null;
  if (hi2 !== e.lastIdx) { e.lastIdx = hi2; e.onIdx(hi2); }
  if (v.follow !== e.lastFollow) { e.lastFollow = v.follow; e.onFollow(v.follow); }
  if (v.auto !== e.lastAuto) { e.lastAuto = v.auto; e.onAuto(v.auto); }

  const f11 = `500 11px ${e.font}`, f10 = `500 10.5px ${e.font}`;
  const bw = Math.max(1, Math.min(step * 0.7, 24));
  // colour: close vs open; an unchanged candle takes the direction vs the previous close
  const upOf = (i: number) => {
    const k = K[i], pc = i ? K[i - 1].c : k.o;
    if (e.type === "hollow") return k.c >= pc;
    return k.c > k.o ? true : k.c < k.o ? false : k.c >= pc;
  };

  ctx.save();
  ctx.beginPath(); ctx.rect(0, 0, plotW, plotH); ctx.clip();

  /* --- hidden liquidation veils (behind everything) --- */
  for (const m of e.marks) {
    if (!(m.hidden && m.kind === "liq")) continue;
    const y = Y(m.px);
    if (y < -30 || y > plotH + 30) continue;
    ctx.save();
    ctx.filter = "blur(7px)";
    const g = ctx.createLinearGradient(0, 0, plotW, 0);
    g.addColorStop(0, "rgba(47,111,196,0)"); g.addColorStop(0.3, "rgba(47,111,196,0.2)"); g.addColorStop(1, "rgba(47,111,196,0.32)");
    ctx.fillStyle = g;
    ctx.fillRect(0, y - 13, plotW, 26);
    ctx.restore();
  }

  /* --- volume --- */
  if (volOn) {
    let vmax = 0;
    for (let i = i0; i <= i1; i++) if (K[i].v > vmax) vmax = K[i].v;
    if (vmax > 0) {
      for (let pass = 0; pass < 2; pass++) {
        ctx.fillStyle = pass ? c.short : c.long;
        ctx.globalAlpha = 0.26;
        for (let i = i0; i <= i1; i++) {
          if (upOf(i) === !!pass) continue;
          const h = Math.max(1, (K[i].v / vmax) * volH);
          const x = X(i);
          ctx.fillRect(Math.round(x - bw / 2), plotH - h, Math.max(1, Math.round(bw)), h);
        }
      }
      ctx.globalAlpha = 1;
    }
  }

  /* --- bollinger --- */
  if (S.bb) {
    const bb = S.bb;
    const a = Math.max(i0, 19);
    if (a <= i1) {
      ctx.beginPath();
      for (let i = a; i <= i1; i++) ctx.lineTo(X(i), Y(bb.u[i]));
      for (let i = i1; i >= a; i--) ctx.lineTo(X(i), Y(bb.l[i]));
      ctx.closePath();
      ctx.fillStyle = "rgba(66,136,214,0.06)";
      ctx.fill();
      ctx.lineWidth = 1; ctx.strokeStyle = "rgba(66,136,214,0.55)";
      for (const arr of [bb.u, bb.l]) { ctx.beginPath(); for (let i = a; i <= i1; i++) ctx.lineTo(X(i), Y(arr[i])); ctx.stroke(); }
      ctx.setLineDash([3, 3]); ctx.strokeStyle = "rgba(66,136,214,0.4)";
      ctx.beginPath(); for (let i = a; i <= i1; i++) ctx.lineTo(X(i), Y(bb.m[i])); ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  /* --- 1s mode: real 1m history before the recording, dimmed, and the boundary --- */
  if (G.length) {
    const gx: number[] = [], gy: number[] = [];
    const a = v.end - v.bars - 120, b = v.end + 60;
    for (const g of G) {
      if (g.t + 6e4 > K[0].t) continue;
      const gi = gIdx(g.t + 59e3);
      if (gi < a || gi > b) continue;
      gx.push(X(gi)); gy.push(Y(g.c));
    }
    if (gx.length && a <= 0) { gx.push(X(0)); gy.push(Y(K[0].o)); }
    if (gx.length > 1) {
      ctx.save();
      ctx.globalAlpha = 0.55; ctx.strokeStyle = c.muted; ctx.lineWidth = 1.4; ctx.lineJoin = "round";
      ctx.beginPath(); monoPath(ctx, gx, gy); ctx.stroke();
      ctx.restore();
    }
    const bx = X(-0.5);
    if (bx > -300 && bx < plotW + 10) {
      ctx.save();
      const g = ctx.createLinearGradient(bx - 36, 0, bx, 0);
      g.addColorStop(0, "rgba(47,111,196,0)"); g.addColorStop(1, "rgba(47,111,196,0.09)");
      ctx.fillStyle = g; ctx.fillRect(bx - 36, pt - 6, 36, plotH - pt + 6);
      ctx.font = `500 10.5px ${e.font}`; ctx.textBaseline = "top";
      const lbl = "1s recording starts here · earlier: 1m";
      const tw = ctx.measureText(lbl).width;
      const right = bx + 8 + tw < plotW - 8;
      ctx.textAlign = right ? "left" : "right";
      ctx.fillStyle = c.q2; ctx.globalAlpha = 0.8;
      ctx.fillText(lbl, right ? bx + 8 : bx - 8, pt - 2);
      ctx.restore();
    }
  }

  /* --- price series --- */
  const dim = hIdx >= 0 ? 0.72 : 1;
  const drawK = (i: number) => {
    const k = K[i], x = Math.round(X(i));
    const cc = i === n - 1 ? shown : k.c;
    let bwr = Math.max(1, Math.round(bw));
    if (bwr > 2 && bwr % 2 === 0) bwr -= 1;
    const bx = x - (bwr - 1) / 2;
    if (is1s && k.v === 0) {
      // a second without trades: a faint tick at the carried close, so traded seconds stand out
      ctx.save(); ctx.globalAlpha *= 0.28; ctx.fillStyle = c.muted;
      ctx.fillRect(bx, Math.round(Y(cc)), bwr, 1);
      ctx.restore();
      return;
    }
    const up = upOf(i);
    const col = up ? c.long : c.short;
    const yh = Y(Math.max(k.h, cc)), yl = Y(Math.min(k.l, cc)), yo = Y(k.o), yc = Y(cc);
    ctx.fillStyle = col; ctx.strokeStyle = col;
    if (e.type === "bars") {
      const lw = step > 7 ? 1.5 : 1, tk = Math.max(1.5, Math.min(bw / 2, 6));
      ctx.fillRect(x - lw / 2, yh, lw, Math.max(1, yl - yh));
      ctx.fillRect(x - tk, yo - lw / 2, tk, lw);
      ctx.fillRect(x, yc - lw / 2, tk, lw);
      return;
    }
    // pixel-aligned: odd body width so the 1px wick sits dead centre, rounded edges, min body 1px
    const minB = is1s ? 2 : 1;
    let top = Math.round(Math.min(yo, yc)), bh = Math.max(minB, Math.round(Math.max(yo, yc)) - top);
    if (bh === minB && Math.round(Math.max(yo, yc)) - top < minB) top = Math.round((yo + yc) / 2 - minB / 2);
    const t2 = Math.round(yh), b2 = Math.round(yl);
    const wick = k.h !== k.l;
    const hollow = e.type === "hollow" && k.c >= k.o && bwr >= 3;
    if (hollow) {
      if (wick) { ctx.fillRect(x, t2, 1, Math.max(0, top - t2)); ctx.fillRect(x, top + bh, 1, Math.max(0, b2 - top - bh)); }
      ctx.lineWidth = 1;
      ctx.strokeRect(bx + 0.5, top + 0.5, bwr - 1, Math.max(0, bh - 1));
    } else {
      if (wick) ctx.fillRect(x, t2, 1, Math.max(1, b2 - t2));
      ctx.fillRect(bx, top, bwr, bh);
    }
  };
  if (e.type === "line" || e.type === "area") {
    const xs: number[] = [], ys: number[] = [];
    const sk = step < 1 ? Math.ceil(1 / step) : 1;
    for (let i = i0; i <= i1; i += sk) { xs.push(X(i)); ys.push(Y(i === n - 1 ? shown : K[i].c)); }
    if (i1 === n - 1 && xs[xs.length - 1] !== X(n - 1)) { xs.push(X(n - 1)); ys.push(Y(shown)); }
    ctx.beginPath();
    monoPath(ctx, xs, ys);
    if (e.type === "area" && xs.length > 1) {
      ctx.save();
      ctx.lineTo(xs[xs.length - 1], plotH); ctx.lineTo(xs[0], plotH); ctx.closePath();
      const g = ctx.createLinearGradient(0, pt, 0, plotH);
      g.addColorStop(0, "rgba(47,111,196,0.26)"); g.addColorStop(1, "rgba(47,111,196,0)");
      ctx.fillStyle = g; ctx.fill();
      ctx.restore();
      ctx.beginPath();
      monoPath(ctx, xs, ys);
    }
    ctx.lineWidth = 1.6; ctx.lineJoin = "round"; ctx.lineCap = "round"; ctx.strokeStyle = c.q;
    ctx.save(); ctx.shadowColor = "rgba(47,111,196,0.45)"; ctx.shadowBlur = 6; ctx.stroke(); ctx.restore();
    // glowing dot on the live price
    if (i1 === n - 1) {
      const lx = X(n - 1), ly = Y(shown);
      ctx.save();
      ctx.fillStyle = "rgba(47,111,196,0.18)"; ctx.beginPath(); ctx.arc(lx, ly, 8, 0, Math.PI * 2); ctx.fill();
      ctx.shadowColor = c.q; ctx.shadowBlur = 10; ctx.fillStyle = c.q2;
      ctx.beginPath(); ctx.arc(lx, ly, 3.2, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    if (hIdx >= 0) {
      ctx.beginPath(); ctx.arc(X(hIdx), Y(K[hIdx].c), 4, 0, Math.PI * 2);
      ctx.fillStyle = c.q; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = "rgba(255,255,255,0.95)"; ctx.stroke();
    }
  } else {
    ctx.globalAlpha = dim;
    for (let i = i0; i <= i1; i++) if (i !== hIdx) drawK(i);
    ctx.globalAlpha = 1;
    if (hIdx >= 0) {
      ctx.save();
      ctx.shadowColor = upOf(hIdx) ? "rgba(46,189,133,0.7)" : "rgba(246,70,93,0.7)";
      ctx.shadowBlur = 8;
      drawK(hIdx);
      ctx.restore();
    }
  }

  /* --- the user's fills: small triangles under (buy) / over (sell) the candle --- */
  if (e.fills.length && i1 >= i0) {
    const ms = ivMsOf(e.iv), t0 = K[i0].t, t1 = K[i1].t + ms;
    for (const f of e.fills) {
      if (f.time < t0 || f.time >= t1) continue;
      let a = i0, b = i1;
      while (a < b) { const m = (a + b + 1) >> 1; if (K[m].t <= f.time) a = m; else b = m - 1; }
      const x = X(a), s2 = Math.max(3, Math.min(5, step * 0.3));
      const y = f.buy ? Y(K[a].l) + 6 : Y(K[a].h) - 6;
      ctx.save();
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = f.liq ? c.liq : f.buy ? c.long : c.short;
      ctx.strokeStyle = "rgba(255,255,255,0.9)"; ctx.lineWidth = 1;
      ctx.beginPath();
      if (f.buy) { ctx.moveTo(x, y); ctx.lineTo(x - s2, y + s2 * 1.5); ctx.lineTo(x + s2, y + s2 * 1.5); }
      else { ctx.moveTo(x, y); ctx.lineTo(x - s2, y - s2 * 1.5); ctx.lineTo(x + s2, y - s2 * 1.5); }
      ctx.closePath(); ctx.stroke(); ctx.fill();
      ctx.restore();
    }
  }

  /* --- start of history --- */
  if (e.histDone && e.iv !== "1s") {
    const x0 = X(0) - step;
    if (x0 > 70) {
      ctx.save();
      ctx.font = `500 10.5px ${e.font}`; ctx.fillStyle = c.muted; ctx.textAlign = "right"; ctx.textBaseline = "middle";
      ctx.fillText("Start of history", x0, (pt + pB) / 2);
      ctx.restore();
    }
  }

  /* --- indicator lines --- */
  ctx.lineWidth = 1.25; ctx.lineJoin = "round";
  for (const ln of S.lines) {
    ctx.strokeStyle = ln.color; ctx.globalAlpha = 0.9;
    ctx.beginPath();
    let pen = false;
    for (let i = i0; i <= i1; i++) {
      const x = ln.v[i];
      if (x !== x) { pen = false; continue; }
      if (pen) ctx.lineTo(X(i), Y(x)); else { ctx.moveTo(X(i), Y(x)); pen = true; }
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  /* --- levels and alerts --- */
  type Tag = { y: number; text: string; bg: string; fg: string; outline?: boolean; glyph?: "lock" | "bell"; wide?: boolean; arrow?: -1 | 1 };
  const tags: Tag[] = [];
  ctx.font = f10;
  for (const m of e.marks) {
    const col = LV_COL(m.kind, c);
    const y0 = Y(m.px);
    const off = y0 < pt - 4 ? -1 : y0 > pB + 4 ? 1 : 0;
    const y = off < 0 ? pt + 2 : off > 0 ? pB - 2 : y0;
    if (m.hidden && m.kind === "liq") {
      tags.push({ y, text: m.label || "Liq. hidden", bg: "rgba(47,111,196,0.2)", fg: c.q2, outline: true, glyph: "lock", wide: true });
      continue;
    }
    if (!off) {
      ctx.save();
      ctx.strokeStyle = col; ctx.lineWidth = 1;
      ctx.globalAlpha = m.alert ? 0.45 : m.kind === "order" ? 0.42 : m.kind === "entry" || m.kind === "position" ? 0.9 : 0.8;
      ctx.setLineDash(m.alert ? [1, 3] : m.kind === "entry" || m.kind === "position" ? [] : m.kind === "trigger" ? [6, 4] : [4, 3]);
      ctx.beginPath(); ctx.moveTo(0, Math.round(y) + 0.5); ctx.lineTo(plotW, Math.round(y) + 0.5); ctx.stroke();
      ctx.restore();
      if (!m.alert) {
        // label chip at the left end of the line
        const lbl = m.label;
        const tw = ctx.measureText(lbl).width + 12;
        const lx = 10, ly = Math.round(y) - 9;
        ctx.save();
        ctx.fillStyle = c.pan; rrect(ctx, lx, ly, tw, 18, 4); ctx.fill();
        ctx.strokeStyle = col; ctx.globalAlpha = 0.7; ctx.lineWidth = 1; rrect(ctx, lx + 0.5, ly + 0.5, tw - 1, 17, 4); ctx.stroke();
        ctx.globalAlpha = 1; ctx.fillStyle = col; ctx.textBaseline = "middle"; ctx.fillText(lbl, lx + 6, ly + 9.5);
        ctx.restore();
      }
    }
    if (m.alert) tags.push({ y, text: fpx(m.px), bg: c.pan, fg: c.ink2, outline: true, glyph: "bell", arrow: off ? (off as -1 | 1) : undefined });
    else if (m.kind === "trigger" || m.kind === "order") tags.push({ y, text: fpx(m.px), bg: c.pan, fg: col, outline: true, arrow: off ? (off as -1 | 1) : undefined });
    else tags.push({ y, text: fpx(m.px), bg: col, fg: m.kind === "sl" ? "#fff" : "#0b0b0c", arrow: off ? (off as -1 | 1) : undefined });
  }

  /* --- live price line --- */
  const lastY0 = Y(shown);
  const lastY = clamp(lastY0, pt, pB);
  const up = lastRaw.c >= lastRaw.o;
  if (lastY0 >= 0 && lastY0 <= plotH) {
    ctx.save();
    ctx.strokeStyle = up ? c.long : c.short; ctx.globalAlpha = 0.75; ctx.lineWidth = 1; ctx.setLineDash([2, 3]);
    ctx.beginPath(); ctx.moveTo(0, Math.round(lastY0) + 0.5); ctx.lineTo(plotW, Math.round(lastY0) + 0.5); ctx.stroke();
    ctx.restore();
  }
  ctx.restore(); // clip

  /* --- tag layout (keep them from overlapping, the live tag is fixed) --- */
  const TH = 18;
  const fixed = { a: lastY - 10, b: lastY + 26 };
  // above the live tag: stack upwards; below it: stack downwards
  const above = tags.filter((t) => t.y < lastY).sort((p, q) => q.y - p.y);
  const below = tags.filter((t) => t.y >= lastY).sort((p, q) => p.y - q.y);
  let ceil = fixed.a - TH / 2 - 1;
  for (const t of above) { t.y = Math.min(t.y, ceil); ceil = t.y - TH - 1; }
  let floor = fixed.b + TH / 2 + 1;
  for (const t of below) { t.y = Math.max(t.y, floor); floor = t.y + TH + 1; }

  /* --- price axis labels --- */
  ctx.font = f11;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  const hovY = e.hov && e.hov.y < plotH ? e.hov.y : null;
  const busy = [lastY, ...tags.map((t) => t.y), ...(hovY != null ? [hovY] : [])];
  const span = v.hi - v.lo;
  if (span > 0) {
    const count = Math.max(2, Math.floor((pB - pt) / 54));
    const st = niceStep(span / count);
    ctx.fillStyle = c.muted;
    for (let p = Math.ceil(v.lo / st) * st; p <= v.hi; p += st) {
      const y = Y(p);
      if (y < pt - 2 || y > plotH - 6) continue;
      if (busy.some((b) => Math.abs(b - y) < 14)) continue;
      ctx.fillText(fpx(p), plotW + 8, y);
    }
  }

  /* --- time labels --- */
  const ivMs = ivMsOf(e.iv);
  let tStep = T_STEPS[T_STEPS.length - 1];
  for (const s of T_STEPS) if (s >= ivMs && (s / ivMs) * step >= 84) { tStep = s; break; }
  ctx.textAlign = "center";
  let prevKey: number | null = null, prevT: number | null = null, lastX = -Infinity;
  const hovX = hIdx >= 0 ? X(hIdx) : null;
  const tl: { x: number; t: number }[] = [];
  for (const g of G) { const gi = gIdx(g.t); if (gi >= v.end - v.bars - 60 && gi <= v.end && g.t + 6e4 <= K[0].t) tl.push({ x: X(gi), t: g.t }); }
  for (let i = Math.max(0, i0 - 1); i <= i1; i++) tl.push({ x: X(i), t: K[i].t });
  for (const it of tl) {
    const key = timeKey(it.t, tStep);
    if (prevKey !== null && key !== prevKey) {
      const x = it.x;
      if (x > 20 && x < plotW - 20 && x - lastX > 64 && (hovX == null || Math.abs(hovX - x) > 70)) {
        const lb = timeLabel(it.t, prevT, ivMs, tStep);
        ctx.font = lb.strong ? `600 11px ${e.font}` : f11;
        ctx.fillStyle = lb.strong ? c.ink2 : c.muted;
        ctx.fillText(lb.s, x, plotH + TB / 2 + 1);
        lastX = x;
        prevT = it.t;
      }
    }
    if (prevT == null) prevT = it.t;
    prevKey = key;
  }

  /* --- axis tags --- */
  ctx.textAlign = "left";
  for (const t of tags) {
    ctx.font = f10;
    const tw = ctx.measureText(t.text).width;
    const gl = t.glyph ? 12 : 0, ar = t.arrow ? 9 : 0;
    const w = Math.max(axW - 4, tw + 12 + gl + ar);
    const x = t.wide ? W - w - 2 : plotW + 2;
    const y = Math.round(t.y - TH / 2);
    ctx.fillStyle = t.bg; rrect(ctx, x, y, w, TH, 3); ctx.fill();
    if (t.outline) { ctx.strokeStyle = t.glyph === "lock" ? "rgba(47,111,196,0.55)" : t.fg; ctx.globalAlpha = t.glyph === "lock" ? 1 : 0.55; ctx.lineWidth = 1; rrect(ctx, x + 0.5, y + 0.5, w - 1, TH - 1, 3); ctx.stroke(); ctx.globalAlpha = 1; }
    let tx = x + 6;
    if (t.glyph === "lock") { lockGlyph(ctx, tx + 3.5, y + TH / 2, t.fg); tx += gl; }
    if (t.glyph === "bell") { bellGlyph(ctx, tx + 3.5, y + TH / 2, t.fg); tx += gl; }
    if (t.arrow) {
      ctx.fillStyle = t.fg; ctx.beginPath();
      const cy = y + TH / 2, ax = tx + 3;
      if (t.arrow < 0) { ctx.moveTo(ax - 3, cy + 2); ctx.lineTo(ax + 3, cy + 2); ctx.lineTo(ax, cy - 2.5); }
      else { ctx.moveTo(ax - 3, cy - 2); ctx.lineTo(ax + 3, cy - 2); ctx.lineTo(ax, cy + 2.5); }
      ctx.fill(); tx += ar;
    }
    ctx.fillStyle = t.fg;
    ctx.fillText(t.text, tx, y + TH / 2 + 0.5);
  }

  /* --- hover pills --- */
  if (e.hov && hovY != null && span > 0) {
    const p = v.hi - ((hovY - pt) / (pB - pt)) * span;
    const txt = fpx(p);
    ctx.font = f11;
    const w = Math.max(axW - 4, ctx.measureText(txt).width + 12);
    const y = Math.round(clamp(hovY, 10, plotH - 10) - 10);
    ctx.fillStyle = c.ink; rrect(ctx, plotW + 2, y, w, 20, 3); ctx.fill();
    ctx.fillStyle = c.pan; ctx.fillText(txt, plotW + 8, y + 10.5);
  }
  if (hIdx >= 0 || gh >= 0) {
    const txt = hIdx >= 0 ? fmtFull(K[hIdx].t, ivMs) : `${fmtFull(G[gh].t, 6e4)}  · 1m`;
    const hx = hIdx >= 0 ? X(hIdx) : X(gIdx(G[gh].t + 59e3));
    ctx.font = f11;
    const w = ctx.measureText(txt).width + 16;
    const x = clamp(hx - w / 2, 2, plotW - w - 2);
    const y = plotH + 2;
    ctx.fillStyle = c.ink; rrect(ctx, x, y, w, 20, 3); ctx.fill();
    ctx.fillStyle = c.pan; ctx.textAlign = "center"; ctx.fillText(txt, x + w / 2, y + 10.5);
    ctx.textAlign = "left";
  }

  /* --- live tag (HTML, so it can flash) --- */
  if (e.tag) {
    e.tag.style.visibility = "visible";
    e.tag.style.transform = `translate3d(0, ${Math.round(lastY - 10)}px, 0)`;
  }

  if (is1s && v.follow && !e.reduced && !document.hidden) animating = true;

  /* --- axis width follows the widest label --- */
  ctx.font = f11;
  const need = Math.ceil(Math.max(ctx.measureText(fpx(v.hi)).width, ctx.measureText(fpx(v.lo)).width, ctx.measureText(fpx(last.c)).width) + 22);
  const nextAx = Math.max(58, need);
  if (Math.abs(nextAx - axW) > 1) {
    v.axW = nextAx;
    e.root?.style.setProperty("--tc-ax", `${nextAx}px`);
    animating = true;
  }
  return animating;
}

/* ---------------- small UI pieces ---------------- */

function TypeIcon({ t }: { t: ChartType }) {
  const p: Record<ChartType, ReactNode> = {
    candles: <><path d="M5 2v12M11 3v10" /><rect x="3.5" y="5" width="3" height="6" fill="currentColor" /><rect x="9.5" y="6" width="3" height="4" fill="currentColor" /></>,
    hollow: <><path d="M5 2v12M11 3v10" /><rect x="3.5" y="5" width="3" height="6" /><rect x="9.5" y="6" width="3" height="4" fill="currentColor" /></>,
    bars: <path d="M5 2v12M3 5h2M5 11h2M11 3v10M9 10h2M11 6h2" />,
    line: <path d="M2 12l4-5 3 3 5-7" />,
    area: <><path d="M2 12l4-5 3 3 5-7v11H2z" fill="currentColor" fillOpacity=".25" stroke="none" /><path d="M2 12l4-5 3 3 5-7" /></>,
    heikin: <><path d="M4 3v10M8 2v11M12 4v8" /><rect x="2.8" y="6" width="2.4" height="5" fill="currentColor" /><rect x="6.8" y="4" width="2.4" height="6" fill="currentColor" /><rect x="10.8" y="5" width="2.4" height="4" /></>,
  };
  return <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.2" aria-hidden="true">{p[t]}</svg>;
}
const Caret = () => <svg width="9" height="9" viewBox="0 0 10 10" aria-hidden="true"><path d="M2 3.5l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.4" /></svg>;
const LockI = () => <svg width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><rect x="3" y="7" width="10" height="7" rx="1.5" /><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" /></svg>;

/** Closes a popover on outside pointerdown or Escape. */
function useDismiss(open: boolean, ref: React.RefObject<HTMLElement | null>, close: () => void) {
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) close(); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    document.addEventListener("pointerdown", down, true);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", down, true); document.removeEventListener("keydown", key); };
  }, [open, ref, close]);
}

/* ---------------- 1s bars from the live trade stream ---------------- */

type SecBar = Candle & { ft: number; lt: number };
const SEC_MAX = 14400; // most 1s bars held in the browser (4 hours)

/**
 * 1s bars built in the browser from the live trade stream (only seconds that had trades), plus a clock that ticks
 * on each second boundary while 1s is shown. Accumulates from the moment the chart opens, whatever interval is on.
 */
function useSecondBars(coin: string, trades: Trade[], on: boolean): { bars: SecBar[]; now: number } {
  const store = useRef<{ coin: string; seen: Set<number>; m: Map<number, SecBar> }>({ coin: "", seen: new Set(), m: new Map() });
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!on) return;
    let t: ReturnType<typeof setTimeout>;
    const tick = () => { setNow(Date.now()); t = setTimeout(tick, 1000 - (Date.now() % 1000) + 4); };
    tick();
    return () => clearTimeout(t);
  }, [on]);
  const st = store.current;
  if (st.coin !== coin) { st.coin = coin; st.seen = new Set(); st.m = new Map(); }
  for (let i = trades.length - 1; i >= 0; i--) {
    const t = trades[i];
    if (st.seen.has(t.tid)) continue;
    st.seen.add(t.tid);
    const b = Math.floor(t.time / 1000) * 1000;
    const c = st.m.get(b);
    if (!c) { st.m.set(b, { t: b, o: t.px, h: t.px, l: t.px, c: t.px, v: t.sz, ft: t.time, lt: t.time }); continue; }
    if (t.px > c.h) c.h = t.px;
    if (t.px < c.l) c.l = t.px;
    c.v += t.sz;
    if (t.time >= c.lt) { c.lt = t.time; c.c = t.px; }
    if (t.time < c.ft) { c.ft = t.time; c.o = t.px; }
  }
  if (st.seen.size > 4000) st.seen = new Set(trades.map((t) => t.tid));
  const size = st.m.size;
  const lastTid = trades[0]?.tid ?? 0;
  const bars = useMemo(() => {
    const cut = Date.now() - SEC_MAX * 1000;
    for (const k of st.m.keys()) if (k < cut) st.m.delete(k);
    return [...st.m.values()].sort((a, b) => a.t - b.t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size, lastTid, coin]);
  return { bars, now };
}

/** Union of recorded and browser-built 1s bars (the fuller bar wins), gaps filled with the carried close (v = 0). */
function fillSeconds(rec: Candle[], mine: Candle[], now: number): Candle[] | null {
  const m = new Map<number, Candle>();
  for (const c of rec) m.set(c.t, c);
  for (const c of mine) { const r = m.get(c.t); if (!r || c.v >= r.v) m.set(c.t, c); }
  if (!m.size) return null;
  const keys = [...m.keys()].sort((a, b) => a - b);
  const end = Math.max(keys[keys.length - 1], Math.floor((now || Date.now()) / 1000) * 1000);
  const start = Math.max(keys[0], end - (SEC_MAX - 1) * 1000);
  const out: Candle[] = [];
  let prev: number | null = null;
  for (const k of keys) { if (k >= start) break; prev = m.get(k)!.c; }
  for (let t = start; t <= end; t += 1000) {
    const b = m.get(t);
    if (b) { out.push({ t, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v }); prev = b.c; }
    else if (prev != null) out.push({ t, o: prev, h: prev, l: prev, c: prev, v: 0 });
  }
  return out;
}

type Rec = { coin: string; bars: Candle[]; from: number | null; ok: boolean; recDone: boolean; ghost: Candle[]; ghostDone: boolean; loading: boolean };
const emptyRec = (coin: string): Rec => ({ coin, bars: [], from: null, ok: false, recDone: false, ghost: [], ghostDone: false, loading: false });
const SEC_PAGE = 1800;
/** Merge two bar lists by time, oldest first (`a` wins on equal t). */
function byT(a: Candle[], b: Candle[]) {
  const m = new Map<number, Candle>();
  for (const c of b) m.set(c.t, c);
  for (const c of a) m.set(c.t, c);
  return [...m.values()].sort((x, y) => x.t - y.t);
}

/* ---------------- panel ---------------- */

export default function ChartPanel({ coin, mark }: { coin: string; mark?: number }) {
  const { prefs, set } = usePrefs();
  const conn = useConn();
  const toast = useToast();
  const [iv, setIvS] = useState<TIv>("15m");
  const [menu, setMenu] = useState<null | "iv" | "type" | "ind">(null);
  const [ctxm, setCtxm] = useState<{ x: number; y: number; px: number } | null>(null);
  const [hIdx, setHIdx] = useState<number | null>(null);
  const [follow, setFollow] = useState(true);
  const [autoY, setAutoY] = useState(true);
  const [fs, setFs] = useState<"off" | "native" | "overlay">("off");
  const [lv, setLv] = useState<{ coin: string; levels: Level[] }>({ coin: "", levels: [] });

  const sec = useRef<HTMLElement>(null);
  const plot = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const tagRef = useRef<HTMLDivElement>(null);
  const cdRef = useRef<HTMLSpanElement>(null);
  const tools = useRef<HTMLDivElement>(null);
  const ctxRef = useRef<HTMLDivElement>(null);
  const readRef = useRef<HTMLDivElement>(null);
  // keep the top of the price range clear of the readout block
  useLayoutEffect(() => {
    const e = eng.current, el = readRef.current;
    if (!e) return;
    const pt = el ? el.offsetHeight + 16 : 30;
    if (Math.abs(pt - e.pt) > 1) { e.pt = pt; invalidate(); }
  });

  useEffect(() => {
    try {
      const s = localStorage.getItem(IV_KEY) as TIv | null;
      if (s && (ALL_TIV as string[]).includes(s)) setIvS(s);
    } catch { /* ignore */ }
  }, []);
  const pickIv = (i: TIv) => { setIvS(i); setMenu(null); try { localStorage.setItem(IV_KEY, i); } catch { /* ignore */ } };

  useOn("ticket-levels", (x) => setLv(x));

  // recent bars + live updates from the socket (1s is built from trades; the 1m stream then stays idle in the background)
  const live = useLiveCandles(coin, iv === "1s" ? "1m" : iv, N);
  const trades = useTrades(coin, 500);
  const secs = useSecondBars(coin, trades, iv === "1s");

  // older history, paged in as the view nears the oldest loaded bar
  const hkey = `${coin}:${iv}`;
  const [hist, setHist] = useState<{ key: string; list: Candle[]; loading: boolean; done: boolean }>({ key: "", list: [], loading: false, done: false });
  const hcur = hist.key === hkey ? hist : { key: hkey, list: [] as Candle[], loading: false, done: false };
  const merged = useMemo(() => {
    if (!live || !live.length) return live;
    if (!hcur.list.length) return live;
    const f = live[0].t;
    const old = hcur.list.filter((c) => c.t < f);
    return old.length ? old.concat(live) : live;
  }, [live, hcur.list]);
  // 1s: bars recorded on the server (real trades, up to 2 h), then real 1m candles further back as a dimmed line
  const [rec, setRec] = useState<Rec>(() => emptyRec(""));
  const recCur = rec.coin === coin ? rec : emptyRec(coin);
  const recRef = useRef(recCur);
  recRef.current = recCur;
  useEffect(() => {
    if (iv !== "1s") return;
    let dead = false;
    setRec((r) => ({ ...(r.coin === coin ? r : emptyRec(coin)), loading: true }));
    fetch(`/api/mkt/sec?coin=${encodeURIComponent(coin)}&limit=${SEC_PAGE}`, { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<{ from: number; bars: Candle[] }>) : null))
      .then((j) => {
        if (dead) return;
        setRec((r) => {
          const base = r.coin === coin ? r : emptyRec(coin);
          if (!j) return { ...base, loading: false, recDone: true };
          return { ...base, bars: byT(j.bars, base.bars), from: j.from, ok: true, recDone: j.bars.length < SEC_PAGE, loading: false };
        });
      })
      .catch(() => { if (!dead) setRec((r) => ({ ...(r.coin === coin ? r : emptyRec(coin)), loading: false, recDone: true })); });
    return () => { dead = true; };
  }, [coin, iv]);
  const secRaw = useMemo(() => (iv === "1s" ? fillSeconds(recCur.bars, secs.bars, secs.now) : null), [iv, recCur.bars, secs.bars, secs.now]);
  const raw = iv === "1s" ? secRaw : merged;
  const rawRef = useRef<Candle[] | null>(null);
  rawRef.current = raw;
  const hbusy = useRef<{ key: string; busy: boolean; done: boolean; retryAt: number }>({ key: "", busy: false, done: false, retryAt: 0 });
  const loadOlder = useCallback(() => {
    const h = hbusy.current;
    if (h.key !== hkey) { h.key = hkey; h.busy = false; h.done = false; h.retryAt = 0; }
    if (iv === "1s") {
      const r = recRef.current, cur = rawRef.current;
      if (h.busy || r.loading || Date.now() < h.retryAt || !cur || !cur.length) return;
      const fail = () => { h.retryAt = Date.now() + 4000; setRec((x) => (x.coin === coin ? { ...x, loading: false } : x)); };
      if (!r.recDone) {
        h.busy = true;
        setRec((x) => (x.coin === coin ? { ...x, loading: true } : x));
        fetch(`/api/mkt/sec?coin=${encodeURIComponent(coin)}&limit=${SEC_PAGE}&before=${r.bars[0]?.t ?? cur[0].t}`, { cache: "no-store" })
          .then((x) => (x.ok ? (x.json() as Promise<{ from: number; bars: Candle[] }>) : null))
          .then((j) => {
            if (!j) return fail();
            setRec((x) => (x.coin === coin ? { ...x, bars: byT(j.bars, x.bars), from: j.from, recDone: j.bars.length < SEC_PAGE, loading: false } : x));
          })
          .catch(fail)
          .finally(() => { h.busy = false; });
      } else if (!r.ghostDone) {
        h.busy = true;
        setRec((x) => (x.coin === coin ? { ...x, loading: true } : x));
        fetch(`/api/mkt/candles?coin=${encodeURIComponent(coin)}&interval=1m&n=${PAGE}&end=${(r.ghost[0]?.t ?? cur[0].t) - 1}`, { cache: "no-store" })
          .then((x) => (x.ok ? (x.json() as Promise<{ candles: Candle[] }>) : null))
          .then((j) => {
            if (!j) return fail();
            const got = j.candles || [];
            setRec((x) => {
              if (x.coin !== coin) return x;
              const ghost = byT(got, x.ghost);
              return { ...x, ghost, ghostDone: got.length < PAGE - 3 || ghost.length >= CAP, loading: false };
            });
          })
          .catch(fail)
          .finally(() => { h.busy = false; });
      }
      return;
    }
    if (h.busy || h.done || Date.now() < h.retryAt) return;
    const cur = rawRef.current;
    if (!cur || !cur.length) return;
    if (cur.length >= CAP) { h.done = true; setHist((x) => ({ ...(x.key === hkey ? x : { key: hkey, list: [] }), loading: false, done: true })); return; }
    h.busy = true;
    const snapshot = cur;
    setHist((x) => ({ ...(x.key === hkey ? x : { key: hkey, list: [], done: false }), loading: true }));
    fetch(`/api/mkt/candles?coin=${encodeURIComponent(coin)}&interval=${iv}&n=${PAGE}&end=${cur[0].t - 1}`, { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<{ candles: Candle[] }>) : null))
      .then((j) => {
        if (hbusy.current.key !== hkey) return;
        if (!j) { h.retryAt = Date.now() + 4000; setHist((x) => (x.key === hkey ? { ...x, loading: false } : x)); return; }
        const got = j.candles || [];
        const done = got.length < PAGE - 3;
        if (done) h.done = true;
        setHist((x) => {
          const m = new Map<number, Candle>();
          for (const c of got) m.set(c.t, c);
          for (const c of x.key === hkey ? x.list : []) m.set(c.t, c);
          for (const c of snapshot) m.set(c.t, c);
          return { key: hkey, list: [...m.values()].sort((a, b) => a.t - b.t), loading: false, done };
        });
      })
      .catch(() => { h.retryAt = Date.now() + 4000; setHist((x) => (x.key === hkey ? { ...x, loading: false } : x)); })
      .finally(() => { if (hbusy.current.key === hkey) h.busy = false; });
  }, [coin, iv, hkey]);
  const loadRef = useRef(loadOlder);
  useEffect(() => { loadRef.current = loadOlder; }, [loadOlder]);
  const histDone = iv === "1s" ? recCur.recDone && recCur.ghostDone : hcur.done;
  // 1s is a live tick view: always the smooth interpolated line. Other intervals use the chosen chart type.
  const type: ChartType = iv === "1s" ? "line" : prefs.chartType;
  const pickType = (t: ChartType) => { if (iv !== "1s") set({ chartType: t }); };
  const inds = prefs.indicators;
  const S = useMemo(() => (raw && raw.length ? build(raw, type, inds, iv) : null), [raw, type, inds, iv]);
  const alerts = useMemo(() => prefs.alerts.filter((a) => a.coin === coin), [prefs.alerts, coin]);
  const levels = useMemo(() => (lv.coin === coin ? lv.levels : []), [lv, coin]);
  // BELL has no order engine: no own positions, orders or fills to draw on the chart.
  const own = useMemo(() => ({ marks: [] as Mark[], fills: [] as Eng["fills"] }), []);

  /* --- engine --- */
  const eng = useRef<Eng | null>(null);
  const invalidate = useCallback(() => {
    const e = eng.current;
    if (!e || e.raf) return;
    e.raf = requestAnimationFrame(() => {
      e.raf = 0;
      if (paint(e)) invalidate();
    });
  }, []);

  useLayoutEffect(() => {
    const css = getComputedStyle(document.documentElement);
    const rd = (k: string, d: string) => css.getPropertyValue(k).trim() || d;
    const e: Eng = {
      cv: cv.current, root: plot.current, tag: tagRef.current,
      size: { w: 0, h: 0, dpr: 1 },
      v: { bars: 100, end: 0, follow: true, auto: true, lo: 0, hi: 0, init: false, axW: 64 },
      geo: null, s: null, type: "candles", inds: [], iv: "15m", marks: [], hov: null, pt: 30, raf: 0,
      reduced: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
      font: (cv.current ? getComputedStyle(cv.current).fontFamily : "") || "ui-monospace, monospace",
      col: {
        long: rd("--long", "#2ebd85"), short: rd("--short", "#f6465d"), liq: rd("--liq", "#f5a524"), q: rd("--q", "#2f6fc4"),
        q2: rd("--q-2", "#4288d6"), ink: rd("--ink", "#ffffff"), ink2: rd("--ink-2", "#d2d2d6"), muted: rd("--muted", "#8e8e96"), pan: rd("--bt-pan", "#ffffff"),
      },
      lastIdx: null, lastFollow: true, lastAuto: true,
      onIdx: setHIdx, onFollow: setFollow, onAuto: setAutoY,
      histDone: false, fills: [], ghost: [], tw: { from: 0, to: 0, start: 0, shown: null }, onOlder: () => queueMicrotask(() => loadRef.current()),
    };
    eng.current = e;
    const el = plot.current!;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      e.size = { w: Math.round(r.width), h: Math.round(r.height), dpr };
      if (e.cv) {
        e.cv.width = Math.round(r.width * dpr);
        e.cv.height = Math.round(r.height * dpr);
        e.cv.style.width = `${Math.round(r.width)}px`;
        e.cv.style.height = `${Math.round(r.height)}px`;
      }
      if (e.raf) { cancelAnimationFrame(e.raf); e.raf = 0; }
      paint(e);
      invalidate();
    });
    ro.observe(el);
    // fonts can land after the first paint
    document.fonts?.ready.then(() => { if (cv.current) e.font = getComputedStyle(cv.current).fontFamily || e.font; invalidate(); });
    return () => { ro.disconnect(); if (e.raf) cancelAnimationFrame(e.raf); eng.current = null; };
  }, [invalidate]);

  // new coin or interval: start from a fresh view
  useLayoutEffect(() => {
    const e = eng.current;
    if (!e) return;
    e.v.init = false; e.v.follow = true; e.v.auto = true; e.hov = null;
    e.iv = iv;
    setCtxm(null);
    invalidate();
  }, [coin, iv, invalidate]);

  // series changes: keep a panned view on the same bars when history is prepended or the live window slides
  const prevRaw = useRef<Candle[] | null>(null);
  useLayoutEffect(() => {
    const e = eng.current;
    if (!e) return;
    const prev = prevRaw.current;
    if (S && prev && prev.length && e.v.init && !e.v.follow) {
      const f0 = prev[0].t, nf = S.raw[0].t;
      if (nf < f0) { const i = S.raw.findIndex((c) => c.t === f0); if (i > 0) e.v.end += i; }
      else if (nf > f0) { const i = prev.findIndex((c) => c.t === nf); if (i > 0) e.v.end -= i; }
    }
    prevRaw.current = S ? S.raw : null;
    e.s = S; e.type = type; e.inds = inds; e.histDone = histDone;
    e.ghost = iv === "1s" ? recCur.ghost : [];
    invalidate();
  }, [S, type, inds, histDone, iv, recCur.ghost, invalidate]);

  const hasLegend = inds.some((i) => i !== "vol");
  useLayoutEffect(() => {
    const e = eng.current;
    if (!e) return;
    const ms: Mark[] = levels.filter((l) => isFinite(l.px) && l.px > 0).map((l) => ({ px: l.px, kind: l.kind, label: l.label, hidden: l.hidden }));
    ms.push(...own.marks);
    for (const a of alerts) ms.push({ px: a.px, kind: "alert", label: "Alert", alert: true });
    e.marks = ms;
    e.fills = own.fills;
    invalidate();
  }, [levels, alerts, own, hasLegend, invalidate]);

  /* --- countdown to candle close --- */
  useEffect(() => {
    const tickCd = () => {
      const s = eng.current?.s;
      if (!cdRef.current) return;
      if (!s || !s.raw.length) { cdRef.current.textContent = ""; return; }
      cdRef.current.textContent = fmtLeft(s.raw[s.raw.length - 1].t + ivMsOf(iv) - Date.now());
    };
    tickCd();
    const t = setInterval(tickCd, 1000);
    return () => clearInterval(t);
  }, [iv, S]);

  /* --- pointer, wheel, touch --- */
  const ctxOpen = useCallback((x: number, y: number) => {
    const e = eng.current, g = e?.geo;
    if (!e || !g || y > g.plotH) return;
    const px = e.v.hi - ((y - g.pt) / (g.pB - g.pt)) * (e.v.hi - e.v.lo);
    if (!(px > 0)) return;
    setCtxm({ x, y, px: roundPx(px) });
  }, []);

  useEffect(() => {
    const el = plot.current;
    if (!el) return;
    const pos = (ev: { clientX: number; clientY: number }) => { const r = el.getBoundingClientRect(); return { x: ev.clientX - r.left, y: ev.clientY - r.top }; };
    const latestEnd = (e: Eng) => (e.s ? e.s.k.length - 1 + RM : 0);
    const clampView = (e: Eng) => {
      const { n, left, maxBars } = limits(e);
      const v = e.v;
      v.bars = clamp(v.bars, MIN_BARS, maxBars);
      v.end = clamp(v.end, Math.min(n - 1, left + v.bars * 0.4), n - 1 + v.bars * 0.6);
      v.follow = v.end >= latestEnd(e) - 0.5;
      if (v.follow) v.end = latestEnd(e);
    };
    const zoomAt = (x: number, f: number) => {
      const e = eng.current, g = e?.geo;
      if (!e || !g) return;
      const v = e.v;
      const nb = clamp(v.bars * f, MIN_BARS, limits(e).maxBars);
      if (v.follow) { v.bars = nb; }
      else {
        const a = v.end - (g.plotW - x) / g.step;
        const st = g.plotW / nb;
        v.bars = nb;
        v.end = a + (g.plotW - x) / st;
      }
      clampView(e);
      invalidate();
    };
    const scaleY = (f: number) => {
      const e = eng.current;
      if (!e) return;
      const v = e.v, mid = (v.hi + v.lo) / 2, h = ((v.hi - v.lo) / 2) * f;
      v.auto = false; v.lo = mid - h; v.hi = mid + h;
      invalidate();
    };

    const onWheel = (ev: WheelEvent) => {
      const e = eng.current, g = e?.geo;
      if (!e || !g) return;
      ev.preventDefault();
      const { x } = pos(ev);
      const dy = ev.deltaMode === 1 ? ev.deltaY * 16 : ev.deltaY;
      const dx = ev.deltaMode === 1 ? ev.deltaX * 16 : ev.deltaX;
      if (x > g.plotW) { scaleY(Math.exp(dy * 0.0015)); return; }
      if (Math.abs(dx) > Math.abs(dy)) {
        e.v.end += dx / g.step;
        e.v.follow = false;
        clampView(e);
        invalidate();
        return;
      }
      zoomAt(x, Math.exp(dy * 0.0012));
    };

    const ptrs = new Map<number, { x: number; y: number }>();
    let drag: { x: number; y: number; end: number; lo: number; hi: number; axis: boolean; moved: boolean } | null = null;
    let pinch: { d: number; bars: number; cx: number } | null = null;
    let press: ReturnType<typeof setTimeout> | null = null;
    const clearPress = () => { if (press) { clearTimeout(press); press = null; } };

    const onDown = (ev: PointerEvent) => {
      if (ev.button !== 0 && ev.pointerType === "mouse") return;
      const e = eng.current, g = e?.geo;
      if (!e || !g) return;
      const p = pos(ev);
      ptrs.set(ev.pointerId, p);
      el.setPointerCapture?.(ev.pointerId);
      setCtxm(null);
      if (ptrs.size === 2) {
        clearPress();
        const [a, b] = [...ptrs.values()];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, bars: e.v.bars, cx: (a.x + b.x) / 2 };
        drag = null;
        return;
      }
      drag = { x: p.x, y: p.y, end: e.v.end, lo: e.v.lo, hi: e.v.hi, axis: p.x > g.plotW, moved: false };
      if (ev.pointerType !== "mouse") {
        e.hov = p; invalidate();
        press = setTimeout(() => { press = null; if (drag && !drag.moved) { drag = null; ctxOpen(p.x, p.y); } }, 550);
      }
    };
    const onMove = (ev: PointerEvent) => {
      const e = eng.current, g = e?.geo;
      if (!e) return;
      const p = pos(ev);
      if (ptrs.has(ev.pointerId)) ptrs.set(ev.pointerId, p);
      if (pinch && ptrs.size >= 2 && g) {
        const [a, b] = [...ptrs.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
        const target = pinch.bars * (pinch.d / d);
        zoomAt(pinch.cx, target / e.v.bars);
        return;
      }
      if (drag && g) {
        const dx = p.x - drag.x, dy = p.y - drag.y;
        if (!drag.moved && Math.hypot(dx, dy) > 4) { drag.moved = true; clearPress(); el.classList.add("is-drag"); }
        if (drag.moved) {
          if (drag.axis) {
            const f = Math.exp(dy * 0.006);
            const mid = (drag.hi + drag.lo) / 2, h = ((drag.hi - drag.lo) / 2) * f;
            e.v.auto = false; e.v.lo = mid - h; e.v.hi = mid + h;
          } else {
            e.v.end = drag.end - dx / g.step;
            e.v.follow = false;
            if (!e.v.auto) {
              const pp = (drag.hi - drag.lo) / (g.pB - g.pt);
              e.v.lo = drag.lo + dy * pp; e.v.hi = drag.hi + dy * pp;
            }
            clampView(e);
          }
        }
      }
      if (ev.pointerType === "mouse" || drag) e.hov = p;
      invalidate();
    };
    const onUp = (ev: PointerEvent) => {
      ptrs.delete(ev.pointerId);
      clearPress();
      el.classList.remove("is-drag");
      if (ptrs.size < 2) pinch = null;
      const e = eng.current;
      if (drag && !drag.moved && ev.altKey && e?.geo) {
        const g = e.geo, p = pos(ev);
        if (p.x < g.plotW && p.y < g.plotH) {
          const px = e.v.hi - ((p.y - g.pt) / (g.pB - g.pt)) * (e.v.hi - e.v.lo);
          if (px > 0) emit("pick-price", { px: roundPx(px) });
        }
      }
      drag = null;
      if (ev.pointerType !== "mouse" && e) { /* leave the readout on the last touched candle */ }
    };
    const onLeave = (ev: PointerEvent) => {
      if (ev.pointerType !== "mouse" || drag) return;
      const e = eng.current;
      if (e) { e.hov = null; invalidate(); }
    };
    const onDbl = (ev: MouseEvent) => {
      const e = eng.current, g = e?.geo;
      if (!e || !g) return;
      const { x } = pos(ev);
      if (x > g.plotW) e.v.auto = true;
      else { e.v.init = false; }
      invalidate();
    };
    const onCtx = (ev: MouseEvent) => {
      ev.preventDefault();
      const p = pos(ev);
      ctxOpen(p.x, p.y);
    };

    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onUp);
    el.addEventListener("pointerleave", onLeave);
    el.addEventListener("dblclick", onDbl);
    el.addEventListener("contextmenu", onCtx);
    return () => {
      clearPress();
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onUp);
      el.removeEventListener("pointerleave", onLeave);
      el.removeEventListener("dblclick", onDbl);
      el.removeEventListener("contextmenu", onCtx);
    };
  }, [invalidate, ctxOpen]);

  /* --- actions --- */
  const fit = () => {
    const e = eng.current;
    if (!e) return;
    e.v.init = false;
    invalidate();
  };
  const latest = () => {
    const e = eng.current;
    if (!e || !e.s) return;
    e.v.follow = true;
    invalidate();
  };
  const toggleAuto = () => { const e = eng.current; if (e) { e.v.auto = !e.v.auto; invalidate(); } };
  const onKey = (ev: React.KeyboardEvent) => {
    const e = eng.current, g = e?.geo;
    if (!e || !g) return;
    const k = ev.key;
    if (k === "+" || k === "=") { ev.preventDefault(); e.v.bars = clamp(e.v.bars / 1.2, MIN_BARS, 10000); }
    else if (k === "-" || k === "_") { ev.preventDefault(); e.v.bars = clamp(e.v.bars * 1.2, MIN_BARS, limits(e).maxBars); }
    else if (k === "ArrowLeft" || k === "ArrowRight") {
      ev.preventDefault();
      e.v.end += (k === "ArrowLeft" ? -1 : 1) * Math.max(1, Math.round(e.v.bars * 0.1));
      const { n, left } = limits(e);
      e.v.end = clamp(e.v.end, Math.min(n - 1, left + e.v.bars * 0.4), n - 1 + RM);
      e.v.follow = Math.abs(e.v.end - (n - 1 + RM)) < 0.5;
    } else if (k === "End") { ev.preventDefault(); e.v.follow = true; }
    else if (k === "0") { ev.preventDefault(); e.v.init = false; }
    else if (k === "Escape") { setCtxm(null); return; }
    else return;
    invalidate();
  };

  const toggleFs = async () => {
    const el = sec.current;
    if (!el) return;
    if (fs === "overlay") { setFs("off"); return; }
    if (document.fullscreenElement) { await document.exitFullscreen().catch(() => {}); return; }
    if (el.requestFullscreen) {
      try { await el.requestFullscreen(); return; } catch { /* fall through to the overlay */ }
    }
    setFs("overlay");
  };
  useEffect(() => {
    const on = () => setFs(document.fullscreenElement === sec.current ? "native" : (f) => (f === "native" ? "off" : f) as "off");
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);
  useEffect(() => {
    if (fs !== "overlay") return;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") setFs("off"); };
    document.addEventListener("keydown", k);
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", k); document.body.style.overflow = ""; };
  }, [fs]);

  const closeMenu = useCallback(() => setMenu(null), []);
  const closeCtx = useCallback(() => setCtxm(null), []);
  useDismiss(menu !== null, tools, closeMenu);
  useDismiss(ctxm !== null, ctxRef, closeCtx);
  useEffect(() => { if (ctxm) ctxRef.current?.querySelector("button")?.focus(); }, [ctxm]);

  const toggleInd = (id: Indicator) => set((p) => ({ indicators: p.indicators.includes(id) ? p.indicators.filter((x) => x !== id) : [...p.indicators, id] }));

  const lastRaw = S ? S.raw[S.raw.length - 1] : null;
  const tick = useTick(lastRaw?.c ?? null, prefs.flash);

  const addAlert = (px: number) => {
    const dir: Alert["dir"] = lastRaw && px > lastRaw.c ? "above" : "below";
    set((p) => ({ alerts: [...p.alerts, { id: crypto.randomUUID(), coin, px, dir, at: Date.now() }] }));
    toast({ tone: "info", title: `Alert set · ${coin}`, body: `When price goes ${dir} ${fpx(px)}`, ttl: 3000 });
  };
  const copy = (px: number) => { navigator.clipboard?.writeText(plain(px)).catch(() => {}); };

  /* --- readout --- */
  // a negative hover index is a 1m candle shown before the 1s recording
  const gi = hIdx != null && hIdx < 0 && iv === "1s" ? -hIdx - 1 : -1;
  const gsel = gi >= 0 ? recCur.ghost[gi] ?? null : null;
  let ri = hIdx != null && hIdx >= 0 && S && hIdx < S.k.length ? hIdx : S ? S.k.length - 1 : -1;
  // 1s at rest: show the latest second that actually traded, not a carried gap
  if (iv === "1s" && S && hIdx == null) { let j = ri; while (j > 0 && S.raw[j].v === 0 && ri - j < 600) j--; if (S.raw[j].v > 0) ri = j; }
  const rk = gsel ?? (S && ri >= 0 ? S.k[ri] : null);
  const rr = gsel ?? (S && ri >= 0 ? S.raw[ri] : null);
  const prevC = gsel ? (gi > 0 ? recCur.ghost[gi - 1].c : gsel.o) : S && ri > 0 ? S.raw[ri - 1].c : rr?.o ?? 0;
  const chg = rr && prevC ? rr.c / prevC - 1 : 0;
  const rUp = rk ? rk.c >= rk.o : true;
  const isLive = conn.state === "live";
  const typeLbl = TYPES.find((t) => t.id === type)?.label ?? "Candles";
  const aria = lastRaw ? `${coin} ${IV_NAME[iv]} ${typeLbl.toLowerCase()} chart. Last ${fpx(lastRaw.c)}, ${chg >= 0 ? "up" : "down"} ${Math.abs(chg * 100).toFixed(2)} percent on the candle.` : `${coin} chart loading`;

  return (
    <section ref={sec} className={`ap-pan ap-chart-pan tc${fs === "overlay" ? " tc-fs" : ""}${fs === "native" ? " tc-native" : ""}`} aria-label={`${coin} chart`}>
      <header className="ap-pan-h tc-h" ref={tools as React.RefObject<HTMLDivElement>}>
        <div className="tc-ivs" role="group" aria-label="Interval">
          {FAV.map((i) => (
            <button key={i} className={`tc-iv${i === iv ? " on" : ""}`} aria-pressed={i === iv} onClick={() => pickIv(i)} title={i === "1s" ? "1 second, built from live trades" : IV_NAME[i]}>{i}{i === "1s" && <sup className="tc-live">live</sup>}</button>
          ))}
          {!FAV.includes(iv) && <button className="tc-iv on" aria-pressed="true" title={IV_NAME[iv]}>{iv}</button>}
          <div className="tc-dd">
            <button className={`tc-btn tc-more${menu === "iv" ? " is-open" : ""}`} aria-label="More intervals" aria-haspopup="menu" aria-expanded={menu === "iv"} onClick={() => setMenu(menu === "iv" ? null : "iv")}><Caret /></button>
            {menu === "iv" && (
              <div className="tc-menu tc-menu-iv" role="menu" aria-label="All intervals">
                {ALL_TIV.map((i) => (
                  <button key={i} role="menuitemradio" aria-checked={i === iv} className={i === iv ? "on" : ""} onClick={() => pickIv(i)}>
                    <b className="num">{i}</b><span>{IV_NAME[i]}{i === "1s" && <em className="tc-live">live trades</em>}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
        <i className="tc-sep" aria-hidden="true" />
        {iv !== "1s" && <div className="tc-dd">
          <button className={`tc-btn${menu === "type" ? " is-open" : ""}`} aria-label={`Chart type: ${typeLbl}`} aria-haspopup="menu" aria-expanded={menu === "type"} onClick={() => setMenu(menu === "type" ? null : "type")}>
            <TypeIcon t={type} /><span className="tc-btn-l">{typeLbl}</span><Caret />
          </button>
          {menu === "type" && (
            <div className="tc-menu" role="menu" aria-label="Chart type">
              {TYPES.map((t) => (
                <button key={t.id} role="menuitemradio" aria-checked={t.id === type} className={t.id === type ? "on" : ""} onClick={() => { pickType(t.id); setMenu(null); }}>
                  <TypeIcon t={t.id} /><span>{t.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>}
        <div className="tc-dd">
          <button className={`tc-btn${menu === "ind" ? " is-open" : ""}`} aria-label="Indicators" aria-haspopup="menu" aria-expanded={menu === "ind"} onClick={() => setMenu(menu === "ind" ? null : "ind")}>
            <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true"><path d="M2 12c2-6 4-6 6-2s4 4 6-4" /></svg>
            <span className="tc-btn-l">Indicators</span>
            {inds.length > 0 && <em className="tc-count num">{inds.length}</em>}
            <Caret />
          </button>
          {menu === "ind" && (
            <div className="tc-menu tc-menu-ind" role="menu" aria-label="Indicators">
              {INDS.map((d) => {
                const on = inds.includes(d.id);
                return (
                  <button key={d.id} role="menuitemcheckbox" aria-checked={on} className={on ? "on" : ""} onClick={() => toggleInd(d.id)}>
                    <i className="tc-chk" aria-hidden="true" />
                    <i className="tc-sw" style={{ background: d.color }} aria-hidden="true" />
                    <span>{d.label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
        <div className="tc-right">
          <button className={`tc-btn tc-auto${autoY ? " on" : ""}`} onClick={toggleAuto} aria-pressed={autoY} aria-label="Auto price scale" title="Auto price scale (double-click the price axis)">Auto</button>
          <button className="tc-btn tc-ico tc-fit" onClick={fit} aria-label="Fit and reset zoom" title="Fit / reset zoom (0)">
            <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true"><path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4" /></svg>
          </button>
          <button className="tc-btn tc-ico" onClick={toggleFs} aria-label={fs !== "off" ? "Exit fullscreen" : "Fullscreen"} aria-pressed={fs !== "off"} title={fs !== "off" ? "Exit fullscreen" : "Fullscreen"}>
            {fs !== "off"
              ? <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true"><path d="M6 2v4H2M14 6h-4V2M10 14v-4h4M2 10h4v4" /></svg>
              : <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true"><path d="M2 5V2h3M11 2h3v3M14 11v3h-3M5 14H2v-3" /></svg>}
          </button>
          <span className={`tc-src ${live ? "is-live" : "is-wait"}`} role="status" title={live && conn.rtt != null ? `Round trip ${conn.rtt} ms` : undefined}>
            <i aria-hidden="true" />{live ? <>Hyperliquid<span className="tc-src-x"> · live</span></> : conn.state === "connecting" ? "Connecting" : "Reconnecting"}
          </span>
        </div>
      </header>

      <div className="tc-body">
        <div
          ref={plot}
          className={`tc-plot${S ? " is-ready" : ""}`}
          tabIndex={0}
          role="img"
          aria-label={aria}
          aria-roledescription="price chart"
          onKeyDown={onKey}
        >
          <canvas ref={cv} className="tc-cv" aria-hidden="true" />

          {rk && rr && (
            <div className="tc-read num" aria-hidden="true" ref={readRef}>
              <div className="tc-ohlc">
                {gsel && <em className="tc-g">1m</em>}
                <span>O<b className={rUp ? "is-up" : "is-dn"}>{fpx(rk.o)}</b></span>
                <span>H<b className={rUp ? "is-up" : "is-dn"}>{fpx(rk.h)}</b></span>
                <span>L<b className={rUp ? "is-up" : "is-dn"}>{fpx(rk.l)}</b></span>
                <span>C<b className={rUp ? "is-up" : "is-dn"}>{fpx(rk.c)}</b></span>
                <span className={chg >= 0 ? "is-up" : "is-dn"}>{chg >= 0 ? "+" : ""}{(chg * 100).toFixed(2)}%</span>
                <span>V<b className="tc-v">{fsz(rr.v)}</b></span>
                {mark != null && isFinite(mark) && hIdx == null && <span className="tc-mk">Mark<b>{fpx(mark)}</b></span>}
              </div>
              {hasLegend && S && (
                <div className="tc-leg">
                  {S.lines.map((l) => (
                    <span key={l.id} style={{ color: l.color }}>{INDS.find((d) => d.id === l.id)!.short}<b>{l.v[ri] === l.v[ri] ? fpx(l.v[ri]) : "—"}</b></span>
                  ))}
                  {S.bb && (
                    <span style={{ color: INDS[5].color }}>BB 20,2<b>{S.bb.u[ri] === S.bb.u[ri] ? `${fpx(S.bb.u[ri])} · ${fpx(S.bb.m[ri])} · ${fpx(S.bb.l[ri])}` : "—"}</b></span>
                  )}
                </div>
              )}
              {iv === "1s" && <div className="tc-note">{recCur.ok ? "1s · recorded on Darkpool's server from Hyperliquid trades" : "1s · built from live trades since you opened the chart"}{gsel && " · showing 1m history"}</div>}
            </div>
          )}

          <div ref={tagRef} className={`tc-ptag num ${lastRaw && lastRaw.c < lastRaw.o ? "is-dn" : "is-up"}`} style={{ visibility: "hidden" }} aria-hidden="true">
            <b className={tick}>{lastRaw ? fpx(lastRaw.c) : ""}</b>
            <span ref={cdRef} className="tc-cd" />
          </div>

          {!S && (
            <div className="tc-skel" aria-hidden="true">
              <div className="tc-skel-bars">{Array.from({ length: 28 }, (_, i) => <i key={i} style={{ animationDelay: `${i * 40}ms` }} />)}</div>
              <span className="tc-skel-t">{iv === "1s" ? `Waiting for ${coin} trades · 1s bars build live` : `Loading ${coin} · ${iv}`}</span>
            </div>
          )}

          {!follow && S && (
            <button className="tc-latest" onClick={latest} aria-label="Jump to latest candle">Latest<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M3.5 2l3 3-3 3" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg></button>
          )}
          {(iv === "1s" ? recCur.loading : hcur.loading) && <div className="tc-hload" role="status"><i aria-hidden="true" />Loading history</div>}

          {ctxm && (
            <div
              ref={ctxRef}
              className="tc-menu tc-ctx"
              role="menu"
              aria-label={`Actions at ${fpx(ctxm.px)}`}
              style={{ left: Math.min(ctxm.x, (eng.current?.geo?.W ?? 400) - 210), top: Math.min(ctxm.y, (eng.current?.geo?.H ?? 300) - 130) }}
              onKeyDown={(e) => {
                const items = [...(ctxRef.current?.querySelectorAll("button") ?? [])];
                const i = items.indexOf(document.activeElement as HTMLButtonElement);
                if (e.key === "ArrowDown") { e.preventDefault(); items[(i + 1) % items.length]?.focus(); }
                if (e.key === "ArrowUp") { e.preventDefault(); items[(i - 1 + items.length) % items.length]?.focus(); }
                if (e.key === "Escape") { setCtxm(null); plot.current?.focus(); }
              }}
            >
              <button role="menuitem" onClick={() => { emit("pick-price", { px: ctxm.px }); setCtxm(null); }}>
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true"><path d="M2 8h12M10 4l4 4-4 4" /></svg>
                <span>Limit at <b className="num">{fpx(ctxm.px)}</b></span>
              </button>
              <button role="menuitem" onClick={() => { addAlert(ctxm.px); setCtxm(null); }}>
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true"><path d="M4 11V7a4 4 0 0 1 8 0v4l1 1.5H3zM6.5 14h3" /></svg>
                <span>Alert at <b className="num">{fpx(ctxm.px)}</b></span>
              </button>
              <button role="menuitem" onClick={() => { copy(ctxm.px); setCtxm(null); }}>
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true"><rect x="5" y="5" width="9" height="9" rx="1.5" /><path d="M11 5V3.5A1.5 1.5 0 0 0 9.5 2h-6A1.5 1.5 0 0 0 2 3.5v6A1.5 1.5 0 0 0 3.5 11H5" /></svg>
                <span>Copy price</span>
              </button>
              <small className="tc-ctx-h">Alt + click sets a limit</small>
            </div>
          )}
        </div>
        {levels.some((l) => l.hidden && l.kind === "liq") && (
          <span className="sr">Liquidation price hidden <LockI /></span>
        )}
      </div>
    </section>
  );
}
