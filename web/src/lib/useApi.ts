"use client";

import { useEffect, useRef, useState } from "react";

/** Poll a same-origin JSON endpoint. Keeps the last good value on transient errors; pauses while the tab is hidden. */
export function useApi<T>(url: string | null, intervalMs = 15000) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(Boolean(url));
  const urlRef = useRef(url);
  urlRef.current = url;

  useEffect(() => {
    if (!url) { setData(null); setLoading(false); return; }
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ctrl = new AbortController();
    setLoading(true);
    const tick = async () => {
      if (document.visibilityState === "hidden") { timer = setTimeout(tick, intervalMs); return; }
      try {
        const r = await fetch(url, { signal: ctrl.signal, cache: "no-store" });
        const j = await r.json();
        if (!alive || urlRef.current !== url) return;
        if (!r.ok || j?.ok === false) setError(j?.error ?? `HTTP ${r.status}`);
        else { setData(j as T); setError(null); }
      } catch (e) {
        if (alive && (e as Error).name !== "AbortError") setError("unavailable");
      } finally {
        if (alive) { setLoading(false); if (intervalMs > 0) timer = setTimeout(tick, intervalMs); }
      }
    };
    tick();
    // coming back to the tab: refresh now instead of waiting out the interval
    const onVis = () => { if (document.visibilityState === "visible" && intervalMs > 0) { if (timer) clearTimeout(timer); tick(); } };
    document.addEventListener("visibilitychange", onVis);
    return () => { alive = false; ctrl.abort(); if (timer) clearTimeout(timer); document.removeEventListener("visibilitychange", onVis); };
  }, [url, intervalMs]);

  return { data, error, loading };
}

/** "12 s ago" style freshness label. */
export function ago(at: number | undefined | null, now = Date.now()): string {
  if (!at) return "—";
  const s = Math.max(0, Math.round((now - at) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  return `${Math.round(s / 86400)}d ago`;
}

export const short = (a: string) => (a && a.length > 12 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a);
