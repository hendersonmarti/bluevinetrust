"use client";
import Link from "next/link";
import { api, useAction, useMe, type Me } from "@/lib/api";
import { Button, Notice } from "./ui";

/** What still stands between this customer and withdrawing. Renders nothing once cleared. */
export function SetupSteps({ withdraw = false }: { withdraw?: boolean }) {
  const { data: me } = useMe();
  if (!me) return null;
  return <>{!me.email_verified && <ConfirmEmail email={me.email} />}{(withdraw || me.kyc_status !== "none") && <Identity status={me.kyc_status} />}</>;
}

function ConfirmEmail({ email }: { email: string }) {
  const { busy, run } = useAction();
  return <div className="mb-6"><Notice tone="warn"><div className="flex flex-wrap items-center justify-between gap-3"><span>Confirm your email before your first withdrawal. We sent a link to {email}.</span><Button small variant="secondary" busy={busy} onClick={() => run(() => api("/auth/resend-verification", "POST"), "A new link is on its way.")}>Send a new link</Button></div></Notice></div>;
}

function Identity({ status }: { status: Me["kyc_status"] }) {
  if (status === "pending") return <div className="mb-6"><Notice>Your identity documents are being reviewed. We will notify you when it is done.</Notice></div>;
  if (status !== "approved") return <div className="mb-6"><Notice tone="warn">{status === "rejected" ? "Your identity documents were not accepted." : "Verify your identity to withdraw."} <Link href="/dashboard/profile" className="font-medium underline">{status === "rejected" ? "See why and try again" : "Verify now"}</Link></Notice></div>;
  return null;
}
