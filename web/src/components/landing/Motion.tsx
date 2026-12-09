"use client";

import { useEffect } from "react";
import dynamic from "next/dynamic";

const BellScene = dynamic(() => import("@/components/scene/BellScene"), { ssr: false, loading: () => null });

/** The 3D flap wall: one fixed layer behind the content, above the section backgrounds. */
export function SceneMount() {
  return (
    <div className="ld-scene" aria-hidden="true">
      <BellScene />
    </div>
  );
}

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const SPOT = ".cx-card, .cx-howp, .cx-stack, .cx-dash";
const TILT = ".cx-tok, .cx-tier-step";
const MAG = ".cx-btn";

/**
 * Landing motion controller. Everything writes CSS custom properties or classes; CSS does the drawing
 * with transform / opacity / filter only.
 * - Lenis smooth scroll.
 * - Reveals: `[data-reveal]` (blur-up) and `[data-inview]` (class only) get `.is-in` once.
 * - Scroll vars: nav progress, hero parallax (--hp), How timeline (--tp + lit steps), footer (--fp, --vel).
 * - Pointer: spotlight (--px/--py) on cards and panels, 3D tilt (--rx/--ry), magnetic buttons (--bx/--by).
 * - `[data-anim]` regions get `.cx-paused` offscreen: CSS animations and SMIL pause.
 * Reduced motion: native scroll, everything visible, no scroll or pointer effects.
 */
