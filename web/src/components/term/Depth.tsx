"use client";

/**
 * Cumulative depth of the Hyperliquid book around the mid: bids (green) to the left, asks (red) to the right.
 * SVG, no grid and no crosshair lines; hover shows a dot on the curve and a readout pill.
 */

import { useMemo, useState, type PointerEvent } from "react";
import { emit } from "./bus";
import type { Book } from "./data";
import { fcomp, fsize, useBox, type Unit } from "./Trades";

type Pt = { px: number; cum: number; ntl: number };

const accum = (l: Book["bids"]): Pt[] => {
  let c = 0, u = 0;
  return l.map((x) => ({ px: x.px, cum: (c += x.sz), ntl: (u += x.sz * x.px) }));
};

export default function Depth({ book, coin, unit, fmt }: { book: Book; coin: string; unit: Unit; fmt: (px: number) => string }) {
  const [ref, box] = useBox<HTMLDivElement>();
  const [hx, setHx] = useState<number | null>(null);

  const d = useMemo(() => {
    const bids = accum(book.bids), asks = accum(book.asks);
    if (!bids.length || !asks.length) return null;
    const mid = (bids[0].px + asks[0].px) / 2;
    const half = Math.max(mid - bids[bids.length - 1].px, asks[asks.length - 1].px - mid, mid * 1e-6);
    const top = Math.max(bids[bids.length - 1].cum, asks[asks.length - 1].cum) * 1.12;
    return { bids, asks, mid, lo: mid - half, hi: mid + half, top };
  }, [book]);

  const W = box.w, H = box.h, PAD_B = 22, PAD_T = 30;
  const geo = useMemo(() => {
    if (!d || !W || !H) return null;
    const x = (p: number) => ((p - d.lo) / (d.hi - d.lo)) * W;
    const y = (c: number) => H - PAD_B - (c / d.top) * (H - PAD_B - PAD_T);
    const base = H - PAD_B;
    const step = (pts: Pt[], edge: number) => {
      let line = `M${x(pts[0].px)},${base} L${x(pts[0].px)},${y(pts[0].cum)}`;
      for (let i = 1; i < pts.length; i++) line += ` L${x(pts[i].px)},${y(pts[i - 1].cum)} L${x(pts[i].px)},${y(pts[i].cum)}`;
      line += ` L${edge},${y(pts[pts.length - 1].cum)}`;
      return { line, area: `${line} L${edge},${base} Z` };
    };
    return { x, y, base, b: step(d.bids, 0), a: step(d.asks, W) };
  }, [d, W, H]);

  const hov = useMemo(() => {
    if (hx == null || !d || !geo) return null;
    const px = d.lo + (hx / W) * (d.hi - d.lo);
    const bid = px <= d.mid;
    const pts = bid ? d.bids : d.asks;
    let k = -1;
    for (let i = 0; i < pts.length; i++) if (bid ? pts[i].px >= px : pts[i].px <= px) k = i; else break;
    if (k < 0) return null;
    const p = pts[k];
    return { bid, p, x: hx, y: geo.y(p.cum), avg: p.ntl / p.cum };
  }, [hx, d, geo, W]);

  const move = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setHx(Math.max(0, Math.min(r.width, e.clientX - r.left)));
  };

  return (
    <div className="tq-depth" ref={ref} onPointerMove={move} onPointerLeave={() => setHx(null)}
      onClick={() => hov && emit("pick-price", { px: hov.p.px })} role="img"
      aria-label={d ? `${coin} depth: ${fsize(d.bids[d.bids.length - 1].cum, d.mid, unit)} bid, ${fsize(d.asks[d.asks.length - 1].cum, d.mid, unit)} ask` : `${coin} depth`}>
      {d && geo ? (
        <>
          <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
            <defs>
              <linearGradient id="tq-dg-b" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="var(--long)" stopOpacity="0.32" /><stop offset="1" stopColor="var(--long)" stopOpacity="0.04" /></linearGradient>
              <linearGradient id="tq-dg-a" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="var(--short)" stopOpacity="0.32" /><stop offset="1" stopColor="var(--short)" stopOpacity="0.04" /></linearGradient>
            </defs>
            <path d={geo.b.area} fill="url(#tq-dg-b)" />
            <path d={geo.a.area} fill="url(#tq-dg-a)" />
            <path d={geo.b.line} className="tq-dl is-b" />
            <path d={geo.a.line} className="tq-dl is-a" />
            {hov && <circle cx={hov.x} cy={hov.y} r={4} className={`tq-ddot ${hov.bid ? "is-b" : "is-a"}`} />}
          </svg>
          <span className="tq-dlab is-l num">{fmt(d.lo)}</span>
          <span className="tq-dlab is-m num">{fmt(d.mid)}</span>
          <span className="tq-dlab is-r num">{fmt(d.hi)}</span>
          <div className="tq-dsum num">
            <span className="is-up">Σ {fsize(d.bids[d.bids.length - 1].cum, d.mid, unit)}</span>
            <span className="is-dn">{fsize(d.asks[d.asks.length - 1].cum, d.mid, unit)} Σ</span>
          </div>
          {hov && (
            <div className={`tq-dread num ${hov.bid ? "is-b" : "is-a"}`} style={{ left: Math.min(Math.max(hov.x, 70), W - 70) }}>
              <b>{fmt(hov.p.px)}</b>
              <span>{fsize(hov.p.cum, hov.avg, "coin")} {coin} · {fcomp(hov.p.ntl)}</span>
              <span>avg {fmt(hov.avg)}</span>
            </div>
          )}
        </>
      ) : (
        <p className="tq-empty">{d === null ? "Waiting for both sides of the book." : ""}</p>
      )}
    </div>
  );
}
