"use client";
import { api, reload, useForm } from "@/lib/api";
import { useToast } from "./toast";
import { Button, FormError, Textarea, type Variant } from "./ui";
/** Every refusal or suspension needs a written reason; it is stored in the activity log. */
export function ReasonForm({ path, label, submit, done, onDone, onCancel, hint, variant = "danger", extra }: { path: string; label: string; submit: string; done: string; onDone: () => void; onCancel: () => void; hint?: string; variant?: Variant; extra?: object }) {
  const toast = useToast();
  const f = useForm(async (v) => { await api(path, "POST", { reason: v.reason, ...extra }); toast(done); await reload(); onDone(); });
  return (
    <form method="post" onSubmit={f.onSubmit} noValidate className="space-y-4">
      <Textarea label={label} name="reason" rows={3} hint={hint} error={f.fields.reason} autoFocus />
      <FormError error={f.error} />
      <div className="flex flex-wrap gap-3"><Button type="submit" variant={variant} busy={f.busy}>{submit}</Button><Button variant="secondary" onClick={onCancel}>Back</Button></div>
    </form>
  );
}