export function Motion() {
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const fine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    const root = document.documentElement;
    root.classList.add("ld-js");
    const offs: (() => void)[] = [];

    /* ---- reveals ---- */
    const els = Array.from(document.querySelectorAll<HTMLElement>("[data-reveal], [data-inview]"));
    let io: IntersectionObserver | null = null;
    if (reduce || !("IntersectionObserver" in window)) els.forEach((e) => e.classList.add("is-in"));
    else {
      io = new IntersectionObserver((entries) => {
        for (const en of entries) if (en.isIntersecting) { en.target.classList.add("is-in"); io?.unobserve(en.target); }
      }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
      els.forEach((e) => io!.observe(e));
    }

    /* ---- pause offscreen ---- */
    const anims = Array.from(document.querySelectorAll<HTMLElement>("[data-anim]"));
    const pio = new IntersectionObserver((entries) => {
      for (const en of entries) {
        const el = en.target as HTMLElement;
        el.classList.toggle("cx-paused", !en.isIntersecting);
        el.querySelectorAll("svg").forEach((s) => { try { if (en.isIntersecting) s.unpauseAnimations(); else s.pauseAnimations(); } catch { /* not an SVG root */ } });
      }
    }, { rootMargin: "120px 0px" });
    anims.forEach((a) => pio.observe(a));
    offs.push(() => pio.disconnect());

    // phones: the wall is centred behind the copy, so keep it quiet everywhere
    const scenes = Array.from(document.querySelectorAll<HTMLElement>("[data-scene]"));
    scenes.forEach((el) => { el.dataset.dimDesk = el.dataset.dim ?? "1"; });
    const fitDim = () => {
      const mob = window.innerWidth < 760;
      scenes.forEach((el) => { const d = Number(el.dataset.dimDesk ?? "1"); el.dataset.dim = String(mob ? Math.min(d, 0.22) : d); });
    };
    fitDim();
    window.addEventListener("resize", fitDim);
    offs.push(() => window.removeEventListener("resize", fitDim));

    /* ---- scroll-driven vars ---- */
    const prog = document.querySelector<HTMLElement>(".cx-prog");
    const hero = document.querySelector<HTMLElement>(".cx-hero");
    const steps = document.querySelector<HTMLElement>(".cx-steps");
    const stepLis = steps ? Array.from(steps.querySelectorAll<HTMLElement>(":scope > li")) : [];
    const foot = document.querySelector<HTMLElement>(".cx-foot");
    let lastY = window.scrollY, vel = 0, sraf = 0;
    const frame = () => {
      sraf = 0;
      const y = window.scrollY, vh = window.innerHeight;
      const max = Math.max(1, document.documentElement.scrollHeight - vh);
      if (prog) prog.style.transform = `scaleX(${clamp(y / max).toFixed(4)})`;
      if (reduce) return;
      if (hero && y < vh * 1.6) hero.style.setProperty("--hp", clamp(y / (vh * 0.9)).toFixed(4));
      if (steps) {
        const r = steps.getBoundingClientRect();
        if (r.bottom > -100 && r.top < vh + 100) {
          const line = vh * 0.62;
          steps.style.setProperty("--tp", clamp((line - r.top - 40) / Math.max(1, r.height - 80)).toFixed(4));
          for (const li of stepLis) { const b = li.getBoundingClientRect(); li.classList.toggle("is-on", b.top + b.height / 2 < line); }
        }
      }
      // velocity, eased; keeps ticking until it settles
      const dv = clamp((y - lastY) / 40, -1, 1);
      lastY = y;
      vel += (dv - vel) * 0.12;
      if (foot) {
        const r = foot.getBoundingClientRect();
        if (r.top < vh) {
          foot.style.setProperty("--fp", clamp(1 - r.top / vh).toFixed(4));
          foot.style.setProperty("--vel", vel.toFixed(4));
        }
      }
      if (Math.abs(vel) > 0.002) sraf = requestAnimationFrame(frame);
    };
    const onScroll = () => { if (!sraf) sraf = requestAnimationFrame(frame); };
    frame();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    offs.push(() => { window.removeEventListener("scroll", onScroll); window.removeEventListener("resize", onScroll); cancelAnimationFrame(sraf); });

    /* ---- pointer: spotlight, tilt, magnet ---- */
    if (fine && !reduce) {
      let tiltEl: HTMLElement | null = null, magEl: HTMLElement | null = null, praf = 0, ev: PointerEvent | null = null;
      const reset = (el: HTMLElement | null, a: string, b: string) => { if (el) { el.style.setProperty(a, "0"); el.style.setProperty(b, "0"); } };
      const run = () => {
        praf = 0;
        const e = ev;
        if (!e) return;
        const t = e.target instanceof Element ? e.target : null;
        const spot = t?.closest<HTMLElement>(SPOT);
        if (spot) { const r = spot.getBoundingClientRect(); spot.style.setProperty("--px", `${e.clientX - r.left}px`); spot.style.setProperty("--py", `${e.clientY - r.top}px`); }
        const tilt = t?.closest<HTMLElement>(TILT) ?? null;
        if (tilt !== tiltEl) { reset(tiltEl, "--rx", "--ry"); tiltEl = tilt; }
        if (tilt) {
          const r = tilt.getBoundingClientRect();
          const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
          tilt.style.setProperty("--rx", `${(-y * 8).toFixed(2)}deg`); tilt.style.setProperty("--ry", `${(x * 10).toFixed(2)}deg`);
        }
        const mag = t?.closest<HTMLElement>(MAG) ?? null;
        if (mag !== magEl) { reset(magEl, "--bx", "--by"); magEl = mag; }
        if (mag) {
          const r = mag.getBoundingClientRect();
          mag.style.setProperty("--bx", `${((e.clientX - r.left - r.width / 2) * 0.18).toFixed(1)}px`);
          mag.style.setProperty("--by", `${((e.clientY - r.top - r.height / 2) * 0.28).toFixed(1)}px`);
        }
      };
      const move = (e: PointerEvent) => { ev = e; if (!praf) praf = requestAnimationFrame(run); };
      const leave = () => { reset(tiltEl, "--rx", "--ry"); reset(magEl, "--bx", "--by"); tiltEl = magEl = null; };
      document.addEventListener("pointermove", move, { passive: true });
      document.documentElement.addEventListener("pointerleave", leave);
      offs.push(() => { document.removeEventListener("pointermove", move); document.documentElement.removeEventListener("pointerleave", leave); cancelAnimationFrame(praf); });
    }

    /* ---- smooth scroll ---- */
    let lenis: { raf: (t: number) => void; destroy: () => void } | null = null;
    let raf = 0;
    let dead = false;
    if (!reduce) {
      import("lenis").then(({ default: Lenis }) => {
        if (dead) return;
        const l = new Lenis({ lerp: 0.11, anchors: { offset: -64 }, smoothWheel: true });
        lenis = l;
        const loop = (t: number) => { l.raf(t); raf = requestAnimationFrame(loop); };
        raf = requestAnimationFrame(loop);
      }).catch(() => {});
    }
    return () => { dead = true; io?.disconnect(); offs.forEach((f) => f()); cancelAnimationFrame(raf); lenis?.destroy(); root.classList.remove("ld-js"); };
  }, []);
  return null;
}
