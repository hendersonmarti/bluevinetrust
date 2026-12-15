import type { Plan } from "./format";

const backend = (process.env.BACKEND_URL || "http://localhost:4200").replace(/\/$/, "");
/** Public data for the website. Returns null if the API is down so pages still render. */
async function get<T>(path: string): Promise<T | null> {
  try {
    const r = await fetch(`${backend}/api/public${path}`, { next: { revalidate: 30 }, signal: AbortSignal.timeout(8000) });
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  }
}
export type Site = {
  content: { hero_title: string; hero_subtitle: string; about: string; terms: string; privacy: string; withdrawal_policy: string; risk: string; faqs: { q: string; a: string }[] };
  settings: { accepting_funds: boolean; min_withdrawal_cents: number; legal_entity: string; registration_number: string; support_email: string; support_phone: string; office_address: string };
};
export const getSite = () => get<Site>("/site");
export const getPlans = async () => (await get<Plan[]>("/plans")) ?? [];
export const getPlan = (id: string) => get<Plan>(`/plans/${encodeURIComponent(id)}`);
