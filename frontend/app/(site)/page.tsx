import Link from "next/link";
import { PlanCard } from "@/components/plan";
import { FaqList } from "@/components/site-page";
import { ButtonLink } from "@/components/ui";
import { getPlans, getSite } from "@/lib/server";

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
        <div className="mx-auto max-w-6xl px-4 py-16 text-center sm:px-6 sm:py-24 lg:py-28">
          <div className="mx-auto max-w-3xl">
            <h1 className="text-4xl leading-[1.12] font-semibold tracking-tight sm:text-5xl">{c?.hero_title ?? "Crypto investing with the numbers in plain sight"}</h1>
            <p className="mx-auto mt-5 max-w-[52ch] text-muted sm:text-lg">{c?.hero_subtitle}</p>
            <div className="mt-8 flex flex-wrap justify-center gap-3"><ButtonLink href="/register">Open account</ButtonLink><ButtonLink href="/plans" variant="secondary">See investment plans</ButtonLink></div>
          </div>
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
