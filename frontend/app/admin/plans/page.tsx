"use client";
import { useState } from "react";
import { useToast } from "@/components/toast";
import { Badge, Button, Card, Checkbox, DataTable, Empty, FileInput, FormError, Input, Load, Modal, MoneyInput, PageHeader, Select, Textarea, Two } from "@/components/ui";
import { api, can, reload, useAction, useApi, useForm, useMe } from "@/lib/api";
import { DEFAULT_PLAN_TERMS } from "@/lib/plan-terms";
import { days, fromCents, label, money, percent, rate, toCents, totalPercent, type Period, type Plan } from "@/lib/format";
// An unfinished plan can be missing any of its numbers.
type Row = Omit<Plan, "min_cents" | "max_cents" | "duration_days" | "return_bps"> & Record<"min_cents" | "max_cents" | "duration_days" | "return_bps", number | null> & { is_visible: boolean; open_investments: number };
export default function Plans() {
  const { data: me } = useMe();
  const edit = can(me, "plans");
  const q = useApi<Row[]>("/admin/plans");
  const [open, setOpen] = useState<Row | "new" | null>(null);
  return (
    <>
      <PageHeader title="Investment plans" intro="Changes apply to new investments only. Running investments keep the terms the customer accepted.">{edit && <Button small onClick={() => setOpen("new")}>New plan</Button>}</PageHeader>
      <Load q={q}>{(d) => <Card flush><DataTable rows={d} onRow={edit ? setOpen : undefined} empty={<Empty title="No plans yet">Create your first plan to show it to customers.</Empty>} columns={[
        { label: "Plan", cell: (r) => <Two top={r.name || "Untitled plan"} bottom={r.summary} /> },
        { label: "Return", cell: (r) => r.return_bps === null ? "Not set" : `${rate({ ...r, return_bps: r.return_bps })} ${r.return_model === "fixed" ? "contract" : "target"}` },
        { label: "Duration", cell: (r) => r.duration_days ? days(r.duration_days) : "Not set" },
        { label: "Limits", cell: (r) => `${r.min_cents ? money(r.min_cents) : "Not set"} to ${r.max_cents ? money(r.max_cents) : "not set"}` },
        { label: "Open investments", cell: (r) => r.open_investments },
        { label: "Status", cell: (r) => <Badge status={!r.is_visible ? "hidden" : r.is_active ? "active" : "closed"} /> },
      ]} /></Card>}</Load>
      {open && <PlanModal plan={open === "new" ? null : open} onClose={() => setOpen(null)} />}
    </>
  );
}
function PlanModal({ plan: p, onClose }: { plan: Row | null; onClose: () => void }) {
  const toast = useToast();
  const { busy, run } = useAction();
  const [model, setModel] = useState<Plan["return_model"]>(p?.return_model ?? "variable");
  const [period, setPeriod] = useState<Period>(p?.return_period ?? "end");
  const [pct, setPct] = useState(p?.return_bps == null ? "" : String(Number((p.return_bps / 100).toFixed(4))));
  const [term, setTerm] = useState(String(p?.duration_days ?? ""));
  const total = Number(pct) > 0 && Number(term) > 0 ? totalPercent({ return_bps: Number(pct) * 100, return_period: period, duration_days: Number(term) }) : 0;
  const f = useForm(async (v, data) => {
    const body = { name: v.name, summary: v.summary, description: v.description, min_cents: toCents(v.min), max_cents: toCents(v.max), duration_days: v.duration ? Number(v.duration) : undefined, return_model: v.return_model, return_period: v.return_period, return_bps: v.rate ? Math.round(Number(v.rate) * 10000) / 100 : undefined, risk_level: v.risk_level, terms: v.terms, is_active: v.is_active === "on", is_visible: v.is_visible === "on" };
    const saved = await api<{ id?: string; needs?: string[]; hidden?: boolean }>(p ? `/admin/plans/${p.id}` : "/admin/plans", p ? "PUT" : "POST", body);
    const id = p?.id ?? saved.id;
    const image = data.get("image");
    if (image instanceof File && image.size) { const fd = new FormData(); fd.set("image", image); await api(`/admin/plans/${id}/image`, "POST", fd).catch((e: Error) => toast(`The plan was saved, but not its image: ${e.message}`, "bad")); }
    if (saved.hidden) toast(`Plan saved, but hidden from customers until you add ${saved.needs?.join(", ")}.`, "bad");
    else toast(saved.needs?.length ? "Plan saved as a draft." : "Plan saved.");
    await reload();
    onClose();
  });
  return (
    <Modal wide title={p ? `Edit ${p.name || "untitled plan"}` : "New plan"} onClose={onClose}>
      <form method="post" onSubmit={f.onSubmit} noValidate className="space-y-5">
        <Input label="Name" name="name" defaultValue={p?.name} error={f.fields.name} />
        <Input label="Summary" name="summary" defaultValue={p?.summary} hint="One line, shown on the plan card" error={f.fields.summary} />
        <Textarea label="Description" name="description" defaultValue={p?.description} hint="What the money is invested in and how" error={f.fields.description} />
        <div className="grid gap-5 sm:grid-cols-3"><MoneyInput label="Minimum" name="min" defaultValue={fromCents(p?.min_cents)} error={f.fields.min_cents} /><MoneyInput label="Maximum" name="max" defaultValue={fromCents(p?.max_cents)} error={f.fields.max_cents} /><Input label="Duration in days" name="duration" type="number" min={1} value={term} onChange={(e) => setTerm(e.target.value)} error={f.fields.duration_days} /></div>
        <fieldset className="space-y-5 rounded-lg border border-line px-4 pb-4 sm:px-5 sm:pb-5">
          <legend className="px-1.5 text-sm font-semibold">Returns</legend>
          <div className="grid gap-5 sm:grid-cols-3">
            <Select label="Return type" name="return_model" value={model} onChange={(e) => setModel(e.target.value as Plan["return_model"])}><option value="variable">Variable: real results</option><option value="fixed">Fixed: set rate</option></Select>
            <Select label="Returns are added" name="return_period" value={period} onChange={(e) => setPeriod(e.target.value as Period)}><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly (every 30 days)</option><option value="end">Once, when the plan ends</option></Select>
            <Input label={`${model === "fixed" ? "Rate" : "Target"} ${({ daily: "per day", weekly: "per week", monthly: "per month", end: "for the whole plan" })[period]} (%)`} name="rate" type="number" step="any" min={0} value={pct} onChange={(e) => setPct(e.target.value)} error={f.fields.return_bps} />
          </div>
          <p className="text-sm text-muted">{model === "fixed" ? "The system adds this return to the customer's investment automatically. It is a contractual promise you must have the money to pay, so take legal advice before offering it." : `You record the real gain or loss ${({ daily: "each day", weekly: "each week", monthly: "each month", end: "by the end of the plan" })[period]} under Investments. The target is shown to customers but is never paid by itself.`}</p>
          {total > 0 && <p className="rounded-md bg-page px-4 py-3 text-sm">{model === "fixed" ? "Total" : "Target"} over {days(Number(term))}: <strong>{percent(total)}</strong>. A $1,000 investment {model === "fixed" ? "earns" : "would earn"} <strong>{money(Math.floor(total * 1000))}</strong>.</p>}
        </fieldset>
        <Select label="Risk level" name="risk_level" defaultValue={p?.risk_level ?? "high"}>{["low", "medium", "high"].map((r) => <option key={r} value={r}>{label(r)}</option>)}</Select>
        <Textarea label="Terms and conditions" name="terms" rows={12} defaultValue={p?.terms ?? DEFAULT_PLAN_TERMS} hint="Filled in for you. Change it only if this plan needs different terms." error={f.fields.terms} />
        <FileInput label="Image (optional)" name="image" accept="image/jpeg,image/png,image/webp" hint="JPG, PNG or WebP, up to 4 MB" />
        <Checkbox name="is_visible" defaultChecked={p?.is_visible} hint="Customers can see this plan">Show on the website</Checkbox>
        <Checkbox name="is_active" defaultChecked={p?.is_active} hint="Customers can invest in it">Open for new investments</Checkbox>
        <FormError error={f.error} />
        <div className="flex flex-wrap gap-3"><Button type="submit" busy={f.busy}>Save plan</Button>{p && <Button variant="dangerOutline" busy={busy} onClick={async () => { if (confirm(`Delete ${p.name || "this plan"}? Running investments are not affected.`) && (await run(() => api(`/admin/plans/${p.id}`, "DELETE"), "Plan deleted."))) onClose(); }}>Delete plan</Button>}</div>
      </form>
    </Modal>
  );
}
