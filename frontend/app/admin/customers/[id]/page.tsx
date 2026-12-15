"use client";
import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ChartLine, Clock, Landmark, Wallet } from "lucide-react";
import { Signed } from "@/components/money-rows";
import { ReasonForm } from "@/components/reason-form";
import { Badge, Button, Card, DataTable, Details, Load, Modal, Notice, PageHeader, Stat, Tabs, Two } from "@/components/ui";
import { api, can, useAction, useApi, useMe } from "@/lib/api";
import { date, dateTime, label, money, type LedgerRow } from "@/lib/format";
type Item = { id: string; reference: string; amount_cents: number; status: string; created_at: string; plan_name?: string; method_name?: string; destination?: string };
type Customer = { id: string; full_name: string; email: string; phone: string; country: string; address: string; status: string; status_reason: string | null; kyc_status: string; email_verified_at: string | null; last_login_at: string | null; created_at: string; open_flags: number; balances: { available: number; invested: number; withdrawal_hold: number; total: number }; investments: Item[]; deposits: Item[]; withdrawals: Item[]; transactions: LedgerRow[] };
type Tab = "transactions" | "investments" | "deposits" | "withdrawals";
export default function CustomerPage() {
  const { id } = useParams<{ id: string }>();
  const { data: me } = useMe();
  const q = useApi<Customer>(`/admin/customers/${id}`);
  const [tab, setTab] = useState<Tab>("transactions");
  const [suspending, setSuspending] = useState(false);
  const { busy, run } = useAction();
  return (
    <Load q={q}>{(c) => (
      <>
        <Link href="/admin/customers" className="text-sm font-medium text-brand hover:underline">Customers</Link>
        <div className="mt-2"><PageHeader title={c.full_name} intro={c.email}>{can(me, "customers.manage") && (c.status === "active" ? <Button small variant="dangerOutline" onClick={() => setSuspending(true)}>Suspend account</Button> : <Button small busy={busy} onClick={() => run(() => api(`/admin/customers/${id}/reactivate`, "POST"), "Account reactivated.")}>Reactivate account</Button>)}</PageHeader></div>
        <div className="space-y-5">
          {c.status === "suspended" && <Notice tone="bad">Suspended: {c.status_reason}</Notice>}
          {c.open_flags > 0 && <Notice tone="warn">{c.open_flags} open risk {c.open_flags === 1 ? "flag" : "flags"} on this customer.</Notice>}
          <div className="grid gap-4 min-[420px]:grid-cols-2 xl:grid-cols-4">
            <Stat label="Total balance" value={money(c.balances.total)} icon={Landmark} /><Stat label="Available" value={money(c.balances.available)} icon={Wallet} tint="green" /><Stat label="Invested" value={money(c.balances.invested)} icon={ChartLine} tint="amber" /><Stat label="Pending withdrawal" value={money(c.balances.withdrawal_hold)} icon={Clock} />
          </div>
          <div className="grid items-start gap-5 lg:grid-cols-[1fr_1.8fr]">
            <Card title="Details"><Details items={[["Account", <Badge key="s" status={c.status} />], ["Identity", <Badge key="k" status={c.kyc_status}>{c.kyc_status === "approved" ? "Verified" : undefined}</Badge>], ["Email confirmed", c.email_verified_at ? date(c.email_verified_at) : "No"], ["Phone", c.phone], ["Country", c.country], ["Address", c.address], ["Joined", date(c.created_at)], ["Last login", c.last_login_at ? dateTime(c.last_login_at) : "Never"]]} /></Card>
            <Card flush action={<Tabs label="Choose a record" value={tab} onChange={setTab} options={[["transactions", "Transactions"], ["investments", "Investments"], ["deposits", "Deposits"], ["withdrawals", "Withdrawals"]]} />}>
              {tab === "transactions" ? <DataTable rows={c.transactions} empty="No transactions yet" columns={[{ label: "Type", cell: (r) => <Two top={label(r.kind)} bottom={r.description} /> }, { label: "Date", cell: (r) => dateTime(r.created_at) }, { label: "Amount", right: true, cell: (r) => <Signed row={r} /> }]} />
                : <DataTable rows={c[tab]} empty={`No ${tab} yet`} columns={[{ label: "Reference", cell: (r) => <Two top={r.plan_name ?? r.method_name ?? r.destination} bottom={r.reference} /> }, { label: "Date", cell: (r) => date(r.created_at) }, { label: "Amount", cell: (r) => money(r.amount_cents) }, { label: "Status", cell: (r) => <Badge status={r.status} /> }]} />}
            </Card>
          </div>
        </div>
        {suspending && <Modal title={`Suspend ${c.full_name}`} onClose={() => setSuspending(false)}><ReasonForm path={`/admin/customers/${id}/suspend`} label="Reason" hint="The customer is signed out at once and receives this reason by email. Their balance and records are kept." submit="Suspend account" done="Account suspended." onDone={() => setSuspending(false)} onCancel={() => setSuspending(false)} /></Modal>}
      </>
    )}</Load>
  );
}
