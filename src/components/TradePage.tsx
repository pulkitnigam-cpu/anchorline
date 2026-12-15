"use client";
import Link from "next/link";
import { TradeDetail } from "./TradeDetail";
import { useTitle } from "@/lib/useTitle";
export function TradePage({ id }: { id: number }) {
  useTitle(`Trade ${id}`);
  return <div className="max-w-[760px]"><Link href="/karthik?tab=history" className="mb-6 inline-block text-[12.5px] text-mute hover:text-ink">← All trades</Link><TradeDetail id={id} page /></div>;
}
