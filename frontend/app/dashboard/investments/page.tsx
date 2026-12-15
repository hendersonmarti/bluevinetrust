"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Progress } from "@/components/progress";
import { Badge, ButtonLink, Card, DataTable, Empty, Load, PageHeader, Pager, Tabs, Two } from "@/components/ui";
import { useApi } from "@/lib/api";
import { date, money, type Paged, type PlanTerms } from "@/lib/format";

type Row = { id: string; reference: string; plan_snapshot: PlanTerms; amount_cents: number; status: string; earnings_cents: number; loss_cents: number; final_at: string | null; starts_at: string | null; matures_at: string | null };
type Group = "all" | "open" | "pending" | "closed";
export default function Investments() {
  const router = useRouter();
  const [group, setGroup] = useState<Group>("all");
  const [page, setPage] = useState(1);
  const q = useApi<Paged<Row>>(`/account/investments?group=${group}&page=${page}`);
  return (
    <>
      <PageHeader title="My investments"><ButtonLink small href="/dashboard/plans">New investment</ButtonLink></PageHeader>
      <Load q={q}>
        {(d) => (
          <Card flush action={<Tabs label="Filter investments" value={group} onChange={(g) => { setGroup(g); setPage(1); }} options={[["all", "All"], ["open", "Active"], ["pending", "Pending"], ["closed", "Closed"]]} />}>
            <DataTable rows={d.items} onRow={(r) => router.push(`/dashboard/investments/${r.id}`)} empty={<Empty title="No investments here">Choose a plan to get started.</Empty>} columns={[
              { label: "Plan", cell: (r) => <Two top={r.plan_snapshot.name} bottom={r.reference} /> },
              { label: "Amount", cell: (r) => money(r.amount_cents) },
              { label: "Net result", cell: (r) => money(r.earnings_cents - r.loss_cents) },
              { label: "Ends", cell: (r) => r.matures_at ? <span className="block min-w-28 space-y-1.5"><span>{date(r.matures_at)}</span>{r.status === "active" && <Progress from={r.starts_at} to={r.matures_at} />}</span> : "Not started" },
              { label: "Status", cell: (r) => <Badge status={r.status}>{r.status === "matured" ? (r.final_at ? "Choose next step" : "Confirming result") : undefined}</Badge> },
            ]} />
            <Pager data={d} onPage={setPage} />
          </Card>
        )}
      </Load>
    </>
  );
}
