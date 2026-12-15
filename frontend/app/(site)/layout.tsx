import Link from "next/link";
import { Logo } from "@/components/logo";
import { SiteHeader } from "@/components/site-header";
import { getSite } from "@/lib/server";

const GROUPS: [string, [string, string][]][] = [
  ["Invest", [["/plans", "Investment plans"], ["/how-it-works", "How it works"], ["/register", "Open account"]]],
  ["Company", [["/about", "About"], ["/faq", "FAQ"], ["/contact", "Contact"]]],
  ["Legal", [["/legal/risk", "Risk disclosure"], ["/legal/terms", "Terms and conditions"], ["/legal/privacy", "Privacy policy"], ["/legal/withdrawals", "Withdrawal policy"]]],
];

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const s = (await getSite())?.settings;
  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      <div className="flex-1">{children}</div>
      <footer className="bg-ink text-white/75">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-[1.6fr_1fr_1fr_1fr]">
          <div className="text-sm">
            <Logo light />
            <p className="mt-4 max-w-xs leading-relaxed">Crypto assets are volatile. You can lose some or all of the money you invest, and target returns are not guaranteed.</p>
            {s?.support_email && <p className="mt-4"><a href={`mailto:${s.support_email}`} className="underline hover:text-white">{s.support_email}</a></p>}
          </div>
          {GROUPS.map(([title, links]) => (
            <nav key={title} aria-label={title}>
              <h2 className="text-sm font-semibold text-white">{title}</h2>
              <ul className="mt-2">{links.map(([h, l]) => <li key={h}><Link href={h} className="inline-block py-1.5 text-sm hover:text-white">{l}</Link></li>)}</ul>
            </nav>
          ))}
        </div>
        {s?.legal_entity && <div className="border-t border-white/10"><p className="mx-auto max-w-6xl px-4 py-5 text-[13px] sm:px-6">{[s.legal_entity, s.registration_number && `Registration ${s.registration_number}`, s.office_address].filter(Boolean).join(", ")}</p></div>}
      </footer>
    </div>
  );
}
