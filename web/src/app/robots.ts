import type { MetadataRoute } from "next";
import { BRAND } from "@/lib/brand";

const SITE = process.env.NEXT_PUBLIC_SITE_URL || BRAND.site || "http://localhost:3180";

export default function robots(): MetadataRoute.Robots {
  return { rules: [{ userAgent: "*", allow: "/", disallow: ["/api/"] }], sitemap: `${SITE}/sitemap.xml` };
}
