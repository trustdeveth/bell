"use client";

/** Shared terminal helpers (ported from the DARKPOOL terminal): polling, book/candle types and number formats. */

import { useEffect, useState } from "react";

export function usePoll<T>(url: string | null, ms: number) {
  const [data, setData] = useState<{ url: string; v: T } | null>(null);
  useEffect(() => {
    if (!url) return;
    let dead = false;
    const run = async () => {
      if (document.hidden) return;
      try {
        const r = await fetch(url, { cache: "no-store" });
        if (r.ok && !dead) setData({ url, v: (await r.json()) as T });
      } catch { /* keep last */ }
    };
    run();
    const id = setInterval(run, ms);
    return () => { dead = true; clearInterval(id); };
  }, [url, ms]);
  return data && data.url === url ? data.v : null;
}

export type Lvl = { px: number; sz: number; n: number };
export type Book = { coin: string; time: number; bids: Lvl[]; asks: Lvl[] };
export type Candle = { t: number; o: number; h: number; l: number; c: number; v: number };

/** Price with enough significant digits for any market. */
export function fpx(n: number | null | undefined) {
  if (n == null || !isFinite(n)) return "—";
  const a = Math.abs(n);
  const d = a >= 10000 ? 1 : a >= 1000 ? 2 : a >= 10 ? 3 : a >= 1 ? 4 : Math.min(8, Math.max(4, 3 - Math.floor(Math.log10(a || 1)) + 1));
  return n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
}
export const fsz = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : n >= 1e4 ? `${(n / 1e3).toFixed(1)}K` : n >= 100 ? n.toFixed(1) : n >= 1 ? n.toFixed(3) : n.toFixed(4));
export const fusd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const fpct = (n: number, d = 2) => `${n >= 0 ? "+" : ""}${(n * 100).toFixed(d)}%`;
export const usd = (n: number | null | undefined) =>
  n == null || !isFinite(n) ? "—" : n >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}K` : `$${n.toFixed(0)}`;
