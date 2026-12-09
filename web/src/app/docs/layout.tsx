import type { Metadata } from "next";
import DocsShell from "@/components/docs/DocsShell";
import { SkyScript } from "@/components/sky/SkyProvider";
import { NAV } from "@/components/docs/content";
import { buildSearchIndex } from "@/components/docs/content/search-index";
import { BRAND } from "@/lib/brand";
import "@/styles/docs.css";
import "@/styles/pro.css";
import "@/styles/sky.css";
import "@/styles/sky-docs.css";

export const metadata: Metadata = {
  title: { default: `Docs · ${BRAND.project}`, template: `%s · ${BRAND.project} Docs` },
  description: `${BRAND.project} documentation: HIP-3 stock perps, long and short tokens on ${BRAND.chain}, leverage decay, the oracle guard, $BELL and the API.`,
};

const INDEX = buildSearchIndex();

export default function DocsLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SkyScript />
      <DocsShell nav={NAV} index={INDEX}>{children}</DocsShell>
    </>
  );
}
