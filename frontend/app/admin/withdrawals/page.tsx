"use client";
import { Suspense, useState } from "react";
import Link from "next/link";
import { FlagItem, type Flag } from "@/components/flags";
import { ReasonForm } from "@/components/reason-form";
import { useToast } from "@/components/toast";
import { useList } from "@/components/use-list";
import { Badge, Button, Card, CopyValue, DataTable, Details, Empty, FormError, Input, Load, Modal, Notice, PageHeader, Pager, SearchBox, Tabs, Two } from "@/components/ui";
import { api, can, reload, useAction, useForm, useMe } from "@/lib/api";
import { dateTime, label, money } from "@/lib/format";
type Row = { id: string; user_id: string; reference: string; full_name: string; email: string; kyc_status: string; amount_cents: number; destination: { kind: string; label: string; details: Record<string, string | null> }; status: string; payment_reference: string | null; review_note: string | null; created_at: string; completed_at: string | null; flags: Flag[] };
function Withdrawals() {
  const l = useList<Row>("/admin/withdrawals", "pending");
  const [open, setOpen] = useState<string | null>(null);
  const row = l.query.data?.items.find((r) => r.id === open);
  return (
    <>
      <PageHeader title="Withdrawals" intro="Approve, send the payment yourself, then record its reference to complete the request."><SearchBox placeholder="Search reference or customer" onSearch={l.search} /></PageHeader>
      <Load q={l.query}>{(d) => (
        <Card flush action={<Tabs label="Filter withdrawals" value={l.status} onChange={l.setStatus} options={[["pending", "To review"], ["approved", "To pay"], ["completed", "Paid"], ["rejected", "Rejected"], ["", "All"]]} />}>
          <DataTable rows={d.items} onRow={(r) => setOpen(r.id)} empty={<Empty title="No withdrawals here" />} columns={[
            { label: "Customer", cell: (r) => <Two top={r.full_name} bottom={r.reference} /> },
            { label: "Destination", cell: (r) => r.destination.label },
            { label: "Amount", cell: (r) => <span className="font-medium">{money(r.amount_cents)}</span> },
            { label: "Requested", cell: (r) => dateTime(r.created_at) },
            { label: "Status", cell: (r) => <span className="inline-flex flex-wrap justify-end gap-1.5 md:justify-start"><Badge status={r.status} />{r.flags.some((f) => f.status !== "cleared") && <Badge status="escalated">Flagged</Badge>}</span> },
          ]} />
          <Pager data={d} onPage={l.setPage} />
        </Card>
      )}</Load>
      {row && <WithdrawalModal w={row} onClose={() => setOpen(null)} />}
    </>
  );
}
function WithdrawalModal({ w, onClose }: { w: Row; onClose: () => void }) {
  const { data: me } = useMe();
  const toast = useToast();
  const { busy, run } = useAction();
  const [rejecting, setRejecting] = useState(false);
  const f = useForm(async (v) => { await api(`/admin/withdrawals/${w.id}/complete`, "POST", v); toast("Withdrawal marked as paid."); await reload(); onClose(); });
  const allowed = can(me, "withdrawals");
  return (
    <Modal wide title="Withdrawal" onClose={onClose}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3"><div><div className="text-2xl font-semibold">{money(w.amount_cents)}</div><div className="text-sm text-muted">{w.reference}</div></div><Badge status={w.status} /></div>
        <Details items={[["Customer", <Link key="c" href={`/admin/customers/${w.user_id}`} className="text-brand underline">{w.full_name}</Link>], ["Identity", w.kyc_status === "approved" ? "Verified" : "Not verified"], ...Object.entries(w.destination.details).filter(([, v]) => v).map(([k, v]) => [label(k), <CopyValue key={k} value={v!} />] as [string, React.ReactNode]), ["Requested", dateTime(w.created_at)], ...(w.payment_reference ? [["Payment reference", w.payment_reference] as [string, string], ["Paid", dateTime(w.completed_at)] as [string, string]] : []), ...(w.review_note ? [["Reason", w.review_note] as [string, string]] : [])]} />
        {w.flags.length > 0 && <div className="space-y-3"><h3 className="font-semibold">Risk flags</h3>{w.flags.map((x) => <FlagItem key={x.id} flag={x} />)}</div>}
        {allowed && (rejecting ? <ReasonForm path={`/admin/withdrawals/${w.id}/reject`} label="Why is this withdrawal declined?" hint="The customer will see this, and the money returns to their available balance" submit="Reject withdrawal" done="Withdrawal rejected and money returned." onDone={onClose} onCancel={() => setRejecting(false)} />
          : w.status === "pending" ? <div className="flex flex-wrap gap-3"><Button busy={busy} onClick={async () => { if (await run(() => api(`/admin/withdrawals/${w.id}/approve`, "POST"), "Withdrawal approved. It is now under To pay.")) onClose(); }}>Approve</Button><Button variant="dangerOutline" onClick={() => setRejecting(true)}>Reject</Button></div>
          : w.status === "approved" && (
            <form method="post" onSubmit={f.onSubmit} noValidate className="space-y-5 border-t border-line pt-6">
              <Notice>Send {money(w.amount_cents)} to the destination above first, then record the payment here.</Notice>
              <Input label="Payment reference or transaction hash" name="payment_reference" autoComplete="off" error={f.fields.payment_reference} />
              <FormError error={f.error} />
              <div className="flex flex-wrap gap-3"><Button type="submit" busy={f.busy}>Mark as paid</Button><Button variant="dangerOutline" onClick={() => setRejecting(true)}>Reject</Button></div>
            </form>
          ))}
      </div>
    </Modal>
  );
}
export default function Page() { return <Suspense><Withdrawals /></Suspense>; }
