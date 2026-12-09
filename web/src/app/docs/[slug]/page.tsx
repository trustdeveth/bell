import type { Metadata } from "next";
import { notFound } from "next/navigation";
import DocPage from "@/components/docs/DocPage";
import { DOCS, DOC_SLUGS, isDocSlug } from "@/components/docs/content";

// Only the known slugs exist; anything else is a 404.
export const dynamicParams = false;

export function generateStaticParams() {
  return DOC_SLUGS.map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  return isDocSlug(slug) ? { title: DOCS[slug].title, description: DOCS[slug].lead } : {};
}

export default async function DocSlugPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!isDocSlug(slug)) notFound();
  return <DocPage slug={slug} />;
}
