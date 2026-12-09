"use client";

/**
 * Book / Trades / Depth panel. Data is Hyperliquid's public L2 book and tape (the hedge venue), live over the shared socket.
 * Styles: term-book.css (tq- prefix).
 */

import { memo, useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import "@/styles/term-book.css";
import { emit } from "./bus";
import { fpx, type Book, type Lvl } from "./data";
import Depth from "./Depth";
import { useAssetCtx, useConn, useL2 } from "./feed";
import { usePrefs } from "./prefs";
import { useDir, useTick } from "./tick";
import Trades, { fcomp, fsize, reducedMotion, useBox, useLate, useLocal, type Unit } from "./Trades";

type Mode = "both" | "bids" | "asks";
type Tab = "book" | "trades" | "depth";
type Side = "a" | "b";
type Row = { px: number; sz: number; cum: number; ntl: number };

/* ---------------- price grouping ---------------- */

const intDigits = (p: number) => Math.floor(Math.log10(p)) + 1;
/** Price step Hyperliquid uses for a given nSigFigs (null = native: 5 significant figures, integers always allowed). */
export function tickFor(p: number, sig: number | null) {
  const d = intDigits(p);
  return sig == null ? Math.min(1, 10 ** (d - 5)) : 10 ** (d - sig);
}
const decFor = (tick: number) => (tick >= 1 ? 0 : Math.round(-Math.log10(tick)));
const fmtTick = (t: number) => (t >= 1 ? t.toLocaleString("en-US") : t.toFixed(decFor(t)));

const NF = new Map<number, Intl.NumberFormat>();
const pxFmt = (dec: number) => {
  let f = NF.get(dec);
  if (!f) { f = new Intl.NumberFormat("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec }); NF.set(dec, f); }
  return f;
};

/* ---------------- icons ---------------- */

function ModeIcon({ m }: { m: Mode }) {
  const r = (y: number, c: "a" | "b", w = 8) => <rect key={y} x={6} y={y} width={w} height={2} rx={0.5} className={c === "a" ? "tq-ic-a" : "tq-ic-b"} />;
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
      <rect x={1} y={2} width={3} height={12} rx={0.5} className="tq-ic-n" />
      {m === "both" && [r(2, "a"), r(5, "a", 6), r(9, "b", 6), r(12, "b")]}
      {m === "bids" && [r(2, "b"), r(5, "b", 6), r(8, "b", 7), r(11, "b", 5)]}
      {m === "asks" && [r(2, "a", 5), r(5, "a", 7), r(8, "a", 6), r(11, "a")]}
    </svg>
  );
}

/* ---------------- ladder row ---------------- */

type RowProps = {
  side: Side; i: number; px: number; sz: number; cum: number; usd: number;
  cumW: number; lvlW: number; label: string; unit: Unit; inR: boolean; hov: boolean; flash: boolean;
  onHover: (side: Side, i: number, y: number) => void; onPick: (side: Side, i: number, what: "px" | "sz") => void;
};

const LRow = memo(function LRow(p: RowProps) {
  const fl = useRef<HTMLElement>(null);
  const prev = useRef(p.sz);
  useEffect(() => {
    const was = prev.current;
    prev.current = p.sz;
    if (!p.flash || was === p.sz || !fl.current || reducedMotion()) return;
    fl.current.animate([{ opacity: p.sz > was ? 1 : 0.45 }, { opacity: 0 }], { duration: 650, easing: "cubic-bezier(.2,.7,.1,1)" });
  }, [p.sz, p.flash]);
  const enter = (e: MouseEvent<HTMLDivElement>) => p.onHover(p.side, p.i, e.currentTarget.offsetTop);
  return (
    <div className={`tq-r is-${p.side}${p.inR ? " in" : ""}${p.hov ? " hov" : ""}`} onMouseEnter={enter} role="row">
      <i className="tq-cum" style={{ transform: `scaleX(${p.cumW})` }} />
      <i className="tq-lvl" style={{ transform: `scaleX(${p.lvlW})` }} />
      <i className="tq-fl" ref={fl} />
      <button className="num tq-px" role="cell" onClick={() => p.onPick(p.side, p.i, "px")} title="Use as limit price">{p.label}</button>
      <button className="num tq-sz" role="cell" onClick={() => p.onPick(p.side, p.i, "sz")} title="Use the size up to this level">{fsize(p.sz, p.px, p.unit)}</button>
      <button className="num tq-tot" role="cell" onClick={() => p.onPick(p.side, p.i, "sz")} title="Use the size up to this level">{p.unit === "usd" ? fcomp(p.usd) : fsize(p.cum, p.px, "coin")}</button>
    </div>
  );
});

/* ---------------- mid row ---------------- */

function Mid({ px, spread, mid, fmt, flash }: { px: number | null; spread: number | null; mid: number | null; fmt: (n: number) => string; flash: boolean }) {
  const dir = useDir(px);
  const tk = useTick(px, flash);
  return (
    <div className={`tq-mid${dir ? ` is-${dir}` : ""}`}>
      <button className={`tq-mid-px num ${tk}`} onClick={() => px != null && emit("pick-price", { px })} title="Mark price · use as limit price">
        <span className="tq-arr" aria-hidden="true">{dir === "dn" ? "▼" : "▲"}</span>
        {px != null ? fpx(px) : "—"}
      </button>
      <span className="tq-mid-s num">
        {spread != null && mid ? <><small>Spread</small> {fmt(spread)} <em>{((spread / mid) * 1e4).toFixed(2)} bp</em></> : null}
      </span>
    </div>
  );
}

/* ---------------- ladder ---------------- */

const side = (l: Lvl[], n: number): Row[] => {
  const out: Row[] = [];
  let c = 0, u = 0;
  for (let i = 0; i < Math.min(n, l.length); i++) { c += l[i].sz; u += l[i].sz * l[i].px; out.push({ px: l[i].px, sz: l[i].sz, cum: c, ntl: u }); }
  return out;
};

function Ladder({ book, coin, mode, unit, dec, markPx, rowH, midH, flash }: {
  book: Book; coin: string; mode: Mode; unit: Unit; dec: number; markPx: number | null; rowH: number; midH: number; flash: boolean;
}) {
  const [ref, box] = useBox<HTMLDivElement>();
  const [hov, setHov] = useState<{ side: Side; i: number; y: number } | null>(null);
  const fmt = useMemo(() => { const f = pxFmt(dec); return (n: number) => f.format(n); }, [dec]);

  const avail = Math.max(0, box.h - midH);
  const per = box.h ? Math.max(1, Math.min(20, Math.floor((mode === "both" ? avail / 2 : avail) / rowH))) : 11;

  const v = useMemo(() => {
    const asks = mode === "bids" ? [] : side(book.asks, per);
    const bids = mode === "asks" ? [] : side(book.bids, per);
    let maxCum = 1e-12, maxLvl = 1e-12;
    for (const r of asks) maxLvl = Math.max(maxLvl, r.sz);
    for (const r of bids) maxLvl = Math.max(maxLvl, r.sz);
    if (asks.length) maxCum = Math.max(maxCum, asks[asks.length - 1].cum);
    if (bids.length) maxCum = Math.max(maxCum, bids[bids.length - 1].cum);
    // imbalance always over both sides, whatever is displayed
    const ia = side(book.asks, per), ib = side(book.bids, per);
    const ta = ia.length ? ia[ia.length - 1].ntl : 0, tb = ib.length ? ib[ib.length - 1].ntl : 0;
    const a0 = book.asks[0]?.px, b0 = book.bids[0]?.px;
    return {
      asks, bids, maxCum, maxLvl, ratio: ta + tb ? tb / (ta + tb) : 0.5, ta, tb,
      spread: a0 != null && b0 != null ? a0 - b0 : null, mid: a0 != null && b0 != null ? (a0 + b0) / 2 : null,
    };
  }, [book, per, mode]);

  const rowsRef = useRef(v);
  useEffect(() => { rowsRef.current = v; }, [v]);
  const onHover = useCallback((s: Side, i: number, y: number) => setHov((h) => (h && h.side === s && h.i === i && h.y === y ? h : { side: s, i, y })), []);
  const onPick = useCallback((s: Side, i: number, what: "px" | "sz") => {
    const r = (s === "a" ? rowsRef.current.asks : rowsRef.current.bids)[i];
    if (!r) return;
    if (what === "px") emit("pick-price", { px: r.px });
    else emit("pick-size", { sz: r.cum });
  }, []);

  const hr = hov ? (hov.side === "a" ? v.asks : v.bids)[hov.i] : undefined;
  const tipBelow = hov ? (hov.side === "b" ? hov.y + rowH + 64 < box.h : hov.y < 64) : false;

  const rows = (s: Side, list: Row[]) => {
    const out = list.map((r, i) => (
      <LRow key={r.px} side={s} i={i} px={r.px} sz={r.sz} cum={r.cum} usd={r.ntl} unit={unit}
        cumW={r.cum / v.maxCum} lvlW={r.sz / v.maxLvl} label={fmt(r.px)}
        inR={!!hov && hov.side === s && i <= hov.i} hov={!!hov && hov.side === s && i === hov.i}
        flash={flash} onHover={onHover} onPick={onPick} />
    ));
    return s === "a" ? out.reverse() : out;
  };

  const mid = <Mid px={markPx ?? v.mid} spread={v.spread} mid={v.mid} fmt={fmt} flash={flash} />;
  const empty = !book.asks.length && !book.bids.length;

  return (
    <>
      <div className="tq-lad" ref={ref} onMouseLeave={() => setHov(null)} role="table" aria-label={`${coin} order book`}>
        {empty ? <p className="tq-empty">No resting orders on Hyperliquid for {coin}.</p> : (
          <>
            {mode !== "bids" && <div className="tq-side is-a">{rows("a", v.asks)}</div>}
            {mid}
            {mode !== "asks" && <div className="tq-side is-b">{rows("b", v.bids)}</div>}
          </>
        )}
        {hov && hr && (
          <div className={`tq-tip num ${tipBelow ? "is-below" : "is-above"}`} style={{ top: tipBelow ? hov.y + rowH + 4 : hov.y - 4 }}>
            <span><small>Avg</small>{fmt(hr.ntl / hr.cum)}</span>
            <span><small>Size</small>{fsize(hr.cum, hr.px, "coin")} {coin}</span>
            <span><small>Value</small>{fcomp(hr.ntl)}</span>
          </div>
        )}
      </div>
      <div className="tq-imb" aria-label="Bid / ask imbalance over the visible levels" title={`Bids ${fcomp(v.tb)} · Asks ${fcomp(v.ta)}`}>
        <span className="num is-up">B {(v.ratio * 100).toFixed(0)}%</span>
        <div><i style={{ transform: `scaleX(${v.ratio})` }} /></div>
        <span className="num is-dn">{((1 - v.ratio) * 100).toFixed(0)}% S</span>
      </div>
    </>
  );
}

function Skeleton({ n }: { n: number }) {
  return (
    <div className="tq-lad tq-load" aria-busy="true">
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className={`tq-r tq-sk${i === Math.floor(n / 2) ? " is-midsk" : ""}`}>
          <span className="k-skel" style={{ width: `${50 + ((i * 13) % 30)}%` }} />
          <span className="k-skel" style={{ width: `${35 + ((i * 29) % 45)}%` }} />
          <span className="k-skel" style={{ width: `${45 + ((i * 7) % 40)}%` }} />
        </div>
      ))}
    </div>
  );
}

