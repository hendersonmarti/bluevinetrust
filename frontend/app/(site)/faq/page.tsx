import type { Metadata } from "next";
import Link from "next/link";
import { FaqList, SitePage, Unavailable } from "@/components/site-page";
import { getSite } from "@/lib/server";
export const metadata: Metadata = { title: "Frequently asked questions" };
export default async function Faq() {
  const s = await getSite();
  return (
    <SitePage title="Frequently asked questions">
      <div className="max-w-3xl">{s ? <FaqList faqs={s.content.faqs} /> : <Unavailable />}<p className="mt-8 text-muted">Something else? <Link href="/contact" className="font-medium text-brand underline">Contact us</Link></p></div>
    </SitePage>
  );
}
