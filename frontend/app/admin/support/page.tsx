"use client";
import { Suspense, useState } from "react";
import { TicketModal } from "@/components/ticket";
import { useList } from "@/components/use-list";
import { Badge, Button, Card, DataTable, Empty, Load, PageHeader, Pager, Tabs, Two } from "@/components/ui";
import { api, useAction } from "@/lib/api";
import { dateTime } from "@/lib/format";
type Row = { id: string; reference: string; name: string; email: string; subject: string; status: string; user_id: string | null; updated_at: string };
function Support() {
  const l = useList<Row>("/admin/tickets", "open");
  const [open, setOpen] = useState<string | null>(null);
  const { busy, run } = useAction();
  return (
    <>
      <PageHeader title="Support" intro="Requests from customers and the contact page." />
      <Load q={l.query}>{(d) => <Card flush action={<Tabs label="Filter requests" value={l.status} onChange={l.setStatus} options={[["open", "Open"], ["answered", "Answered"], ["closed", "Closed"], ["", "All"]]} />}><DataTable rows={d.items} onRow={(r) => setOpen(r.id)} empty={<Empty title="No requests here" />} columns={[
        { label: "Subject", cell: (r) => <Two top={r.subject} bottom={r.reference} /> }, { label: "From", cell: (r) => <Two top={r.name} bottom={r.user_id ? "Customer" : "Contact page"} /> }, { label: "Last update", cell: (r) => dateTime(r.updated_at) }, { label: "Status", cell: (r) => <Badge status={r.status} /> },
      ]} /><Pager data={d} onPage={l.setPage} /></Card>}</Load>
      {open && <TicketModal id={open} base="/admin" onClose={() => setOpen(null)}>{(t) => t.status !== "closed" && <Button variant="secondary" busy={busy} onClick={async () => { if (await run(() => api(`/admin/tickets/${t.id}/close`, "POST"), "Request closed.")) setOpen(null); }}>Close request</Button>}</TicketModal>}
    </>
  );
}
export default function Page() { return <Suspense><Support /></Suspense>; }
