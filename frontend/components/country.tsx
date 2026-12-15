"use client";
import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { COUNTRIES, dialOf, fullNumber, splitNumber } from "@/lib/countries";
import { Field, Select } from "./ui";

export function CountrySelect({ saved = "", ...p }: { saved?: string } & Omit<React.ComponentProps<typeof Select>, "children" | "label">) {
  return (
    <Select label="Country" name="country" autoComplete="country-name" {...(p.value === undefined ? { defaultValue: saved } : {})} {...p}>
      <option value="" disabled>Select your country</option>
      {saved && !dialOf(saved) && <option>{saved}</option>}
      {COUNTRIES.map((c) => <option key={c.name}>{c.name}</option>)}
    </Select>
  );
}

/** Country and phone number together: choosing a country also sets the phone code, which can still be changed. */
export function CountryAndPhone({ country: saved = "", phone = "", errors }: { country?: string; phone?: string; errors: Record<string, string> }) {
  const [start] = useState(() => splitNumber(phone, saved));
  const [country, setCountry] = useState(saved);
  const [from, setFrom] = useState(start.from);
  const [number, setNumber] = useState(start.number);
  return (
    <>
      <CountrySelect saved={saved} value={country} onChange={(e) => { setCountry(e.target.value); setFrom(e.target.value); }} error={errors.country} />
      <Field label="Phone number" error={errors.phone}>
        {(a) => (
          <div className="flex gap-2">
            <div className="relative w-24 shrink-0 rounded-md focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-brand">
              <div aria-hidden className="input flex items-center justify-between gap-1">{dialOf(from) || "Code"}<ChevronDown className="size-4 text-muted" /></div>
              {/* The real list sits invisibly on top, so the box can stay short while the list shows full names. */}
              <select aria-label="Phone country code" value={dialOf(from) ? from : ""} onChange={(e) => setFrom(e.target.value)} className="absolute inset-0 size-full cursor-pointer text-base opacity-0">
                <option value="" disabled>Select a code</option>
                {COUNTRIES.map((c) => <option key={c.name} value={c.name}>{c.name} ({c.dial})</option>)}
              </select>
            </div>
            <input type="tel" autoComplete="tel-national" value={number} onChange={(e) => setNumber(e.target.value)} {...a} className="input min-w-0 flex-1" />
            <input type="hidden" name="phone" value={fullNumber(from, number)} />
          </div>
        )}
      </Field>
    </>
  );
}
