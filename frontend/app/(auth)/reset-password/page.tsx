import type { Metadata } from "next";
import { Suspense } from "react";
import { Reset } from "@/components/auth-forms";
export const metadata: Metadata = { title: "Choose a new password", referrer: "no-referrer" };
export default function Page() { return <Suspense><Reset /></Suspense>; }
