import Link from "next/link";
import { Fragment, type ReactNode } from "react";

const RX = /\*\*(.+?)\*\*|`([^`]+)`|\[([^\]]+)\]\(([^)]+)\)|\*([^*]+)\*/g;

/** Renders the docs inline markup: **bold**, `code`, [label](/href), *aside*. */
export function Inline({ text }: { text: string }) {
  const out: ReactNode[] = [];
  let last = 0;
  let i = 0;
  for (const m of text.matchAll(RX)) {
    const at = m.index ?? 0;
    if (at > last) out.push(text.slice(last, at));
    const k = i++;
    if (m[1] !== undefined) out.push(<strong key={k}><Inline text={m[1]} /></strong>);
    else if (m[2] !== undefined) out.push(<code key={k} className="dc-ic">{m[2]}</code>);
    else if (m[3] !== undefined && m[4] !== undefined) {
      const href = m[4];
      out.push(
        href.startsWith("/") || href.startsWith("#") ? (
          <Link key={k} href={href} className="dc-link">{m[3]}</Link>
        ) : (
          <a key={k} href={href} className="dc-link" target="_blank" rel="noreferrer noopener">{m[3]}</a>
        ),
      );
    } else if (m[5] !== undefined) out.push(<em key={k} className="dc-aside">{m[5]}</em>);
    last = at + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return <Fragment>{out}</Fragment>;
}

const LANG_RX: Record<string, RegExp> = {
  ts: /(\/\/.*$|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`[^`]*`|\b(?:import|from|export|const|let|await|async|type|return|new|function|true|false|null|undefined|number|string|boolean)\b|\b\d[\d_.e]*\b)/g,
  bash: /(#.*$|"(?:[^"\\]|\\.)*"|'[^']*'|\b(?:curl|jq|select|date|echo)\b|\$\(?[A-Z_]+\)?|(?<=\s)-[A-Za-z]+\b|\b\d+\b)/g,
  json: /(\/\/.*$|"(?:[^"\\]|\\.)*"(?=\s*:)|"(?:[^"\\]|\\.)*"|\b(?:true|false|null)\b|-?\b\d[\d.e]*\b)/g,
};
LANG_RX.js = LANG_RX.ts;

function classify(tok: string, lang: string, line: string, at: number): string {
  if (tok.startsWith("//") || (lang === "bash" && tok.startsWith("#"))) return "c";
  if (tok.startsWith('"') || tok.startsWith("'") || tok.startsWith("`")) {
    if (lang === "json" && /^\s*:/.test(line.slice(at + tok.length))) return "p";
    return "s";
  }
  if (/^-?\d/.test(tok)) return "n";
  if (tok.startsWith("$")) return "v";
  if (tok.startsWith("-")) return "f";
  return "k";
}

/** A tiny, dependency-free highlighter for ts / js / bash / json snippets. */
export function Highlight({ src, lang }: { src: string; lang: string }) {
  const rx = LANG_RX[lang];
  if (!rx) return <>{src}</>;
  return (
    <>
      {src.split("\n").map((line, li) => {
        const parts: ReactNode[] = [];
        let last = 0;
        let n = 0;
        for (const m of line.matchAll(rx)) {
          const at = m.index ?? 0;
          if (at > last) parts.push(line.slice(last, at));
          const tok = m[0];
          parts.push(<span key={n++} className={`hl-${classify(tok, lang, line, at)}`}>{tok}</span>);
          last = at + tok.length;
        }
        if (last < line.length) parts.push(line.slice(last));
        return <Fragment key={li}>{parts}{"\n"}</Fragment>;
      })}
    </>
  );
}
