import type { Metadata, Viewport } from "next";
import { Geologica, Inter_Tight, Onest, Red_Hat_Mono } from "next/font/google";
import { BRAND } from "@/lib/brand";
import "@/styles/tokens.css";
import "@/styles/flap.css";
import "@/styles/kit.css";

const display = Geologica({ subsets: ["latin"], weight: "variable", variable: "--f-display", display: "swap" });
const sans = Onest({ subsets: ["latin"], weight: "variable", variable: "--f-sans", display: "swap" });
/** Heavy display face for every headline (landing, app, docs). */
const serif = Inter_Tight({ subsets: ["latin"], weight: "variable", style: ["normal", "italic"], variable: "--f-serif", display: "swap" });
const mono = Red_Hat_Mono({ subsets: ["latin"], weight: "variable", variable: "--f-mono", display: "swap" });

const SITE = process.env.NEXT_PUBLIC_SITE_URL || BRAND.site || "http://localhost:3180";

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: { default: `${BRAND.project} · 24/7 stock exposure on Elysium`, template: `%s · ${BRAND.project}` },
  description: BRAND.sub,
  applicationName: BRAND.project,
  icons: { icon: [{ url: "/icon.svg", type: "image/svg+xml" }] },
  openGraph: { title: `${BRAND.project} · ${BRAND.tagline}`, description: BRAND.sub, siteName: BRAND.project, type: "website", images: [{ url: "/og.png", width: 1200, height: 630, alt: BRAND.tagline }] },
  twitter: { card: "summary_large_image", title: `${BRAND.project} · ${BRAND.tagline}`, description: BRAND.sub, images: ["/og.png"], ...(BRAND.xHandle ? { site: BRAND.xHandle } : {}) },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = { themeColor: "#f4f7fb", colorScheme: "light dark", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-sky="day" suppressHydrationWarning className={`${display.variable} ${sans.variable} ${mono.variable} ${serif.variable}`}>
      <body>{children}</body>
    </html>
  );
}
