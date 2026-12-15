"use client";
import { Button } from "@/components/ui";
export default function ErrorPage({ retry }: { error: Error; retry: () => void }) {
  return <main className="flex min-h-[70dvh] flex-col items-center justify-center gap-4 px-4 text-center"><h1 className="text-2xl font-semibold">Something went wrong</h1><p className="text-muted">Your money and records are not affected. Please try again.</p><Button onClick={() => retry()}>Try again</Button></main>;
}
