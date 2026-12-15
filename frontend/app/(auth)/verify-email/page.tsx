import type { Metadata } from "next";
import { Suspense } from "react";
import { Verify } from "@/components/auth-forms";
export const metadata: Metadata = { title: "Confirm email", referrer: "no-referrer" };
export default function Page() { return <Suspense><Verify /></Suspense>; }
