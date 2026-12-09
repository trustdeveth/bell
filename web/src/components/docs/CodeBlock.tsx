"use client";

import { useState } from "react";
import { Highlight } from "./Inline";

export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand("copy"); } catch { /* ignore */ }
    ta.remove();
  }
}

export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button
      type="button"
      className={`dc-copy${ok ? " ok" : ""}`}
      onClick={async () => { await copyText(text); setOk(true); window.setTimeout(() => setOk(false), 1500); }}
      aria-label={ok ? "Copied" : label}
    >
      {ok ? (
        <svg width="13" height="13" viewBox="0 0 14 14" aria-hidden="true"><path d="M2 7.5 5.5 11 12 3.5" fill="none" stroke="currentColor" strokeWidth="1.8" /></svg>
      ) : (
        <svg width="13" height="13" viewBox="0 0 14 14" aria-hidden="true"><rect x="4.5" y="4.5" width="8" height="8" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.4" /><path d="M9.5 2.5V2a.5.5 0 0 0-.5-.5H2a.5.5 0 0 0-.5.5v7c0 .3.2.5.5.5h.5" fill="none" stroke="currentColor" strokeWidth="1.4" /></svg>
      )}
      <span>{ok ? "Copied" : label}</span>
    </button>
  );
}

export default function CodeBlock({ lang, src, title }: { lang: string; src: string; title?: string }) {
  return (
    <figure className="dc-code">
      <figcaption className="dc-code-bar">
        <span className="dc-code-dot" aria-hidden="true" />
        <span className="dc-code-title">{title ?? lang}</span>
        <span className="dc-code-lang">{lang}</span>
        <CopyButton text={src} />
      </figcaption>
      <pre tabIndex={0}><code><Highlight src={src} lang={lang} /></code></pre>
    </figure>
  );
}
