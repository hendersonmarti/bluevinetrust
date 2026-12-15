"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { api, reload, useAction, useApi, useForm } from "@/lib/api";
import { days, fromCents, money, toCents, type Plan } from "@/lib/format";
import { planFacts } from "./plan";
import { Prose } from "./prose";
import { Button, Card, Checkbox, Details, FormError, Load, Modal, MoneyInput } from "./ui";

/** Shown once an investment's result is final. */
export function EndChoices({ id, planId, payout, principal }: { id: string; planId: string; payout: number; principal: number }) {
  const router = useRouter();
  const { busy, run } = useAction();
  const [renewing, setRenewing] = useState(false);
  const end = () => run(() => api(`/account/investments/${id}/end`, "POST"), `${money(payout)} is now in your available balance.`);
  return (
    <Card title="Your plan has ended. What would you like to do?">
      <p className="text-sm text-muted">{payout > 0 ? <><span className="font-semibold text-ink">{money(payout)}</span> is ready: your remaining principal and the returns kept in the plan. It earns nothing more until you choose.</> : "Nothing is left to pay out after the losses recorded on this plan."}</p>
      <div className="mt-5 flex flex-wrap gap-3">
        {payout > 0 && <Button busy={busy} onClick={async () => { if (confirm(`End this investment and withdraw? ${money(payout)} moves to your available balance, then you choose where to send it.`) && (await end())) router.push("/dashboard/withdraw"); }}>Withdraw</Button>}
        {payout > 0 && <Button variant="secondary" onClick={() => setRenewing(true)}>Renew</Button>}
        <Button variant="secondary" busy={busy} onClick={() => confirm(payout > 0 ? `End this investment and keep ${money(payout)} in your available balance?` : "Close this investment?") && end()}>End investment</Button>
      </div>
      {renewing && <Renew id={id} planId={planId} payout={payout} principal={principal} onClose={() => setRenewing(false)} />}
    </Card>
  );
}

function Renew({ id, planId, payout, principal, onClose }: { id: string; planId: string; payout: number; principal: number; onClose: () => void }) {
  const router = useRouter();
  const plan = useApi<Plan>(`/public/plans/${planId}`);
  const f = useForm(async (v) => {
    const r = await api<{ investment_id: string }>(`/account/investments/${id}/renew`, "POST", { amount_cents: toCents(v.amount), accept_risk: v.accept === "on" });
    router.push(`/dashboard/investments/${r.investment_id}`);
    await reload();
  });
  return (
    <Modal title="Renew your investment" onClose={onClose}>
      <Load q={plan}>
        {(p) => p.is_active ? (
          <form method="post" onSubmit={f.onSubmit} noValidate className="space-y-5">
            <p className="text-sm text-muted">This starts a new investment in {p.name} for {days(p.duration_days)}, on the plan&apos;s current terms, once it is approved.</p>
            <MoneyInput label="Amount to renew" name="amount" defaultValue={fromCents(principal)} hint={`Up to ${money(payout)}. The rest goes to your available balance. This plan accepts ${money(p.min_cents)} to ${money(p.max_cents)}.`} error={f.fields.amount_cents} />
            <Details items={planFacts(p)} />
            <details className="text-sm"><summary className="font-medium text-brand">Read the full terms</summary><div className="mt-3"><Prose text={p.terms} /></div></details>
            <Checkbox name="accept">I have read the plan terms and understand that I may lose some or all of this money.</Checkbox>
            <FormError error={f.error} />
            <Button type="submit" busy={f.busy} className="w-full">Renew investment</Button>
          </form>
        ) : <p className="text-sm text-muted">This plan is closed to new investments. You can withdraw or end this one, then choose another plan.</p>}
      </Load>
    </Modal>
  );
}
