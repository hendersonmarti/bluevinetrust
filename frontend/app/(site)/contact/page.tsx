import type { Metadata } from "next";
import { ContactForm } from "@/components/contact-form";
import { SitePage } from "@/components/site-page";
import { getSite } from "@/lib/server";
export const metadata: Metadata = { title: "Contact" };
export default async function Contact() {
  const s = (await getSite())?.settings;
  const rows = ([["Email", s?.support_email], ["Phone", s?.support_phone], ["Office", s?.office_address]] as const).filter(([, v]) => v);
  return (
    <SitePage title="Contact us" intro="Ask a question or report a problem. Already a customer? Support in your dashboard keeps the whole conversation in one place.">
      <div className="grid gap-12 lg:grid-cols-[1.6fr_1fr]">
        <ContactForm />
        <div className="space-y-6">
          {rows.map(([k, v]) => <div key={k}><h2 className="text-sm text-muted">{k}</h2><p className="mt-0.5 font-medium [overflow-wrap:anywhere]">{v}</p></div>)}
          <div className="rounded-lg bg-page p-5 text-sm leading-relaxed text-muted"><strong className="font-semibold text-ink">Stay safe.</strong> We never ask for your password, and we never ask for a fee or extra deposit to release a withdrawal.</div>
        </div>
      </div>
    </SitePage>
  );
}
