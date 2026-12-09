import type { DocPage } from "./types";
import { concepts, overview, quickstart } from "./pages-start";
import { assetClasses, hip3, theBoard, weekendGap } from "./pages-markets";
import { backing, baskets, decay, mintRedeem, rebalancing, tokenTypes } from "./pages-tokens";
import { caps, navOracle, oracleGuard, risks, trustModel } from "./pages-safety";
import { api, bell, contracts, faq, feesBurn, network, tokenomics } from "./pages-more";
import { security } from "./pages-security";

export const DOC_GROUPS = [
  { id: "start", label: "Getting started", slugs: ["overview", "quickstart", "concepts"] },
  { id: "markets", label: "Markets", slugs: ["hip3-stock-perps", "the-board", "weekend-gap", "asset-classes"] },
  { id: "tokens", label: "Tokens", slugs: ["token-types", "backing-vaults", "mint-and-redeem", "rebalancing", "leverage-decay", "baskets"] },
  { id: "safety", label: "Safety", slugs: ["oracle-guard", "nav-oracle", "caps", "trust-model", "security", "risks"] },
  { id: "token", label: "$BELL token", slugs: ["bell", "tokenomics", "fees-and-burn"] },
  { id: "dev", label: "Developers", slugs: ["api", "contracts", "network"] },
  { id: "help", label: "FAQ", slugs: ["faq"] },
] as const;

export type DocSlug = (typeof DOC_GROUPS)[number]["slugs"][number];

export const DOCS: Record<DocSlug, DocPage> = {
  overview, quickstart, concepts,
  "hip3-stock-perps": hip3, "the-board": theBoard, "weekend-gap": weekendGap, "asset-classes": assetClasses,
  "token-types": tokenTypes, "backing-vaults": backing, "mint-and-redeem": mintRedeem, rebalancing, "leverage-decay": decay, baskets,
  "oracle-guard": oracleGuard, "nav-oracle": navOracle, caps, "trust-model": trustModel, security, risks,
  bell, tokenomics, "fees-and-burn": feesBurn,
  api, contracts, network,
  faq,
};

export const DOC_SLUGS = DOC_GROUPS.flatMap((g) => g.slugs as readonly DocSlug[]);
export const isDocSlug = (s: string): s is DocSlug => (DOC_SLUGS as readonly string[]).includes(s);
export const groupOf = (s: DocSlug) => DOC_GROUPS.find((g) => (g.slugs as readonly string[]).includes(s))!;
export const boardNo = (s: DocSlug) => String(DOC_SLUGS.indexOf(s) + 1).padStart(2, "0");

export const DOCS_EDITED = "2026-12-09";

/* ---------- Nav + search index, built on the server and passed to the client shell ---------- */

export type NavGroup = { id: string; label: string; items: { slug: string; title: string; n: string }[] };
export const NAV: NavGroup[] = DOC_GROUPS.map((g) => ({ id: g.id, label: g.label, items: g.slugs.map((s) => ({ slug: s, title: DOCS[s].title, n: boardNo(s) })) }));
