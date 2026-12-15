export const SitePage = ({ title, intro, children }: { title: string; intro?: string; children: React.ReactNode }) => (
  <main className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16">
    <h1 className="max-w-3xl text-3xl font-semibold tracking-tight sm:text-4xl">{title}</h1>
    {intro && <p className="mt-4 max-w-[60ch] text-muted sm:text-lg">{intro}</p>}
    <div className="mt-10">{children}</div>
  </main>
);
export const FaqList = ({ faqs }: { faqs: { q: string; a: string }[] }) => (
  <div className="divide-y divide-line border-y border-line">
    {faqs.map((f) => (
      <details key={f.q} className="group">
        <summary className="flex min-h-14 list-none items-center justify-between gap-6 py-4 font-medium hover:text-brand [&::-webkit-details-marker]:hidden">
          {f.q}<span aria-hidden className="text-xl leading-none font-normal text-brand transition-transform group-open:rotate-45">+</span>
        </summary>
        <p className="max-w-[65ch] pb-5 leading-relaxed text-muted">{f.a}</p>
      </details>
    ))}
  </div>
);
export const Unavailable = () => <p className="rounded-md bg-page px-5 py-4 text-muted">This information is temporarily unavailable. Please try again in a few minutes.</p>;
