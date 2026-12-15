"use client";
import { Suspense, useState } from "react";
import Link from "next/link";
import { FlagItem, type Flag } from "@/components/flags";
import { ReasonForm } from "@/components/reason-form";
import { useToast } from "@/components/toast";
import { useList } from "@/components/use-list";
import { Badge, Button, Card, CopyValue, DataTable, Details, Empty, FormError, Input, Load, Modal, MoneyInput, Notice, PageHeader, Pager, SearchBox, Tabs, Textarea, Two } from "@/components/ui";
import { api, can, reload, useAction, useApi, useForm, useMe } from "@/lib/api";
import { dateTime, fromCents, label, money, toCents } from "@/lib/format";

type Row = { id: string; reference: string; full_name: string; email: string; amount_cents: number; credited_cents: number | null; status: string; method_name: string; created_at: string; flagged: boolean };
type Check = { found: boolean; confirmed: boolean; received?: string; currency: string; confirmations?: number; required?: number; warnings: string[]; checked_at: string };
type Detail = Row & { user_id: string; kyc_status: string; pay_amount: string | null; tx_hash: string | null; receipt_file_id: string | null; customer_note: string | null; payment_reference: string | null; review_note: string | null; internal_note: string | null; reviewer: string | null; submitted_at: string | null; reviewed_at: string | null; investment_reference: string | null; method_snapshot: { kind: string; currency: string; network: string | null; address: string | null }; chain_check: Check | null; flags: Flag[]; can_verify: boolean };

function Deposits() {
  const l = useList<Row>("/admin/deposits", "submitted");
  const [open, setOpen] = useState<string | null>(null);
  return (
    <>
      <PageHeader title="Deposits" intro="Nothing is credited until you have confirmed that the money arrived."><SearchBox placeholder="Search reference, customer or hash" onSearch={l.search} /></PageHeader>
      <Load q={l.query}>{(d) => (
        <Card flush action={<Tabs label="Filter deposits" value={l.status} onChange={l.setStatus} options={[["submitted", "To verify"], ["awaiting_payment", "Awaiting payment"], ["approved", "Approved"], ["rejected", "Rejected"], ["", "All"]]} />}>
          <DataTable rows={d.items} onRow={(r) => setOpen(r.id)} empty={<Empty title={l.status === "submitted" ? "No deposits waiting" : "No deposits found"} />} columns={[
            { label: "Customer", cell: (r) => <Two top={r.full_name} bottom={r.reference} /> },
            { label: "Method", cell: (r) => r.method_name },
            { label: "Amount", cell: (r) => <span className="font-medium">{money(r.credited_cents ?? r.amount_cents)}</span> },
            { label: "Requested", cell: (r) => dateTime(r.created_at) },
            { label: "Status", cell: (r) => <span className="inline-flex flex-wrap justify-end gap-1.5 md:justify-start"><Badge status={r.status} />{r.flagged && <Badge status="escalated">Flagged</Badge>}</span> },
          ]} />
          <Pager data={d} onPage={l.setPage} />
        </Card>
      )}</Load>
      {open && <DepositModal id={open} onClose={() => setOpen(null)} />}
    </>
  );
}

