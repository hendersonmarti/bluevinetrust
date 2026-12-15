"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Badge, Button, Card, CopyValue, Details, FileInput, FormError, Input, Load, Notice, PageHeader, Textarea } from "@/components/ui";
import { api, reload, useAction, useApi, useForm } from "@/lib/api";
import { dateTime, label, money } from "@/lib/format";
import { useToast } from "@/components/toast";

type Deposit = {
  id: string; reference: string; amount_cents: number; pay_amount: string | null; credited_cents: number | null; status: string; tx_hash: string | null; receipt_file_id: string | null; payment_reference: string | null; review_note: string | null; submitted_at: string | null; reviewed_at: string | null; created_at: string; investment_id: string | null; investment_reference: string | null;
  method: { kind: string; name: string; currency: string; bank_name: string | null; account_name: string | null; account_number: string | null; routing_info: string | null; network: string | null; address: string | null; token_contract: string | null; instructions: string };
};
export default function DepositPage() {
  const { id } = useParams<{ id: string }>();
  const toast = useToast();
  const q = useApi<Deposit>(`/account/deposits/${id}`);
  const cancel = useAction();
  const f = useForm(async (_v, data) => {
    const file = data.get("receipt");
    if (file instanceof File && !file.size) data.delete("receipt");
    await api(`/account/deposits/${id}/submit`, "POST", data);
    toast("Payment details submitted.");
    await reload();
  });
  return (
    <Load q={q}>
      {(d) => {
        const m = d.method;
        const crypto = m.kind === "crypto";
        const pay: [string, React.ReactNode][] = [["Send", <CopyValue key="a" value={d.pay_amount && m.currency !== "USD" ? `${d.pay_amount} ${m.currency}` : crypto ? `${money(d.amount_cents)} worth of ${m.currency}` : money(d.amount_cents)} />]];
        if (crypto) pay.push(["Network", label(m.network!)], ["Address", <CopyValue key="b" value={m.address!} />]);
        else if (m.kind === "bank") pay.push(["Bank", m.bank_name], ["Account name", m.account_name], ["Account number", <CopyValue key="c" value={m.account_number!} />]);
        if (m.routing_info) pay.push(["Routing details", m.routing_info]);
        if (m.token_contract) pay.push(["Token contract", <CopyValue key="t" value={m.token_contract} />]);
        pay.push(["Your reference", <CopyValue key="d" value={d.reference} />]);
        return (
          <>
            <Link href="/dashboard/deposit" className="text-sm font-medium text-brand hover:underline">Deposits</Link>
            <div className="mt-2"><PageHeader title={`Deposit of ${money(d.amount_cents)}`} intro={d.reference}><Badge status={d.status} /></PageHeader></div>
            {d.investment_id && <div className="mb-5"><Notice>This payment is for investment <Link href={`/dashboard/investments/${d.investment_id}`} className="font-medium underline">{d.investment_reference}</Link>.</Notice></div>}
            {d.review_note && <div className="mb-5"><Notice tone="bad">{d.review_note}</Notice></div>}
            {d.status === "awaiting_payment" ? (
              <div className="grid items-start gap-5 lg:grid-cols-2">
                <Card title={`1. Pay by ${m.name}`}>
                  <Details items={pay} />
                  <p className="mt-4 text-sm leading-relaxed whitespace-pre-line text-muted">{m.instructions}</p>
                  {crypto && <div className="mt-4"><Notice tone="warn">Check the network and address before you send. Crypto payments cannot be reversed.</Notice></div>}
                </Card>
                <Card title="2. Tell us you have paid">
                  <form method="post" onSubmit={f.onSubmit} noValidate className="space-y-5">
                    {crypto && <Input label="Transaction hash" name="tx_hash" autoComplete="off" spellCheck={false} hint="Copy it from your wallet or exchange after sending" error={f.fields.tx_hash} />}
                    <FileInput label={crypto ? "Receipt or screenshot (optional)" : "Payment receipt"} name="receipt" error={f.fields.receipt} />
                    <Textarea label="Note (optional)" name="note" rows={2} error={f.fields.note} />
                    <FormError error={f.error} />
                    <div className="flex flex-wrap gap-3"><Button type="submit" busy={f.busy}>Submit payment</Button><Button variant="dangerOutline" busy={cancel.busy} onClick={() => confirm("Cancel this deposit? Only do this if you have not sent any money.") && cancel.run(() => api(`/account/deposits/${id}/cancel`, "POST"), "Deposit cancelled.")}>Cancel deposit</Button></div>
                  </form>
                </Card>
              </div>
            ) : (
              <Card title="Details">
                <Details items={[["Payment method", m.name], ["Amount requested", money(d.amount_cents)], ...(d.credited_cents != null ? [["Amount credited", money(d.credited_cents)] as [string, string]] : []), ["Created", dateTime(d.created_at)], ...(d.submitted_at ? [["Payment submitted", dateTime(d.submitted_at)] as [string, string]] : []), ...(d.reviewed_at ? [["Reviewed", dateTime(d.reviewed_at)] as [string, string]] : []), ...(d.tx_hash ? [["Transaction hash", <CopyValue key="h" value={d.tx_hash} />] as [string, React.ReactNode]] : []), ...(d.receipt_file_id ? [["Receipt", <a key="r" className="text-brand underline" target="_blank" rel="noreferrer" href={`/api/account/files/${d.receipt_file_id}`}>View file</a>] as [string, React.ReactNode]] : [])]} />
                {d.status === "submitted" && <div className="mt-4"><Notice>We are checking this payment. You will get a notification when it is credited.</Notice></div>}
              </Card>
            )}
          </>
        );
      }}
    </Load>
  );
}
