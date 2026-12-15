"use client";
import { useState } from "react";
import { Trash2 } from "lucide-react";
import { SetupSteps } from "@/components/setup-steps";
import { useToast } from "@/components/toast";
import { Badge, Button, Card, DataTable, Empty, FormError, Input, Load, Modal, MoneyInput, PageHeader, Pager, Select, Two } from "@/components/ui";
import { api, reload, useAction, useApi, useForm } from "@/lib/api";
import { date, money, toCents, type Paged } from "@/lib/format";

type Destination = { id: string; kind: string; label: string; details: Record<string, string | null> };
type Row = { id: string; reference: string; amount_cents: number; destination: { label: string }; status: string; payment_reference: string | null; review_note: string | null; created_at: string };
const describe = (d: Destination) => (d.kind === "bank" ? `${d.details.bank_name}, ending ${d.details.account_number?.slice(-4)}` : `${d.details.currency} on ${d.details.network}, ending ${d.details.address?.slice(-6)}`);

export default function Withdraw() {
  const toast = useToast();
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false);
  const q = useApi<Paged<Row> & { available_cents: number; min_cents: number }>(`/account/withdrawals?page=${page}`);
  const dest = useApi<Destination[]>("/account/destinations");
  const { busy, run } = useAction();
  const f = useForm(async (v, _d, form) => {
    await api("/account/withdrawals", "POST", { amount_cents: toCents(v.amount_cents), destination_id: v.destination_id, password: v.password });
    form.reset();
    toast("Withdrawal requested. We will notify you when it is reviewed.");
    await reload();
  });
  return (
    <>
      <PageHeader title="Withdraw" intro="Requests are reviewed by our team. We never ask for a fee or extra deposit to release your money." />
      <SetupSteps withdraw />
      <Load q={q}>
        {(d) => (
          <div className="grid items-start gap-5 lg:grid-cols-[1fr_1.7fr]">
            <div className="space-y-5">
              <Card title="Request a withdrawal">
                <form method="post" onSubmit={f.onSubmit} noValidate className="space-y-5">
                  <div className="rounded-md bg-page px-4 py-3"><div className="text-[13px] text-muted">Available</div><div className="text-2xl font-semibold">{money(d.available_cents)}</div></div>
                  <MoneyInput label="Amount in US dollars" name="amount_cents" hint={`Minimum ${money(d.min_cents)}`} error={f.fields.amount_cents} />
                  <Select label="Send to" name="destination_id" defaultValue="" key={dest.data?.length} error={f.fields.destination_id}>
                    <option value="" disabled>{dest.data?.length ? "Choose one" : "Add a destination first"}</option>
                    {dest.data?.map((x) => <option key={x.id} value={x.id}>{x.label} ({describe(x)})</option>)}
                  </Select>
                  <Input label="Your password" name="password" type="password" autoComplete="current-password" hint="To confirm that it is you" error={f.fields.password} />
                  <FormError error={f.error} />
                  <Button type="submit" busy={f.busy} className="w-full">Request withdrawal</Button>
                </form>
              </Card>
              <Card title="Destinations" action={<Button small variant="secondary" onClick={() => setAdding(true)}>Add</Button>}>
                {dest.data?.length ? <ul className="divide-y divide-line">{dest.data.map((x) => <li key={x.id} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0 text-sm"><Two top={x.label} bottom={describe(x)} /><button type="button" aria-label={`Remove ${x.label}`} disabled={busy} onClick={() => confirm(`Remove "${x.label}"?`) && run(() => api(`/account/destinations/${x.id}`, "DELETE"), "Destination removed.")} className="flex size-10 shrink-0 items-center justify-center rounded-md text-muted hover:bg-bad-soft hover:text-bad"><Trash2 className="size-4" /></button></li>)}</ul> : <p className="text-sm text-muted">Add a bank account or crypto wallet that belongs to you.</p>}
              </Card>
            </div>
            <Card flush title="Withdrawal history">
              <DataTable rows={d.items} empty={<Empty title="No withdrawals yet" />} columns={[
                { label: "Withdrawal", cell: (r) => <Two top={r.destination.label} bottom={r.reference} /> },
                { label: "Date", cell: (r) => date(r.created_at) },
                { label: "Amount", cell: (r) => <span className="font-medium">{money(r.amount_cents)}</span> },
                { label: "Status", cell: (r) => <span className="inline-block max-w-56"><Badge status={r.status} />{(r.review_note || r.payment_reference) && <span className="mt-1 block text-[13px] text-muted [overflow-wrap:anywhere]">{r.review_note ?? `Ref ${r.payment_reference}`}</span>}{r.status === "pending" && <Button small variant="ghost" className="ml-1" busy={busy} onClick={() => confirm("Cancel this withdrawal?") && run(() => api(`/account/withdrawals/${r.id}/cancel`, "POST"), "Withdrawal cancelled.")}>Cancel</Button>}</span> },
              ]} />
              <Pager data={d} onPage={setPage} />
            </Card>
          </div>
        )}
      </Load>
      {adding && <AddDestination onClose={() => setAdding(false)} />}
    </>
  );
}

function AddDestination({ onClose }: { onClose: () => void }) {
  const [kind, setKind] = useState("bank");
  const f = useForm(async (v) => { await api("/account/destinations", "POST", v); await reload(); onClose(); });
  return (
    <Modal title="Add a destination" onClose={onClose}>
      <form method="post" onSubmit={f.onSubmit} noValidate className="space-y-5">
        <Select label="Type" name="kind" value={kind} onChange={(e) => setKind(e.target.value)}><option value="bank">Bank account</option><option value="crypto">Crypto wallet</option></Select>
        <Input label="Name for this destination" name="label" placeholder={kind === "bank" ? "My savings account" : "My BTC wallet"} error={f.fields.label} />
        {kind === "bank" ? (
          <>
            <Input label="Bank name" name="bank_name" error={f.fields.bank_name} />
            <Input label="Account name" name="account_name" hint="Must match your verified name" error={f.fields.account_name} />
            <Input label="Account number or IBAN" name="account_number" autoComplete="off" error={f.fields.account_number} />
            <Input label="SWIFT, sort or routing code (optional)" name="routing_info" autoComplete="off" error={f.fields.routing_info} />
          </>
        ) : (
          <>
            <div className="grid gap-5 sm:grid-cols-2"><Input label="Currency" name="currency" placeholder="BTC" error={f.fields.currency} /><Input label="Network" name="network" placeholder="Bitcoin" error={f.fields.network} /></div>
            <Input label="Wallet address" name="address" autoComplete="off" spellCheck={false} hint="Check every character. Crypto payments cannot be reversed." error={f.fields.address} />
          </>
        )}
        <FormError error={f.error} />
        <Button type="submit" busy={f.busy} className="w-full">Add destination</Button>
      </form>
    </Modal>
  );
}
