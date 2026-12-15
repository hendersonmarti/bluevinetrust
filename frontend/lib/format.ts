export const money = (cents: number | null | undefined) =>
  ((cents ?? 0) / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
export const compactMoney = (cents: number) =>
  (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 });
/** "1,250.50" -> 125050. Anything odd is passed on so the server can explain the problem. */
export function toCents(v: string | undefined) {
  const s = (v ?? "").replace(/[,\s$]/g, "");
  if (!s) return undefined;
  return /^-?\d+(\.\d{1,2})?$/.test(s) ? Math.round(Number(s) * 100) : Number(s) * 100;
}
export const fromCents = (c: number | null | undefined) => (c == null ? "" : (c / 100).toFixed(2).replace(/\.00$/, ""));
export const date = (d: string | null | undefined) => (d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "Not set");
export const dateTime = (d: string | null | undefined) =>
  d ? new Date(d).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "Not set";
export const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

const WORDS: Record<string, string> = {
  awaiting_payment: "Awaiting payment", submitted: "Being verified", pending_payment: "Awaiting payment", pending_approval: "Awaiting approval",
  completed: "Completed", none: "Not verified", deposit_reversal: "Deposit correction", investment_refund: "Investment refund", principal_return: "Principal returned",
  return: "Return", return_held: "Return added", earnings_release: "Returns released", withdrawal_request: "Withdrawal set aside", withdrawal_release: "Withdrawal returned", withdrawal_paid: "Withdrawal paid",
  drivers_licence: "Driver's licence", voters_card: "Voter's card", national_id: "National ID", bsc: "BNB Smart Chain", "super_admin": "Super admin",
};
export const label = (s: string) => WORDS[s] ?? (s.charAt(0).toUpperCase() + s.slice(1)).replace(/_/g, " ");

/** Effect of a ledger entry on the available balance. */
export const direction = (kind: string) =>
  ["deposit", "return", "return_held", "principal_return", "investment_refund", "withdrawal_release"].includes(kind) ? 1 : ["deposit_reversal", "investment", "withdrawal_request", "loss"].includes(kind) ? -1 : 0;

export type Period = "daily" | "weekly" | "monthly" | "end";
export type PlanTerms = { name: string; summary: string; duration_days: number; return_model: "variable" | "fixed"; return_period?: Period; return_bps: number; risk_level: "low" | "medium" | "high"; risk_note: string; terms: string };
export type Plan = PlanTerms & { id: string; description: string; min_cents: number; max_cents: number; image_file_id: string | null; is_active: boolean };
type Rate = Pick<PlanTerms, "return_model" | "return_period" | "return_bps" | "duration_days">;
const PERIOD_DAYS: Record<string, number> = { daily: 1, weekly: 7, monthly: 30 };
/** Plans without a schedule pay once, so their rate already covers the whole term. */
export const isPeriodic = (p: Pick<PlanTerms, "return_period">) => Boolean(p.return_period && p.return_period !== "end");
export const totalPercent = (p: Omit<Rate, "return_model">) => (p.return_bps / 100) * (isPeriodic(p) ? p.duration_days / PERIOD_DAYS[p.return_period!] : 1);
export const percent = (n: number, digits = 2) => `${n.toLocaleString("en-US", { maximumFractionDigits: digits })}%`;
export const rate = (p: Pick<PlanTerms, "return_bps" | "return_period">) => `${percent(p.return_bps / 100, 4)}${isPeriodic(p) ? ` ${p.return_period}` : ""}`;
export const rateLabel = (p: Rate) => `${p.return_model === "fixed" ? "Contract rate" : "Target return"}${isPeriodic(p) ? `, ${percent(totalPercent(p))} over ${days(p.duration_days)}` : " over the term"}`;
export const whenAdded = (p: Pick<PlanTerms, "return_period">) => ({ daily: "Every day", weekly: "Every week", monthly: "Every 30 days" } as Record<string, string>)[p.return_period ?? ""] ?? "When the plan ends";
export const progress = (start: string | null, end: string | null) => {
  if (!start || !end) return 0;
  const [a, b] = [Date.parse(start), Date.parse(end)];
  return Math.max(0, Math.min(100, ((Date.now() - a) / (b - a)) * 100));
};
export type Paged<T> = { items: T[]; page: number; pages: number; total: number };
export type LedgerRow = { id: string; reference: string; kind: string; amount_cents: number; description: string; created_at: string; source_reference?: string };
