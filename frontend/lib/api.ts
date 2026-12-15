"use client";
import { useState } from "react";
import useSWR, { mutate } from "swr";
import { useToast } from "@/components/toast";

export class ApiFail extends Error {
  constructor(message: string, public status: number, public fields: Record<string, string> = {}, public code?: string) {
    super(message);
  }
}

let refreshing: Promise<boolean> | null = null;
const refresh = () =>
  (refreshing ??= fetch("/api/auth/refresh", { method: "POST" })
    .then(async (r) => { await r.text(); return r.ok; }) // reading the body frees the connection
    .catch(() => false)
    .finally(() => { refreshing = null; }));

/** Calls the API. An expired session is renewed once, then the request is repeated. */
export async function api<T = unknown>(path: string, method = "GET", body?: unknown): Promise<T> {
  const form = body instanceof FormData;
  const send = () =>
    fetch(`/api${path}`, {
      method,
      headers: body !== undefined && !form ? { "content-type": "application/json" } : undefined,
      body: body === undefined ? undefined : form ? body : JSON.stringify(body),
    }).catch(() => { throw new ApiFail("You appear to be offline. Check your connection and try again.", 0); });
  let res = await send();
  if (res.status === 401 && !["/auth/login", "/auth/refresh"].includes(path) && (await refresh())) res = await send();
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiFail(data?.error ?? "The service is not responding. Please try again shortly.", res.status, data?.fields, data?.code);
  return data as T;
}

export const useApi = <T,>(path: string | null, refreshInterval = 0) =>
  useSWR<T, ApiFail>(path, (p: string) => api<T>(p), { refreshInterval, keepPreviousData: true, shouldRetryOnError: (e: ApiFail) => e.status === 0 || e.status >= 500, errorRetryCount: 3 });

/** Reload everything on screen after a change. */
export const reload = () => mutate((key) => key !== "/auth/me");

export type Me = {
  id: string; email: string; full_name: string; phone: string | null; country: string | null; address: string | null; role: string;
  kyc_status: "none" | "pending" | "approved" | "rejected"; email_verified: boolean; email_notifications: boolean; permissions: string[];
};
export const useMe = () => useApi<Me>("/auth/me");
export const can = (me: Me | undefined, p: string) =>
  Boolean(me && (me.permissions.includes("*") || me.permissions.includes(p) || me.permissions.includes(p.split(".")[0])));

/** For one-click actions: tracks progress, shows the outcome, refreshes the data. */
export function useAction() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<unknown>, done?: string) => {
    if (busy) return false;
    setBusy(true);
    try {
      await fn();
      if (done) toast(done);
      await reload();
      return true;
    } catch (e) {
      toast((e as Error).message, "bad");
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, run };
}

/** For forms: collects values, submits once, and maps server errors back to their fields. */
export function useForm(submit: (values: Record<string, string>, data: FormData, form: HTMLFormElement) => Promise<unknown>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiFail | null>(null);
  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy) return;
    const form = e.currentTarget;
    const data = new FormData(form, (e.nativeEvent as SubmitEvent).submitter);
    const values = Object.fromEntries([...data].filter(([, v]) => typeof v === "string")) as Record<string, string>;
    setBusy(true);
    setError(null);
    try {
      await submit(values, data, form);
    } catch (err) {
      setError(err instanceof ApiFail ? err : new ApiFail((err as Error).message, 0));
    } finally {
      setBusy(false);
    }
  };
  return { onSubmit, busy, error, fields: error?.fields ?? {} };
}
