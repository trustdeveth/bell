import type { Metadata } from "next";
import Terminal from "@/components/term/Terminal";

type Props = { params: Promise<{ id: string }> };

const decode = (raw: string) => { try { return decodeURIComponent(raw); } catch { return raw; } };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const id = decode((await params).id);
  return { title: `${id.split(":").pop() ?? id} · Market` };
}

export default async function Page({ params }: Props) {
  const id = decode((await params).id);
  return <Terminal key={id} id={id} />;
}
