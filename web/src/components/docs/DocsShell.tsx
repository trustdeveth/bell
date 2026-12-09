"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import DocsMotion from "./DocsMotion";
import { BRAND } from "@/lib/brand";
import type { NavGroup } from "./content";
import type { SearchEntry } from "./content/search-index";
import SearchDialog from "./Search";
import BellMark from "@/components/brand/BellMark";
import { SkyProvider } from "@/components/sky/SkyProvider";
import SkyToggle from "@/components/sky/SkyToggle";

/** Small docs mark (the BELL logo). */
export function DocsMark({ size = 30 }: { size?: number }) {
  return <BellMark size={size} className="dd-mark" />;
}

const useIso = typeof window === "undefined" ? useEffect : useLayoutEffect;

function Sidebar({ nav, current }: { nav: NavGroup[]; current: string | null }) {
  const ref = useRef<HTMLElement>(null);
  const [ind, setInd] = useState<{ y: number; h: number } | null>(null);
  useIso(() => {
    const a = ref.current?.querySelector<HTMLElement>("a.on");
    if (!a || !ref.current) { setInd(null); return; }
    const n = ref.current.getBoundingClientRect(), r = a.getBoundingClientRect();
    setInd({ y: r.top - n.top, h: r.height });
  }, [current]);
  return (
    <nav ref={ref} className="dd-nav" aria-label="Docs">
      {ind ? <span className="dd-nav-ind" aria-hidden="true" style={{ transform: `translateY(${ind.y}px)`, height: ind.h }} /> : null}
      <Link href="/docs" className={`dd-nav-home${current === null ? " on" : ""}`}>
        <span className="dd-nav-n num">00</span>
        Docs home
      </Link>
      {nav.map((g) => (
        <div key={g.id} className="dd-nav-group">
          <div className="dd-nav-label">{g.label}</div>
          <ul>
            {g.items.map((it) => (
              <li key={it.slug}>
                <Link href={`/docs/${it.slug}`} className={current === it.slug ? "on" : undefined} aria-current={current === it.slug ? "page" : undefined}>
                  <span className="dd-nav-n num">{it.n}</span>
                  <span className="dd-nav-t">{it.title}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

export default function DocsShell({ nav, index, children }: { nav: NavGroup[]; index: SearchEntry[]; children: React.ReactNode }) {
  const pathname = usePathname() ?? "/docs";
  const current = pathname.startsWith("/docs/") ? pathname.slice(6).split(/[/?#]/)[0] || null : null;
  const [menu, setMenu] = useState(false);
  const [search, setSearch] = useState(false);
  const [mac, setMac] = useState(false);

  useEffect(() => { setMenu(false); }, [pathname]);
  useEffect(() => { setMac(/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)); }, []);
  useEffect(() => {
    document.body.style.overflow = menu ? "hidden" : "";
    return () => { document.body.style.overflow = ""; };
  }, [menu]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const typing = !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
      if ((e.key === "k" || e.key === "K") && (e.ctrlKey || e.metaKey)) { e.preventDefault(); setSearch((s) => !s); }
      else if (e.key === "/" && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); setSearch(true); }
      else if (e.key === "Escape") setMenu(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <SkyProvider>
    <div className={`dd${menu ? " menu-open" : ""}`}>
      <header className="dd-top">
        <button type="button" className="dd-menu-btn" onClick={() => setMenu((m) => !m)} aria-expanded={menu} aria-controls="dd-side" aria-label={menu ? "Close menu" : "Open menu"}>
          <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
            {menu ? <path d="m4 4 10 10M14 4 4 14" stroke="currentColor" strokeWidth="1.8" /> : <path d="M2 5h14M2 9h14M2 13h14" stroke="currentColor" strokeWidth="1.8" />}
          </svg>
        </button>
        <Link href="/" className="dd-brand" aria-label={`${BRAND.project} home`}>
          <DocsMark size={30} />
          <span className="dd-brand-word">{BRAND.project}</span>
        </Link>
        <span className="dd-sep" aria-hidden="true" />
        <Link href="/docs" className="dd-brand-docs">Docs</Link>
        <button type="button" className="dd-search-btn" onClick={() => setSearch(true)} aria-label="Search docs">
          <svg width="15" height="15" viewBox="0 0 18 18" aria-hidden="true"><circle cx="7.5" cy="7.5" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.8" /><path d="m12 12 4.5 4.5" stroke="currentColor" strokeWidth="1.8" /></svg>
          <span className="dd-search-t">Search docs</span>
          <span className="dd-search-k">{mac ? <kbd>⌘</kbd> : <kbd>Ctrl</kbd>}<kbd>K</kbd></span>
        </button>
        <div className="dd-top-r">
          <Link href="/" className="dd-top-link">Home</Link>
          <SkyToggle />
          <Link href="/app" className="dd-app-btn">
            <span><span className="dd-app-pre">Open the </span>app</span>
            <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 9 9 3M4 3h5v5" fill="none" stroke="currentColor" strokeWidth="1.8" /></svg>
          </Link>
        </div>
      </header>
      <div className="dd-body">
        <aside id="dd-side" className="dd-side">
          <button type="button" className="dd-side-search" onClick={() => { setMenu(false); setSearch(true); }}>
            <svg width="14" height="14" viewBox="0 0 18 18" aria-hidden="true"><circle cx="7.5" cy="7.5" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.8" /><path d="m12 12 4.5 4.5" stroke="currentColor" strokeWidth="1.8" /></svg>
            Search docs
          </button>
          <Sidebar nav={nav} current={current} />
        </aside>
        <div className="dd-scrim" onClick={() => setMenu(false)} aria-hidden="true" />
        <main className="dd-main"><div key={pathname} className="dd-enter">{children}</div></main>
        <DocsMotion routeKey={pathname} />
      </div>
      <SearchDialog open={search} onClose={() => setSearch(false)} index={index} />
    </div>
    </SkyProvider>
  );
}
