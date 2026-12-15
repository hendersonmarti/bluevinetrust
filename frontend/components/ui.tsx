"use client";
import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Check, Copy, Eye, EyeOff, LoaderCircle, Search, X, type LucideIcon } from "lucide-react";
import type { ApiFail } from "@/lib/api";
import { label as words, type Paged } from "@/lib/format";

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

// ---------------------------------------------------------------- Buttons
const VARIANTS = {
  primary: "bg-brand text-white hover:bg-brand-dark",
  secondary: "border border-line bg-white text-ink hover:border-[#c5ccdc] hover:bg-page",
  ghost: "text-brand hover:bg-brand-soft",
  danger: "bg-bad text-white hover:brightness-90",
  dangerOutline: "border border-line bg-white text-bad hover:border-bad",
};
export type Variant = keyof typeof VARIANTS;
export const buttonClass = (variant: Variant = "primary", small = false) =>
  cx("inline-flex items-center justify-center gap-2 rounded-md font-medium whitespace-nowrap transition-colors disabled:opacity-60", small ? "min-h-9 px-3 text-[13px]" : "min-h-11 px-5 text-sm", VARIANTS[variant]);

export function Button({ variant, small, busy, children, className, ...p }: React.ComponentProps<"button"> & { variant?: Variant; small?: boolean; busy?: boolean }) {
  return (
    <button type="button" {...p} disabled={p.disabled || busy} aria-busy={busy || undefined} className={cx(buttonClass(variant, small), className)}>
      {busy && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}
export const ButtonLink = ({ variant, small, className, ...p }: React.ComponentProps<typeof Link> & { variant?: Variant; small?: boolean }) => (
  <Link {...p} className={cx(buttonClass(variant, small), className)} />
);

// ---------------------------------------------------------------- Forms
type FieldProps = { label: string; hint?: React.ReactNode; error?: string };
export function Field({ label, hint, error, children }: FieldProps & { children: (a: { id: string; "aria-invalid": boolean; "aria-describedby"?: string }) => React.ReactNode }) {
  const id = useId();
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium">{label}</label>
      {children({ id, "aria-invalid": Boolean(error), "aria-describedby": error || hint ? `${id}-d` : undefined })}
      {(error || hint) && <p id={`${id}-d`} className={cx("mt-1.5 text-[13px]", error ? "text-bad" : "text-muted")}>{error || hint}</p>}
    </div>
  );
}
export function Input({ label, hint, error, prefix, ...p }: FieldProps & React.ComponentProps<"input"> & { prefix?: string }) {
  const [shown, setShown] = useState(false);
  const isPassword = p.type === "password";
  return (
    <Field label={label} hint={hint} error={error}>
      {(a) => (
        <div className="relative">
          {prefix && <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-base text-muted sm:text-sm">{prefix}</span>}
          <input {...p} {...a} type={isPassword && shown ? "text" : p.type} className={cx("input", prefix && "pl-7!", isPassword && "pr-11!")} />
          {isPassword && (
            <button type="button" onClick={() => setShown(!shown)} aria-label={shown ? "Hide password" : "Show password"} className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-muted hover:text-ink">
              {shown ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          )}
        </div>
      )}
    </Field>
  );
}
export const MoneyInput = (p: React.ComponentProps<typeof Input>) => <Input inputMode="decimal" autoComplete="off" prefix="$" placeholder="0.00" {...p} />;
export const Textarea = ({ label, hint, error, ...p }: FieldProps & React.ComponentProps<"textarea">) => (
  <Field label={label} hint={hint} error={error}>{(a) => <textarea rows={4} {...p} {...a} className="input" />}</Field>
);
export const Select = ({ label, hint, error, children, ...p }: FieldProps & React.ComponentProps<"select">) => (
  <Field label={label} hint={hint} error={error}>{(a) => <select {...p} {...a} className="input">{children}</select>}</Field>
);
export function FileInput({ label, hint, error, ...p }: FieldProps & React.ComponentProps<"input">) {
  return (
    <Field label={label} hint={hint ?? "JPG, PNG, WebP or PDF, up to 4 MB"} error={error}>
      {(a) => <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" {...p} {...a} className="input p-1.5! text-sm file:mr-3 file:rounded file:border-0 file:bg-brand-soft file:px-3 file:py-2 file:text-sm file:font-medium file:text-brand" />}
    </Field>
  );
}
export function Checkbox({ children, hint, ...p }: React.ComponentProps<"input"> & { hint?: string }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 text-sm">
      <input type="checkbox" {...p} className="mt-0.5 size-4.5 shrink-0 accent-brand" />
      <span className="min-w-0">{children}{hint && <span className="mt-0.5 block text-[13px] text-muted">{hint}</span>}</span>
    </label>
  );
}
export const FormError = ({ error }: { error?: ApiFail | null }) =>
  error ? <div role="alert" className="rounded-md bg-bad-soft px-4 py-3 text-sm text-bad">{error.message}</div> : null;

// ---------------------------------------------------------------- Display
const GOOD = ["active", "approved", "completed", "cleared", "answered"];
const WARN = ["submitted", "pending", "pending_payment", "pending_approval", "awaiting_payment", "matured", "open", "medium"];
const BAD = ["rejected", "suspended", "escalated", "reversed", "high"];
export function Badge({ status, children }: { status: string; children?: React.ReactNode }) {
  const tone = GOOD.includes(status) ? "bg-good-soft text-good" : WARN.includes(status) ? "bg-warn-soft text-warn" : BAD.includes(status) ? "bg-bad-soft text-bad" : "bg-page text-muted";
  return <span className={cx("inline-flex rounded px-2 py-0.5 text-xs font-medium whitespace-nowrap", tone)}>{children ?? words(status)}</span>;
}
export function Card({ title, action, children, className, flush }: { title?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; className?: string; flush?: boolean }) {
  return (
    <section className={cx("card min-w-0", className)}>
      {(title || action) && (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 px-5 pt-5 sm:px-6">
          {title && <h2 className="text-lg font-semibold">{title}</h2>}
          {action}
        </div>
      )}
      <div className={flush ? "pt-4" : "p-5 sm:p-6"}>{children}</div>
    </section>
  );
}
export const PageHeader = ({ title, intro, children }: { title: string; intro?: string; children?: React.ReactNode }) => (
  <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
    <div className="min-w-0">
      <h1 className="text-2xl font-semibold">{title}</h1>
      {intro && <p className="mt-1 max-w-2xl text-sm text-muted">{intro}</p>}
    </div>
    {children}
  </div>
);
const TINTS = { blue: "bg-brand-soft text-brand", green: "bg-good-soft text-good", amber: "bg-warn-soft text-warn", red: "bg-bad-soft text-bad" };
export function Stat({ label, value, note, icon: Icon, tint = "blue", href }: { label: string; value: React.ReactNode; note?: React.ReactNode; icon: LucideIcon; tint?: keyof typeof TINTS; href?: string }) {
  const body = (
    <>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[13px] font-medium text-muted">{label}</div>
          <div className="mt-1.5 text-xl font-semibold break-words xl:text-2xl">{value}</div>
        </div>
        <span className={cx("flex size-10 shrink-0 items-center justify-center rounded-xl", TINTS[tint])}><Icon className="size-5" aria-hidden /></span>
      </div>
      {note && <div className="mt-2.5 text-[13px] text-muted">{note}</div>}
    </>
  );
  return href ? <Link href={href} className="card block p-4 transition-shadow hover:shadow-lg sm:p-5">{body}</Link> : <div className="card p-4 sm:p-5">{body}</div>;
}
export const Details = ({ items }: { items: [string, React.ReactNode][] }) => (
  <dl className="divide-y divide-line text-sm">
    {items.map(([k, v]) => (
      <div key={k} className="flex flex-wrap justify-between gap-x-6 gap-y-0.5 py-2.5">
        <dt className="text-muted">{k}</dt>
        <dd className="min-w-0 text-right font-medium [overflow-wrap:anywhere]">{v || "Not provided"}</dd>
      </div>
    ))}
  </dl>
);
export function CopyValue({ value }: { value: string }) {
  const [done, setDone] = useState(false);
  return (
    <span className="inline-flex max-w-full items-center gap-1">
      <span className="min-w-0 [overflow-wrap:anywhere]">{value}</span>
      <button type="button" aria-label={done ? "Copied" : "Copy"} className="flex size-8 shrink-0 items-center justify-center rounded text-brand hover:bg-brand-soft"
        onClick={() => navigator.clipboard.writeText(value).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); })}>
        {done ? <Check className="size-4 text-good" /> : <Copy className="size-4" />}
      </button>
    </span>
  );
}
export const Notice = ({ tone = "info", children }: { tone?: "info" | "warn" | "bad" | "good"; children: React.ReactNode }) => (
  <div className={cx("rounded-md px-4 py-3 text-sm", { info: "bg-brand-soft text-brand-dark", warn: "bg-warn-soft text-warn", bad: "bg-bad-soft text-bad", good: "bg-good-soft text-good" }[tone])}>{children}</div>
);
export const Empty = ({ title, children }: { title: string; children?: React.ReactNode }) => (
  <div className="px-5 py-12 text-center">
    <p className="font-medium">{title}</p>
    {children && <div className="mx-auto mt-1.5 max-w-sm text-sm text-muted">{children}</div>}
  </div>
);
/** Shows a placeholder while loading and a way back when a request fails. */
export function Load<T>({ q, children }: { q: { data?: T; error?: ApiFail; mutate: () => unknown }; children: (d: T) => React.ReactNode }) {
  if (q.data !== undefined) return <>{children(q.data)}</>;
  if (q.error) return <div className="card"><Empty title="This could not be loaded"><p>{q.error.message}</p><Button small variant="secondary" className="mt-4" onClick={() => q.mutate()}>Try again</Button></Empty></div>;
  return <div role="status" aria-label="Loading" className="space-y-4">{[0, 1, 2].map((i) => <div key={i} className="h-24 animate-pulse rounded-lg bg-line/70" />)}</div>;
}

