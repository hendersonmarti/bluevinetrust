"use client";
import { useState } from "react";
import Link from "next/link";
import { ArrowDownToLine, ArrowUpFromLine, ChartLine, ChevronRight, Users } from "lucide-react";
import { AreaChart } from "@/components/chart";
import { Badge, Card, DataTable, Empty, Load, Notice, PageHeader, Stat, Tabs, Two } from "@/components/ui";
import { can, useApi, useMe } from "@/lib/api";
import { date, label, money, type LedgerRow } from "@/lib/format";

type Metric = "deposits" | "investments" | "returns" | "withdrawals";
type Data = {
  stats: Record<"customers" | "active_customers" | "new_customers" | "deposited" | "invested" | "withdrawn" | "pending_deposits" | "pending_deposit_cents" | "pending_withdrawals" | "pending_withdrawal_cents" | "active_plans" | "pending_investments" | "active_investments" | "matured_investments" | "completed_investments" | "pending_kyc" | "open_flags" | "open_tickets", number>;
  position: { available: number; invested: number; withdrawal_hold: number };
  series: ({ label: string; title: string } & Record<Metric, number>)[];
  activity: (LedgerRow & { full_name: string })[];
};
export default function Overview() {
  const { data: me } = useMe();
  const allowed = can(me, "overview");
  const q = useApi<Data>(allowed ? "/admin/overview" : null);
  const [metric, setMetric] = useState<Metric>("deposits");
  if (!allowed) return <><PageHeader title={`Hello, ${me?.full_name.split(" ")[0]}`} /><Notice>Choose a section from the menu to get started.</Notice></>;
  return (
    <>
      <PageHeader title="Overview" />
      <Load q={q}>
        {({ stats: s, position: p, series, activity }) => {
          const queue = ([
            ["Deposits to verify", s.pending_deposits, "/admin/deposits", "deposits.read", money(s.pending_deposit_cents)], ["Withdrawals to process", s.pending_withdrawals, "/admin/withdrawals", "withdrawals.read", money(s.pending_withdrawal_cents)],
            ["Investments to approve", s.pending_investments, "/admin/investments?status=pending_approval", "investments.read", ""], ["Ended, result to confirm", s.matured_investments, "/admin/investments?status=matured", "investments.read", ""],
            ["Identity checks", s.pending_kyc, "/admin/compliance", "compliance", ""], ["Open risk flags", s.open_flags, "/admin/compliance?tab=flags", "compliance", ""], ["Support requests", s.open_tickets, "/admin/support", "support", ""],
          ] as [string, number, string, string, string][]).filter((r) => r[1] > 0 && can(me, r[3]));
          const total = p.available + p.invested + p.withdrawal_hold;
          return (
            <div className="space-y-5">
              <div className="grid gap-4 min-[420px]:grid-cols-2 xl:grid-cols-4">
                <Stat label="Total customers" value={s.customers.toLocaleString()} note={`${s.active_customers} active, ${s.new_customers} new in 30 days`} icon={Users} tint="green" />
                <Stat label="Total deposited" value={money(s.deposited)} note={`${s.pending_deposits} waiting for verification`} icon={ArrowDownToLine} />
                <Stat label="Total invested" value={money(s.invested)} note={`${s.active_investments} active, ${s.completed_investments} completed`} icon={ChartLine} tint="amber" />
                <Stat label="Total withdrawn" value={money(s.withdrawn)} note={`${s.pending_withdrawals} pending`} icon={ArrowUpFromLine} tint="red" />
              </div>
              <Card title="Monthly activity" action={<Tabs label="Choose a measure" value={metric} onChange={setMetric} options={[["deposits", "Deposits"], ["investments", "Investments"], ["returns", "Net returns"], ["withdrawals", "Withdrawals"]]} />}>
                <AreaChart name={label(metric)} data={series.map((m) => ({ label: m.label, title: m.title, value: m[metric] }))} />
              </Card>
              <div className="grid items-start gap-5 lg:grid-cols-[1.8fr_1fr]">
                <Card flush title="Recent activity">
                  <DataTable rows={activity} empty={<Empty title="No activity yet" />} columns={[
                    { label: "Customer", cell: (r) => <Two top={r.full_name} bottom={label(r.kind)} /> },
                    { label: "Date", cell: (r) => date(r.created_at) },
                    { label: "Amount", right: true, cell: (r) => <span className="font-medium">{money(r.amount_cents)}</span> },
                  ]} />
                </Card>
                <div className="space-y-5">
                  <Card title="Needs attention">
                    {queue.length ? <ul className="-my-2 divide-y divide-line">{queue.map(([l, n, href, , note]) => <li key={l}><Link href={href} className="flex min-h-12 items-center gap-3 py-2 text-sm hover:text-brand"><Badge status="pending">{n}</Badge><span className="font-medium">{l}</span><span className="ml-auto text-[13px] text-muted">{note}</span><ChevronRight className="size-4 shrink-0 text-muted" aria-hidden /></Link></li>)}</ul> : <p className="text-sm text-muted">Nothing is waiting.</p>}
                  </Card>
                  <Card title="Customer funds">
                    <div className="text-2xl font-semibold">{money(total)}</div>
                    <p className="text-[13px] text-muted">Held for customers across {s.active_plans} active {s.active_plans === 1 ? "plan" : "plans"}</p>
                    <ul className="mt-4 space-y-4">
                      {([["Invested", p.invested], ["Available", p.available], ["Pending withdrawal", p.withdrawal_hold]] as const).map(([l, v]) => (
                        <li key={l} className="text-sm"><div className="flex justify-between gap-3"><span className="text-muted">{l}</span><span className="font-semibold">{money(v)}</span></div><div className="mt-1.5 h-1.5 rounded-full bg-brand-soft"><div className="h-full rounded-full bg-brand" style={{ width: `${total ? (v / total) * 100 : 0}%` }} /></div></li>
                      ))}
                    </ul>
                  </Card>
                </div>
              </div>
            </div>
          );
        }}
      </Load>
    </>
  );
}
