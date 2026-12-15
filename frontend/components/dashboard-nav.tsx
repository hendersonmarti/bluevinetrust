"use client";
import { ArrowDownToLine, ArrowUpFromLine, Bell, ChartLine, LayoutGrid, LifeBuoy, ReceiptText, Settings, Sprout, UserRound } from "lucide-react";
import { Shell, type NavItem } from "./shell";

const ITEMS: NavItem[] = [
  { href: "/dashboard", label: "Overview", icon: LayoutGrid, tab: "Overview" },
  { href: "/dashboard/investments", label: "My investments", icon: ChartLine, tab: "Invested" },
  { href: "/dashboard/plans", label: "Investment plans", icon: Sprout, tab: "Plans" },
  { href: "/dashboard/deposit", label: "Deposit", icon: ArrowDownToLine, tab: "Deposit" },
  { href: "/dashboard/withdraw", label: "Withdraw", icon: ArrowUpFromLine, tab: "Withdraw" },
  { href: "/dashboard/transactions", label: "Transactions", icon: ReceiptText },
  { href: "/dashboard/notifications", label: "Notifications", icon: Bell },
  { href: "/dashboard/profile", label: "Profile", icon: UserRound },
  { href: "/dashboard/support", label: "Support", icon: LifeBuoy },
  { href: "/dashboard/settings", label: "Settings", icon: Settings },
];
export const CustomerShell = ({ children }: { children: React.ReactNode }) => <Shell area="customer" items={ITEMS}>{children}</Shell>;
