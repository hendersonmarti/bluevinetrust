"use client";
import { useState } from "react";
import { Trash2 } from "lucide-react";
import { useToast } from "@/components/toast";
import { Button, Card, FormError, Input, Load, PageHeader, Textarea } from "@/components/ui";
import { api, reload, useApi, useForm } from "@/lib/api";
import type { Site } from "@/lib/server";
type Content = Site["content"];
const PAGES = [["about", "About page"], ["risk", "Risk disclosure"], ["terms", "Terms and conditions"], ["privacy", "Privacy policy"], ["withdrawal_policy", "Withdrawal policy"]] as const;
export default function Website() {
  const q = useApi<Content>("/admin/content");
  return <><PageHeader title="Website" intro="Changes appear on the public website within a minute." /><Load q={q}>{(c) => <Editor c={c} />}</Load></>;
}
function Editor({ c }: { c: Content }) {
  const toast = useToast();
  const [faqs, setFaqs] = useState(() => c.faqs.map((f, id) => ({ ...f, id })));
  const f = useForm(async (v) => {
    const pick = Object.fromEntries(["hero_title", "hero_subtitle", ...PAGES.map(([k]) => k)].map((k) => [k, v[k]]));
    await api("/admin/content", "PUT", { ...pick, faqs: faqs.map((x) => ({ q: v[`q${x.id}`], a: v[`a${x.id}`] })) });
    toast("Website updated."); await reload();
  });
  return (
    <form method="post" onSubmit={f.onSubmit} noValidate className="space-y-5">
      <Card title="Home page"><div className="space-y-5"><Input label="Headline" name="hero_title" defaultValue={c.hero_title} error={f.fields.hero_title} /><Textarea label="Introduction" name="hero_subtitle" rows={2} defaultValue={c.hero_subtitle} error={f.fields.hero_subtitle} /></div></Card>
      <Card title="Questions and answers" action={<Button small variant="secondary" onClick={() => setFaqs([...faqs, { q: "", a: "", id: Date.now() }])}>Add question</Button>}>
        <ul className="space-y-6">{faqs.map((x, i) => <li key={x.id} className="flex items-start gap-2"><div className="min-w-0 flex-1 space-y-3"><Input label={`Question ${i + 1}`} name={`q${x.id}`} defaultValue={x.q} error={f.fields[`faqs.${i}.q`]} /><Textarea label="Answer" name={`a${x.id}`} rows={2} defaultValue={x.a} error={f.fields[`faqs.${i}.a`]} /></div><button type="button" aria-label={`Remove question ${i + 1}`} onClick={() => setFaqs(faqs.filter((y) => y.id !== x.id))} className="mt-6 flex size-11 items-center justify-center rounded-md text-muted hover:bg-bad-soft hover:text-bad"><Trash2 className="size-4" /></button></li>)}</ul>
      </Card>
      <Card title="Pages"><p className="mb-5 text-sm text-muted">Start a line with ## to make it a heading. Have the legal pages reviewed by a lawyer before launch.</p><div className="space-y-5">{PAGES.map(([k, l]) => <Textarea key={k} label={l} name={k} rows={9} defaultValue={c[k]} error={f.fields[k]} />)}</div></Card>
      <FormError error={f.error} />
      <Button type="submit" busy={f.busy}>Save website</Button>
    </form>
  );
}
