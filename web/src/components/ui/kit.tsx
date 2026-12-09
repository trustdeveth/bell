"use client";

// Shared app/docs primitives. CSS: src/styles/kit.css (prefix `k-`).
import type { ReactNode } from "react";
import { ago } from "@/lib/useApi";

/** Page header: title, one plain sentence saying what the page is for, optional right slot. (`board` is accepted for old call sites and ignored.) */
export function PageHeader({ title, sub, right }: { board?: string; title: ReactNode; sub?: ReactNode; right?: ReactNode }) {
  return (
    <header className="k-ph">
      <div className="k-ph-top">
        <div className="k-ph-l">
          <h1 className="k-ph-t">{title}</h1>
          {sub && <p className="k-ph-s">{sub}</p>}
        </div>
        {right && <div className="k-ph-r">{right}</div>}
      </div>
    </header>
  );
}

export function Kpi({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: "signal" | "up" | "down" | "amber" }) {
  return (
    <div className={`k-kpi${tone ? ` is-${tone}` : ""}`}>
      <div className="k-kpi-l">{label}</div>
      <div className="k-kpi-v num">{value}</div>
      {sub && <div className="k-kpi-s">{sub}</div>}
    </div>
  );
}
export const KpiRow = ({ children }: { children: ReactNode }) => <div className="k-kpis">{children}</div>;

/** Card: the one panel style, with an optional title row. */
export function Card({ title, right, children, pad = true, className = "" }: { title?: ReactNode; right?: ReactNode; children: ReactNode; pad?: boolean; className?: string }) {
  return (
    <section className={`k-card ${className}`}>
      {(title || right) && (
        <div className="k-card-h">
          <h3 className="k-card-t">{title}</h3>
          {right && <div className="k-card-r">{right}</div>}
        </div>
      )}
      <div className={pad ? "k-card-b" : ""}>{children}</div>
    </section>
  );
}

/** Data source + freshness. Put one near every live number. */
export function Source({ source, at }: { source: string; at?: number | null }) {
  return (
    <span className="k-src num" title={at ? new Date(at).toISOString() : undefined}>
      <i className="lamp up" aria-hidden="true" /> {source} · {ago(at)}
    </span>
  );
}

export function Badge({ children, tone = "line" }: { children: ReactNode; tone?: "line" | "signal" | "up" | "down" | "amber" }) {
  return <span className={`k-badge is-${tone}`}>{children}</span>;
}

/** Status lamp + label (OPEN / CLOSED / WEEKEND / PAUSED). */
export function Lamp({ tone, children }: { tone: "up" | "down" | "amber" | "muted"; children: ReactNode }) {
  return <span className={`k-lampl is-${tone}`}><i className="lamp" aria-hidden="true" />{children}</span>;
}

/** Write action that needs deployed contracts: disabled with an honest label until launch. */
export function LaunchGate({ live, children, onClick, kind = "signal" }: { live: boolean; children: ReactNode; onClick?: () => void; kind?: "signal" | "line" }) {
  return (
    <button type="button" className={`k-btn is-${kind}`} disabled={!live} onClick={live ? onClick : undefined} title={live ? undefined : "Coming soon"}>
      {live ? children : "Coming soon"}
    </button>
  );
}

export function Empty({ title, sub, action }: { title: string; sub?: ReactNode; action?: ReactNode }) {
  return (
    <div className="k-empty">
      <div className="k-empty-t">{title}</div>
      {sub && <div className="k-empty-s">{sub}</div>}
      {action}
    </div>
  );
}

export const Skeleton = ({ h = 18, w = "100%" }: { h?: number; w?: number | string }) => <span className="k-skel" style={{ height: h, width: w }} />;

/** Signed % with up/down colour. */
export function Chg({ v, d = 2 }: { v: number | null | undefined; d?: number }) {
  if (v == null || !Number.isFinite(v)) return <span className="num">—</span>;
  return <span className={`num ${v > 0 ? "up" : v < 0 ? "down" : ""}`}>{v > 0 ? "+" : ""}{(v * 100).toFixed(d)}%</span>;
}
