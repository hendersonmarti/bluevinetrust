"use client";
import { useState } from "react";
import { ledgerKinds, Signed } from "@/components/money-rows";
import { buttonClass, Card, DataTable, Empty, Load, PageHeader, Pager, Two } from "@/components/ui";
import { useApi } from "@/lib/api";
import { dateTime, label, type LedgerRow, type Paged } from "@/lib/format";
export default function Transactions() {
  const [kind, setKind] = useState("");
  const [page, setPage] = useState(1);
  const q = useApi<Paged<LedgerRow>>(`/account/transactions?kind=${kind}&page=${page}`);
  return (
    <>
      <PageHeader title="Transactions" intro="Your permanent account record. Entries are never edited or removed."><a href={`/api/account/transactions?format=csv&kind=${kind}`} download className={buttonClass("secondary", true)}>Export to CSV</a></PageHeader>
      <Load q={q}>
        {(d) => (
          <Card flush action={<select aria-label="Filter by type" value={kind} onChange={(e) => { setKind(e.target.value); setPage(1); }} className="input w-auto! py-2!"><option value="">All types</option>{ledgerKinds.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>}>
            <DataTable rows={d.items} empty={<Empty title="No transactions to show" />} columns={[
              { label: "Type", cell: (r) => <Two top={label(r.kind)} bottom={r.description} /> },
              { label: "Reference", cell: (r) => <span className="text-[13px]">{r.reference}</span> },
              { label: "Date", cell: (r) => dateTime(r.created_at) },
              { label: "Amount", right: true, cell: (r) => <Signed row={r} /> },
            ]} />
            <Pager data={d} onPage={setPage} />
          </Card>
        )}
      </Load>
    </>
  );
}
