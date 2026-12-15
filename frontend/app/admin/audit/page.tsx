"use client";
import { useState } from "react";
import { Card, DataTable, Empty, Load, PageHeader, Pager, SearchBox, Two } from "@/components/ui";
import { useApi } from "@/lib/api";
import { dateTime, label, type Paged } from "@/lib/format";
type Row = { id: number; actor: string | null; actor_email: string | null; action: string; target_type: string | null; target_id: string | null; details: Record<string, unknown>; ip: string | null; created_at: string };
export default function Audit() {
  const [s, set] = useState({ q: "", page: 1 });
  const q = useApi<Paged<Row>>(`/admin/audit?q=${encodeURIComponent(s.q)}&page=${s.page}`);
  return (
    <>
      <PageHeader title="Activity log" intro="Everything staff do. Entries cannot be edited or deleted."><SearchBox placeholder="Search action, person or reference" onSearch={(v) => set({ q: v, page: 1 })} /></PageHeader>
      <Load q={q}>{(d) => <Card flush title={`${d.total} entries`}><DataTable rows={d.items} empty={<Empty title="Nothing found" />} columns={[
        { label: "Action", cell: (r) => <Two top={label(r.action.replace(".", " "))} bottom={r.target_id} /> },
        { label: "By", cell: (r) => <Two top={r.actor ?? "System"} bottom={r.ip} /> },
        { label: "When", cell: (r) => <span className="whitespace-nowrap">{dateTime(r.created_at)}</span> },
        { label: "Details", cell: (r) => Object.values(r.details).some((v) => v != null) ? <details className="text-left"><summary className="text-brand">View</summary><pre className="mt-2 max-w-72 text-xs whitespace-pre-wrap [overflow-wrap:anywhere]">{JSON.stringify(r.details, null, 2)}</pre></details> : "None" },
      ]} /><Pager data={d} onPage={(page) => set({ ...s, page })} /></Card>}</Load>
    </>
  );
}
