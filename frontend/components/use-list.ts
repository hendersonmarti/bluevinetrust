"use client";
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { useApi } from "@/lib/api";
import type { Paged } from "@/lib/format";
/** Paged admin list with a status filter (which can be preset in the link) and search. */
export function useList<T>(path: string, initial = "") {
  const preset = useSearchParams().get("status");
  const [status, setStatusRaw] = useState(preset ?? initial);
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const query = useApi<Paged<T>>(`${path}?status=${status}&q=${encodeURIComponent(q)}&page=${page}`);
  return { query, status, page, setPage, setStatus: (s: string) => { setStatusRaw(s); setPage(1); }, search: (s: string) => { setQ(s); setPage(1); } };
}
