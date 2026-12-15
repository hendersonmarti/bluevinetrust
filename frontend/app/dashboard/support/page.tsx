"use client";
import { useState } from "react";
import { TicketModal } from "@/components/ticket";
import { Badge, Button, Card, DataTable, Empty, FormError, Input, Load, Modal, PageHeader, Pager, Textarea, Two } from "@/components/ui";
import { api, reload, useApi, useForm } from "@/lib/api";
import { dateTime, type Paged } from "@/lib/format";
type Row = { id: string; reference: string; subject: string; status: string; updated_at: string };
export default function Support() {
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const q = useApi<Paged<Row>>(`/account/tickets?page=${page}`);
  const f = useForm(async (v) => { const t = await api<{ id: string }>("/account/tickets", "POST", v); await reload(); setCreating(false); setOpen(t.id); });
  return (
    <>
      <PageHeader title="Support" intro="Ask us anything about your account."><Button small onClick={() => setCreating(true)}>New request</Button></PageHeader>
      <Load q={q}>
        {(d) => (
          <Card flush>
            <DataTable rows={d.items} onRow={(r) => setOpen(r.id)} empty={<Empty title="No requests yet">Start one and we will reply here.</Empty>} columns={[
              { label: "Subject", cell: (r) => <Two top={r.subject} bottom={r.reference} /> },
              { label: "Last update", cell: (r) => dateTime(r.updated_at) },
              { label: "Status", cell: (r) => <Badge status={r.status} /> },
            ]} />
            <Pager data={d} onPage={setPage} />
          </Card>
        )}
      </Load>
      {creating && <Modal title="New support request" onClose={() => setCreating(false)}><form method="post" onSubmit={f.onSubmit} noValidate className="space-y-5"><Input label="Subject" name="subject" error={f.fields.subject} /><Textarea label="How can we help?" name="message" rows={5} hint="Include the reference if it is about a transaction" error={f.fields.message} /><FormError error={f.error} /><Button type="submit" busy={f.busy} className="w-full">Send</Button></form></Modal>}
      {open && <TicketModal id={open} base="/account" onClose={() => setOpen(null)} />}
    </>
  );
}
