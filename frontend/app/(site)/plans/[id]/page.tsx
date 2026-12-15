import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { planFacts } from "@/components/plan";
import { Prose } from "@/components/prose";
import { ButtonLink, Details } from "@/components/ui";
import { money } from "@/lib/format";
import { getPlan } from "@/lib/server";

type Props = { params: Promise<{ id: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: (await getPlan((await params).id))?.name ?? "Plan" };
}
export default async function PlanPage({ params }: Props) {
  const p = await getPlan((await params).id);
  if (!p) notFound();
  return (
    <main className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16">
      <Link href="/plans" className="text-sm font-medium text-brand hover:underline">All plans</Link>
      <div className="mt-4 grid gap-10 lg:grid-cols-[1.6fr_1fr]">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{p.name}</h1>
          <p className="mt-3 text-muted sm:text-lg">{p.summary}</p>
          <div className="mt-8"><Prose text={p.description} /></div>
          <h2 className="mt-10 mb-4 text-xl font-semibold">Investment Plan – Terms and Conditions</h2>
          <Prose text={p.terms} />
        </div>
        <aside className="h-fit rounded-lg border border-line p-5 sm:p-6 lg:sticky lg:top-24">
          <Details items={[...planFacts(p), ["Minimum", money(p.min_cents)], ["Maximum", money(p.max_cents)]]} />
          {p.is_active ? <ButtonLink href={`/dashboard/plans/${p.id}`} className="mt-5 w-full">Invest in this plan</ButtonLink> : <p className="mt-5 rounded-md bg-page px-4 py-3 text-center text-sm text-muted">Closed to new investments</p>}
        </aside>
      </div>
    </main>
  );
}
