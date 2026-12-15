import { Logo } from "@/components/logo";
import { ButtonLink } from "@/components/ui";
export default function NotFound() {
  return <main className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-page px-4 text-center"><Logo /><h1 className="mt-4 text-2xl font-semibold">We could not find that page</h1><p className="text-muted">The link may be old, or the page may have moved.</p><ButtonLink href="/" className="mt-2">Go to the home page</ButtonLink></main>;
}
