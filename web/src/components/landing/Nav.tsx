"use client";

import { useEffect, useState } from "react";
import BellMark from "@/components/brand/BellMark";
import XLink from "@/components/brand/XLink";
import { BRAND } from "@/lib/brand";
import { Lamp } from "./Bits";
import { sessionLamp, useLanding, useNow } from "./data";

const LINKS = [
  { label: "Why BELL", href: "#why" },
  { label: "Sessions", href: "#sessions" },
  { label: "Tokens", href: "#tokens" },
  { label: "How it works", href: "#how" },
  { label: "Architecture", href: "#stack" },
  { label: "Tokenomics", href: "#tokenomics" },
];

/** Top bar. Its surface follows the sky under it (light card by day, night card after dusk). */
export default function Nav() {
  const { board } = useLanding();
  const now = useNow(1000);
  const lamp = sessionLamp(board.data?.session);
  const [stuck, setStuck] = useState(false);
  const [dark, setDark] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let raf = 0;
    const on = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        setStuck(window.scrollY > 24);
        const el = document.elementsFromPoint(window.innerWidth / 2, 36).find((e) => e instanceof HTMLElement && e.dataset.dark != null) as HTMLElement | undefined;
        setDark(el?.dataset.dark === "1");
      });
    };
    on();
    window.addEventListener("scroll", on, { passive: true });
    window.addEventListener("resize", on);
    const id = setInterval(on, 1500);
    return () => { window.removeEventListener("scroll", on); window.removeEventListener("resize", on); clearInterval(id); cancelAnimationFrame(raf); };
  }, []);
  return (
    <nav className={`ld-nav${stuck ? " is-stuck" : ""}${dark ? " is-dark" : ""}${open ? " is-open" : ""}`} aria-label="Main">
      <div className="ld-nav-bar">
        <a className="ld-nav-brand" href="#top" aria-label="BELL home">
          <BellMark size={40} />
          <span>{BRAND.project}</span>
        </a>
        <ul className="ld-nav-links">
          {LINKS.map((l) => (
            <li key={l.href}><a href={l.href} onClick={() => setOpen(false)}>{l.label}</a></li>
          ))}
          <li><a href={BRAND.links.docs}>Docs</a></li>
        </ul>
        <div className="ld-nav-r">
          <span className="ld-nav-utc num" title="Coordinated Universal Time">{now ? new Date(now).toISOString().slice(11, 19) : "--:--:--"} <em>UTC</em></span>
          <span className="ld-nav-sess" title={board.data?.session.label ?? "Wall Street session"}>
            <span className="ld-nav-sess-k num">NYSE</span>
            <Lamp tone={lamp.tone} blink={lamp.tone === "up"}>{board.data ? lamp.word : board.error ? "—" : "…"}</Lamp>
          </span>
          <XLink className="ld-nav-x" />
          <a className="ld-btn is-sun is-sm" href={BRAND.links.app}>Open the app</a>
          <button type="button" className="ld-nav-burger" aria-label="Menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
            <span /><span />
          </button>
        </div>
        <i className="cx-prog" aria-hidden="true" />
      </div>
    </nav>
  );
}
