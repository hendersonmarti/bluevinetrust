import { progress } from "@/lib/format";
export function Progress({ from, to }: { from: string | null; to: string | null }) {
  const p = progress(from, to);
  return <div role="progressbar" aria-label="Time elapsed" aria-valuenow={Math.round(p)} aria-valuemin={0} aria-valuemax={100} className="h-1.5 overflow-hidden rounded-full bg-brand-soft"><div className="h-full rounded-full bg-brand" style={{ width: `${p}%` }} /></div>;
}
