import type { Metadata } from "next";
import { Prose } from "@/components/prose";
import { SitePage, Unavailable } from "@/components/site-page";
import { getSite } from "@/lib/server";
export const metadata: Metadata = { title: "About" };
export default async function About() {
  const s = await getSite();
  return <SitePage title="About Bluevine Trust">{s ? <Prose text={s.content.about} /> : <Unavailable />}</SitePage>;
}
