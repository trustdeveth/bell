"use client";

import { useEffect } from "react";

/**
 * Docs motion layer: scroll reveals (IntersectionObserver), callout shine on first view and a pointer-following
 * spotlight on cards. Only toggles data attributes / CSS variables; all motion lives in sky-docs.css
 * (transform + opacity only) and is skipped entirely under prefers-reduced-motion.
 */
const REVEAL = [
  ".dc-content > *",
  ".dc-pager",
  ".dh-how",
  ".dh-dial",
  ".dh-sec-t",
  ".dh-g",
  ".dh-api",
].join(",");

const SPOT = ".dh-g, .dc-card, .dc-pg, .dh-how-l li";

export default function DocsMotion({ routeKey }: { routeKey: string }) {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const vh = window.innerHeight;
    const els = Array.from(document.querySelectorAll<HTMLElement>(REVEAL));
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          const el = e.target as HTMLElement;
          el.dataset.rv = "1";
          io.unobserve(el);
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.08 },
    );
    for (const el of els) {
      // Above the fold is covered by the page-enter animation; only content below it reveals on scroll.
      if (el.getBoundingClientRect().top < vh * 0.9) continue;
      el.dataset.rv = "0";
      io.observe(el);
    }
    return () => {
      io.disconnect();
      for (const el of els) delete el.dataset.rv;
    };
  }, [routeKey]);

  useEffect(() => {
    if (!window.matchMedia("(hover: hover)").matches) return;
    let raf = 0;
    let last: { el: HTMLElement; x: number; y: number } | null = null;
    const flush = () => {
      raf = 0;
      if (!last) return;
      const r = last.el.getBoundingClientRect();
      last.el.style.setProperty("--mx", `${last.x - r.left}px`);
      last.el.style.setProperty("--my", `${last.y - r.top}px`);
    };
    const onMove = (e: PointerEvent) => {
      const el = (e.target as HTMLElement | null)?.closest?.(SPOT) as HTMLElement | null;
      if (!el) return;
      last = { el, x: e.clientX, y: e.clientY };
      if (!raf) raf = requestAnimationFrame(flush);
    };
    document.addEventListener("pointermove", onMove, { passive: true });
    return () => { document.removeEventListener("pointermove", onMove); if (raf) cancelAnimationFrame(raf); };
  }, []);

  return null;
}
