"use client";
import { useState } from "react";
import { useToast } from "@/components/toast";
import { Badge, Button, Card, Checkbox, DataTable, Details, FormError, Input, Load, Modal, MoneyInput, PageHeader, Select, Two, Notice } from "@/components/ui";
import { api, reload, useAction, useApi, useForm, useMe } from "@/lib/api";
import { dateTime, fromCents, label, toCents } from "@/lib/format";
type Settings = { accepting_funds: boolean; kyc_for_investment: boolean; kyc_for_withdrawal: boolean; min_withdrawal_cents: number; aml_large_cents: number; aml_daily_count: number; legal_entity: string; registration_number: string; support_email: string; support_phone: string; office_address: string; integrations: Record<"email" | "storage" | "bitcoin" | "ethereum" | "bsc", boolean> & { email_problem?: string | null } };
type Member = { id: string; full_name: string; email: string; role: string; status: string; last_login_at: string | null };
type Team = { members: Member[]; roles: { value: string; label: string; can: string[] }[] };
export default function SettingsPage() {
  const q = useApi<Settings>("/admin/settings");
  return <><PageHeader title="Settings" /><div className="space-y-5"><Load q={q}>{(s) => <Platform s={s} />}</Load><TeamCard /></div></>;
}
function Platform({ s }: { s: Settings }) {
  const toast = useToast();
  const f = useForm(async (v) => {
    if (v.accepting_funds === "on" && !s.accepting_funds && !confirm("Customers will be able to send you money. Only continue if the business is licensed or cleared to accept it.")) return;
    await api("/admin/settings", "PUT", { accepting_funds: v.accepting_funds === "on", kyc_for_investment: v.kyc_for_investment === "on", kyc_for_withdrawal: v.kyc_for_withdrawal === "on", min_withdrawal_cents: toCents(v.min_withdrawal), aml_large_cents: toCents(v.aml_large), aml_daily_count: Number(v.aml_daily_count), legal_entity: v.legal_entity, registration_number: v.registration_number, support_email: v.support_email, support_phone: v.support_phone, office_address: v.office_address });
    toast("Settings saved."); await reload();
  });
  const on = (b: boolean, off = "Not set up") => <Badge status={b ? "active" : "pending"}>{b ? "Ready" : off}</Badge>;
  return (
    <form method="post" onSubmit={f.onSubmit} noValidate className="space-y-5">
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Card title="Money in and out"><div className="space-y-5">
          <Checkbox name="accepting_funds" defaultChecked={s.accepting_funds} hint="Turn off to pause new deposits and investments. Withdrawals stay open.">Accept deposits and investments</Checkbox>
          <Checkbox name="kyc_for_investment" defaultChecked={s.kyc_for_investment}>Require identity verification to deposit and invest</Checkbox>
          <Checkbox name="kyc_for_withdrawal" defaultChecked={s.kyc_for_withdrawal}>Require identity verification to withdraw</Checkbox>
          <MoneyInput label="Minimum withdrawal" name="min_withdrawal" defaultValue={fromCents(s.min_withdrawal_cents)} error={f.fields.min_withdrawal_cents} />
          <div className="grid gap-5 sm:grid-cols-2"><MoneyInput label="Flag amounts from" name="aml_large" defaultValue={fromCents(s.aml_large_cents)} hint="Needs compliance review" error={f.fields.aml_large_cents} /><Input label="Flag requests per day from" name="aml_daily_count" type="number" min={1} defaultValue={s.aml_daily_count} error={f.fields.aml_daily_count} /></div>
        </div></Card>
        <div className="space-y-5">
          <Card title="Company details"><div className="space-y-5"><p className="text-sm text-muted">Shown on the website once filled in.</p><div className="grid gap-5 sm:grid-cols-2"><Input label="Legal entity" name="legal_entity" defaultValue={s.legal_entity} /><Input label="Registration number" name="registration_number" defaultValue={s.registration_number} /><Input label="Support email" name="support_email" type="email" defaultValue={s.support_email} error={f.fields.support_email} /><Input label="Support phone" name="support_phone" defaultValue={s.support_phone} /></div><Input label="Office address" name="office_address" defaultValue={s.office_address} /></div></Card>
          <Card title="Connected services"><Details items={[["Email delivery", s.integrations.email && s.integrations.email_problem ? <Badge key="e" status="rejected">Failing</Badge> : on(s.integrations.email)], ["Cloud file storage", on(s.integrations.storage, "Using local disk")], ["Bitcoin checks", on(s.integrations.bitcoin)], ["Ethereum checks", on(s.integrations.ethereum)], ["BNB Smart Chain checks", on(s.integrations.bsc)]]} />{s.integrations.email_problem && <div className="mt-4"><Notice tone="bad"><span className="[overflow-wrap:anywhere]">The latest email was not sent. {s.integrations.email_problem}</span></Notice></div>}</Card>
        </div>
      </div>
      <FormError error={f.error} />
      <Button type="submit" busy={f.busy}>Save settings</Button>
    </form>
  );
}
function TeamCard() {
  const q = useApi<Team>("/admin/team");
  const { data: me } = useMe();
  const { busy, run } = useAction();
  const toast = useToast();
  const [adding, setAdding] = useState(false);
  const f = useForm(async (v) => { await api("/admin/team", "POST", v); toast("Invitation sent."); await reload(); setAdding(false); });
  const update = (m: Member, change: Partial<Member>) => run(() => api(`/admin/team/${m.id}`, "PATCH", { role: m.role, status: m.status, ...change }), "Team member updated.");
  return (
    <Load q={q}>{(t) => (
      <Card flush title="Team" action={<Button small onClick={() => setAdding(true)}>Add team member</Button>}>
        <DataTable rows={t.members} empty="No team members" columns={[
          { label: "Name", cell: (m) => <Two top={m.full_name} bottom={m.email} /> },
          { label: "Role", cell: (m) => m.id === me?.id ? label(m.role) : <select aria-label={`Role for ${m.full_name}`} className="input w-auto! py-2!" value={m.role} disabled={busy} onChange={(e) => update(m, { role: e.target.value })}>{t.roles.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}</select> },
          { label: "Last login", cell: (m) => m.last_login_at ? dateTime(m.last_login_at) : "Never" },
          { label: "Access", cell: (m) => <span className="inline-flex items-center gap-2"><Badge status={m.status} />{m.id !== me?.id && <Button small variant="ghost" busy={busy} onClick={() => update(m, { status: m.status === "active" ? "suspended" : "active" })}>{m.status === "active" ? "Remove access" : "Restore"}</Button>}</span> },
        ]} />
        {adding && <Modal title="Add a team member" onClose={() => setAdding(false)}><form method="post" onSubmit={f.onSubmit} noValidate className="space-y-5"><Input label="Full name" name="full_name" error={f.fields.full_name} /><Input label="Email" name="email" type="email" hint="They will get a link to choose a password" error={f.fields.email} /><Select label="Role" name="role" defaultValue="support">{t.roles.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}</Select><FormError error={f.error} /><Button type="submit" busy={f.busy} className="w-full">Send invitation</Button></form></Modal>}
      </Card>
    )}</Load>
  );
}
