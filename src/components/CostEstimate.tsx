"use client";
import { Chip, Section } from "./ui";
import type { CostEstimate as Est } from "@/lib/types";

const usd = (v: number) => (v >= 1 ? "$" + v.toFixed(2) : v >= 0.01 ? "$" + v.toFixed(3) : "$" + v.toFixed(4));

export function CostEstimate({ e }: { e: Est }) {
  return (
    <Section title="Cost estimate" right={`${e.model} · ${e.pilotDays}-day pilot · ${e.targetTrades} trades`}>
      <div className="grid gap-8 lg:grid-cols-[1fr_1.25fr]">
        <div>
          <div className="mb-2 text-[12px] text-mute">Cost per step</div>
          <ul className="divide-y divide-line">
            {e.units.map((u) => (
              <li key={u.label} className="flex items-center justify-between gap-3 py-2.5 text-[13px]">
                <span className="flex items-center gap-2">{u.label}{u.basis === "assumed" && <Chip>assumed</Chip>}</span>
                <span className="num">{usd(u.usd)}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="scroll-x">
          <div className="mb-2 text-[12px] text-mute">Whole pilot, by news volume</div>
          <table className="w-full min-w-[420px] text-[13px]">
            <thead><tr className="th text-left"><th className="pb-2 font-medium">Scenario</th><th className="pb-2 text-right font-medium">Headlines a day</th><th className="pb-2 text-right font-medium">Per trade</th><th className="pb-2 text-right font-medium">Total</th></tr></thead>
            <tbody>{e.scenarios.map((s) => (
              <tr key={s.label} className="border-t border-line"><td className="py-2.5">{s.label}</td><td className="num py-2.5 text-right text-mute">{s.headlinesPerDay.toLocaleString("en-US")}</td><td className="num py-2.5 text-right">{usd(s.perTradeUsd)}</td><td className="num py-2.5 text-right font-medium">{usd(s.totalUsd)}</td></tr>
            ))}</tbody>
          </table>
        </div>
      </div>
      <ul className="mt-4 space-y-1 text-[12px] text-faint">{e.notes.map((n) => <li key={n}>{n}</li>)}</ul>
    </Section>
  );
}
