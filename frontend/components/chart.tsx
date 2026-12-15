"use client";
import { useEffect, useId, useRef, useState } from "react";
import { compactMoney, money } from "@/lib/format";

export type Point = { label: string; title: string; value: number };

/** Round axis steps: 1, 2, 2.5 or 5 times a power of ten. */
function ticks(min: number, max: number) {
  const raw = (max - min) / 4 || 2500;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= raw)!;
  const lo = Math.floor(min / step) * step;
  const out = [lo];
  while (out.at(-1)! < max || out.length < 3) out.push(out.at(-1)! + step);
  return out;
}

export function AreaChart({ data, name, height = 270 }: { data: Point[]; name: string; height?: number }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const gradient = useId();
  useEffect(() => {
    if (!box.current) return;
    const o = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    o.observe(box.current);
    return () => o.disconnect();
  }, [table]);

  const values = data.map((d) => d.value);
  const axis = ticks(Math.min(0, ...values), Math.max(0, ...values));
  const [left, right, top, bottom] = [52, 16, 38, 30];
  const x = (i: number) => left + (i * (width - left - right)) / Math.max(1, data.length - 1);
  const y = (v: number) => top + (1 - (v - axis[0]) / (axis.at(-1)! - axis[0])) * (height - top - bottom);
  const line = data.map((d, i) => `${i ? "L" : "M"}${x(i)},${y(d.value)}`).join("");
  const every = Math.ceil((data.length * 38) / Math.max(1, width - left - right));
  const last = data.length - 1;
  const active = picked ?? last; // the latest point is labelled until you point at another
  const at = data[active];
  const flag = at ? money(at.value) : "";
  const flagW = flag.length * 7.2 + 20;
  const flagX = Math.max(left, Math.min(width - flagW, x(active) - flagW / 2));
  const move = (n: number) => setPicked(Math.max(0, Math.min(last, active + n)));

  return (
    <div>
      {table ? (
        <div className="max-h-[300px] overflow-y-auto">
          <table className="w-full text-sm">
            <caption className="sr-only">{name}</caption>
            <thead><tr className="border-b border-line text-left text-[13px] text-muted"><th scope="col" className="py-2 font-medium">Month</th><th scope="col" className="py-2 text-right font-medium">{name}</th></tr></thead>
            <tbody className="divide-y divide-line">{data.map((d) => <tr key={d.title}><td className="py-2">{d.title}</td><td className="py-2 text-right font-medium">{money(d.value)}</td></tr>)}</tbody>
          </table>
        </div>
      ) : (
        <div ref={box} style={{ height }} className="w-full">
          {width > 0 && at && (
            <svg width={width} height={height} tabIndex={0} role="img" aria-label={`${name} by month. ${at.title}: ${flag}. Use the arrow keys to read other months.`} className="block touch-pan-y"
              onPointerMove={(e) => { const px = e.clientX - e.currentTarget.getBoundingClientRect().left; setPicked(Math.max(0, Math.min(last, Math.round(((px - left) / (width - left - right)) * last)))); }}
              onPointerLeave={() => setPicked(null)} onBlur={() => setPicked(null)}
              onKeyDown={(e) => { if (e.key === "ArrowLeft") { e.preventDefault(); move(-1); } if (e.key === "ArrowRight") { e.preventDefault(); move(1); } }}>
              <defs><linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--color-brand)" stopOpacity="0.24" /><stop offset="1" stopColor="var(--color-brand)" stopOpacity="0.05" /></linearGradient></defs>
              {axis.map((t) => (
                <g key={t}>
                  <line x1={left} x2={width - right} y1={y(t)} y2={y(t)} stroke="var(--color-line)" />
                  <text x={left - 10} y={y(t) + 4} textAnchor="end" className="fill-muted text-[11px]">{compactMoney(t)}</text>
                </g>
              ))}
              {data.map((d, i) => (last - i) % every === 0 && <text key={d.title} x={x(i)} y={height - 8} textAnchor={i === last ? "end" : "middle"} dx={i === last ? 12 : 0} className="fill-muted text-[11px]">{d.label}</text>)}
              <path d={`${line}L${x(last)},${y(0)}L${x(0)},${y(0)}Z`} fill={`url(#${gradient})`} />
              <path d={line} fill="none" stroke="var(--color-brand)" strokeWidth="2" strokeLinejoin="round" />
              <line x1={x(active)} x2={x(active)} y1={y(at.value)} y2={height - bottom} stroke="var(--color-brand)" strokeOpacity="0.35" />
              {data.map((d, i) => <circle key={d.title} cx={x(i)} cy={y(d.value)} r={i === active ? 6 : 4} fill="var(--color-brand)" stroke="white" strokeWidth="2" />)}
              <g transform={`translate(${flagX},${Math.max(2, y(at.value) - 36)})`}>
                <rect width={flagW} height="24" rx="4" fill="var(--color-brand)" />
                <text x={flagW / 2} y="16.5" textAnchor="middle" className="fill-white text-xs font-semibold">{flag}</text>
              </g>
            </svg>
          )}
        </div>
      )}
      <div className="mt-2 flex items-center justify-between text-[13px] text-muted">
        <span>{table ? "" : at?.title}</span>
        <button type="button" onClick={() => setTable(!table)} className="min-h-8 font-medium text-brand hover:underline">{table ? "View as chart" : "View as table"}</button>
      </div>
    </div>
  );
}
