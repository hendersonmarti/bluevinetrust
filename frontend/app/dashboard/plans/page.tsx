"use client";
import { PlanCard } from "@/components/plan";
import { SetupSteps } from "@/components/setup-steps";
import { ButtonLink, Empty, Load, PageHeader } from "@/components/ui";
import { useApi } from "@/lib/api";
import type { Plan } from "@/lib/format";
export default function Plans() {
  const q = useApi<Plan[]>("/public/plans");
  return (
    <>
      <PageHeader title="Investment plans" intro="Results can be lower than the target, and you can lose money." />
      <SetupSteps />
      <Load q={q}>{(plans) => plans.length ? <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{plans.map((p) => <PlanCard key={p.id} plan={p}><ButtonLink href={`/dashboard/plans/${p.id}`} className="w-full">Invest</ButtonLink></PlanCard>)}</div> : <div className="card"><Empty title="No plans are open right now">We will announce new plans in your notifications.</Empty></div>}</Load>
    </>
  );
}
