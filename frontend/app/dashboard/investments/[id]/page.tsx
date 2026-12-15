"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { EndChoices } from "@/components/end-choices";
import { Signed } from "@/components/money-rows";
import { Progress } from "@/components/progress";
import { Prose } from "@/components/prose";
import { Badge, Button, ButtonLink, Card, DataTable, Details, Load, Notice, PageHeader, Two } from "@/components/ui";
import { api, useAction, useApi } from "@/lib/api";
import { date, dateTime, days, label, money, rate, rateLabel, whenAdded, type LedgerRow, type PlanTerms } from "@/lib/format";

type Detail = { id: string; plan_id: string; reference: string; held_cents: number; final_at: string | null; next_return: { at: string; amount_cents: number } | null; plan_snapshot: PlanTerms; amount_cents: number; status: string; funding: string; earnings_cents: number; loss_cents: number; status_note: string | null; starts_at: string | null; matures_at: string | null; completed_at: string | null; created_at: string; transactions: LedgerRow[]; returns: { id: string; amount_cents: number; basis: string; created_at: string }[]; deposit: { id: string; reference: string; status: string } | null };
export default function Investment() {
  const { id } = useParams<{ id: string }>();
  const q = useApi<Detail>(`/account/investments/${id}`);
  const { busy, run } = useAction();
  return (
    <Load q={q}>
      {(d) => {
        const p = d.plan_snapshot;
        const canCancel = d.status === "pending_approval" || (d.status === "pending_payment" && d.deposit?.status === "awaiting_payment");
        return (
          <>
            <Link href="/dashboard/investments" className="text-sm font-medium text-brand hover:underline">My investments</Link>
            <div className="mt-2"><PageHeader title={p.name} intro={d.reference}><Badge status={d.status} /></PageHeader></div>
            <div className="space-y-5">
              {d.status_note && <Notice tone="warn">{d.status_note}</Notice>}
              {d.status === "pending_payment" && d.deposit && <Notice><div className="flex flex-wrap items-center justify-between gap-3"><span>{d.deposit.status === "awaiting_payment" ? "Complete your payment to start this investment." : "Your payment is being verified. The investment starts once it is confirmed."}</span><ButtonLink small href={`/dashboard/deposits/${d.deposit.id}`}>{d.deposit.status === "awaiting_payment" ? "Pay now" : "View payment"}</ButtonLink></div></Notice>}
              {d.status === "matured" && (d.final_at ? <EndChoices id={d.id} planId={d.plan_id} payout={d.amount_cents - d.loss_cents + d.held_cents} principal={d.amount_cents - d.loss_cents} /> : <Notice>This plan has reached the end of its term. We are confirming the final result, and you can then withdraw, end or renew.</Notice>)}
              <div className="grid gap-5 lg:grid-cols-2">
                <Card title="Progress">
                  <Details items={[["Invested", money(d.amount_cents)], ["Returns added", money(d.earnings_cents)], ["Losses recorded", money(d.loss_cents)], ...(["active", "matured"].includes(d.status) ? [["Current value", money(d.amount_cents - d.loss_cents + d.held_cents)] as [string, string]] : []), ...(d.next_return ? [["Next return", `${money(d.next_return.amount_cents)} on ${date(d.next_return.at)}`] as [string, string]] : []), ["Started", d.starts_at ? date(d.starts_at) : "Not started"], ["Ends", d.matures_at ? date(d.matures_at) : "Set when it starts"], ...(d.completed_at ? [["Completed", date(d.completed_at)] as [string, string]] : [])]} />
                  {["active", "matured"].includes(d.status) && <div className="mt-4"><Progress from={d.starts_at} to={d.matures_at} /></div>}
                  {canCancel && <Button variant="dangerOutline" className="mt-5" busy={busy} onClick={() => confirm("Cancel this investment request?") && run(() => api(`/account/investments/${id}/cancel`, "POST"), "Investment cancelled.")}>Cancel request</Button>}
                </Card>
                <Card title="Terms you agreed to">
                  <Details items={[[rateLabel(p), rate(p)], [p.return_model === "fixed" ? "Returns added" : "Results recorded", whenAdded(p)], ["Duration", days(p.duration_days)], ["Risk level", label(p.risk_level)], ["Agreed on", dateTime(d.created_at)]]} />
                  <details className="mt-4 text-sm"><summary className="font-medium text-brand">Read the full terms</summary><div className="mt-3 space-y-4"><Prose text={p.terms} />{p.risk_note && <Prose text={p.risk_note} />}</div></details>
                </Card>
              </div>
              <Card flush title="Returns">
                <DataTable rows={d.returns} empty="Nothing added yet" columns={[{ label: "Basis", cell: (r) => r.basis }, { label: "Date", cell: (r) => date(r.created_at) }, { label: "Result", right: true, cell: (r) => <span className={r.amount_cents < 0 ? "font-medium text-bad" : "font-medium text-good"}>{r.amount_cents > 0 && "+"}{money(r.amount_cents)}</span> }]} />
              </Card>
              <Card flush title="Transactions">
                <DataTable rows={d.transactions} empty="No transactions yet" columns={[{ label: "Type", cell: (r) => <Two top={label(r.kind)} bottom={r.reference} /> }, { label: "Date", cell: (r) => dateTime(r.created_at) }, { label: "Amount", right: true, cell: (r) => <Signed row={r} /> }]} />
              </Card>
            </div>
          </>
        );
      }}
    </Load>
  );
}
