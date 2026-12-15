"use client";
import { createContext, useCallback, useContext, useRef, useState } from "react";
import { CircleAlert, CircleCheck } from "lucide-react";

type Tone = "good" | "bad";
const Ctx = createContext<(text: string, tone?: Tone) => void>(() => {});
export const useToast = () => useContext(Ctx);

export function Toaster({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<{ id: number; text: string; tone: Tone }[]>([]);
  const next = useRef(0);
  const push = useCallback((text: string, tone: Tone = "good") => {
    const id = next.current++;
    setItems((l) => [...l.slice(-2), { id, text, tone }]);
    setTimeout(() => setItems((l) => l.filter((t) => t.id !== id)), tone === "bad" ? 7000 : 4000);
  }, []);
  return (
    <Ctx.Provider value={push}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-4 bottom-20 z-50 flex flex-col items-center gap-2 sm:bottom-6">
        {items.map((t) => (
          <div key={t.id} className="flex max-w-md animate-[pop-in_0.2s_ease-out] items-start gap-2.5 rounded-lg bg-ink px-4 py-3 text-sm text-white shadow-lg">
            {t.tone === "good" ? <CircleCheck className="mt-0.5 size-4 shrink-0 text-emerald-400" /> : <CircleAlert className="mt-0.5 size-4 shrink-0 text-red-400" />}
            {t.text}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
