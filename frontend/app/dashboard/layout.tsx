import type { Metadata } from "next";
import { CustomerShell } from "@/components/dashboard-nav";
export const metadata: Metadata = { title: "Dashboard", robots: { index: false } };
export default function Layout({ children }: { children: React.ReactNode }) { return <CustomerShell>{children}</CustomerShell>; }
