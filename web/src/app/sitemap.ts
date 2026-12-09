import type { MetadataRoute } from "next";
import { BRAND } from "@/lib/brand";
import { DOC_SLUGS, DOCS_EDITED } from "@/components/docs/content";

const SITE = process.env.NEXT_PUBLIC_SITE_URL || BRAND.site || "http://localhost:3180";

export default function sitemap(): MetadataRoute.Sitemap {
  const at = new Date(DOCS_EDITED);
  const app = ["/app", "/app/gaps", "/app/baskets", "/app/decay", "/app/clock", "/app/token"];
  return [
    { url: SITE, lastModified: at, priority: 1 },
    ...app.map((p) => ({ url: `${SITE}${p}`, lastModified: at, priority: 0.8 })),
    { url: `${SITE}/docs`, lastModified: at, priority: 0.7 },
    ...DOC_SLUGS.map((s) => ({ url: `${SITE}/docs/${s}`, lastModified: at, priority: 0.6 })),
  ];
}
