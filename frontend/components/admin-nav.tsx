"use client";
import { ArrowDownToLine, ArrowUpFromLine, ChartLine, CreditCard, FileChartColumn, Globe, History, KeyRound, LayoutGrid, LifeBuoy, Megaphone, Settings, ShieldCheck, Sprout, Users } from "lucide-react";
import { Shell, type NavItem } from "./shell";
const ITEMS: NavItem[] = [
  { href: "/admin", label: "Overview", icon: LayoutGrid },
  { href: "/admin/plans", label: "Investment plans", icon: Sprout, perm: "plans.read" },
  { href: "/admin/customers", label: "Customers", icon: Users, perm: "customers.read" },
  { href: "/admin/compliance", label: "KYC and AML", icon: ShieldCheck, perm: "compliance" },
  { href: "/admin/investments", label: "Investments", icon: ChartLine, perm: "investments.read" },
  { href: "/admin/deposits", label: "Deposits", icon: ArrowDownToLine, perm: "deposits.read" },
  { href: "/admin/withdrawals", label: "Withdrawals", icon: ArrowUpFromLine, perm: "withdrawals.read" },
  { href: "/admin/payment-methods", label: "Payment methods", icon: CreditCard, perm: "payment_methods.read" },
  { href: "/admin/notifications", label: "Notifications", icon: Megaphone, perm: "notifications" },
  { href: "/admin/reports", label: "Reports", icon: FileChartColumn, perm: "reports" },
  { href: "/admin/website", label: "Website", icon: Globe, perm: "content" },
  { href: "/admin/support", label: "Support", icon: LifeBuoy, perm: "support" },
  { href: "/admin/audit", label: "Activity log", icon: History, perm: "audit" },
  { href: "/admin/settings", label: "Settings", icon: Settings, perm: "settings" },
  { href: "/admin/account", label: "My account", icon: KeyRound },
];
export const AdminShell = ({ children }: { children: React.ReactNode }) => <Shell area="staff" items={ITEMS}>{children}</Shell>;
