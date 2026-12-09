"use client";

/**
 * Live Hyperliquid trade tape for the book panel (tq- classes in term-book.css).
 * Also home of the small helpers the book panel files share (box size, local settings, number formats).
 */

import { memo, useCallback, useEffect, useMemo, useState } from "react";
import { emit } from "./bus";
import { fpx, fsz } from "./data";
import { useTrades, type Trade } from "./feed";

/* ---------------- shared helpers ---------------- */

export type Unit = "coin" | "usd";

/** Element size via ResizeObserver (callback ref, so late-mounted elements are observed too). */
export function useBox<T extends HTMLElement = HTMLDivElement>() {
  const [el, setEl] = useState<T | null>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  useEffect(() => {
    if (!el) return;
    let raf = 0;
    const read = (w: number, h: number) => setBox((b) => (b.w === w && b.h === h ? b : { w, h }));
    const ro = new ResizeObserver(([e]) => {
      cancelAnimationFrame(raf);
      const w = Math.round(e.contentRect.width), h = Math.round(e.contentRect.height);
      raf = requestAnimationFrame(() => read(w, h));
    });
    ro.observe(el);
    return () => { ro.disconnect(); cancelAnimationFrame(raf); };
  }, [el]);
  return [setEl, box] as const;
}

/** A small settings object kept in localStorage (hydrated after mount). */
export function useLocal<T extends object>(key: string, init: T) {
  const [v, setV] = useState<T>(init);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw) setV((c) => ({ ...c, ...(JSON.parse(raw) as Partial<T>) }));
    } catch { /* ignore */ }
  }, [key]);
  const set = useCallback((p: Partial<T>) => {
    setV((c) => {
      const n = { ...c, ...p };
      try { localStorage.setItem(key, JSON.stringify(n)); } catch { /* ignore */ }
      return n;
    });
  }, [key]);
  return [v, set] as const;
}

