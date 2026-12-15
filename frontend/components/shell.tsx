"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useSWRConfig } from "swr";
import { Bell, LogOut, Menu, X, type LucideIcon } from "lucide-react";
import { api, can, useApi, useMe } from "@/lib/api";
import { label } from "@/lib/format";
import { Logo } from "./logo";
import { Button, cx, Empty } from "./ui";

export type NavItem = { href: string; label: string; icon: LucideIcon; perm?: string; tab?: string };

function NavList({ items, path, waiting, onPick }: { items: NavItem[]; path: string; waiting: number; onPick?: () => void }) {
  const root = items[0].href;
  return (
    <ul className="space-y-1">
      {items.map(({ href, label, icon: Icon }) => {
        const active = href === root ? path === root : path.startsWith(href) || (href === "/dashboard/deposit" && path.startsWith("/dashboard/deposits"));
        return (
          <li key={href}>
            <Link href={href} onClick={onPick} aria-current={active ? "page" : undefined}
              className={cx("flex min-h-10 items-center gap-3 rounded-md px-3.5 text-sm transition-colors", active ? "bg-brand font-medium text-white" : "text-ink/80 hover:bg-page hover:text-ink")}>
              <Icon className="size-[18px] shrink-0" strokeWidth={1.75} aria-hidden />{label}
              {href === "/admin/support" && waiting > 0 && <span className={cx("ml-auto flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-semibold", active ? "bg-white text-brand" : "bg-brand text-white")}>{waiting > 99 ? "99+" : waiting}<span className="sr-only"> waiting for a reply</span></span>}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function Shell({ items, area, children }: { items: NavItem[]; area: "customer" | "staff"; children: React.ReactNode }) {
  const router = useRouter();
  const path = usePathname();
  const { cache } = useSWRConfig();
  const { data: me, error, mutate } = useMe();
  // Checked every minute while the page is in view, so staff notice new messages.
  const waiting = useApi<{ total: number }>(area === "staff" && can(me, "support") ? "/admin/tickets?status=open" : null, 60_000).data?.total ?? 0;
  const [open, setOpen] = useState(false);
  const drawer = useRef<HTMLDialogElement>(null);
  const isStaff = me && me.role !== "customer";

  useEffect(() => {
    if (error?.status === 401) router.replace(`/login?next=${encodeURIComponent(path)}`);
    else if (me && Boolean(isStaff) !== (area === "staff")) router.replace(isStaff ? "/admin" : "/dashboard");
  }, [error, me, isStaff, area, path, router]);
  useEffect(() => { if (open) drawer.current?.showModal(); else drawer.current?.close(); }, [open]);

  const logout = async () => {
    await api("/auth/logout", "POST").catch(() => {});
    for (const k of [...cache.keys()]) cache.delete(k); // nothing of this account stays in memory
    window.location.assign("/login");
  };

  if (error && error.status !== 401) return <div className="min-h-dvh bg-page pt-24"><Empty title="Your account could not be loaded"><p>{error.message}</p><div className="mt-5 flex justify-center gap-3"><Button small onClick={() => mutate()}>Try again</Button><Button small variant="secondary" onClick={logout}>Log out</Button></div></Empty></div>;
  if (!me || Boolean(isStaff) !== (area === "staff")) return <div role="status" aria-label="Loading" className="flex min-h-dvh items-center justify-center bg-page"><Logo className="animate-pulse" /></div>;

  const nav = items.filter((i) => !i.perm || can(me, i.perm));
  const tabs = nav.filter((i) => i.tab);
  return (
    <div className="min-h-dvh bg-page">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-white focus:px-4 focus:py-2">Skip to content</a>
      <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-line bg-white px-3 sm:px-6">
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => setOpen(true)} aria-label="Open menu" className="flex size-11 items-center justify-center rounded-md hover:bg-page lg:hidden"><Menu className="size-5" /></button>
          <Link href={nav[0]?.href ?? "/"} aria-label="Bluevine Trust dashboard"><Logo /></Link>
        </div>
        <div className="flex items-center gap-1 sm:gap-3">
          <Bellicon area={area} />
          <div className="hidden text-right sm:block">
            <div className="max-w-48 truncate text-sm font-medium">{me.full_name}</div>
            <div className="text-xs text-muted">{area === "staff" ? label(me.role) : me.kyc_status === "approved" ? "Verified customer" : "Customer"}</div>
          </div>
          <button type="button" onClick={logout} aria-label="Log out" title="Log out" className="flex size-11 items-center justify-center rounded-md text-muted hover:bg-page hover:text-ink"><LogOut className="size-[18px]" /></button>
        </div>
      </header>

      <nav aria-label="Main" className="fixed top-16 bottom-0 left-0 hidden w-62 overflow-y-auto border-r border-line bg-white px-4 py-5 lg:block"><NavList items={nav} path={path} waiting={waiting} /></nav>

      <dialog ref={drawer} aria-label="Menu" onClose={() => setOpen(false)} onClick={(e) => { if (e.target === e.currentTarget) setOpen(false); }}
        className="m-0 h-dvh max-h-none w-72 max-w-[85vw] bg-white text-ink open:animate-[drawer-in_0.2s_ease-out] lg:hidden">
        <div className="flex min-h-full flex-col p-4">
          <div className="mb-4 flex items-center justify-between"><Logo /><button type="button" onClick={() => setOpen(false)} aria-label="Close menu" className="flex size-11 items-center justify-center rounded-md hover:bg-page"><X className="size-5" /></button></div>
          <nav aria-label="Menu"><NavList items={nav} path={path} waiting={waiting} onPick={() => setOpen(false)} /></nav>
          <div className="mt-auto border-t border-line pt-4 text-sm sm:hidden"><div className="truncate font-medium">{me.full_name}</div><div className="truncate text-muted">{me.email}</div></div>
        </div>
      </dialog>

      <main id="main" className={cx("px-4 py-6 sm:px-6 lg:ml-62 lg:py-8", tabs.length > 0 && "pb-24 lg:pb-8")}>
        <div className="mx-auto max-w-6xl">{children}</div>
      </main>

      {tabs.length > 0 && (
        <nav aria-label="Shortcuts" className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t border-line bg-white pb-[env(safe-area-inset-bottom)] lg:hidden">
          {tabs.map(({ href, tab, icon: Icon }, i) => {
            const active = i === 0 ? path === href : path.startsWith(href);
            return <Link key={href} href={href} aria-current={active ? "page" : undefined} className={cx("flex min-h-15 flex-col items-center justify-center gap-1 text-[11px] font-medium", active ? "text-brand" : "text-muted")}><Icon className="size-5" strokeWidth={1.75} aria-hidden />{tab}</Link>;
          })}
        </nav>
      )}
    </div>
  );
}

function Bellicon({ area }: { area: "customer" | "staff" }) {
  const { data } = useApi<{ unread: number }>("/account/notifications");
  if (area === "staff") return null;
  return (
    <Link href="/dashboard/notifications" aria-label={data?.unread ? `Notifications, ${data.unread} unread` : "Notifications"} className="relative flex size-11 items-center justify-center rounded-md text-muted hover:bg-page hover:text-ink">
      <Bell className="size-[18px]" />
      {Boolean(data?.unread) && <span className="absolute top-1.5 right-1 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-brand px-1 text-[10px] font-semibold text-white">{data!.unread > 9 ? "9+" : data!.unread}</span>}
    </Link>
  );
}