function DepositModal({ id, onClose }: { id: string; onClose: () => void }) {
  const q = useApi<Detail>(`/admin/deposits/${id}`);
  const { data: me } = useMe();
  const { busy, run } = useAction();
  const toast = useToast();
  const [mode, setMode] = useState<"view" | "reject" | "reverse">("view");
  const f = useForm(async (v) => {
    await api(`/admin/deposits/${id}/approve`, "POST", { credited_cents: toCents(v.credited), payment_reference: v.payment_reference ?? null, override_reason: v.override_reason || null });
    toast("Deposit approved and credited.");
    await reload();
    onClose();
  });
  return (
    <Modal wide title="Deposit" onClose={onClose}>
      <Load q={q}>{(d) => {
        const crypto = d.method_snapshot.kind === "crypto";
        const c = d.chain_check;
        const clean = c?.confirmed && !c.warnings.length;
        return (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3"><div><div className="text-2xl font-semibold">{money(d.amount_cents)}</div><div className="text-sm text-muted">{d.reference}</div></div><Badge status={d.status} /></div>
            <Details items={[
              ["Customer", <Link key="c" href={`/admin/customers/${d.user_id}`} className="text-brand underline">{d.full_name}</Link>], ["Method", d.method_name],
              ...(d.pay_amount && d.method_snapshot.currency !== "USD" ? [["Expected payment", `${d.pay_amount} ${d.method_snapshot.currency}`] as [string, string]] : []),
              ...(crypto ? [["Network", label(d.method_snapshot.network ?? "")], ["Paid to", d.method_snapshot.address]] as [string, React.ReactNode][] : []),
              ...(d.tx_hash ? [["Transaction hash", <CopyValue key="h" value={d.tx_hash} />] as [string, React.ReactNode]] : []),
              ["Receipt", d.receipt_file_id ? <a key="r" target="_blank" rel="noreferrer" href={`/api/account/files/${d.receipt_file_id}`} className="text-brand underline">Open receipt</a> : "None"],
              ...(d.customer_note ? [["Customer note", d.customer_note] as [string, string]] : []), ...(d.investment_reference ? [["For investment", d.investment_reference] as [string, string]] : []),
              ["Submitted", dateTime(d.submitted_at)],
              ...(d.reviewer ? [["Reviewed by", `${d.reviewer}, ${dateTime(d.reviewed_at)}`] as [string, string]] : []), ...(d.credited_cents != null ? [["Credited", money(d.credited_cents)] as [string, string]] : []), ...(d.payment_reference && !crypto ? [["Payment reference", d.payment_reference] as [string, string]] : []), ...(d.internal_note ? [["Staff note", d.internal_note] as [string, string]] : []), ...(d.review_note ? [["Reason", d.review_note] as [string, string]] : []),
            ]} />
            {d.flags.length > 0 && <div className="space-y-3"><h3 className="font-semibold">Risk flags</h3>{d.flags.map((x) => <FlagItem key={x.id} flag={x} />)}</div>}
            {c && <Notice tone={clean ? "good" : "warn"}><p className="font-medium">{clean ? "Payment confirmed on the blockchain" : "Check this payment carefully"}</p>{c.found && <p className="mt-1">Received {c.received} {c.currency}, {c.confirmations} confirmations (needs {c.required}).</p>}{c.warnings.map((w) => <p key={w} className="mt-1">{w}</p>)}</Notice>}

            {mode === "reject" ? <ReasonForm path={`/admin/deposits/${id}/reject`} label="Why is this deposit declined?" hint="The customer will see this" submit="Reject deposit" done="Deposit rejected." onDone={onClose} onCancel={() => setMode("view")} />
              : mode === "reverse" ? <ReasonForm path={`/admin/deposits/${id}/reverse`} label="Why is this credit being reversed?" hint="A correcting entry is added to the ledger and the customer is told why. The original entry stays." submit="Reverse deposit" done="Deposit reversed." onDone={onClose} onCancel={() => setMode("view")} />
              : d.status === "submitted" && can(me, "deposits") ? (
                <form method="post" onSubmit={f.onSubmit} noValidate className="space-y-5 border-t border-line pt-6">
                  {crypto && d.can_verify && <Button variant="secondary" busy={busy} onClick={() => run(() => api(`/admin/deposits/${id}/verify`, "POST"))}>{c ? "Check the blockchain again" : "Check the blockchain"}</Button>}
                  {crypto && !d.can_verify && <Notice tone="warn">This network is not checked automatically. Look the hash up on a block explorer, then record what you found below.</Notice>}
                  <div className="grid gap-5 sm:grid-cols-2">
                    <MoneyInput label="Amount to credit" name="credited" defaultValue={fromCents(d.amount_cents)} hint="What actually arrived, in US dollars" error={f.fields.credited_cents} />
                    {!crypto && <Input label="Bank or provider reference" name="payment_reference" autoComplete="off" hint="From your statement. It can be used once." error={f.fields.payment_reference} />}
                  </div>
                  <Textarea label={crypto && !clean ? "What did you check?" : "Reason, if the amount differs"} name="override_reason" rows={2} hint="Kept in the activity log" />
                  <FormError error={f.error} />
                  <div className="flex flex-wrap gap-3"><Button type="submit" busy={f.busy}>Approve and credit</Button><Button variant="dangerOutline" onClick={() => setMode("reject")}>Reject</Button></div>
                </form>
              ) : d.status === "approved" && me?.role === "super_admin" && <Button variant="dangerOutline" onClick={() => setMode("reverse")}>Reverse this credit</Button>}
          </div>
        );
      }}</Load>
    </Modal>
  );
}
export default function Page() { return <Suspense><Deposits /></Suspense>; }
