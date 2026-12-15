const bold = (line: string) => line.split(/\*\*(.+?)\*\*/).map((part, i) => (i % 2 ? <strong key={i} className="font-semibold text-ink">{part}</strong> : part));

/** Plain text from the admin editors. "## " starts a heading and **text** is bold. */
export function Prose({ text }: { text: string }) {
  return (
    <div className="max-w-[68ch] space-y-4 leading-relaxed text-ink/85">
      {text.split(/\n{1,}/).filter((l) => l.trim()).map((l, i) =>
        l.startsWith("## ") ? <h2 key={i} className="pt-5 text-xl font-semibold text-ink first:pt-0">{l.slice(3)}</h2> : <p key={i}>{bold(l)}</p>)}
    </div>
  );
}
