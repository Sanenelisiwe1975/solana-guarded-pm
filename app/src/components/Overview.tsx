import { Gauge, Hourglass, Plus, Scale, ShieldCheck } from "lucide-react";
import { Button } from "./ui/Button";
import { Card } from "./ui/Card";
import { explorerUrl } from "../config";
import { PROGRAM_ID } from "../lib/program";

const GUARDS = [
  { icon: Scale, title: "Anti-whale cap", text: "Once the pool is meaningful, no single bet can exceed a set share of it." },
  { icon: Hourglass, title: "Cool-down", text: "Large bets are refused in the final minutes, so nobody can flip the pool at the buzzer." },
  { icon: ShieldCheck, title: "Guardian", text: "Can pause and void. Can never resolve a market or move a single lamport." },
  { icon: Gauge, title: "Dispute window", text: "Claims wait after resolution, so a bad result can be voided before money leaves." },
];

export function Overview({ onCreate }: { onCreate: () => void }) {
  return (
    <Card className="overflow-hidden">
      <div className="relative px-6 py-10 sm:px-10 sm:py-14">
        <div className="pointer-events-none absolute -top-24 -right-24 size-72 rounded-full bg-accent/20 blur-3xl" aria-hidden />
        <p className="text-xs font-semibold tracking-wider text-accent-strong uppercase">Solana · Parimutuel</p>
        <h1 className="mt-3 max-w-xl text-3xl font-semibold tracking-tight text-balance sm:text-4xl">Prediction markets with circuit breakers built in.</h1>
        <p className="mt-4 max-w-xl text-muted text-pretty">
          The safety rules live inside the program, not the front-end. Whale bets and late manipulation are refused on-chain,
          and every market settles with a dispute window.
        </p>
        <div className="mt-7 flex flex-wrap items-center gap-3">
          <Button size="lg" icon={<Plus className="size-4" />} onClick={onCreate}>Create a market</Button>
          <a href={explorerUrl("address", PROGRAM_ID.toBase58())} target="_blank" rel="noopener noreferrer" className="text-sm text-muted hover:text-fg hover:underline">View program on Explorer ↗</a>
        </div>
      </div>
      <div className="grid border-t border-line sm:grid-cols-2 xl:grid-cols-4">
        {GUARDS.map(({ icon: Icon, title, text }) => (
          <div key={title} className="border-line p-6 not-last:border-b sm:[&:nth-child(odd)]:border-r xl:border-b-0 xl:not-last:border-r">
            <Icon className="size-5 text-accent-strong" aria-hidden />
            <h3 className="mt-3 text-sm font-semibold">{title}</h3>
            <p className="mt-1.5 text-[13px] leading-relaxed text-muted">{text}</p>
          </div>
        ))}
      </div>
    </Card>
  );
}
