"use client";
import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import { useMe } from "@/lib/api";
import { Logo } from "./logo";
import { ButtonLink, cx } from "./ui";

const LINKS = [["/plans", "Investment plans"], ["/how-it-works", "How it works"], ["/about", "About"], ["/faq", "FAQ"], ["/contact", "Contact"]];

export function SiteHeader() {
  const [open, setOpen] = useState(false);
  const path = usePathname();
  const { data: me } = useMe();
  const account = me
    ? <ButtonLink small href={me.role === "customer" ? "/dashboard" : "/admin"}>Go to dashboard</ButtonLink>
    : <><ButtonLink small variant="ghost" href="/login">Log in</ButtonLink><ButtonLink small href="/register">Open account</ButtonLink></>;
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-white">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-6 px-4 sm:px-6">
        <Link href="/" aria-label="Bluevine Trust home"><Logo /></Link>
        <nav aria-label="Main" className="hidden gap-7 lg:flex">
          {LINKS.map(([h, l]) => <Link key={h} href={h} aria-current={path === h ? "page" : undefined} className={cx("text-sm hover:text-brand", path.startsWith(h) ? "font-medium text-brand" : "text-ink/80")}>{l}</Link>)}
        </nav>
        <div className="hidden items-center gap-2 sm:flex">{account}<MenuButton open={open} setOpen={setOpen} /></div>
        <div className="sm:hidden"><MenuButton open={open} setOpen={setOpen} /></div>
      </div>
      {open && (
        <div id="site-menu" className="absolute inset-x-0 top-full border-b border-line bg-white px-4 pb-5 shadow-lg lg:hidden">
          <nav aria-label="Menu" className="divide-y divide-line">
            {LINKS.map(([h, l]) => <Link key={h} href={h} onClick={() => setOpen(false)} className="block py-3.5 font-medium">{l}</Link>)}
          </nav>
          <div className="mt-4 grid gap-2 sm:hidden" onClick={() => setOpen(false)}>{account}</div>
        </div>
      )}
    </header>
  );
}
const MenuButton = ({ open, setOpen }: { open: boolean; setOpen: (v: boolean) => void }) => (
  <button type="button" aria-expanded={open} aria-controls="site-menu" aria-label={open ? "Close menu" : "Open menu"} onClick={() => setOpen(!open)} className="-mr-2 flex size-11 items-center justify-center rounded-md hover:bg-page lg:hidden">
    {open ? <X className="size-5" /> : <Menu className="size-5" />}
  </button>
);
