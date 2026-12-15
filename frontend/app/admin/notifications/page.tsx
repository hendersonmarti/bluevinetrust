"use client";
import { useState } from "react";
import { useToast } from "@/components/toast";
import { Button, Card, Checkbox, DataTable, Empty, FormError, Input, Load, PageHeader, Pager, Textarea, Two } from "@/components/ui";
import { api, reload, useApi, useForm } from "@/lib/api";
import { dateTime, type Paged } from "@/lib/format";
type Row = { id: string; title: string; body: string; recipients: number; author: string; created_at: string };
export default function Notifications() {
  const toast = useToast();
  const [page, setPage] = useState(1);
  const q = useApi<Paged<Row>>(`/admin/announcements?page=${page}`);
  const f = useForm(async (v, _d, form) => {
    if (!confirm("Send this to every active customer?")) return;
    const r = await api<{ recipients: number }>("/admin/announcements", "POST", { title: v.title, body: v.body, email: v.email === "on" });
    form.reset(); toast(`Sent to ${r.recipients} customers.`); await reload();
  });
  return (
    <>
      <PageHeader title="Notifications" intro="Send an announcement to every active customer. Account updates are sent automatically." />
      <div className="grid items-start gap-5 lg:grid-cols-[1fr_1.5fr]">
        <Card title="New announcement"><form method="post" onSubmit={f.onSubmit} noValidate className="space-y-5"><Input label="Title" name="title" error={f.fields.title} /><Textarea label="Message" name="body" rows={5} error={f.fields.body} /><Checkbox name="email">Also send by email</Checkbox><FormError error={f.error} /><Button type="submit" busy={f.busy}>Send announcement</Button></form></Card>
        <Load q={q}>{(d) => <Card flush title="Sent"><DataTable rows={d.items} empty={<Empty title="Nothing sent yet" />} columns={[{ label: "Announcement", cell: (r) => <Two top={r.title} bottom={r.body} /> }, { label: "Sent to", cell: (r) => r.recipients }, { label: "Date", cell: (r) => <Two top={dateTime(r.created_at)} bottom={r.author} /> }]} /><Pager data={d} onPage={setPage} /></Card>}</Load>
      </div>
    </>
  );
}
