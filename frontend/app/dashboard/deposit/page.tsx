"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { SetupSteps } from "@/components/setup-steps";
import { Badge, Button, Card, DataTable, Empty, FormError, Load, MoneyInput, PageHeader, Pager, Select, Two } from "@/components/ui";
import { api, reload, useApi, useForm } from "@/lib/api";
import { date, money, toCents, type Paged } from "@/lib/format";

type Method = { id: string; name: string; currency: string; min_cents: number };
type Row = { id: string; reference: string; method_name: string; amount_cents: number; credited_cents: number | null; status: string; created_at: string };
export default function Deposit() {
  const router = useRouter();
  const [page, setPage] = useState(1);
  const methods = useApi<Method[]>("/account/payment-methods");
  const q = useApi<Paged<Row>>(`/account/deposits?page=${page}`);
  const f = useForm(async (v) => {
    const { id } = await api<{ id: string }>("/account/deposits", "POST", { method_id: v.method_id, amount_cents: toCents(v.amount_cents) });
    router.push(`/dashboard/deposits/${id}`);
    reload();
  });
  return (
    <>
      <PageHeader title="Deposit" intro="Add money to your available balance. Each deposit is credited after we verify the payment." />
      <SetupSteps />
      <div className="grid items-start gap-5 lg:grid-cols-[1fr_1.7fr]">
        <Card title="New deposit">
          <form method="post" onSubmit={f.onSubmit} noValidate className="space-y-5">
            <MoneyInput label="Amount in US dollars" name="amount_cents" error={f.fields.amount_cents} />
            <Select label="Payment method" name="method_id" defaultValue="" error={f.fields.method_id}>
              <option value="" disabled>{methods.data?.length === 0 ? "No methods available yet" : "Choose one"}</option>
              {methods.data?.map((m) => <option key={m.id} value={m.id}>{m.name} ({m.currency}), from {money(m.min_cents)}</option>)}
            </Select>
            <FormError error={f.error} />
            <Button type="submit" busy={f.busy} className="w-full">Get payment details</Button>
          </form>
        </Card>
        <Load q={q}>
          {(d) => (
            <Card flush title="Deposit history">
              <DataTable rows={d.items} onRow={(r) => router.push(`/dashboard/deposits/${r.id}`)} empty={<Empty title="No deposits yet" />} columns={[
                { label: "Deposit", cell: (r) => <Two top={r.method_name} bottom={r.reference} /> },
                { label: "Date", cell: (r) => date(r.created_at) },
                { label: "Amount", cell: (r) => <span className="font-medium">{money(r.credited_cents ?? r.amount_cents)}</span> },
                { label: "Status", cell: (r) => <Badge status={r.status} /> },
              ]} />
              <Pager data={d} onPage={setPage} />
            </Card>
          )}
        </Load>
      </div>
    </>
  );
}
