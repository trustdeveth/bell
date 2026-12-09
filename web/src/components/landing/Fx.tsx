"use client";

import { useEffect, useRef, type CSSProperties } from "react";

/**
 * Number that counts up from 0 the first time it scrolls into view, then eases between live values.
 * Text is written straight to the DOM (no React re-render per frame). Reduced motion: shows the value.
 */
/** `anchor`: observe the closest ancestor matching this selector instead (use when the number sits inside a clip-path reveal). */
export function CountUp({ value, format, dur = 1500, className, anchor }: { value: number | null | undefined; format: (v: number) => string; dur?: number; className?: string; anchor?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useRef<number | null>(null);
  const seen = useRef(false);
  const fmt = useRef(format);
  useEffect(() => { fmt.current = format; });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (value == null || !Number.isFinite(value)) { el.textContent = "…"; return; }
    const target = value;
    let raf = 0;
    const run = (from: number, ms: number) => {
      const t0 = performance.now();
      const step = (t: number) => {
        const k = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - k, 4);
        el.textContent = fmt.current(from + (target - from) * e);
        if (k < 1) raf = requestAnimationFrame(step);
        else shown.current = target;
      };
      raf = requestAnimationFrame(step);
    };
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { el.textContent = fmt.current(target); shown.current = target; return; }
    if (seen.current) {
      const from = shown.current ?? target;
      if (from === target) el.textContent = fmt.current(target);
      else run(from, Math.min(700, dur));
      return () => cancelAnimationFrame(raf);
    }
    el.textContent = fmt.current(0);
    const io = new IntersectionObserver(([en]) => {
      // already scrolled past (restored scroll position): just show the value
      if (!en.isIntersecting && en.boundingClientRect.bottom < 0) { seen.current = true; io.disconnect(); el.textContent = fmt.current(target); shown.current = target; return; }
      if (!en.isIntersecting) return;
      seen.current = true;
      io.disconnect();
      run(0, dur);
    }, { threshold: 0.3 });
    io.observe((anchor && el.closest(anchor)) || el);
    return () => { io.disconnect(); cancelAnimationFrame(raf); };
  }, [value, dur, anchor]);

  return <span ref={ref} className={className} />;
}

/** Splits a line into words that blur up one after another once `.cx-ready` lands on the root. */
export function Words({ text, from = 0, step = 90, className = "" }: { text: string; from?: number; step?: number; className?: string }) {
  const ws = text.split(" ");
  return (
    <>
      {ws.map((w, i) => (
        <span key={i}>
          <span className={`cx-w ${className}`} style={{ "--wd": `${from + i * step}ms` } as CSSProperties}>{w}</span>
          {i < ws.length - 1 ? " " : ""}
        </span>
      ))}
    </>
  );
}
