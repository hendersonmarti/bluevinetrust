"use client";
import { Suspense, useRef, useState } from "react";
import Link from "next/link";
import { ReasonForm } from "@/components/reason-form";
import { useToast } from "@/components/toast";
import { useList } from "@/components/use-list";
import { Badge, Button, Card, DataTable, Details, Empty, FormError, Load, Modal, MoneyInput, Notice, PageHeader, Pager, SearchBox, Select, Tabs, Textarea, Two } from "@/components/ui";
import { api, can, reload, useAction, useApi, useForm, useMe } from "@/lib/api";
import { date, dateTime, days, money, rate, rateLabel, toCents, whenAdded, type PlanTerms } from "@/lib/format";
type Row = { id: string; reference: string; plan_name: string; full_name: string; amount_cents: number; earnings_cents: number; loss_cents: number; status: string; final_at: string | null; starts_at: string | null; matures_at: string | null; created_at: string };
type Detail = Row & { user_id: string; plan_snapshot: PlanTerms; funding: string; status_note: string | null; completed_at: string | null; returns: { id: string; amount_cents: number; basis: string; created_at: string; recorded_by: string | null }[]; held_cents: number; deposit: { reference: string; status: string } | null };
function Investments() {
  const l = useList<Row>("/admin/investments");
  const [open, setOpen] = useState<string | null>(null);
  return (
    <>
      <PageHeader title="Investments"><SearchBox placeholder="Search reference or customer" onSearch={l.search} /></PageHeader>
      <Load q={l.query}>{(d) => (
        <Card flush action={<Tabs label="Filter investments" value={l.status} onChange={l.setStatus} options={[["", "All"], ["pending_approval", "To approve"], ["pending_payment", "Awaiting payment"], ["active", "Active"], ["matured", "Ended"], ["completed", "Completed"]]} />}>
          <DataTable rows={d.items} onRow={(r) => setOpen(r.id)} empty={<Empty title="No investments here" />} columns={[
            { label: "Customer", cell: (r) => <Two top={r.full_name} bottom={r.reference} /> },
            { label: "Plan", cell: (r) => r.plan_name },
            { label: "Amount", cell: (r) => <span className="font-medium">{money(r.amount_cents)}</span> },
            { label: "Net result", cell: (r) => money(r.earnings_cents - r.loss_cents) },
            { label: "Matures", cell: (r) => r.matures_at ? date(r.matures_at) : "Not started" },
            { label: "Status", cell: (r) => <Badge status={r.status}>{r.status === "matured" ? (r.final_at ? "Customer to choose" : "Confirm result") : undefined}</Badge> },
          ]} />
          <Pager data={d} onPage={l.setPage} />
        </Card>
      )}</Load>
      {open && <InvestmentModal id={open} onClose={() => setOpen(null)} />}
    </>
  );
}
function InvestmentModal({ id, onClose }: { id: string; onClose: () => void }) {
  const q = useApi<Detail>(`/admin/investments/${id}`);
  const { data: me } = useMe();
  const { busy, run } = useAction();
  const [mode, setMode] = useState<"view" | "reject" | "result">("view");
  return (
    <Modal wide title="Investment" onClose={onClose}>
      <Load q={q}>{(d) => {
        const p = d.plan_snapshot;
        const payout = d.amount_cents - d.loss_cents + d.held_cents;
        return (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3"><div><div className="text-2xl font-semibold">{money(d.amount_cents)}</div><div className="text-sm text-muted">{d.reference}</div></div><Badge status={d.status} /></div>
            <Details items={[["Customer", <Link key="c" href={`/admin/customers/${d.user_id}`} className="text-brand underline">{d.full_name}</Link>], ["Plan", p.name], [rateLabel(p), rate(p)], [p.return_model === "fixed" ? "Returns added" : "Results recorded", whenAdded(p)], ["Duration", days(p.duration_days)], ["Paid from", d.funding === "balance" ? "Available balance" : `Deposit ${d.deposit?.reference ?? ""}`], ["Requested", dateTime(d.created_at)], ["Started", d.starts_at ? date(d.starts_at) : "Not started"], ["Matures", d.matures_at ? date(d.matures_at) : "Not started"], ["Returns added", money(d.earnings_cents)], ["Losses recorded", money(d.loss_cents)], ...(d.status_note ? [["Note", d.status_note] as [string, string]] : [])]} />
            {d.returns.length > 0 && <div><h3 className="mb-1 font-semibold">Results recorded</h3><ul className="divide-y divide-line text-sm">{d.returns.map((r) => <li key={r.id} className="flex justify-between gap-4 py-3"><Two top={r.basis} bottom={`${r.recorded_by ?? "Added automatically"}, ${dateTime(r.created_at)}`} /><span className="font-medium whitespace-nowrap">{money(r.amount_cents)}</span></li>)}</ul></div>}
            {can(me, "investments") && (mode === "reject" ? <ReasonForm path={`/admin/investments/${id}/reject`} label="Why is this investment declined?" hint="The customer will see this, and any money set aside is returned" submit="Reject investment" done="Investment rejected." onDone={onClose} onCancel={() => setMode("view")} />
              : mode === "result" ? <ResultForm id={id} onDone={() => setMode("view")} />
              : <div className="space-y-4">
                {d.status === "pending_payment" && <Notice>This starts automatically when its deposit is approved.</Notice>}
                {d.status === "matured" && <Notice>{d.final_at ? `The result is final. The customer can now withdraw, end or renew ${money(payout)}.` : `Record the final result first, because nothing can be added afterwards. Once you confirm, the customer can withdraw, end or renew ${money(payout)}.`}</Notice>}
                <div className="flex flex-wrap gap-3">
                  {d.status === "pending_approval" && <Button busy={busy} onClick={() => run(() => api(`/admin/investments/${id}/approve`, "POST"), "Investment is now active.")}>Approve and start</Button>}
                  {d.status === "matured" && !d.final_at && <Button busy={busy} onClick={() => confirm(`Confirm ${money(payout)} as the final result?`) && run(() => api(`/admin/investments/${id}/settle`, "POST"), "Result confirmed. The customer has been told.")}>Confirm final result</Button>}
                  {["active", "matured"].includes(d.status) && !d.final_at && p.return_model === "variable" && <Button variant="secondary" onClick={() => setMode("result")}>Record a result</Button>}
                  {["pending_payment", "pending_approval"].includes(d.status) && <Button variant="dangerOutline" onClick={() => setMode("reject")}>Reject</Button>}
                </div>
              </div>)}
          </div>
        );
      }}</Load>
    </Modal>
  );
}
function ResultForm({ id, onDone }: { id: string; onDone: () => void }) {
  const key = useRef(crypto.randomUUID()); // a repeated click or retry cannot record it twice
  const toast = useToast();
  const f = useForm(async (v) => {
    const amount = toCents(v.amount);
    await api(`/admin/investments/${id}/returns`, "POST", { amount_cents: amount === undefined ? undefined : v.type === "loss" ? -Math.abs(amount) : Math.abs(amount), basis: v.basis, request_key: key.current });
    toast("Result recorded.");
    await reload();
    onDone();
  });
  return (
    <form method="post" onSubmit={f.onSubmit} noValidate className="space-y-5 border-t border-line pt-6">
      <div className="grid gap-5 sm:grid-cols-2"><Select label="Result" name="type"><option value="gain">Return (added to the investment)</option><option value="loss">Loss (deducted from principal)</option></Select><MoneyInput label="Amount" name="amount" error={f.fields.amount_cents} /></div>
      <Textarea label="Basis for this figure" name="basis" rows={3} hint="For example the trade, period or statement it comes from. The customer sees this and it cannot be edited later." error={f.fields.basis} />
      <FormError error={f.error} />
      <div className="flex flex-wrap gap-3"><Button type="submit" busy={f.busy}>Record result</Button><Button variant="secondary" onClick={onDone}>Back</Button></div>
    </form>
  );
}
export default function Page() { return <Suspense><Investments /></Suspense>; }
