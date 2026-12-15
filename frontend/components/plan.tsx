import { days, isPeriodic, label, money, percent, rate, rateLabel, totalPercent, whenAdded, type Plan, type PlanTerms } from "@/lib/format";

export const planFacts = (p: PlanTerms): [string, string][] => [
  [p.return_model === "fixed" ? "Contract rate" : "Target return", rate(p)],
  ...(isPeriodic(p) ? [[`${p.return_model === "fixed" ? "Total" : "Target"} over ${days(p.duration_days)}`, percent(totalPercent(p))] as [string, string]] : []),
  [p.return_model === "fixed" ? "Returns added" : "Results recorded", whenAdded(p)],
  ["Money available", "When the plan ends"],
  ["Duration", days(p.duration_days)],
  ["Risk level", label(p.risk_level)],
];

/** One plan, with risk given the same weight as return. */
export function PlanCard({ plan, children }: { plan: Plan; children: React.ReactNode }) {
  return (
    <article className="flex h-full flex-col overflow-hidden rounded-lg border border-line bg-white">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {plan.image_file_id && <img src={`/api/public/files/${plan.image_file_id}`} alt="" className="aspect-[5/2] w-full object-cover" />}
      <div className="flex flex-1 flex-col p-5 sm:p-6">
        <h3 className="text-lg font-semibold">{plan.name}</h3>
        <p className="mt-1 text-sm text-muted">{plan.summary}</p>
        <div className="mt-5 flex items-end justify-between gap-4 border-b border-line pb-5">
          <div><div className="text-3xl font-semibold">{rate(plan)}</div><div className="mt-0.5 text-[13px] text-muted">{rateLabel(plan)}</div></div>
          <div className="text-right"><div className="font-semibold">{label(plan.risk_level)} risk</div><div className="mt-0.5 text-[13px] text-muted">You can lose money</div></div>
        </div>
        <dl className="mt-4 space-y-2 text-sm">
          <div className="flex justify-between gap-4"><dt className="text-muted">Duration</dt><dd className="font-medium">{days(plan.duration_days)}</dd></div>
          <div className="flex justify-between gap-4"><dt className="text-muted">{plan.return_model === "fixed" ? "Returns added" : "Results recorded"}</dt><dd className="text-right font-medium">{whenAdded(plan)}</dd></div>
          <div className="flex justify-between gap-4"><dt className="text-muted">Amount</dt><dd className="text-right font-medium">{money(plan.min_cents).replace(".00", "")} to {money(plan.max_cents).replace(".00", "")}</dd></div>
        </dl>
        <div className="mt-auto pt-6">{plan.is_active ? children : <p className="rounded-md bg-page px-4 py-3 text-center text-sm text-muted">Closed to new investments</p>}</div>
      </div>
    </article>
  );
}
