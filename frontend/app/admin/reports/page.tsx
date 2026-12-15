"use client";
import { useState } from "react";
import { buttonClass, Card, DataTable, Details, Empty, Input, Load, Notice, PageHeader } from "@/components/ui";
import { useApi } from "@/lib/api";
import { label, money } from "@/lib/format";
type Report = { totals: { kind: string; count: number; total_cents: number }[]; position: { owed: number; net_cash: number; net_returns: number; balanced: boolean } };
const iso = (d: Date) => d.toISOString().slice(0, 10);
export default function Reports() {
  const [from, setFrom] = useState(() => iso(new Date(Date.now() - 365 * 864e5)));
  const [to, setTo] = useState(() => iso(new Date()));
  const range = `from=${from}&to=${to}`;
  const q = useApi<Report>(`/admin/reports?${range}`);
  return (
    <>
      <PageHeader title="Reports" intro="Totals come straight from the ledger." />
      <div className="mb-5 grid gap-4 min-[420px]:grid-cols-2 sm:max-w-md"><Input label="From" type="date" value={from} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)} /><Input label="To" type="date" value={to} min={from} onChange={(e) => e.target.value && setTo(e.target.value)} /></div>
      <Load q={q}>{(d) => (
        <div className="grid items-start gap-5 lg:grid-cols-[1.5fr_1fr]">
          <Card flush title="Ledger totals for this period"><DataTable rows={d.totals.map((t) => ({ ...t, id: t.kind }))} empty={<Empty title="No transactions in this period" />} columns={[{ label: "Type", cell: (r) => <span className="font-medium">{label(r.kind)}</span> }, { label: "Entries", cell: (r) => r.count }, { label: "Total", right: true, cell: (r) => money(r.total_cents) }]} /></Card>
          <div className="space-y-5">
            <Card title="Position today">
              <Details items={[["Owed to customers", money(d.position.owed)], ["Customer cash in, less paid out", money(d.position.net_cash)], ["Net returns credited", money(d.position.net_returns)], ["Ledger check", d.position.balanced ? "Balanced" : "Out of balance"]]} />
              {d.position.owed > d.position.net_cash && <div className="mt-4"><Notice tone="warn">You owe customers {money(d.position.owed - d.position.net_cash)} more than the cash they have put in. Real investment income must cover this. New deposits must not.</Notice></div>}
            </Card>
            <Card title="Export to CSV"><div className="grid gap-2">{["ledger", "deposits", "withdrawals", "investments"].map((n) => <a key={n} download href={`/api/admin/reports/${n}?${range}`} className={buttonClass("secondary")}>{label(n)}</a>)}</div></Card>
          </div>
        </div>
      )}</Load>
    </>
  );
}
