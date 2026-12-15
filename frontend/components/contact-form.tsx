"use client";
import { useState } from "react";
import { api, useForm } from "@/lib/api";
import { Button, FormError, Input, Notice, Textarea } from "./ui";

export function ContactForm() {
  const [ref, setRef] = useState("");
  const f = useForm(async (v) => setRef((await api<{ reference: string }>("/public/contact", "POST", v)).reference));
  if (ref) return <Notice tone="good">Thank you. Your message was received. Your reference is {ref}, and we will reply by email.</Notice>;
  return (
    <form method="post" onSubmit={f.onSubmit} noValidate className="space-y-5">
      <div className="grid gap-5 sm:grid-cols-2"><Input label="Your name" name="name" autoComplete="name" error={f.fields.name} /><Input label="Email" name="email" type="email" autoComplete="email" error={f.fields.email} /></div>
      <Input label="Subject" name="subject" error={f.fields.subject} />
      <Textarea label="Message" name="message" rows={6} error={f.fields.message} />
      <FormError error={f.error} />
      <Button type="submit" busy={f.busy}>Send message</Button>
    </form>
  );
}