// ---------------------------------------------------------------- Tables (cards on phones)
export type Column<T> = { label: string; cell: (row: T) => React.ReactNode; right?: boolean };
export function DataTable<T extends { id: string | number }>({ rows, columns, empty, onRow }: { rows: T[]; columns: Column<T>[]; empty: React.ReactNode; onRow?: (row: T) => void }) {
  if (!rows.length) return typeof empty === "string" ? <Empty title={empty} /> : <>{empty}</>;
  const [first, ...rest] = columns;
  return (
    <>
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-line text-[13px] text-muted">
              {columns.map((c) => <th key={c.label} scope="col" className={cx("px-3 py-3 font-medium first:pl-6 last:pr-6", c.right && "text-right")}>{c.label}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((r) => (
              <tr key={r.id} onClick={onRow && ((e) => { if (!(e.target as HTMLElement).closest("a,button")) onRow(r); })} className={cx(onRow && "cursor-pointer hover:bg-page/70")}>
                {columns.map((c, i) => (
                  <td key={c.label} className={cx("px-3 py-3.5 align-middle first:pl-6 last:pr-6", c.right && "text-right")}>
                    {onRow && i === 0 ? <button type="button" onClick={() => onRow(r)} className="text-left hover:text-brand">{c.cell(r)}</button> : c.cell(r)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="divide-y divide-line md:hidden">
        {rows.map((r) => {
          const body = (
            <>
              <div className="text-sm">{first.cell(r)}</div>
              <dl className="mt-2.5 space-y-1.5 text-sm">
                {rest.map((c) => (
                  <div key={c.label} className="flex items-center justify-between gap-4">
                    <dt className="shrink-0 text-[13px] text-muted">{c.label}</dt>
                    <dd className="min-w-0 text-right [overflow-wrap:anywhere]">{c.cell(r)}</dd>
                  </div>
                ))}
              </dl>
            </>
          );
          return <li key={r.id}>{onRow ? <button type="button" onClick={() => onRow(r)} className="block w-full px-5 py-4 text-left active:bg-page">{body}</button> : <div className="px-5 py-4">{body}</div>}</li>;
        })}
      </ul>
    </>
  );
}
export const Two = ({ top, bottom }: { top: React.ReactNode; bottom?: React.ReactNode }) => (
  <span className="block min-w-0"><span className="block font-medium [overflow-wrap:anywhere]">{top}</span><span className="block text-[13px] text-muted [overflow-wrap:anywhere]">{bottom}</span></span>
);
export function Pager({ data, onPage }: { data?: Paged<unknown>; onPage: (p: number) => void }) {
  if (!data || data.pages < 2) return null;
  return (
    <div className="flex items-center justify-between border-t border-line px-5 py-3 text-sm text-muted sm:px-6">
      <span>Page {data.page} of {data.pages}</span>
      <span className="flex gap-2">
        <Button small variant="secondary" aria-label="Previous page" disabled={data.page <= 1} onClick={() => onPage(data.page - 1)}><ChevronLeft className="size-4" /></Button>
        <Button small variant="secondary" aria-label="Next page" disabled={data.page >= data.pages} onClick={() => onPage(data.page + 1)}><ChevronRight className="size-4" /></Button>
      </span>
    </div>
  );
}
export function Tabs<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: [T, string][]; label: string }) {
  return (
    <div role="group" aria-label={label} className="-mx-1 flex max-w-full gap-1 overflow-x-auto p-1">
      {options.map(([v, l]) => (
        <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)} className={cx("min-h-9 rounded-md px-3 text-[13px] font-medium whitespace-nowrap transition-colors", v === value ? "bg-brand text-white" : "text-muted hover:bg-page hover:text-ink")}>{l}</button>
      ))}
    </div>
  );
}
export function SearchBox({ onSearch, placeholder }: { onSearch: (q: string) => void; placeholder: string }) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  return (
    <div className="relative w-full sm:w-72">
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden />
      <input type="search" aria-label={placeholder} placeholder={placeholder} className="input pl-9!" onChange={(e) => { const v = e.target.value; clearTimeout(timer.current); timer.current = setTimeout(() => onSearch(v), 300); }} />
    </div>
  );
}

// ---------------------------------------------------------------- Dialogs
export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = ""; d.close(); };
  }, []);
  return (
    <dialog ref={ref} aria-labelledby={id} onCancel={(e) => { if (e.target === ref.current) { e.preventDefault(); onClose(); } }}
      className={cx("m-auto mb-0 max-h-[92dvh] w-full max-w-none rounded-t-xl bg-white text-ink shadow-2xl sm:mb-auto sm:w-[calc(100%-3rem)] sm:rounded-xl", wide ? "sm:max-w-3xl" : "sm:max-w-lg")}>
      <div className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-line bg-white px-5 py-3.5 sm:px-6">
        <h2 id={id} className="text-lg font-semibold">{title}</h2>
        <button type="button" onClick={onClose} aria-label="Close" className="-mr-2 flex size-10 items-center justify-center rounded-md text-muted hover:bg-page"><X className="size-5" /></button>
      </div>
      <div className="p-5 sm:p-6">{children}</div>
    </dialog>
  );
}
