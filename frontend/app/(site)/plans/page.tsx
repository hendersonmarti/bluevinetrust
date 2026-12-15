import type { Metadata } from "next";
import { PlanCard } from "@/components/plan";
import { SitePage } from "@/components/site-page";
import { ButtonLink } from "@/components/ui";
import { getPlans } from "@/lib/server";
export const metadata: Metadata = { title: "Investment plans" };
export default async function Plans() {
  const plans = await getPlans();
  return (
    <SitePage title="Investment plans" intro="Compare duration, amount, target return and risk. Results can be lower than the target, and you can lose money.">
      {plans.length ? <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">{plans.map((p) => <PlanCard key={p.id} plan={p}><ButtonLink href={`/plans/${p.id}`} variant="secondary" className="w-full">View plan</ButtonLink></PlanCard>)}</div>
        : <p className="rounded-md bg-page px-5 py-4 text-muted">No plans are open right now. Please check back soon.</p>}
    </SitePage>
  );
}
