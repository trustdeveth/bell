"use client";

// Multi-series line chart (SVG): one y-axis, recessive grid, legend above, direct end labels for ≤ 5 series,
// crosshair + tooltip on hover/touch. Data are real series passed in by the caller.
import { useEffect, useMemo, useRef, useState } from "react";

export type Pt = { t: number; v: number };
export type Series = { key: string; label: string; color: string; dash?: boolean; width?: number; points: Pt[] };

/** Categorical slots that read on both the day and night surfaces (fixed order, never cycled). */
export const CAT = ["#4f7cff", "#f0623a", "#0fa98a", "#d99a00", "#d6457f"] as const;

type Props = {
  series: Series[];
  height?: number;
  yFmt: (v: number) => string;
  xFmt: (t: number) => string;
  tipXFmt?: (t: number) => string;
  /** horizontal reference line, e.g. 0 for returns or 1 for an index */
  base?: number;
  endLabels?: boolean;
  ariaLabel: string;
};

export default function LineChart({ series, height = 260, yFmt, xFmt, tipXFmt, base, endLabels = true, ariaLabel }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(640);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(260, Math.floor(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const narrow = w < 520;
  const padL = narrow ? 46 : 58, padR = endLabels && !narrow ? 78 : 12, padT = 12, padB = 26;
  const geo = useMemo(() => {
    const all = series.flatMap((s) => s.points).filter((p) => Number.isFinite(p.v));
    if (!all.length) return null;
    let t0 = Infinity, t1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const p of all) { t0 = Math.min(t0, p.t); t1 = Math.max(t1, p.t); y0 = Math.min(y0, p.v); y1 = Math.max(y1, p.v); }
    if (base != null) { y0 = Math.min(y0, base); y1 = Math.max(y1, base); }
    if (y1 === y0) { y1 += Math.abs(y1) * 0.01 || 0.01; y0 -= Math.abs(y0) * 0.01 || 0.01; }
    const span = y1 - y0; y0 -= span * 0.06; y1 += span * 0.06;
    if (t1 === t0) t1 = t0 + 1;
    const iw = w - padL - padR, ih = height - padT - padB;
    const x = (t: number) => padL + ((t - t0) / (t1 - t0)) * iw;
    const y = (v: number) => padT + (1 - (v - y0) / (y1 - y0)) * ih;
    const ticks = niceTicks(y0, y1, narrow ? 4 : 5);
    const xt: number[] = []; const nx = narrow ? 3 : 5;
    for (let i = 0; i <= nx; i++) xt.push(t0 + ((t1 - t0) * i) / nx);
    const times = Array.from(new Set(all.map((p) => p.t))).sort((a, b) => a - b);
    return { t0, t1, x, y, ticks, xt, times, iw, ih };
  }, [series, w, height, base, padL, padR, narrow]);

  if (!geo) return <div ref={wrap} className="a2-chart" style={{ height }} />;
  const { x, y, ticks, xt, times } = geo;

  const onMove = (clientX: number) => {
    const r = wrap.current?.getBoundingClientRect();
    if (!r) return;
    const px = clientX - r.left;
    const t = geo.t0 + ((px - padL) / geo.iw) * (geo.t1 - geo.t0);
    let best = times[0], bd = Infinity;
    for (const tt of times) { const d = Math.abs(tt - t); if (d < bd) { bd = d; best = tt; } }
    setHover(best);
  };

  const near = (s: Series, t: number) => {
    let best: Pt | null = null, bd = Infinity;
    for (const p of s.points) { const d = Math.abs(p.t - t); if (d < bd) { bd = d; best = p; } }
    return best;
  };

  // end labels: nudge apart so they don't collide
  const ends = endLabels && !narrow
    ? spread(series.map((s) => { const p = s.points[s.points.length - 1]; return p ? { key: s.key, label: s.label, color: s.color, v: p.v, yy: y(p.v) } : null; }).filter(Boolean) as { key: string; label: string; color: string; v: number; yy: number }[], 13)
    : [];

  const hx = hover != null ? x(hover) : null;
  const tipLeft = hx != null && hx > w / 2;

  return (
    <div ref={wrap} className="a2-chart" style={{ height }}
      onMouseMove={(e) => onMove(e.clientX)} onMouseLeave={() => setHover(null)}
      onTouchStart={(e) => onMove(e.touches[0].clientX)} onTouchMove={(e) => onMove(e.touches[0].clientX)} onTouchEnd={() => setHover(null)}>
      <svg width={w} height={height} role="img" aria-label={ariaLabel}>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={padL} x2={w - padR} y1={y(v)} y2={y(v)} className="a2-grid" />
            <text x={padL - 8} y={y(v) + 4} textAnchor="end" className="a2-axis">{yFmt(v)}</text>
          </g>
        ))}
        {base != null && <line x1={padL} x2={w - padR} y1={y(base)} y2={y(base)} className="a2-base" />}
        {xt.map((t, i) => (
          <text key={i} x={x(t)} y={height - 8} textAnchor={i === 0 ? "start" : i === xt.length - 1 ? "end" : "middle"} className="a2-axis">{xFmt(t)}</text>
        ))}
        {series.map((s) => {
          const pts = s.points.filter((p) => Number.isFinite(p.v));
          if (pts.length < 2) return null;
          const d = pts.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join("");
          return <path key={s.key} d={d} fill="none" stroke={s.color} strokeWidth={s.width ?? 2} strokeDasharray={s.dash ? "5 4" : undefined} strokeLinejoin="round" strokeLinecap="round" />;
        })}
        {ends.map((e) => (
          <g key={e.key}>
            <circle cx={w - padR + 6} cy={e.yy} r={3} fill={e.color} />
            <text x={w - padR + 13} y={e.yy + 4} className="a2-endl">{e.label}</text>
          </g>
        ))}
        {hx != null && (
          <g>
            <line x1={hx} x2={hx} y1={padT} y2={height - padB} className="a2-cross" />
            {series.map((s) => { const p = near(s, hover!); return p && Number.isFinite(p.v) ? <circle key={s.key} cx={x(p.t)} cy={y(p.v)} r={4} fill={s.color} stroke="var(--card)" strokeWidth={2} /> : null; })}
          </g>
        )}
      </svg>
      {hx != null && (
        <div className="a2-tip" style={tipLeft ? { right: w - hx + 12 } : { left: hx + 12 }}>
          <div className="a2-tip-t num">{(tipXFmt ?? xFmt)(hover!)}</div>
          {series.map((s) => { const p = near(s, hover!); return (
            <div key={s.key} className="a2-tip-r"><i style={{ background: s.color }} /><span>{s.label}</span><b className="num">{p ? yFmt(p.v) : "—"}</b></div>
          ); })}
        </div>
      )}
    </div>
  );
}

export function Legend({ series }: { series: Pick<Series, "key" | "label" | "color" | "dash">[] }) {
  return (
    <div className="a2-legend">
      {series.map((s) => (
        <span key={s.key}><i className={s.dash ? "is-dash" : ""} style={{ borderColor: s.color, background: s.dash ? "transparent" : s.color }} />{s.label}</span>
      ))}
    </div>
  );
}

function niceTicks(a: number, b: number, n: number): number[] {
  const span = b - a;
  const raw = span / n;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((s) => s >= raw) ?? raw;
  const out: number[] = [];
  for (let v = Math.ceil(a / step) * step; v <= b + 1e-12; v += step) out.push(+v.toPrecision(12));
  return out;
}

function spread<T extends { yy: number }>(arr: T[], gap: number): T[] {
  const s = [...arr].sort((p, q) => p.yy - q.yy);
  for (let i = 1; i < s.length; i++) if (s[i].yy - s[i - 1].yy < gap) s[i] = { ...s[i], yy: s[i - 1].yy + gap };
  return s;
}
