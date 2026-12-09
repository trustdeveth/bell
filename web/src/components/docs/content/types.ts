// Structured docs content for BELL. Pages are plain data rendered by src/components/docs/Blocks.tsx.
// Inline markup inside any text field: **bold**, `code`, [label](/href), *aside*.

export type CalloutKind = "note" | "risk" | "tip";
export type DiagramKind = "backing" | "trust" | "gap-timeline" | "fee-split" | "rebalance" | "flywheel";
export type WidgetKind =
  | "decay-calc"
  | "decay-backtest"
  | "chop-path"
  | "live-board"
  | "live-gaps"
  | "live-guard"
  | "live-classes"
  | "mint-calc"
  | "rebalance-clock"
  | "add-network"
  | "token-names"
  | "tier-check";

export type Block =
  | { t: "h2"; id: string; text: string }
  | { t: "h3"; id: string; text: string }
  | { t: "p"; text: string }
  | { t: "ul"; items: string[] }
  | { t: "ol"; items: string[] }
  | { t: "table"; head: string[]; rows: string[][]; caption?: string; align?: ("l" | "r")[] }
  | { t: "callout"; kind: CalloutKind; title: string; text: string }
  | { t: "formula"; lines: { tex: string; note?: string }[]; caption?: string; label?: string }
  | { t: "code"; lang: string; title?: string; src: string }
  | { t: "steps"; items: { title: string; text: string }[] }
  | { t: "stats"; items: { value: string; label: string }[] }
  | { t: "defs"; items: { term: string; def: string }[] }
  | { t: "qa"; items: { q: string; a: string }[] }
  | { t: "cards"; items: { title: string; text: string; href: string }[] }
  | { t: "endpoint"; id: string; method: "GET" | "POST"; path: string; desc: string; params?: { name: string; type: string; desc: string }[]; cache?: string; type: string; tryPath?: string }
  | { t: "diagram"; kind: DiagramKind; caption?: string }
  | { t: "widget"; kind: WidgetKind }
  | { t: "abi" }
  | { t: "addresses" };

export type DocPage = {
  title: string;
  lead: string;
  blocks: Block[];
};

/* Small constructors so content files read like prose. */
export const h2 = (id: string, text: string): Block => ({ t: "h2", id, text });
export const h3 = (id: string, text: string): Block => ({ t: "h3", id, text });
export const p = (text: string): Block => ({ t: "p", text });
export const ul = (...items: string[]): Block => ({ t: "ul", items });
export const ol = (...items: string[]): Block => ({ t: "ol", items });
export const table = (head: string[], rows: string[][], caption?: string, align?: ("l" | "r")[]): Block => ({ t: "table", head, rows, caption, align });
export const note = (title: string, text: string): Block => ({ t: "callout", kind: "note", title, text });
export const risk = (title: string, text: string): Block => ({ t: "callout", kind: "risk", title, text });
export const tip = (title: string, text: string): Block => ({ t: "callout", kind: "tip", title, text });
export const formula = (lines: (string | { tex: string; note?: string })[], caption?: string, label?: string): Block => ({
  t: "formula",
  lines: lines.map((l) => (typeof l === "string" ? { tex: l } : l)),
  caption,
  label,
});
export const code = (lang: string, src: string, title?: string): Block => ({ t: "code", lang, src, title });
export const steps = (...items: { title: string; text: string }[]): Block => ({ t: "steps", items });
export const stats = (...items: { value: string; label: string }[]): Block => ({ t: "stats", items });
export const defs = (...items: { term: string; def: string }[]): Block => ({ t: "defs", items });
export const qa = (...items: { q: string; a: string }[]): Block => ({ t: "qa", items });
export const cards = (...items: { title: string; text: string; href: string }[]): Block => ({ t: "cards", items });
export const diagram = (kind: DiagramKind, caption?: string): Block => ({ t: "diagram", kind, caption });
export const widget = (kind: WidgetKind): Block => ({ t: "widget", kind });

/** Strip inline markup for search and plain-text use. */
export function plain(s: string): string {
  return s
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1");
}