/* ---------------- panel ---------------- */

const SPLIT_MIN_H = 560;

export default function BookPanel({ coin, mark }: { coin: string; mark?: number }) {
  const { prefs, set } = usePrefs();
  const conn = useConn();
  const ctx = useAssetCtx(coin);
  const [loc, setLoc] = useLocal<{ tab: Tab | null; unit: Unit; mode: Mode }>("dp-tq-v1", { tab: null, unit: "coin", mode: "both" });
  const [pref, box] = useBox<HTMLElement>();

  const sig = prefs.bookSig[coin] ?? null;
  const book = useL2(coin, sig, 20);
  const late = useLate(`${coin}:${sig}`, 9000);

  const markPx = mark ?? ctx?.mark ?? null;
  const ref = markPx ?? (book?.bids[0] && book?.asks[0] ? (book.bids[0].px + book.asks[0].px) / 2 : null);
  const mag = ref ? intDigits(ref) : null;
  const opts = useMemo(() => {
    if (mag == null) return [null, 5, 4, 3, 2].map((s) => ({ sig: s as number | null, tick: null as number | null }));
    const p = 10 ** (mag - 1);
    const base = tickFor(p, null);
    return [{ sig: null as number | null, tick: base as number | null }, ...[5, 4, 3, 2].map((s) => ({ sig: s as number | null, tick: tickFor(p, s) as number | null })).filter((o) => o.tick! > base)];
  }, [mag]);
  const cur = opts.find((o) => o.sig === sig) ?? opts[0];
  const dec = cur.tick != null ? decFor(cur.tick) : 2;
  const fmt = useMemo(() => { const f = pxFmt(dec); return (n: number) => f.format(n); }, [dec]);

  const tab: Tab = loc.tab ?? (prefs.bookView === "trades" ? "trades" : "book");
  const canSplit = box.h >= SPLIT_MIN_H;
  const splitOn = false; // BELL: no stacked book + trades view
  const split = splitOn && canSplit && tab !== "depth";
  const pickTab = (t: Tab) => {
    setLoc({ tab: t });
    if (t !== "depth" && !splitOn) set({ bookView: t });
  };
  const setSig = (s: number | null) => set((p) => ({ bookSig: { ...p.bookSig, [coin]: s } }));
  const setUnit = useCallback((u: Unit) => setLoc({ unit: u }), [setLoc]);

  const dense = prefs.density === "compact";
  const rowH = dense ? 18 : 22, midH = dense ? 30 : 36;
  const showBook = tab === "book" || split;
  const showTrades = tab === "trades" || split;
  const live = conn.state === "live";
  const uLabel = loc.unit === "usd" ? "USD" : coin;

  return (
    <section ref={pref} className={`ap-pan tq${dense ? " is-dense" : ""}${split ? " is-split" : ""}`} aria-label="Order book and trades"
      style={{ ["--tq-rh" as string]: `${rowH}px`, ["--tq-mh" as string]: `${midH}px` }}>
      <header className="tq-h">
        <div className="tq-tabs" role="tablist" aria-label="Book view">
          {(["book", "trades", "depth"] as Tab[]).map((t) => {
            const on = t === tab || (split && t !== "depth");
            return <button key={t} role="tab" aria-selected={on} className={on ? "on" : ""} onClick={() => pickTab(t)}>{t === "book" ? "Book" : t === "trades" ? "Trades" : "Depth"}</button>;
          })}
        </div>
        <span className={`tq-st ${live ? "is-live" : "is-wait"}`} title={live ? `Hyperliquid socket live${conn.rtt != null ? ` · ${conn.rtt} ms` : ""}` : conn.state === "connecting" ? "Connecting to Hyperliquid" : "Socket down: polling Hyperliquid over HTTP while reconnecting"}>
          <i /><span className="tq-st-t">{live ? "Hyperliquid · live" : conn.state === "connecting" ? "Connecting" : "Reconnecting"}</span>
        </span>
      </header>

      {(showBook || tab === "depth") && (
        <div className="tq-bar">
          <label className="tq-sel" title="Price grouping">
            <span className="sr">Price grouping</span>
            <select value={sig == null ? "n" : String(sig)} onChange={(e) => setSig(e.target.value === "n" ? null : +e.target.value)}>
              {opts.map((o) => <option key={o.sig ?? "n"} value={o.sig ?? "n"}>{o.tick != null ? fmtTick(o.tick) : o.sig == null ? "Full" : `${o.sig} sf`}</option>)}
            </select>
            <svg viewBox="0 0 10 10" width="8" height="8" aria-hidden="true"><path d="M2 3.5l3 3 3-3" /></svg>
          </label>
          {showBook && (
            <div className="tq-modes" role="radiogroup" aria-label="Sides">
              {(["both", "bids", "asks"] as Mode[]).map((m) => (
                <button key={m} role="radio" aria-checked={loc.mode === m} className={`tq-ib${loc.mode === m ? " on" : ""}`} onClick={() => setLoc({ mode: m })} title={m === "both" ? "Bids and asks" : m === "bids" ? "Bids only" : "Asks only"}>
                  <ModeIcon m={m} />
                </button>
              ))}
            </div>
          )}
          <div className="tq-seg" role="radiogroup" aria-label="Size unit">
            {(["coin", "usd"] as Unit[]).map((u) => (
              <button key={u} role="radio" aria-checked={loc.unit === u} className={loc.unit === u ? "on" : ""} onClick={() => setUnit(u)}>{u === "usd" ? "USD" : coin}</button>
            ))}
          </div>
        </div>
      )}

      {showBook && (
        <div className="tq-book">
          <div className="tq-cols" role="row">
            <span role="columnheader">Price</span>
            <button role="columnheader" className="tq-unit-h" onClick={() => setUnit(loc.unit === "usd" ? "coin" : "usd")} title="Switch size unit">Size ({uLabel})</button>
            <span role="columnheader">Total ({uLabel})</span>
          </div>
          {book ? (
            <Ladder book={book} coin={coin} mode={loc.mode} unit={loc.unit} dec={dec} markPx={markPx} rowH={rowH} midH={midH} flash={prefs.flash} />
          ) : late && live ? (
            <p className="tq-empty tq-grow">No book from Hyperliquid for {coin}.</p>
          ) : (
            <Skeleton n={15} />
          )}
        </div>
      )}

      {showTrades && <Trades coin={coin} unit={loc.unit} onUnit={setUnit} />}

      {tab === "depth" && !split && (
        book ? <Depth book={book} coin={coin} unit={loc.unit} fmt={fmt} /> : <Skeleton n={12} />
      )}
    </section>
  );
}
