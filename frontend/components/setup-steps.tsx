"use client";
import Link from "next/link";
import { api, useAction, useMe } from "@/lib/api";
import { Button, Notice } from "./ui";

/** What still stands between this customer and investing. Renders nothing once cleared. */
export function SetupSteps() {
  const { data: me } = useMe();
  const { busy, run } = useAction();
  if (!me) return null;
  if (!me.email_verified) return <div className="mb-6"><Notice tone="warn"><div className="flex flex-wrap items-center justify-between gap-3"><span>Confirm your email to continue. We sent a link to {me.email}.</span><Button small variant="secondary" busy={busy} onClick={() => run(() => api("/auth/resend-verification", "POST"), "A new link is on its way.")}>Send a new link</Button></div></Notice></div>;
  if (me.kyc_status === "pending") return <div className="mb-6"><Notice>Your identity documents are being reviewed. We will notify you when it is done.</Notice></div>;
  if (me.kyc_status !== "approved") return <div className="mb-6"><Notice tone="warn">{me.kyc_status === "rejected" ? "Your identity documents were not accepted." : "Verify your identity to invest and withdraw."} <Link href="/dashboard/profile" className="font-medium underline">{me.kyc_status === "rejected" ? "See why and try again" : "Verify now"}</Link></Notice></div>;
  return null;
}
