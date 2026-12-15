import Link from "next/link";
import { Logo } from "@/components/logo";
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col items-center bg-page px-4 py-8 sm:py-12">
      <Link href="/" aria-label="Bluevine Trust home"><Logo /></Link>
      <main className="card mt-8 w-full max-w-md p-6 sm:p-8">{children}</main>
    </div>
  );
}
