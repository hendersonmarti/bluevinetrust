import { direction, label, money, type LedgerRow } from "@/lib/format";
import { cx } from "./ui";
/** Amount with the sign it has for the customer. Returns and losses can also apply to money still invested. */
export function Signed({ row }: { row: Pick<LedgerRow, "kind" | "amount_cents"> }) {
  const d = direction(row.kind);
  return <span className={cx("font-medium whitespace-nowrap", d > 0 && "text-good", row.kind === "loss" && "text-bad")}>{d > 0 ? "+" : d < 0 ? "\u2212" : ""}{money(row.amount_cents)}</span>;
}
export const ledgerKinds = ["deposit", "investment", "return", "return_held", "loss", "principal_return", "earnings_release", "withdrawal_request", "withdrawal_paid", "withdrawal_release"].map((k) => [k, label(k)] as const);
