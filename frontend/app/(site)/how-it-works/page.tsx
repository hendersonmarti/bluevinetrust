import type { Metadata } from "next";
import { SitePage } from "@/components/site-page";
import { ButtonLink } from "@/components/ui";
export const metadata: Metadata = { title: "How it works" };
const STEPS = [
  ["Open your account", "Register with your name, email and phone number. Confirm your email, then submit an identity document and a photo of yourself. You can look around your dashboard while we check them."],
  ["Choose a plan and an amount", "Each plan states its duration, limits, target return, risks and terms. You review all of it and confirm that you accept the risks before anything is created."],
  ["Make your payment", "You get payment details and a unique reference. Pay by bank transfer or crypto, then submit your receipt or transaction hash."],
  ["We verify the payment", "Bank payments are matched to our records and crypto payments are checked on the blockchain. Nothing is credited before this. Your investment starts once the payment is confirmed."],
  ["Follow the results", "Returns and losses are recorded with the reason for each figure. Your dashboard shows progress, dates and every entry."],
  ["Settle and withdraw", "At maturity, your remaining principal moves to your available balance. Withdraw it to your bank or wallet, or put it into another plan."],
];
export default function HowItWorks() {
  return (
    <SitePage title="How it works" intro="Six steps, from opening an account to getting your money back out.">
      <ol className="max-w-3xl">
        {STEPS.map(([t, d], i) => (
          <li key={t} className="relative flex gap-5 pb-10 last:pb-0 sm:gap-7">
            {i < STEPS.length - 1 && <span aria-hidden className="absolute top-10 bottom-0 left-5 w-px bg-line" />}
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand font-semibold text-white">{i + 1}</span>
            <div className="pt-1.5"><h2 className="text-lg font-semibold">{t}</h2><p className="mt-1.5 leading-relaxed text-muted">{d}</p></div>
          </li>
        ))}
      </ol>
      <div className="mt-12 flex flex-wrap gap-3"><ButtonLink href="/register">Open account</ButtonLink><ButtonLink href="/plans" variant="secondary">See investment plans</ButtonLink></div>
    </SitePage>
  );
}
