"use client";
import { useState } from "react";
import { api, can, reload, useForm, useMe } from "@/lib/api";
import { Badge, Button, FormError, Textarea } from "./ui";
export type Flag = { id: string; rule: string; detail: string; status: string; resolution_note?: string | null };
export function FlagItem({ flag }: { flag: Flag }) {
  const { data: me } = useMe();
  const [open, setOpen] = useState(false);
  const f = useForm(async (v) => { await api(`/admin/flags/${flag.id}`, "POST", { reason: v.reason, status: v.status }); setOpen(false); await reload(); });
  return (
    <div className="rounded-md border border-line p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2"><span className="font-medium">{flag.rule}</span><Badge status={flag.status} /></div>
      <p className="mt-1 text-muted">{flag.detail}</p>
      {flag.resolution_note && <p className="mt-1">Note: {flag.resolution_note}</p>}
      {flag.status !== "cleared" && can(me, "compliance") && (open ? (
        <form method="post" onSubmit={f.onSubmit} noValidate className="mt-4 space-y-4">
          <Textarea label="What did you check?" name="reason" rows={2} error={f.fields.reason} />
          <FormError error={f.error} />
          <div className="flex flex-wrap gap-2"><Button small type="submit" busy={f.busy} name="status" value="cleared">Clear flag</Button><Button small type="submit" variant="dangerOutline" busy={f.busy} name="status" value="escalated">Escalate</Button><Button small variant="ghost" onClick={() => setOpen(false)}>Back</Button></div>
        </form>
      ) : <Button small variant="secondary" className="mt-3" onClick={() => setOpen(true)}>Review</Button>)}
    </div>
  );
}
