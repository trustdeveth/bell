"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";

const useIso = typeof window === "undefined" ? useEffect : useLayoutEffect;

export type TocItem = { id: string; text: string; level: 2 | 3 };

/** Right-rail "On this page" with scroll-spy and a sliding heat marker. */
export default function Toc({ items }: { items: TocItem[] }) {
  const [active, setActive] = useState<string | null>(items[0]?.id ?? null);
  const listRef = useRef<HTMLOListElement>(null);
  const [bar, setBar] = useState<{ y: number; h: number } | null>(null);

  useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      let cur: string | null = items[0]?.id ?? null;
      for (const it of items) {
        const el = document.getElementById(it.id);
        if (el && el.getBoundingClientRect().top <= 130) cur = it.id;
      }
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4 && items.length) cur = items[items.length - 1].id;
      setActive(cur);
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(update); };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => { window.removeEventListener("scroll", onScroll); window.removeEventListener("resize", onScroll); if (raf) cancelAnimationFrame(raf); };
  }, [items]);

  useIso(() => {
    const a = listRef.current?.querySelector<HTMLElement>(`[data-id="${active}"]`);
    setBar(a ? { y: a.offsetTop, h: a.offsetHeight } : null);
  }, [active, items]);

  if (!items.length) return null;
  return (
    <nav className="dc-toc" aria-label="On this page">
      <div className="dc-toc-k">On this page</div>
      <div className="dc-toc-track">
        {bar ? <span className="dc-toc-bar" style={{ transform: `translateY(${bar.y}px)`, height: bar.h }} /> : null}
        <ol ref={listRef}>
          {items.map((it) => (
            <li key={it.id} data-id={it.id} className={`${it.level === 3 ? "l3" : ""}${active === it.id ? " on" : ""}`}>
              <a
                href={`#${it.id}`}
                onClick={(e) => {
                  const el = document.getElementById(it.id);
                  if (!el) return;
                  e.preventDefault();
                  el.scrollIntoView({ behavior: "smooth", block: "start" });
                  history.replaceState(null, "", `#${it.id}`);
                }}
              >
                {it.text}
              </a>
            </li>
          ))}
        </ol>
      </div>
      <button type="button" className="dc-toc-top" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}>↑ Back to top</button>
    </nav>
  );
}

/** Thin sun-gold reading-progress bar pinned under the top bar. */
export function ReadingProgress() {
  const [p, setP] = useState(0);
  useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      const h = document.documentElement.scrollHeight - window.innerHeight;
      setP(h > 0 ? Math.min(1, Math.max(0, window.scrollY / h)) : 0);
    };
    const on = () => { if (!raf) raf = requestAnimationFrame(update); };
    update();
    window.addEventListener("scroll", on, { passive: true });
    window.addEventListener("resize", on);
    return () => { window.removeEventListener("scroll", on); window.removeEventListener("resize", on); if (raf) cancelAnimationFrame(raf); };
  }, []);
  return <div className="dc-progress" aria-hidden="true"><span style={{ transform: `scaleX(${p})` }} /></div>;
}
