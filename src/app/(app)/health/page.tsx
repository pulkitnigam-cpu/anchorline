"use client";
import { usePoll } from "@/lib/hooks";
import { useTitle } from "@/lib/useTitle";
import { Skeleton } from "@/components/ui";
export default function Page() {
  useTitle("Health"); const { data } = usePoll<{ ok: boolean; checks: Record<string, string>; at: string }>("/api/health", 15000);
  if (!data) return <Skeleton className="h-40 w-full max-w-md" />;
  return <div className="max-w-md"><h1 className="flex items-center gap-2 text-[28px] font-semibold tracking-tight"><span className={`h-2.5 w-2.5 rounded-full ${data.ok ? "bg-up" : "bg-down"}`} />{data.ok ? "All systems normal" : "Attention needed"}</h1>
    <ul className="mt-6 divide-y divide-line border-y border-line">{Object.entries(data.checks).map(([k, v]) => <li key={k} className="flex justify-between py-2.5 text-[13px]"><span className="text-mute">{k}</span><span>{v}</span></li>)}</ul><p className="num mt-3 text-[12px] text-faint">{data.at}</p></div>;
}
