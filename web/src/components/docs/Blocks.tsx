import Link from "next/link";
import type { Block, CalloutKind } from "./content/types";
import { Inline } from "./Inline";
import CodeBlock from "./CodeBlock";
import Endpoint from "./Endpoint";
import { Diagram } from "./Diagrams";
import Widget from "./widgets";
import AbiReference from "./AbiReference";
import Addresses from "./Addresses";

function CalloutIcon({ kind }: { kind: CalloutKind }) {
  if (kind === "risk")
    return (
      <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
        <path d="M8 1.5 15 14H1Z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
        <rect x="7.25" y="6" width="1.5" height="4.2" fill="currentColor" />
        <rect x="7.25" y="11.2" width="1.5" height="1.5" fill="currentColor" />
      </svg>
    );
  if (kind === "tip")
    return (
      <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
        <path d="M8 1.5c2.2 3 3.4 5.1 3.4 7.2a3.4 3.4 0 1 1-6.8 0C4.6 6.6 5.8 4.5 8 1.5Z" fill="none" stroke="currentColor" strokeWidth="1.5" />
      </svg>
    );
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="8" cy="8" r="6.8" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <rect x="7.25" y="7" width="1.5" height="4.6" fill="currentColor" />
      <rect x="7.25" y="4.2" width="1.5" height="1.5" fill="currentColor" />
    </svg>
  );
}

const CALLOUT_LABEL: Record<CalloutKind, string> = { note: "Note", risk: "Risk", tip: "Tip" };

function Anchor({ id }: { id: string }) {
  return <a className="dc-hash" href={`#${id}`} aria-label="Link to this section">#</a>;
}

/** Lightly styles a formula line: operators and Greek letters get their own colour. */
function Tex({ s }: { s: string }) {
  const parts = s.split(/(\s[=·×+−/>≤≈]\s|[σΣΠΔ√²]|\bexp\b|\bln\b|\bif\b)/g);
  return (
    <>
      {parts.map((x, i) => {
        if (!x) return null;
        if (/^\s[=·×+−/>≤≈]\s$/.test(x)) return <span key={i} className="tx-op">{x}</span>;
        if (/^[σΣΠΔ√²]$/.test(x)) return <span key={i} className="tx-gr">{x}</span>;
        if (/^(exp|ln|if)$/.test(x)) return <span key={i} className="tx-fn">{x}</span>;
        return <span key={i}>{x}</span>;
      })}
    </>
  );
}

export function Blocks({ blocks }: { blocks: Block[] }) {
  let h2n = 0;
  let h3n = 0;
  return (
    <>
      {blocks.map((b, i) => {
        switch (b.t) {
          case "h2":
            h2n++; h3n = 0;
            return (
              <h2 key={i} id={b.id} className="dc-h2">
                <span className="dc-h-n num">{String(h2n).padStart(2, "0")}</span>
                {b.text}
                <Anchor id={b.id} />
              </h2>
            );
          case "h3":
            h3n++;
            return <h3 key={i} id={b.id} className="dc-h3">{b.text}<Anchor id={b.id} /></h3>;
          case "p":
            return <p key={i} className="dc-p"><Inline text={b.text} /></p>;
          case "ul":
            return <ul key={i} className="dc-ul">{b.items.map((x, j) => <li key={j}><Inline text={x} /></li>)}</ul>;
          case "ol":
            return <ol key={i} className="dc-ol">{b.items.map((x, j) => <li key={j}><Inline text={x} /></li>)}</ol>;
          case "table":
            return (
              <figure key={i} className="dc-tablefig">
                <div className="k-table-wrap">
                  <table className="k-table dc-table">
                    {b.head.some(Boolean) ? (
                      <thead><tr>{b.head.map((h, j) => <th key={j} className={b.align?.[j] === "r" ? "r" : undefined}>{h}</th>)}</tr></thead>
                    ) : null}
                    <tbody>
                      {b.rows.map((r, j) => (
                        <tr key={j}>{r.map((c, k) => <td key={k} className={b.align?.[k] === "r" ? "r num" : undefined}><Inline text={c} /></td>)}</tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {b.caption ? <figcaption><Inline text={b.caption} /></figcaption> : null}
              </figure>
            );
          case "callout":
            return (
              <aside key={i} className={`dc-callout is-${b.kind}`}>
                <div className="dc-callout-h"><CalloutIcon kind={b.kind} /><span className="dc-callout-k">{CALLOUT_LABEL[b.kind]}</span><b>{b.title}</b></div>
                <p><Inline text={b.text} /></p>
              </aside>
            );
          case "formula":
            return (
              <figure key={i} className="dc-formula">
                <div className="dc-formula-in">
                  {b.lines.map((l, j) => (
                    <div key={j} className="dc-fl">
                      <code className="dc-fl-tex"><Tex s={l.tex} /></code>
                      {l.note ? <span className="dc-fl-note">{l.note}</span> : null}
                    </div>
                  ))}
                  {b.label ? <span className="dc-formula-eq num">({b.label})</span> : null}
                </div>
                {b.caption ? <figcaption><Inline text={b.caption} /></figcaption> : null}
              </figure>
            );
          case "code":
            return <CodeBlock key={i} lang={b.lang} src={b.src} title={b.title} />;
          case "steps":
            return (
              <ol key={i} className="dc-steps">
                {b.items.map((s, j) => (
                  <li key={j}>
                    <span className="dc-step-n num">{String(j + 1).padStart(2, "0")}</span>
                    <div><b>{s.title}</b><p><Inline text={s.text} /></p></div>
                  </li>
                ))}
              </ol>
            );
          case "stats":
            return (
              <div key={i} className="dc-stats">
                {b.items.map((s, j) => <div key={j} className="dc-stat"><b className="num">{s.value}</b><span>{s.label}</span></div>)}
              </div>
            );
          case "defs":
            return (
              <dl key={i} className="dc-defs">
                {b.items.map((d, j) => (
                  <div key={j} className="dc-def"><dt>{d.term}</dt><dd><Inline text={d.def} /></dd></div>
                ))}
              </dl>
            );
          case "qa":
            return (
              <div key={i} className="dc-qa">
                {b.items.map((x, j) => (
                  <details key={j} className="dc-q">
                    <summary><span>{x.q}</span><i aria-hidden="true" /></summary>
                    <p><Inline text={x.a} /></p>
                  </details>
                ))}
              </div>
            );
          case "cards":
            return (
              <div key={i} className="dc-cards">
                {b.items.map((c, j) => (
                  <Link key={j} href={c.href} className="dc-card">
                    <b>{c.title}</b>
                    <span>{c.text}</span>
                    <i aria-hidden="true">→</i>
                  </Link>
                ))}
              </div>
            );
          case "endpoint":
            return <Endpoint key={i} method={b.method} path={b.path} desc={b.desc} params={b.params} cache={b.cache} type={b.type} tryPath={b.tryPath} />;
          case "diagram":
            return <Diagram key={i} kind={b.kind} caption={b.caption} />;
          case "widget":
            return <Widget key={i} kind={b.kind} />;
          case "abi":
            return <AbiReference key={i} />;
          case "addresses":
            return <Addresses key={i} />;
        }
      })}
    </>
  );
}
