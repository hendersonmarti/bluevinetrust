"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useSWRConfig } from "swr";
import { api, useForm, type Me } from "@/lib/api";
import { Button, ButtonLink, Checkbox, FormError, Input, Notice } from "./ui";

const Title = ({ children, intro }: { children: string; intro?: React.ReactNode }) => <div className="mb-6"><h1 className="text-2xl font-semibold">{children}</h1>{intro && <p className="mt-1.5 text-sm text-muted">{intro}</p>}</div>;
const A = (p: React.ComponentProps<typeof Link>) => <Link {...p} className="font-medium text-brand hover:underline" />;

function useEnter() {
  const router = useRouter();
  const next = useSearchParams().get("next");
  const { mutate } = useSWRConfig();
  return async (me: Me) => {
    await mutate(() => true, undefined, { revalidate: false }); // never show a previous account's data
    await mutate("/auth/me", me, { revalidate: false });
    const home = me.role === "customer" ? "/dashboard" : "/admin";
    // Only same-site paths that belong to this account's area.
    router.replace(next && (next === home || next.startsWith(`${home}/`)) ? next : home);
  };
}

export function Login() {
  const enter = useEnter();
  const f = useForm(async (v) => enter(await api<Me>("/auth/login", "POST", v)));
  return (
    <>
      <Title>Log in</Title>
      <form method="post" onSubmit={f.onSubmit} noValidate className="space-y-5">
        <Input label="Email" name="email" type="email" autoComplete="email" error={f.fields.email} />
        <Input label="Password" name="password" type="password" autoComplete="current-password" error={f.fields.password} />
        <FormError error={f.error} />
        <Button type="submit" busy={f.busy} className="w-full">Log in</Button>
      </form>
      <div className="mt-6 flex flex-wrap justify-between gap-3 text-sm"><A href="/forgot-password">Forgot password?</A><A href="/register">Open account</A></div>
    </>
  );
}

export function Register() {
  const enter = useEnter();
  const f = useForm(async (v) => enter(await api<Me>("/auth/register", "POST", { ...v, accept_terms: v.accept_terms === "on" })));
  return (
    <>
      <Title intro={<>Already registered? <A href="/login">Log in</A></>}>Open your account</Title>
      <form method="post" onSubmit={f.onSubmit} noValidate className="space-y-5">
        <Input label="Full name" name="full_name" autoComplete="name" hint="As it appears on your identity document" error={f.fields.full_name} />
        <Input label="Email" name="email" type="email" autoComplete="email" error={f.fields.email} />
        <Input label="Phone number" name="phone" type="tel" autoComplete="tel" error={f.fields.phone} />
        <Input label="Country" name="country" autoComplete="country-name" error={f.fields.country} />
        <Input label="Password" name="password" type="password" autoComplete="new-password" hint="At least 10 characters, with a letter and a number" error={f.fields.password} />
        <Checkbox name="accept_terms">I am 18 or older and accept the <A href="/legal/terms" target="_blank">terms</A>, the <A href="/legal/privacy" target="_blank">privacy policy</A> and the <A href="/legal/risk" target="_blank">risk disclosure</A>.</Checkbox>
        <FormError error={f.error} />
        <Button type="submit" busy={f.busy} className="w-full">Open account</Button>
      </form>
    </>
  );
}

export function Forgot() {
  const [sent, setSent] = useState(false);
  const f = useForm(async (v) => { await api("/auth/forgot-password", "POST", v); setSent(true); });
  if (sent) return <><Title>Check your email</Title><p className="text-sm text-muted">If an account uses that address, a reset link is on its way. It works for one hour.</p><ButtonLink href="/login" variant="secondary" className="mt-6 w-full">Back to log in</ButtonLink></>;
  return (
    <>
      <Title intro="Enter your email and we will send you a link to choose a new password.">Reset your password</Title>
      <form method="post" onSubmit={f.onSubmit} noValidate className="space-y-5">
        <Input label="Email" name="email" type="email" autoComplete="email" error={f.fields.email} />
        <FormError error={f.error} />
        <Button type="submit" busy={f.busy} className="w-full">Send reset link</Button>
      </form>
      <p className="mt-6 text-sm"><A href="/login">Back to log in</A></p>
    </>
  );
}

export function Reset() {
  const token = useSearchParams().get("token") ?? "";
  const [done, setDone] = useState(false);
  const f = useForm(async (v) => { await api("/auth/reset-password", "POST", { token, password: v.password }); setDone(true); });
  if (done) return <><Title>Password changed</Title><p className="text-sm text-muted">Every device was signed out. Log in with your new password.</p><ButtonLink href="/login" className="mt-6 w-full">Log in</ButtonLink></>;
  return (
    <>
      <Title>Choose a new password</Title>
      <form method="post" onSubmit={f.onSubmit} noValidate className="space-y-5">
        <Input label="New password" name="password" type="password" autoComplete="new-password" hint="At least 10 characters, with a letter and a number" error={f.fields.password} />
        <FormError error={f.error} />
        <Button type="submit" busy={f.busy} className="w-full">Save new password</Button>
      </form>
      {f.error && <p className="mt-6 text-sm"><A href="/forgot-password">Request a new link</A></p>}
    </>
  );
}

/** Asks for a click so that email scanners opening the link do not use it up. */
export function Verify() {
  const token = useSearchParams().get("token") ?? "";
  const { mutate } = useSWRConfig();
  const [done, setDone] = useState(false);
  const f = useForm(async () => { await api("/auth/verify-email", "POST", { token }); await mutate("/auth/me"); setDone(true); });
  if (done) return <><Title>Email confirmed</Title><Notice tone="good">Thank you. Next, verify your identity so you can invest.</Notice><ButtonLink href="/dashboard/profile" className="mt-6 w-full">Continue</ButtonLink></>;
  return (
    <form method="post" onSubmit={f.onSubmit}>
      <Title intro="One click and your email address is confirmed.">Confirm your email</Title>
      <FormError error={f.error} />
      <Button type="submit" busy={f.busy} className="mt-5 w-full">Confirm email</Button>
      {f.error && <p className="mt-6 text-sm text-muted">You can send a new link from <A href="/dashboard/profile">your profile</A>.</p>}
    </form>
  );
}
