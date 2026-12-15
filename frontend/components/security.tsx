"use client";
import { useToast } from "@/components/toast";
import { api, reload, useAction, useApi, useForm } from "@/lib/api";
import { dateTime } from "@/lib/format";
import { Badge, Button, Card, FormError, Input, Load, Two } from "./ui";

type Session = { id: string; user_agent: string; ip: string; last_used_at: string; current: boolean };
const device = (ua: string) => {
  const os = /iPhone|iPad/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Mac OS/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "Unknown device";
  const browser = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Firefox/.test(ua) ? "Firefox" : /Chrome/.test(ua) ? "Chrome" : /Safari/.test(ua) ? "Safari" : "Browser";
  return `${browser} on ${os}`;
};
export function Security() {
  const toast = useToast();
  const sessions = useApi<Session[]>("/account/sessions");
  const { busy, run } = useAction();
  const f = useForm(async (v, _d, form) => { await api("/account/password", "POST", v); form.reset(); toast("Password changed. Other devices were signed out."); await reload(); });
  return (
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <Card title="Change password">
        <form method="post" onSubmit={f.onSubmit} noValidate className="space-y-5">
          <Input label="Current password" name="current_password" type="password" autoComplete="current-password" error={f.fields.current_password} />
          <Input label="New password" name="password" type="password" autoComplete="new-password" hint="At least 10 characters, with a letter and a number" error={f.fields.password} />
          <FormError error={f.error} />
          <Button type="submit" busy={f.busy}>Change password</Button>
        </form>
      </Card>
      <Card title="Where you are logged in">
        <Load q={sessions}>{(l) => <ul className="divide-y divide-line">{l.map((s) => <li key={s.id} className="flex items-center justify-between gap-3 py-3 text-sm first:pt-0"><Two top={device(s.user_agent)} bottom={`${s.ip}, last active ${dateTime(s.last_used_at)}`} />{s.current ? <Badge status="active">This device</Badge> : <Button small variant="dangerOutline" busy={busy} onClick={() => run(() => api(`/account/sessions/${s.id}`, "DELETE"), "Device signed out.")}>Sign out</Button>}</li>)}</ul>}</Load>
      </Card>
    </div>
  );
}
