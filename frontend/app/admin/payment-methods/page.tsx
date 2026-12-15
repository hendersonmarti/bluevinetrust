"use client";
import { useState } from "react";
import { useToast } from "@/components/toast";
import { Badge, Button, Card, Checkbox, DataTable, Empty, FormError, Input, Load, Modal, MoneyInput, Notice, PageHeader, Select, Textarea, Two } from "@/components/ui";
import { api, can, reload, useAction, useApi, useForm, useMe } from "@/lib/api";
import { fromCents, label, money, toCents } from "@/lib/format";
type Method = { id: string; kind: string; name: string; currency: string; units_per_usd: string | null; bank_name: string | null; account_name: string | null; account_number: string | null; routing_info: string | null; network: string | null; address: string | null; token_contract: string | null; token_decimals: number | null; instructions: string; min_cents: number; is_active: boolean; verified_only: boolean; auto_verify: boolean };
export default function Methods() {
  const { data: me } = useMe();
  const edit = can(me, "payment_methods");
  const q = useApi<Method[]>("/admin/payment-methods");
  const [open, setOpen] = useState<Method | "new" | null>(null);
  return (
    <>
      <PageHeader title="Payment methods" intro="Where customers send their money. Every change is recorded in the activity log.">{edit && <Button small onClick={() => setOpen("new")}>Add method</Button>}</PageHeader>
      <Load q={q}>{(d) => <Card flush><DataTable rows={d} onRow={edit ? setOpen : undefined} empty={<Empty title="No payment methods yet">Add a bank account or wallet so customers can deposit.</Empty>} columns={[
        { label: "Method", cell: (r) => <Two top={r.name} bottom={r.kind === "bank" ? `${r.bank_name}, ${r.account_number}` : r.address ?? "Custom"} /> },
        { label: "Currency", cell: (r) => r.currency },
        { label: "Minimum", cell: (r) => money(r.min_cents) },
        { label: "Verification", cell: (r) => r.auto_verify ? "Blockchain check" : "Manual" },
        { label: "Shown to", cell: (r) => r.verified_only ? "Verified customers" : "All customers" },
        { label: "Status", cell: (r) => <Badge status={r.is_active ? "active" : "disabled"} /> },
      ]} /></Card>}</Load>
      {open && <MethodModal m={open === "new" ? null : open} onClose={() => setOpen(null)} />}
    </>
  );
}
function MethodModal({ m, onClose }: { m: Method | null; onClose: () => void }) {
  const toast = useToast();
  const { busy, run } = useAction();
  const [kind, setKind] = useState(m?.kind ?? "bank");
  const [network, setNetwork] = useState(m?.network ?? "bitcoin");
  const f = useForm(async (v) => {
    const body = { ...v, network: kind === "crypto" ? network : null, units_per_usd: v.units_per_usd ? Number(v.units_per_usd) : null, token_decimals: v.token_decimals ? Number(v.token_decimals) : null, min_cents: toCents(v.min), is_active: v.is_active === "on", verified_only: v.verified_only === "on" };
    await (m ? api(`/admin/payment-methods/${m.id}`, "PUT", body) : api("/admin/payment-methods", "POST", body));
    toast("Payment method saved.");
    await reload();
    onClose();
  });
  const t = (k: keyof Method) => ({ name: k, defaultValue: (m?.[k] as string) ?? "", error: f.fields[k] });
  return (
    <Modal wide title={m ? `Edit ${m.name}` : "Add a payment method"} onClose={onClose}>
      <form method="post" onSubmit={f.onSubmit} noValidate className="space-y-5">
        <div className="grid gap-5 sm:grid-cols-3"><Select label="Type" name="kind" value={kind} onChange={(e) => setKind(e.target.value)}><option value="bank">Bank transfer</option><option value="crypto">Cryptocurrency</option><option value="other">Other provider</option></Select><Input label="Name" {...t("name")} placeholder={kind === "crypto" ? "Bitcoin" : "Bank transfer"} /><Input label="Currency" {...t("currency")} placeholder={kind === "crypto" ? "BTC" : "USD"} /></div>
        {kind === "bank" && <div className="grid gap-5 sm:grid-cols-2"><Input label="Bank name" {...t("bank_name")} /><Input label="Account name" {...t("account_name")} /><Input label="Account number" {...t("account_number")} /><Input label="Routing details (optional)" {...t("routing_info")} /></div>}
        {kind === "crypto" && <>
          <Select label="Network" value={network} onChange={(e) => setNetwork(e.target.value)} error={f.fields.network}>{["bitcoin", "ethereum", "bsc", "tron", "other"].map((n) => <option key={n} value={n}>{label(n)}</option>)}</Select>
          <Input label="Receiving address" {...t("address")} autoComplete="off" spellCheck={false} />
          {(network === "ethereum" || network === "bsc") && <div className="grid gap-5 sm:grid-cols-2"><Input label="Token contract (optional)" {...t("token_contract")} hint="For USDT, USDC and other tokens" /><Input label="Token decimals" type="number" {...t("token_decimals")} hint="Check the token's own documentation" /></div>}
          <Notice tone="warn">Test with a small payment to this address before you enable it.</Notice>
        </>}
        <div className="grid gap-5 sm:grid-cols-2"><Input label="Units per US dollar (optional)" inputMode="decimal" {...t("units_per_usd")} hint="Shows customers the exact amount to send. Keep it current." /><MoneyInput label="Minimum deposit" name="min" defaultValue={fromCents(m?.min_cents)} error={f.fields.min_cents} /></div>
        <Textarea label="Payment instructions" {...t("instructions")} />
        <Checkbox name="verified_only" defaultChecked={m?.verified_only}>Only show to identity-verified customers</Checkbox>
        <Checkbox name="is_active" defaultChecked={m?.is_active}>Enabled</Checkbox>
        <FormError error={f.error} />
        <div className="flex flex-wrap gap-3"><Button type="submit" busy={f.busy}>Save method</Button>{m && <Button variant="dangerOutline" busy={busy} onClick={async () => { if (confirm(`Remove ${m.name}?`) && (await run(() => api(`/admin/payment-methods/${m.id}`, "DELETE"), "Payment method removed."))) onClose(); }}>Remove</Button>}</div>
      </form>
    </Modal>
  );
}
