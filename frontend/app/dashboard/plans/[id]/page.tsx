"use client";
import { useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { planFacts } from "@/components/plan";
import { Prose } from "@/components/prose";
import { SetupSteps } from "@/components/setup-steps";
import { Button, Card, Checkbox, Details, FormError, Load, MoneyInput, PageHeader, Select } from "@/components/ui";
import { api, ApiFail, reload, useApi, useForm } from "@/lib/api";
import { date, money, toCents, type Plan } from "@/lib/format";

type Method = { id: string; name: string; currency: string; min_cents: number };
type Draft = { amount: number; funding: string; method?: Method };
export default function Invest() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const plan = useApi<Plan>(`/public/plans/${id}`);
  const methods = useApi<Method[]>("/account/payment-methods");
  const overview = useApi<{ balances: { available: number } }>("/account/overview");
  const [draft, setDraft] = useState<Draft | null>(null);
  const available = overview.data?.balances.available ?? 0;

  const details = useForm(async (v) => {
    const p = plan.data!;
    const amount = toCents(v.amount);
    if (!amount || amount < p.min_cents || amount > p.max_cents) throw new ApiFail(`Enter an amount between ${money(p.min_cents)} and ${money(p.max_cents)}.`, 400, { amount: "Outside the plan limits" });
    if (v.source === "balance" && amount > available) throw new ApiFail(`You have ${money(available)} available. Enter a lower amount or pay with a new deposit.`, 400);
    if (!v.source) throw new ApiFail("Choose how you want to pay.", 400);
    setDraft({ amount, funding: v.source === "balance" ? "balance" : "deposit", method: methods.data?.find((m) => m.id === v.source) });
  });
  const confirm = useForm(async (v) => {
    const r = await api<{ investment_id: string; deposit_id: string | null }>("/account/investments", "POST", { plan_id: id, amount_cents: draft!.amount, funding: draft!.funding, method_id: draft!.method?.id ?? null, accept_risk: v.accept === "on" });
    router.replace(r.deposit_id ? `/dashboard/deposits/${r.deposit_id}` : `/dashboard/investments/${r.investment_id}`);
    reload();
  });

  return (
    <Load q={plan}>
      {(p) => (
        <>
          <Link href="/dashboard/plans" className="text-sm font-medium text-brand hover:underline">Investment plans</Link>
          <div className="mt-2"><PageHeader title={p.name} intro={p.summary} /></div>
          <SetupSteps />
          <div className="grid items-start gap-5 lg:grid-cols-[1.3fr_1fr]">
            {draft ? (
              <Card title="Review your investment">
                <form method="post" onSubmit={confirm.onSubmit} className="space-y-5">
                  <Details items={[["Amount", money(draft.amount)], ["Paid from", draft.method ? draft.method.name : "Available balance"], ...planFacts(p), ["Earliest end date", date(new Date(Date.now() + p.duration_days * 864e5).toISOString())]]} />
                  <p className="text-sm text-muted">{draft.method ? "Next, you will get payment details. The investment starts once your payment is verified." : "The amount is set aside now, and the investment starts when it is approved."} Your money and any returns stay in the plan until it ends. You can then withdraw, end or renew.</p>
                  <Checkbox name="accept">I have read the plan terms and understand that I may lose some or all of this money.</Checkbox>
                  <FormError error={confirm.error} />
                  <div className="flex flex-wrap gap-3"><Button type="submit" busy={confirm.busy}>Confirm investment</Button><Button variant="secondary" onClick={() => setDraft(null)}>Change details</Button></div>
                </form>
              </Card>
            ) : (
              <Card title="Amount and payment">
                <form method="post" onSubmit={details.onSubmit} noValidate className="space-y-5">
                  <MoneyInput label="Amount in US dollars" name="amount" hint={`Between ${money(p.min_cents)} and ${money(p.max_cents)}`} error={details.fields.amount} />
                  <Select label="Pay with" name="source" defaultValue="">
                    <option value="" disabled>Choose one</option>
                    <option value="balance">Available balance ({money(available)})</option>
                    {methods.data?.map((m) => <option key={m.id} value={m.id}>{m.name} ({m.currency})</option>)}
                  </Select>
                  <FormError error={details.error} />
                  <Button type="submit" disabled={!p.is_active}>{p.is_active ? "Review investment" : "Closed to new investments"}</Button>
                </form>
              </Card>
            )}
            <Card title="Plan details">
              <Details items={planFacts(p)} />
              <div className="mt-5 space-y-5 text-sm"><Prose text={p.description} /><div><h3 className="mb-2 font-semibold">Investment Plan – Terms and Conditions</h3><Prose text={p.terms} /></div></div>
            </Card>
          </div>
        </>
      )}
    </Load>
  );
}
