import Link from "next/link";
import { DOCS, DOCS_EDITED, DOC_SLUGS, boardNo, groupOf, type DocSlug } from "./content";
import { Blocks } from "./Blocks";
import Toc, { ReadingProgress, type TocItem } from "./Toc";

const words = (s: string) => s.split(/\s+/).filter(Boolean).length;

function countWords(v: unknown): number {
  if (typeof v === "string") return words(v);
  if (Array.isArray(v)) return v.reduce((s: number, x) => s + countWords(x), 0);
  if (v && typeof v === "object") return Object.entries(v).reduce((s, [k, x]) => s + (k === "t" || k === "id" || k === "kind" ? 0 : countWords(x)), 0);
  return 0;
}

function readMinutes(slug: DocSlug): number {
  const pg = DOCS[slug];
  const n = words(pg.lead) + countWords(pg.blocks) + pg.blocks.filter((b) => b.t === "widget" || b.t === "diagram").length * 60;
  return Math.max(1, Math.round(n / 200));
}

/** Precise article header: section number, breadcrumb, Geologica title, lead and a meta rail. */
export function DocHeader({ n, total, kicker, title, lead, meta }: { n: string; total: number; kicker: React.ReactNode; title: string; lead?: string; meta?: React.ReactNode }) {
  const i = Number(n);
  return (
    <header className="dc-head">
      <div className="dc-head-k">
        <span className="dc-sec num">§ {n}</span>
        <span className="dc-crumb">{kicker}</span>
        <span className="dc-rail" aria-hidden="true">
          {Array.from({ length: total }, (_, j) => <i key={j} className={j + 1 === i ? "on" : j + 1 < i ? "past" : undefined} />)}
        </span>
      </div>
      <h1 className="dc-title">{title}</h1>
      {lead ? <p className="dc-lead">{lead}</p> : null}
      {meta ? <div className="dc-meta num">{meta}</div> : null}
    </header>
  );
}

export default function DocPage({ slug }: { slug: DocSlug }) {
  const page = DOCS[slug];
  const group = groupOf(slug);
  const idx = DOC_SLUGS.indexOf(slug);
  const prev = idx > 0 ? DOC_SLUGS[idx - 1] : null;
  const next = idx < DOC_SLUGS.length - 1 ? DOC_SLUGS[idx + 1] : null;
  const toc: TocItem[] = page.blocks.flatMap((b) => (b.t === "h2" || b.t === "h3" ? [{ id: b.id, text: b.text, level: (b.t === "h2" ? 2 : 3) as 2 | 3 }] : []));

  return (
    <>
      <ReadingProgress />
      <div className="dc-page">
        <article className="dc-article">
          <DocHeader
            n={boardNo(slug)}
            total={DOC_SLUGS.length}
            kicker={<><Link href="/docs">Docs</Link><span aria-hidden="true"> / </span>{group.label}</>}
            title={page.title}
            lead={page.lead}
            meta={<><span>{readMinutes(slug)} min read</span><span>Updated {DOCS_EDITED}</span><span>{idx + 1} / {DOC_SLUGS.length}</span></>}
          />
          <div className="dc-content">
            <Blocks blocks={page.blocks} />
          </div>
          <nav className="dc-pager" aria-label="Previous and next page">
            {prev ? (
              <Link href={`/docs/${prev}`} className="dc-pg prev">
                <span className="dc-pg-k num">← § {boardNo(prev)} · {groupOf(prev).label}</span>
                <b>{DOCS[prev].title}</b>
              </Link>
            ) : <span />}
            {next ? (
              <Link href={`/docs/${next}`} className="dc-pg next">
                <span className="dc-pg-k num">§ {boardNo(next)} · {groupOf(next).label} →</span>
                <b>{DOCS[next].title}</b>
              </Link>
            ) : <span />}
          </nav>
        </article>
        <aside className="dc-aside">
          <Toc items={toc} />
        </aside>
      </div>
    </>
  );
}
