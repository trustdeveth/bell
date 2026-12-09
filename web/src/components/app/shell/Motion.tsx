"use client";

import { useEffect } from "react";

/** Segmented controls whose active child gets a sliding pill (CSS: app.css `.has-ind::before`). */
const SEG = ".ax-nav, .k-seg, .a1-tabs, .a1-seg";
/** Panels that get the pointer-following spotlight border (CSS: app.css `[data-spot]`). */
const SPOT = ".k-card, .a1-board, .a1-mod, .k-kpi, .a1-intro, .a2-tokbar, .a2-hero";

/**
 * App-wide motion helpers with no DOM insertion (only CSS custom properties on existing elements):
 * - sliding active indicator for segmented controls and the app nav, re-placed after clicks, route changes, resizes and
 *   once a second (cheap: a handful of offset reads), so live-ticking content never drives layout reads;
 * - pointer-following spotlight on cards (hover-capable pointers only, rAF-throttled).
 * Both are skipped when the user prefers reduced motion.
 */
export default function Motion({ path }: { path: string }) {
  useEffect(() => {
    const root = document.querySelector<HTMLElement>(".as.ax");
    if (!root || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let raf = 0;
    const place = () => {
      raf = 0;
      root.querySelectorAll<HTMLElement>(SEG).forEach((el) => {
        const on = el.querySelector<HTMLElement>(":scope > .on");
        if (!el.classList.contains("has-ind")) el.classList.add("has-ind");
        if (!on) { el.style.setProperty("--io", "0"); return; }
        el.style.setProperty("--ix", `${on.offsetLeft}px`);
        el.style.setProperty("--iy", `${on.offsetTop}px`);
        el.style.setProperty("--iw", `${on.offsetWidth}px`);
        el.style.setProperty("--ih", `${on.offsetHeight}px`);
        el.style.setProperty("--io", "1");
      });
    };
    const queue = () => { if (!raf) raf = requestAnimationFrame(place); };
    queue();
    const onClick = () => { queue(); setTimeout(queue, 60); };
    root.addEventListener("click", onClick);
    const iv = window.setInterval(queue, 1000);
    window.addEventListener("resize", queue);
    document.fonts?.ready.then(queue).catch(() => {});

    // spotlight
    const hover = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    let spotRaf = 0, lastEv: PointerEvent | null = null, lastEl: HTMLElement | null = null;
    const spot = () => {
      spotRaf = 0;
      if (!lastEv) return;
      const el = (lastEv.target as Element | null)?.closest?.<HTMLElement>(SPOT) ?? null;
      if (lastEl && lastEl !== el) lastEl.removeAttribute("data-spot");
      lastEl = el;
      if (!el) return;
      const r = el.getBoundingClientRect();
      el.style.setProperty("--mx", `${lastEv.clientX - r.left}px`);
      el.style.setProperty("--my", `${lastEv.clientY - r.top}px`);
      if (!el.hasAttribute("data-spot")) el.setAttribute("data-spot", "");
    };
    const onMove = (e: PointerEvent) => { lastEv = e; if (!spotRaf) spotRaf = requestAnimationFrame(spot); };
    const onLeave = () => { lastEl?.removeAttribute("data-spot"); lastEl = null; };
    if (hover) { root.addEventListener("pointermove", onMove, { passive: true }); root.addEventListener("pointerleave", onLeave); }

    return () => {
      root.removeEventListener("click", onClick);
      window.clearInterval(iv);
      window.removeEventListener("resize", queue);
      if (raf) cancelAnimationFrame(raf);
      if (spotRaf) cancelAnimationFrame(spotRaf);
      root.removeEventListener("pointermove", onMove);
      root.removeEventListener("pointerleave", onLeave);
    };
  }, [path]);
  return null;
}
