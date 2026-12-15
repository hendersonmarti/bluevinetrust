"use client";
import { SetupSteps } from "@/components/setup-steps";
import { useToast } from "@/components/toast";
import { Badge, Button, Card, Checkbox, Details, FileInput, FormError, Input, Load, Notice, PageHeader, Select } from "@/components/ui";
import { api, reload, useApi, useForm, useMe } from "@/lib/api";
import { date, label } from "@/lib/format";

type Kyc = { status: string; latest: { legal_name: string; document_type: string; status: string; review_note: string | null; created_at: string } | null };
export default function Profile() {
  const { data: me, mutate } = useMe();
  const kyc = useApi<Kyc>("/account/kyc");
  const toast = useToast();
  const f = useForm(async (v) => {
    await mutate(await api("/account/profile", "PATCH", { full_name: v.full_name, phone: v.phone, country: v.country, address: v.address, email_notifications: v.email_notifications === "on" }), { revalidate: false });
    toast("Profile saved.");
  });
  if (!me) return null;
  const verified = me.kyc_status === "approved";
  return (
    <>
      <PageHeader title="Profile" />
      {!me.email_verified && <SetupSteps />}
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Card title="Your details">
          <form method="post" onSubmit={f.onSubmit} noValidate className="space-y-5">
            <Input label="Full name" name="full_name" defaultValue={me.full_name} readOnly={verified} hint={verified ? "Locked because your identity is verified" : undefined} error={f.fields.full_name} />
            <Input label="Email" value={me.email} readOnly hint="Contact support to change your email" />
            <div className="grid gap-5 sm:grid-cols-2"><Input label="Phone" name="phone" type="tel" defaultValue={me.phone ?? ""} error={f.fields.phone} /><Input label="Country" name="country" defaultValue={me.country ?? ""} error={f.fields.country} /></div>
            <Input label="Address" name="address" autoComplete="street-address" defaultValue={me.address ?? ""} error={f.fields.address} />
            <Checkbox name="email_notifications" defaultChecked={me.email_notifications} hint="Notifications always appear in your dashboard">Email me about account activity</Checkbox>
            <FormError error={f.error} />
            <Button type="submit" busy={f.busy}>Save changes</Button>
          </form>
        </Card>
        <Card title="Identity verification" action={<Badge status={me.kyc_status} >{verified ? "Verified" : me.kyc_status === "pending" ? "In review" : undefined}</Badge>}>
          <Load q={kyc}>
            {(k) => (
              <div className="space-y-5">
                {k.latest?.status === "rejected" && <Notice tone="bad">Your last submission was declined: {k.latest.review_note}</Notice>}
                {(k.status === "pending" || k.status === "approved") && k.latest
                  ? <Details items={[["Name", k.latest.legal_name], ["Document", label(k.latest.document_type)], ["Submitted", date(k.latest.created_at)]]} />
                  : k.status === "approved" ? <p className="text-sm text-muted">Your identity has been verified.</p> : <KycForm onDone={() => mutate()} />}
              </div>
            )}
          </Load>
        </Card>
      </div>
    </>
  );
}

function KycForm({ onDone }: { onDone: () => void }) {
  const f = useForm(async (_v, data) => { await api("/account/kyc", "POST", data); onDone(); await reload(); });
  return (
    <form method="post" onSubmit={f.onSubmit} noValidate className="space-y-5">
      <p className="text-sm text-muted">Your documents are private and only seen by our compliance staff.</p>
      <Input label="Full legal name" name="legal_name" hint="Exactly as on the document" error={f.fields.legal_name} />
      <div className="grid gap-5 sm:grid-cols-2"><Input label="Date of birth" name="date_of_birth" type="date" error={f.fields.date_of_birth} /><Input label="Country" name="country" error={f.fields.country} /></div>
      <Input label="Home address" name="address" error={f.fields.address} />
      <div className="grid gap-5 sm:grid-cols-2">
        <Select label="Document type" name="document_type" defaultValue="passport" error={f.fields.document_type}>{["passport", "national_id", "drivers_licence", "voters_card"].map((t) => <option key={t} value={t}>{label(t)}</option>)}</Select>
        <Input label="Document number" name="document_number" autoComplete="off" error={f.fields.document_number} />
      </div>
      <FileInput label="Photo of the document" name="document" error={f.fields.document} />
      <FileInput label="Photo of you holding it" name="selfie" error={f.fields.selfie} />
      <FormError error={f.error} />
      <Button type="submit" busy={f.busy}>Submit for review</Button>
    </form>
  );
}
