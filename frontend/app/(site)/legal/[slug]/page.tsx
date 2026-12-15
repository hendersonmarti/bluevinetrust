import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Prose } from "@/components/prose";
import { SitePage, Unavailable } from "@/components/site-page";
import { getSite } from "@/lib/server";

const PAGES = { risk: ["Risk disclosure", "risk"], terms: ["Terms and conditions", "terms"], privacy: ["Privacy policy", "privacy"], withdrawals: ["Withdrawal policy", "withdrawal_policy"] } as const;
const find = (slug: string) => (Object.hasOwn(PAGES, slug) ? PAGES[slug as keyof typeof PAGES] : null);
type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: find((await params).slug)?.[0] };
}
export default async function Legal({ params }: Props) {
  const page = find((await params).slug);
  if (!page) notFound();
  const s = await getSite();
  return <SitePage title={page[0]}>{s ? <Prose text={s.content[page[1]]} /> : <Unavailable />}</SitePage>;
}
