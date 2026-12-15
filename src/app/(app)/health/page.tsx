"use client";
import { usePoll } from "@/lib/hooks";
import { useTitle } from "@/lib/useTitle";
import { Icon, Skeleton } from "@/components/ui";
export default function Page() {
  useTitle("Health"); const { data } = usePoll<{ ok: boolean; checks: Record<string, string>; at: string }>("/api/health", 15000);
  if (!data) return <Skeleton className="h-52 w-full max-w-xl !rounded-[var(--r-2)]" />;
  return <div className="max-w-xl"><div className="card card-hero">
    <div className="flex items-center gap-4 border-b border-line p-6"><span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${data.ok ? "bg-[var(--up-soft)] text-[var(--up-text)]" : "bg-[var(--down-soft)] text-[var(--down-text)]"}`}><Icon n={data.ok ? "check" : "alert"} size={20} /></span><h1 className="text-[26px] font-semibold leading-tight tracking-tight">{data.ok ? "All systems normal" : "Attention needed"}</h1></div>
    <ul className="divide-y divide-line">{Object.entries(data.checks).map(([k, v]) => <li key={k} className="flex items-center justify-between gap-4 px-6 py-3.5 text-[13px]"><span className="text-mute">{k}</span><span className="font-medium">{v}</span></li>)}</ul></div>
    <p className="num mt-3 text-[12px] text-faint">{data.at}</p></div>;
}
