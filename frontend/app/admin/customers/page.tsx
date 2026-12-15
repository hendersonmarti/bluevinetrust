"use client";
import { Suspense, useState } from "react";
import { useRouter } from "next/navigation";
import { Badge, Card, DataTable, Empty, Load, PageHeader, Pager, SearchBox, Tabs, Two } from "@/components/ui";
import { useApi } from "@/lib/api";
import { date, money, type Paged } from "@/lib/format";
type Row = { id: string; full_name: string; email: string; country: string; status: string; kyc_status: string; balance_cents: number; created_at: string };
function Customers() {
  const router = useRouter();
  const [f, setF] = useState({ filter: "", q: "", page: 1 });
  const param = f.filter === "unverified" ? "kyc=none" : f.filter === "verified" ? "kyc=approved" : `status=${f.filter}`;
  const q = useApi<Paged<Row>>(`/admin/customers?${param}&q=${encodeURIComponent(f.q)}&page=${f.page}`);
  return (
    <>
      <PageHeader title="Customers"><SearchBox placeholder="Search name, email or phone" onSearch={(s) => setF({ ...f, q: s, page: 1 })} /></PageHeader>
      <Load q={q}>{(d) => (
        <Card flush title={`${d.total} ${d.total === 1 ? "customer" : "customers"}`} action={<Tabs label="Filter customers" value={f.filter} onChange={(filter) => setF({ ...f, filter, page: 1 })} options={[["", "All"], ["verified", "Verified"], ["unverified", "Not verified"], ["suspended", "Suspended"]]} />}>
          <DataTable rows={d.items} onRow={(r) => router.push(`/admin/customers/${r.id}`)} empty={<Empty title="No customers found" />} columns={[
            { label: "Customer", cell: (r) => <Two top={r.full_name} bottom={r.email} /> },
            { label: "Country", cell: (r) => r.country },
            { label: "Balance", cell: (r) => <span className="font-medium">{money(r.balance_cents)}</span> },
            { label: "Joined", cell: (r) => date(r.created_at) },
            { label: "Identity", cell: (r) => <Badge status={r.kyc_status}>{r.kyc_status === "approved" ? "Verified" : undefined}</Badge> },
            { label: "Account", cell: (r) => <Badge status={r.status} /> },
          ]} />
          <Pager data={d} onPage={(page) => setF({ ...f, page })} />
        </Card>
      )}</Load>
    </>
  );
}
export default function Page() { return <Suspense><Customers /></Suspense>; }
