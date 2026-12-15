"use client";
import { useState } from "react";
import Link from "next/link";
import { Button, Card, cx, Empty, Load, PageHeader, Pager } from "@/components/ui";
import { api, useAction, useApi } from "@/lib/api";
import { dateTime, type Paged } from "@/lib/format";
type Note = { id: string; title: string; body: string; link: string | null; read_at: string | null; created_at: string };
export default function Notifications() {
  const [page, setPage] = useState(1);
  const q = useApi<Paged<Note> & { unread: number }>(`/account/notifications?page=${page}`);
  const { busy, run } = useAction();
  return (
    <>
      <PageHeader title="Notifications">{Boolean(q.data?.unread) && <Button small variant="secondary" busy={busy} onClick={() => run(() => api("/account/notifications/read", "POST"))}>Mark all as read</Button>}</PageHeader>
      <Load q={q}>
        {(d) => (
          <Card flush>
            {d.items.length ? <ul className="-mt-4 divide-y divide-line">{d.items.map((n) => (
              <li key={n.id} className={cx("flex gap-3 px-5 py-4 sm:px-6", !n.read_at && "bg-brand-soft/40")}>
                <span aria-hidden className={cx("mt-2 size-2 shrink-0 rounded-full", n.read_at ? "bg-transparent" : "bg-brand")} />
                <div className="min-w-0 text-sm"><h2 className="font-medium">{n.title}{!n.read_at && <span className="sr-only"> (unread)</span>}</h2><p className="mt-1 leading-relaxed whitespace-pre-line text-muted [overflow-wrap:anywhere]">{n.body}</p><p className="mt-1.5 text-[13px] text-muted">{dateTime(n.created_at)}{n.link && <> <Link href={n.link} className="ml-2 font-medium text-brand hover:underline">View</Link></>}</p></div>
              </li>
            ))}</ul> : <Empty title="No notifications yet" />}
            <Pager data={d} onPage={setPage} />
          </Card>
        )}
      </Load>
    </>
  );
}
