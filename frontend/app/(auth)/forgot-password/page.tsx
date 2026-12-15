import type { Metadata } from "next";
import { Forgot } from "@/components/auth-forms";
export const metadata: Metadata = { title: "Reset password" };
export default function Page() { return <Forgot />; }
