"use client";
import { api, reload, useApi, useForm } from "@/lib/api";
import { dateTime } from "@/lib/format";
import { Button, cx, FormError, Load, Modal, Textarea } from "./ui";

type Thread = { id: string; reference: string; subject: string; status: string; name?: string; email?: string; messages: { id: string; from_staff: boolean; body: string; author?: string; created_at: string }[] };
/** The same conversation, seen from either side. */
export function TicketModal({ id, base, onClose, children }: { id: string; base: "/account" | "/admin"; onClose: () => void; children?: (t: Thread) => React.ReactNode }) {
  const q = useApi<Thread>(`${base}/tickets/${id}`);
  const f = useForm(async (v, _d, form) => { await api(`${base}/tickets/${id}/messages`, "POST", v); form.reset(); await reload(); });
  const staffView = base === "/admin";
  return (
    <Modal wide title={q.data?.subject ?? "Support request"} onClose={onClose}>
      <Load q={q}>
        {(t) => (
          <>
            <p className="text-sm text-muted">{t.reference}{staffView && <>, from {t.name} ({t.email})</>}</p>
            <ul className="mt-5 space-y-3">
              {t.messages.map((m) => {
                const mine = m.from_staff === staffView;
                return <li key={m.id} className={cx("max-w-[88%] rounded-lg px-4 py-3 text-sm", mine ? "ml-auto bg-brand-soft" : "bg-page")}><p className="leading-relaxed whitespace-pre-line [overflow-wrap:anywhere]">{m.body}</p><p className="mt-1.5 text-xs text-muted">{m.from_staff ? (staffView ? m.author : "Bluevine support") : mine ? "You" : t.name}, {dateTime(m.created_at)}</p></li>;
              })}
            </ul>
            <form method="post" onSubmit={f.onSubmit} noValidate className="mt-6 space-y-4">
              <Textarea label="Reply" name="message" error={f.fields.message} />
              <FormError error={f.error} />
              <div className="flex flex-wrap gap-3"><Button type="submit" busy={f.busy}>Send reply</Button>{children?.(t)}</div>
            </form>
          </>
        )}
      </Load>
    </Modal>
  );
}
