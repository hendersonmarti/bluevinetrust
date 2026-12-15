import { direction, label, money, type LedgerRow } from "@/lib/format";
import { cx } from "./ui";
/** Amount with the sign it has on the available balance. Losses come off invested principal. */
export function Signed({ row }: { row: Pick<LedgerRow, "kind" | "amount_cents"> }) {
  const d = direction(row.kind);
  return <span className={cx("font-medium whitespace-nowrap", d > 0 && "text-good", row.kind === "loss" && "text-bad")}>{d > 0 ? "+" : d < 0 ? "\u2212" : ""}{money(row.amount_cents)}</span>;
}
export const ledgerKinds = ["deposit", "investment", "return", "loss", "principal_return", "withdrawal_request", "withdrawal_paid", "withdrawal_release"].map((k) => [k, label(k)] as const);
