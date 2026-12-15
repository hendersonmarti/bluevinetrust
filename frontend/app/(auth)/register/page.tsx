import type { Metadata } from "next";
import { Suspense } from "react";
import { Register } from "@/components/auth-forms";
export const metadata: Metadata = { title: "Open account" };
export default function Page() { return <Suspense><Register /></Suspense>; }
