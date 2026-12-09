import { DOCS, DOC_SLUGS, groupOf } from "./index";
import { plain, type Block } from "./types";

export type SearchEntry = { slug: string; page: string; group: string; heading?: string; anchor?: string; text: string };

function blockText(b: Block): string {
  switch (b.t) {
    case "p": return plain(b.text);
    case "ul": case "ol": return b.items.map(plain).join(" ");
    case "table": return [...b.head, ...b.rows.flat()].map(plain).join(" ");
    case "callout": return `${b.title} ${plain(b.text)}`;
    case "formula": return b.lines.map((l) => `${l.tex} ${l.note ?? ""}`).join(" ") + (b.caption ? ` ${plain(b.caption)}` : "");
    case "code": return b.title ?? "";
    case "steps": return b.items.map((s) => `${s.title} ${plain(s.text)}`).join(" ");
    case "stats": return b.items.map((s) => `${s.value} ${s.label}`).join(" ");
    case "cards": return b.items.map((c) => `${c.title} ${c.text}`).join(" ");
    case "endpoint": return `${b.method} ${b.path} ${b.desc} ${(b.params ?? []).map((x) => `${x.name} ${x.desc}`).join(" ")}`;
    case "diagram": return b.caption ? plain(b.caption) : "";
    default: return "";
  }
}

/** Flat index: one entry per page lead, per heading section, per FAQ answer and per glossary term. */
export function buildSearchIndex(): SearchEntry[] {
  const out: SearchEntry[] = [];
  for (const slug of DOC_SLUGS) {
    const pg = DOCS[slug];
    const group = groupOf(slug).label;
    let cur: SearchEntry = { slug, page: pg.title, group, text: plain(pg.lead) };
    out.push(cur);
    for (const b of pg.blocks) {
      if (b.t === "h2" || b.t === "h3") {
        cur = { slug, page: pg.title, group, heading: b.text, anchor: b.id, text: "" };
        out.push(cur);
      } else if (b.t === "qa") {
        for (const x of b.items) out.push({ slug, page: pg.title, group, heading: x.q, anchor: cur.anchor, text: plain(x.a) });
      } else if (b.t === "defs") {
        for (const d of b.items) out.push({ slug, page: pg.title, group, heading: d.term, anchor: cur.anchor, text: plain(d.def) });
      } else {
        const t = blockText(b);
        if (t) cur.text += (cur.text ? " " : "") + t;
      }
    }
  }
  for (const e of out) if (e.text.length > 1200) e.text = e.text.slice(0, 1200);
  return out;
}
