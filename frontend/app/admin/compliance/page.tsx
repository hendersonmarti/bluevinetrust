"use client";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { FlagItem, type Flag } from "@/components/flags";
import { ReasonForm } from "@/components/reason-form";
import { Badge, Button, Card, DataTable, Details, Empty, Load, Modal, PageHeader, Pager, Tabs, Two } from "@/components/ui";
import { api, useAction, useApi } from "@/lib/api";
import { dateTime, label, type Paged } from "@/lib/format";
type Kyc = { id: string; full_name: string; email: string; legal_name: string; date_of_birth: string; address: string; country: string; document_type: string; document_number: string; document_file_id: string; selfie_file_id: string; status: string; review_note: string | null; created_at: string };
type FlagRow = Flag & { full_name: string; source_reference: string; created_at: string };
function Compliance() {
  const [tab, setTab] = useState(useSearchParams().get("tab") === "flags" ? "flags" : "kyc");
  return <><PageHeader title="KYC and AML" intro="Identity checks and unusual activity. Opening a document is recorded in the activity log." /><div className="mb-4"><Tabs label="Choose a queue" value={tab} onChange={setTab} options={[["kyc", "Identity checks"], ["flags", "Risk flags"]]} /></div>{tab === "kyc" ? <KycList /> : <FlagList />}</>;
}
function KycList() {
  const [s, set] = useState({ status: "pending", page: 1 });
  const q = useApi<Paged<Kyc>>(`/admin/kyc?status=${s.status}&page=${s.page}`);
  const [open, setOpen] = useState<Kyc | null>(null);
  return (
    <>
      <Load q={q}>{(d) => <Card flush action={<Tabs label="Filter checks" value={s.status} onChange={(status) => set({ status, page: 1 })} options={[["pending", "To review"], ["approved", "Approved"], ["rejected", "Rejected"]]} />}><DataTable rows={d.items} onRow={setOpen} empty={<Empty title="No identity checks here" />} columns={[
        { label: "Customer", cell: (r) => <Two top={r.full_name} bottom={r.email} /> }, { label: "Document", cell: (r) => label(r.document_type) }, { label: "Country", cell: (r) => r.country }, { label: "Submitted", cell: (r) => dateTime(r.created_at) }, { label: "Status", cell: (r) => <Badge status={r.status} /> },
      ]} /><Pager data={d} onPage={(page) => set({ ...s, page })} /></Card>}</Load>
      {open && <KycModal k={open} onClose={() => setOpen(null)} />}
    </>
  );
}
function KycModal({ k, onClose }: { k: Kyc; onClose: () => void }) {
  const { busy, run } = useAction();
  const [rejecting, setRejecting] = useState(false);
  return (
    <Modal wide title="Identity check" onClose={onClose}>
      <div className="space-y-6">
        <Details items={[["Account name", k.full_name], ["Legal name", k.legal_name], ["Date of birth", k.date_of_birth], ["Address", `${k.address}, ${k.country}`], ["Document", `${label(k.document_type)} ${k.document_number}`], ...(k.review_note ? [["Reason", k.review_note] as [string, string]] : [])]} />
        <div className="flex flex-wrap gap-3">{([["Open document", k.document_file_id], ["Open photo", k.selfie_file_id]] as const).map(([l, id]) => <a key={id} href={`/api/account/files/${id}`} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center rounded-md border border-line px-5 text-sm font-medium hover:bg-page">{l}</a>)}</div>
        {k.status === "pending" && (rejecting ? <ReasonForm path={`/admin/kyc/${k.id}/reject`} label="What is wrong with the submission?" hint="The customer will see this and can try again" submit="Decline" done="Submission declined." onDone={onClose} onCancel={() => setRejecting(false)} /> : <div className="flex flex-wrap gap-3 border-t border-line pt-6"><Button busy={busy} onClick={async () => { if (await run(() => api(`/admin/kyc/${k.id}/approve`, "POST"), "Identity verified.")) onClose(); }}>Approve identity</Button><Button variant="dangerOutline" onClick={() => setRejecting(true)}>Decline</Button></div>)}
      </div>
    </Modal>
  );
}
function FlagList() {
  const [s, set] = useState({ status: "open", page: 1 });
  const q = useApi<Paged<FlagRow>>(`/admin/flags?status=${s.status}&page=${s.page}`);
  return <Load q={q}>{(d) => <Card action={<Tabs label="Filter flags" value={s.status} onChange={(status) => set({ status, page: 1 })} options={[["open", "Open"], ["escalated", "Escalated"], ["cleared", "Cleared"]]} />}>{d.items.length ? <ul className="space-y-5">{d.items.map((f) => <li key={f.id}><p className="mb-2 text-sm"><span className="font-medium">{f.full_name}</span> <span className="text-muted">{f.source_reference}, {dateTime(f.created_at)}</span></p><FlagItem flag={f} /></li>)}</ul> : <Empty title="No flags here" />}<Pager data={d} onPage={(page) => set({ ...s, page })} /></Card>}</Load>;
}
export default function Page() { return <Suspense><Compliance /></Suspense>; }
