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
  return: "Return", withdrawal_request: "Withdrawal set aside", withdrawal_release: "Withdrawal returned", withdrawal_paid: "Withdrawal paid",
  drivers_licence: "Driver's licence", voters_card: "Voter's card", national_id: "National ID", bsc: "BNB Smart Chain", "super_admin": "Super admin",
};
export const label = (s: string) => WORDS[s] ?? (s.charAt(0).toUpperCase() + s.slice(1)).replace(/_/g, " ");

/** Effect of a ledger entry on the available balance. */
export const direction = (kind: string) =>
  ["deposit", "return", "principal_return", "investment_refund", "withdrawal_release"].includes(kind) ? 1 : ["deposit_reversal", "investment", "withdrawal_request", "loss"].includes(kind) ? -1 : 0;

export type PlanTerms = { name: string; summary: string; duration_days: number; return_model: "variable" | "fixed"; return_bps: number; risk_level: "low" | "medium" | "high"; risk_note: string; terms: string };
export type Plan = PlanTerms & { id: string; description: string; min_cents: number; max_cents: number; image_file_id: string | null; is_active: boolean };
export const rate = (p: Pick<PlanTerms, "return_bps">) => `${p.return_bps / 100}%`;
export const rateLabel = (p: Pick<PlanTerms, "return_model">) => (p.return_model === "fixed" ? "Contract rate over the term" : "Target return over the term");
export const progress = (start: string | null, end: string | null) => {
  if (!start || !end) return 0;
  const [a, b] = [Date.parse(start), Date.parse(end)];
  return Math.max(0, Math.min(100, ((Date.now() - a) / (b - a)) * 100));
};
export type Paged<T> = { items: T[]; page: number; pages: number; total: number };
export type LedgerRow = { id: string; reference: string; kind: string; amount_cents: number; description: string; created_at: string; source_reference?: string };