/** Compact USD: $812 · $4.21K · $45.2K · $1.23M · $2.04B */
export function fcomp(n: number) {
  const a = Math.abs(n);
  if (a >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `$${(n / 1e6).toFixed(2)}M`;
  if (a >= 1e4) return `$${(n / 1e3).toFixed(1)}K`;
  if (a >= 1e3) return `$${(n / 1e3).toFixed(2)}K`;
  return `$${n.toFixed(a >= 10 ? 0 : 2)}`;
}

/** Size in the chosen unit. */
export const fsize = (sz: number, px: number, unit: Unit) => (unit === "usd" ? fcomp(sz * px) : fsz(sz));

/** True once `ms` have passed since `key` last changed (to turn endless skeletons into an empty state). */
export function useLate(key: string, ms: number) {
  const [late, setLate] = useState<string | null>(null);
  useEffect(() => {
    const id = setTimeout(() => setLate(key), ms);
    return () => clearTimeout(id);
  }, [key, ms]);
  return late === key;
}

let rm: MediaQueryList | null = null;
/** True when the user asked for reduced motion. */
export function reducedMotion() {
  if (typeof window === "undefined") return true;
  rm ??= window.matchMedia("(prefers-reduced-motion: reduce)");
  return rm.matches;
}

const two = (n: number) => (n < 10 ? `0${n}` : `${n}`);
const hms = (t: number) => { const d = new Date(t); return `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`; };
const span = (ms: number) => (ms < 60e3 ? `${Math.max(1, Math.round(ms / 1e3))}s` : ms < 36e5 ? `${Math.round(ms / 6e4)}m` : `${(ms / 36e5).toFixed(1)}h`);

/* ---------------- tape ---------------- */

const WHALE_USD = 100_000;

const Row = memo(function Row({ t, unit, whale, fresh }: { t: Trade; unit: Unit; whale: boolean; fresh: boolean }) {
  const buy = t.side === "B";
  return (
    <div className={`tq-tr ${buy ? "is-b" : "is-a"}${whale ? " is-whale" : ""}${fresh ? " is-new" : ""}`} role="row">
      <span className="num tq-t" role="cell">{hms(t.time)}</span>
      <button className="num tq-px" role="cell" onClick={() => emit("pick-price", { px: t.px })} title="Use as limit price">
        {whale && <i className="tq-whale" aria-label="Large trade" />}
        {fpx(t.px)}
      </button>
      <button className="num tq-sz" role="cell" onClick={() => emit("pick-size", { sz: t.sz })} title="Use this size">{fsize(t.sz, t.px, unit)}</button>
    </div>
  );
});

export default function Trades({ coin, unit, onUnit }: { coin: string; unit: Unit; onUnit: (u: Unit) => void }) {
  const list = useTrades(coin, 80);

  // trades already on screen when the tape first fills don't animate; everything after does
  const [base, setBase] = useState<{ coin: string; ids: Set<number> } | null>(null);
  useEffect(() => {
    if (list.length && (!base || base.coin !== coin)) setBase({ coin, ids: new Set(list.map((t) => t.tid)) });
  }, [list, coin, base]);

  const s = useMemo(() => {
    let buy = 0, sell = 0;
    const ntl = list.map((t) => t.px * t.sz);
    list.forEach((t, i) => { if (t.side === "B") buy += ntl[i]; else sell += ntl[i]; });
    let cut = WHALE_USD;
    if (list.length >= 20) {
      const sorted = [...ntl].sort((a, b) => b - a);
      cut = Math.min(WHALE_USD, Math.max(sorted[Math.floor(list.length * 0.05)] ?? WHALE_USD, 1000));
    }
    const win = list.length > 1 ? list[0].time - list[list.length - 1].time : 0;
    return { buy, sell, ratio: buy + sell ? buy / (buy + sell) : 0.5, cut, ntl, win };
  }, [list]);

  const ready = base?.coin === coin;
  const late = useLate(coin, 8000);
  const flip = () => onUnit(unit === "usd" ? "coin" : "usd");

  return (
    <div className="tq-trades">
      <div className="tq-flow" aria-label="Buy / sell volume in the visible window">
        <span className="num is-up">{(s.ratio * 100).toFixed(0)}% <small>buy</small></span>
        <div className="tq-flow-bar"><i style={{ transform: `scaleX(${s.ratio})` }} /></div>
        <span className="num is-dn"><small>sell</small> {((1 - s.ratio) * 100).toFixed(0)}%</span>
        <span className="tq-flow-n num" title={`Buys ${fcomp(s.buy)} · Sells ${fcomp(s.sell)}`}>{list.length ? `${list.length} · ${span(s.win)}` : ""}</span>
      </div>
      <div className="tq-cols tq-tr-h" role="row">
        <span role="columnheader">Time</span>
        <span role="columnheader">Price</span>
        <button role="columnheader" className="tq-unit-h" onClick={flip} title="Switch size unit">Size ({unit === "usd" ? "USD" : coin}) <i aria-hidden="true">⇄</i></button>
      </div>
      <div className="tq-tape" role="table" aria-label={`${coin} trades`} data-lenis-prevent>
        {!list.length && late ? (
          <p className="tq-empty">No {coin} trades yet. New prints appear here as they happen.</p>
        ) : !list.length
          ? Array.from({ length: 14 }, (_, i) => (
              <div key={i} className="tq-tr tq-sk"><span className="k-skel" style={{ width: "70%" }} /><span className="k-skel" style={{ width: `${55 + ((i * 17) % 35)}%` }} /><span className="k-skel" style={{ width: `${40 + ((i * 29) % 45)}%` }} /></div>
            ))
          : list.map((t, i) => <Row key={t.tid} t={t} unit={unit} whale={s.ntl[i] >= s.cut} fresh={ready && !base!.ids.has(t.tid)} />)}
      </div>
    </div>
  );
}
