import Link from "next/link";
import { PlanCard } from "@/components/plan";
import { FaqList } from "@/components/site-page";
import { ButtonLink } from "@/components/ui";
import { getPlans, getSite } from "@/lib/server";

// An illustrative account record, including a loss, so visitors see exactly what we show customers.
const EXAMPLE = [
  ["3 Mar", "Deposit verified", "+$2,000.00", "$2,000.00"],
  ["3 Mar", "Invested in a 90-day plan", "$1,500.00 committed", "$2,000.00"],
  ["2 Apr", "Return credited", "+$38.20", "$2,038.20"],
  ["4 May", "Loss recorded", "−$21.50", "$2,016.70"],
  ["2 Jun", "Withdrawal paid", "−$500.00", "$1,516.70"],
];
const STEPS = [
  ["Open an account", "Register, confirm your email and verify your identity."],
  ["Choose a plan", "Compare duration, amount, target return and risk level."],
  ["Pay and confirm", "Pay by bank or crypto, then submit your receipt or transaction hash."],
  ["Follow it to maturity", "Track results as they are recorded, then withdraw or reinvest."],
];

export default async function Home() {
  const [site, plans] = await Promise.all([getSite(), getPlans()]);
  const c = site?.content;
  return (
    <main>
      <section className="bg-page">
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 py-14 sm:px-6 sm:py-20 lg:grid-cols-[1fr_1.05fr] lg:py-24">
          <div>
            <h1 className="text-4xl leading-[1.12] font-semibold tracking-tight sm:text-5xl">{c?.hero_title ?? "Crypto investing with the numbers in plain sight"}</h1>
            <p className="mt-5 max-w-[46ch] text-muted sm:text-lg">{c?.hero_subtitle}</p>
            <div className="mt-8 flex flex-wrap gap-3"><ButtonLink href="/register">Open account</ButtonLink><ButtonLink href="/plans" variant="secondary">See investment plans</ButtonLink></div>
          </div>
          <figure className="card overflow-hidden">
            <figcaption className="flex items-center justify-between gap-4 bg-brand px-5 py-4 text-white sm:px-6"><span className="font-medium">Account record</span><span className="text-sm text-white/80">Example figures</span></figcaption>
            <table className="w-full text-sm">
              <thead className="sr-only"><tr><th>Date</th><th>Entry</th><th>Amount</th><th>Balance</th></tr></thead>
              <tbody className="divide-y divide-line">
                {EXAMPLE.map(([d, t, a, b]) => (
                  <tr key={t}><td className="py-4 pl-5 align-top whitespace-nowrap text-muted sm:pl-6">{d}</td><td className="px-3 py-4"><span className="font-medium">{t}</span><span className="block text-[13px] text-muted">{a}</span></td><td className="py-4 pr-5 text-right align-top font-medium sm:pr-6">{b}</td></tr>
                ))}
              </tbody>
            </table>
            <p className="border-t border-line bg-page/60 px-5 py-4 text-[13px] text-muted sm:px-6">Entries are permanent. Corrections are added as new lines and never replace old ones.</p>
          </figure>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div><h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">Investment plans</h2><p className="mt-2 max-w-[55ch] text-muted">Every plan shows its risk next to its target, and its full terms before you pay.</p></div>
          {plans.length > 3 && <Link href="/plans" className="text-sm font-medium text-brand hover:underline">See all plans</Link>}
        </div>
        {plans.length ? (
          <div className="mt-8 grid gap-5 md:grid-cols-2 lg:grid-cols-3">{plans.slice(0, 3).map((p) => <PlanCard key={p.id} plan={p}><ButtonLink href={`/plans/${p.id}`} variant="secondary" className="w-full">View plan</ButtonLink></PlanCard>)}</div>
        ) : <p className="mt-8 rounded-md bg-page px-5 py-4 text-muted">No plans are open right now. Open an account and we will let you know when one is.</p>}
      </section>

      <section className="border-y border-line">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
          <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">From sign-up to payout</h2>
          <ol className="mt-10 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map(([t, d], i) => (
              <li key={t} className="border-t-2 border-brand pt-4"><span className="text-sm font-semibold text-brand">{i + 1}</span><h3 className="mt-1 font-semibold">{t}</h3><p className="mt-1.5 text-sm leading-relaxed text-muted">{d}</p></li>
            ))}
          </ol>
        </div>
      </section>

      {c && c.faqs.length > 0 && (
        <section className="mx-auto grid max-w-6xl gap-8 px-4 py-16 sm:px-6 sm:py-20 lg:grid-cols-[1fr_2fr]">
          <div><h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">Before you invest</h2><p className="mt-2 text-muted">The questions worth asking first.</p></div>
          <div><FaqList faqs={c.faqs.slice(0, 4)} /><Link href="/faq" className="mt-5 inline-block text-sm font-medium text-brand hover:underline">All questions</Link></div>
        </section>
      )}

      <section className="bg-brand text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-6 px-4 py-12 sm:px-6"><h2 className="max-w-xl text-2xl font-semibold tracking-tight sm:text-3xl">Open an account and look around before you commit anything</h2><ButtonLink href="/register" variant="secondary" className="border-white!">Open account</ButtonLink></div>
      </section>
    </main>
  );
}
