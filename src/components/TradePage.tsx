"use client";
import Link from "next/link";
import { TradeDetail } from "./TradeDetail";
import { useTitle } from "@/lib/useTitle";
export function TradePage({ id }: { id: number }) {
  useTitle(`Trade ${id}`);
  return <div className="max-w-[780px]"><Link href="/karthik?tab=history" className="btn mb-5">← All trades</Link><div className="card p-6 sm:p-8"><TradeDetail id={id} page /></div></div>;
}
