"use client";
import Link from "next/link";
import { ArrowUpFromLine, ChartLine, CircleCheck, Clock, Landmark, TrendingDown, TrendingUp, Wallet } from "lucide-react";
import { AreaChart, type Point } from "@/components/chart";
import { Signed } from "@/components/money-rows";
import { Progress } from "@/components/progress";
import { SetupSteps } from "@/components/setup-steps";
import { Badge, ButtonLink, Card, DataTable, Empty, Load, PageHeader, Stat, Two } from "@/components/ui";
import { useApi, useMe } from "@/lib/api";
import { date, label, money, type LedgerRow } from "@/lib/format";

type Overview = {
  balances: { available: number; invested: number; withdrawal_hold: number; total: number };
  totals: { invested: number; earnings: number };
  counts: { active: number; completed: number; pending_deposits: number; pending_deposit_cents: number };
  recent: LedgerRow[]; series: Point[];
  upcoming: { id: string; plan_name: string; amount_cents: number; earnings_cents: number; status: string; final_at: string | null; starts_at: string; matures_at: string }[];
};

export default function OverviewPage() {
  const q = useApi<Overview>("/account/overview");
  const { data: me } = useMe();
  return (
    <>
      <PageHeader title={`Hello, ${me?.full_name.split(" ")[0]}`}><div className="flex gap-2"><ButtonLink small href="/dashboard/deposit" variant="secondary">Deposit</ButtonLink><ButtonLink small href="/dashboard/plans">Invest</ButtonLink></div></PageHeader>
      <SetupSteps />
      <Load q={q}>
        {(d) => (
          <div className="space-y-5">
            <div className="grid gap-4 min-[420px]:grid-cols-2 lg:grid-cols-4">
              <Stat label="Total balance" value={money(d.balances.total)} note="Available, invested and set aside" icon={Landmark} />
              <Stat label="Available to withdraw" value={money(d.balances.available)} note={d.balances.withdrawal_hold ? `${money(d.balances.withdrawal_hold)} in pending withdrawals` : "Ready to use"} icon={Wallet} tint="green" href="/dashboard/withdraw" />
              <Stat label="Currently invested" value={money(d.balances.invested)} note="Includes returns added so far" icon={ChartLine} tint="amber" href="/dashboard/investments" />
              <Stat label="Net earnings" value={money(d.totals.earnings)} note="Returns less losses" icon={d.totals.earnings < 0 ? TrendingDown : TrendingUp} tint={d.totals.earnings < 0 ? "red" : "green"} />
            </div>
            <Card title="Balance over time"><AreaChart data={d.series} name="Total balance" /></Card>
            <div className="grid gap-5 lg:grid-cols-[1.7fr_1fr]">
              <Card flush title="Recent transactions" action={<Link href="/dashboard/transactions" className="text-sm font-medium text-brand hover:underline">See all</Link>}>
                <DataTable rows={d.recent} empty={<Empty title="No transactions yet">Your first deposit will appear here once it is verified.</Empty>} columns={[
                  { label: "Type", cell: (r) => <Two top={label(r.kind)} bottom={r.description} /> },
                  { label: "Date", cell: (r) => date(r.created_at) },
                  { label: "Amount", right: true, cell: (r) => <Signed row={r} /> },
                ]} />
              </Card>
              <div className="space-y-5">
                <Card title="Open investments">
                  {d.upcoming.length ? <ul className="space-y-5">{d.upcoming.map((i) => (
                    <li key={i.id}><Link href={`/dashboard/investments/${i.id}`} className="block hover:text-brand"><div className="flex items-baseline justify-between gap-3 text-sm"><span className="font-medium">{i.plan_name}</span><span>{money(i.amount_cents)}</span></div><div className="my-2"><Progress from={i.starts_at} to={i.matures_at} /></div><div className="text-[13px] text-muted"><span className="flex flex-wrap justify-between gap-x-3">{i.status === "matured" ? <Badge status="matured">{i.final_at ? "Choose what happens next" : "Confirming result"}</Badge> : <span>Ends {date(i.matures_at)}</span>}{i.earnings_cents > 0 && <span className="font-medium text-good">+{money(i.earnings_cents)} returns</span>}</span></div></Link></li>
                  ))}</ul> : <p className="text-sm text-muted">Nothing invested yet. <Link href="/dashboard/plans" className="font-medium text-brand underline">See the plans</Link></p>}
                </Card>
                <Card title="At a glance">
                  <ul className="space-y-4 text-sm">
                    {([[ChartLine, "Active investments", d.counts.active], [CircleCheck, "Completed investments", d.counts.completed], [Clock, "Pending deposits", d.counts.pending_deposits ? `${d.counts.pending_deposits} (${money(d.counts.pending_deposit_cents)})` : 0], [ArrowUpFromLine, "Withdrawals set aside", money(d.balances.withdrawal_hold)]] as const).map(([Icon, l, v]) => (
                      <li key={l} className="flex items-center gap-3"><Icon className="size-4.5 text-brand" aria-hidden /><span className="text-muted">{l}</span><span className="ml-auto font-semibold">{v}</span></li>
                    ))}
                  </ul>
                </Card>
              </div>
            </div>
          </div>
        )}
      </Load>
    </>
  );
}
