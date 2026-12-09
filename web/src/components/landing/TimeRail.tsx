"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Scroll = time of day. A fixed 24-hour rail at the left edge (wide screens): every section carries the UTC hour it
 * stands for (data-hour), and the sun marker slides between them as you scroll.
 */
export default function TimeRail() {
  const [h, setH] = useState<number | null>(null);
  const [label, setLabel] = useState("");
  const [dark, setDark] = useState(false);
  const raf = useRef(0);
  useEffect(() => {
    const calc = () => {
      const secs = Array.from(document.querySelectorAll<HTMLElement>(".ld [data-scene]"));
      if (!secs.length) return;
      const mid = window.innerHeight * 0.5;
      const nowH = (Date.now() % 86_400_000) / 3_600_000;
      const hourOf = (el: HTMLElement) => (el.dataset.hour != null ? Number(el.dataset.hour) : nowH);
      let cur = 0;
      for (let i = 0; i < secs.length; i++) if (secs[i].getBoundingClientRect().top <= mid) cur = i;
      const el = secs[cur];
      const r = el.getBoundingClientRect();
      const f = Math.max(0, Math.min(1, (mid - r.top) / Math.max(1, r.height)));
      const a = hourOf(el);
      const nx = secs[cur + 1];
      let b = nx ? hourOf(nx) : a;
      if (cur === 0) { b = nx ? hourOf(nx) + 24 * (hourOf(nx) < a ? 1 : 0) : a; }
      const v = a + (b - a) * Math.max(0, (f - 0.6) / 0.4);
      setH(v);
      setLabel(el.dataset.label ?? "");
      setDark(el.dataset.dark === "1");
    };
    const on = () => { cancelAnimationFrame(raf.current); raf.current = requestAnimationFrame(calc); };
    on();
    window.addEventListener("scroll", on, { passive: true });
    window.addEventListener("resize", on);
    const id = setInterval(on, 5000);
    return () => { window.removeEventListener("scroll", on); window.removeEventListener("resize", on); clearInterval(id); cancelAnimationFrame(raf.current); };
  }, []);
  const hh = h == null ? null : ((h % 24) + 24) % 24;
  return (
    <div className={`ld-rail${dark ? " is-dark" : ""}`} aria-hidden="true">
      <div className="ld-rail-track">
        {Array.from({ length: 25 }, (_, i) => <i key={i} className={i % 6 === 0 ? "is-major" : ""} style={{ top: `${(i / 24) * 100}%` }}>{i % 6 === 0 ? String(i % 24).padStart(2, "0") : ""}</i>)}
        {hh != null && (
          <span className="ld-rail-sun" style={{ top: `${(hh / 24) * 100}%` }}>
            <b className="num">{String(Math.floor(hh)).padStart(2, "0")}:{String(Math.floor((hh % 1) * 60)).padStart(2, "0")}</b>
            <em>{label}</em>
          </span>
        )}
      </div>
      <span className="ld-rail-k num">UTC</span>
    </div>
  );
}
