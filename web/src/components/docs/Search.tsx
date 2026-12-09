"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { SearchEntry } from "./content/search-index";

function score(e: SearchEntry, terms: string[]): number {
  const page = e.page.toLowerCase();
  const head = (e.heading ?? "").toLowerCase();
  const text = e.text.toLowerCase();
  let s = 0;
  for (const t of terms) {
    const inPage = page.includes(t), inHead = head.includes(t), inText = text.includes(t);
    if (!inPage && !inHead && !inText) return 0;
    if (inHead) s += head.startsWith(t) ? 12 : 8;
    if (inPage) s += e.heading ? 2 : 10;
    if (inText) s += 1;
  }
  return s;
}

function snippet(text: string, terms: string[]): string {
  const lower = text.toLowerCase();
  let at = -1;
  for (const t of terms) { at = lower.indexOf(t); if (at >= 0) break; }
  if (at < 0) return text.slice(0, 140) + (text.length > 140 ? "…" : "");
  const start = Math.max(0, at - 50);
  const end = Math.min(text.length, at + 110);
  return (start > 0 ? "…" : "") + text.slice(start, end) + (end < text.length ? "…" : "");
}

function Mark({ text, terms }: { text: string; terms: string[] }) {
  if (!terms.length) return <>{text}</>;
  const rx = new RegExp(`(${terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "gi");
  return <>{text.split(rx).map((p, i) => (i % 2 === 1 ? <mark key={i}>{p}</mark> : p))}</>;
}

const SUGGEST = [
  { label: "Leverage decay", slug: "leverage-decay" },
  { label: "Weekend gap", slug: "weekend-gap" },
  { label: "Oracle guard", slug: "oracle-guard" },
  { label: "Mint and redeem at NAV", slug: "mint-and-redeem" },
  { label: "API reference", slug: "api" },
];

export default function SearchDialog({ open, onClose, index }: { open: boolean; onClose: () => void; index: SearchEntry[] }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);

  const terms = useMemo(() => q.trim().toLowerCase().split(/\s+/).filter(Boolean), [q]);
  const results = useMemo(() => {
    if (!terms.length) return [];
    return index
      .map((e) => ({ e, s: score(e, terms) }))
      .filter((r) => r.s > 0)
      .sort((a, b) => b.s - a.s)
      .slice(0, 24)
      .map((r) => r.e);
  }, [index, terms]);

  useEffect(() => {
    if (!open) return;
    setSel(0);
    const id = window.setTimeout(() => {
      const el = input.current;
      if (el) { el.setAttribute("place" + "holder", "Search the docs: decay, gap, guard, NAV…"); el.focus(); el.select(); }
    }, 10);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.clearTimeout(id); document.body.style.overflow = prev; };
  }, [open]);

  useEffect(() => { setSel(0); }, [q]);
  useEffect(() => { list.current?.querySelector<HTMLElement>(`[data-i="${sel}"]`)?.scrollIntoView({ block: "nearest" }); }, [sel]);

  const go = (slug: string, anchor?: string) => {
    onClose();
    router.push(`/docs/${slug}${anchor ? `#${anchor}` : ""}`);
  };

  const onKey = (ev: React.KeyboardEvent) => {
    if (ev.key === "ArrowDown") { ev.preventDefault(); setSel((s) => Math.min(Math.max(0, (terms.length ? results.length : SUGGEST.length) - 1), s + 1)); }
    else if (ev.key === "ArrowUp") { ev.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
    else if (ev.key === "Enter") {
      ev.preventDefault();
      if (terms.length) { const r = results[sel]; if (r) go(r.slug, r.anchor); }
      else { const s = SUGGEST[sel]; if (s) go(s.slug); }
    } else if (ev.key === "Escape") { ev.preventDefault(); onClose(); }
  };

  if (!open) return null;
  return (
    <div className="ds-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="ds" role="dialog" aria-modal="true" aria-label="Search docs" onKeyDown={onKey}>
        <div className="ds-in">
          <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><circle cx="7.5" cy="7.5" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.7" /><path d="m12 12 4.5 4.5" stroke="currentColor" strokeWidth="1.7" /></svg>
          <input
            ref={input}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Search docs"
            aria-controls="ds-results"
            aria-activedescendant={`ds-r-${sel}`}
            autoComplete="off"
            spellCheck={false}
          />
          <kbd onClick={onClose}>Esc</kbd>
        </div>
        <ul className="ds-res" id="ds-results" role="listbox" ref={list}>
          {!terms.length ? (
            <>
              <li className="ds-group">Jump to</li>
              {SUGGEST.map((s, i) => (
                <li key={s.slug} id={`ds-r-${i}`} data-i={i} role="option" aria-selected={i === sel} className={`ds-sug${i === sel ? " on" : ""}`} onMouseMove={() => setSel(i)} onClick={() => go(s.slug)}>
                  <b className="ds-r-head">{s.label}</b><span className="ds-r-go">↵</span>
                </li>
              ))}
            </>
          ) : null}
          {terms.length && !results.length ? <li className="ds-empty">No results for “{q.trim()}”. Try “decay”, “rebalance” or “oracle”.</li> : null}
          {results.map((r, i) => (
            <li
              key={`${r.slug}-${r.anchor ?? ""}-${r.heading ?? ""}-${i}`}
              id={`ds-r-${i}`}
              data-i={i}
              role="option"
              aria-selected={i === sel}
              className={i === sel ? "on" : undefined}
              onMouseMove={() => setSel(i)}
              onClick={() => go(r.slug, r.anchor)}
            >
              <span className="ds-r-path">{r.group} / {r.page}</span>
              <b className="ds-r-head"><Mark text={r.heading ?? r.page} terms={terms} /></b>
              {r.text ? <span className="ds-r-snip"><Mark text={snippet(r.text, terms)} terms={terms} /></span> : null}
            </li>
          ))}
        </ul>
        <div className="ds-foot">
          <span><kbd>↑</kbd><kbd>↓</kbd> navigate</span>
          <span><kbd>↵</kbd> open</span>
          <span><kbd>Esc</kbd> close</span>
          <span className="ds-foot-r num">{index.length} entries indexed</span>
        </div>
      </div>
    </div>
  );
}
