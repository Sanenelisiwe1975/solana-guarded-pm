import { Gauge, Hourglass, ShieldCheck, Scale } from "lucide-react";
import type { ReactNode } from "react";
import { useNow } from "../hooks/ChainClock";
import { formatDuration, formatPct, formatSol, formatSpan } from "../lib/format";
import { cooldownStart, disputeEnd, guardStatuses, shareCap, totalPool, type GuardInfo, type GuardStatus, type MarketView } from "../lib/market";
import { Card, CardBody, CardHeader } from "./ui/Card";
import { cn } from "./ui/cn";

const STATUS: Record<GuardStatus, { label: string; cls: string; bar: string }> = {
  idle: { label: "Standby", cls: "text-faint", bar: "bg-faint" },
  armed: { label: "Armed", cls: "text-yes", bar: "bg-yes" },
  active: { label: "Enforcing", cls: "text-warn", bar: "bg-warn" },
  passed: { label: "Done", cls: "text-faint", bar: "bg-faint" },
};

export function GuardPanel({ m }: { m: MarketView }) {
  const now = useNow();
  const guards = guardStatuses(m, now);
  const byId = Object.fromEntries(guards.map((g) => [g.id, g])) as Record<GuardInfo["id"], GuardInfo>;
  const cap = shareCap(m);
  const total = totalPool(m);

  return (
    <Card>
      <CardHeader title="Circuit breakers" icon={<ShieldCheck className="size-4" />} action={<span className="text-xs text-faint">Enforced by the program, not this page</span>} />
      <CardBody className="grid gap-3 sm:grid-cols-2">
        <Guard g={byId.shareCap} icon={<Scale className="size-4" />} title="Anti-whale cap"
          rule={`One bet ≤ ${formatPct(m.maxBetShareBps)} of the pool, once it holds ${formatSol(m.minPoolForShareCap)}.`}
          detail={
            byId.shareCap.status === "passed" ? "Betting has closed."
            : cap !== null ? <>Max bet right now: <b className="text-fg">{formatSol(cap)}</b></>
            : <>Arms at {formatSol(m.minPoolForShareCap)}, pool is {formatSol(total)}</>
          } />
        <Guard g={byId.cooldown} icon={<Hourglass className="size-4" />} title="Cool-down"
          rule={`Bets over ${formatSol(m.cooldownMaxBet)} are refused in the last ${formatSpan(m.cooldownSecs)} before close.`}
          detail={
            byId.cooldown.status === "active" ? <>Large bets refused for <b className="text-fg tabular">{formatDuration(m.closeTs - now)}</b></>
            : byId.cooldown.status === "armed" ? <>Starts in <span className="tabular">{formatDuration(cooldownStart(m) - now)}</span></>
            : "Betting has closed."
          } />
        <Guard g={byId.guardian} icon={<ShieldCheck className="size-4" />} title="Guardian"
          rule="Can pause, unpause and void. Can never resolve or move funds."
          detail={byId.guardian.status === "active" ? "Market is paused: no bets until the guardian unpauses." : byId.guardian.status === "passed" ? "Market is settled." : "Standing by."} />
        <Guard g={byId.dispute} icon={<Gauge className="size-4" />} title="Dispute window"
          rule={`Claims open ${formatSpan(m.disputeSecs)} after resolution; the guardian can void in between.`}
          detail={
            byId.dispute.status === "active" ? <>Claims locked for <b className="text-fg tabular">{formatDuration(disputeEnd(m) - now)}</b></>
            : byId.dispute.status === "passed" ? "Passed. Claims are open."
            : "Starts when the market is resolved."
          } />
      </CardBody>
    </Card>
  );
}

function Guard({ g, icon, title, rule, detail }: { g: GuardInfo; icon: ReactNode; title: string; rule: string; detail: ReactNode }) {
  const s = STATUS[g.status];
  return (
    <div className={cn("rounded-xl border p-4 transition-colors", g.status === "active" ? "border-warn/40 bg-warn/[0.04]" : "border-line bg-surface-2/50")}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <span className={cn("grid size-7 place-items-center rounded-lg bg-surface-3", s.cls)}>{icon}</span>
          {title}
        </div>
        <span className={cn("text-[11px] font-semibold tracking-wide uppercase", s.cls)}>{s.label}</span>
      </div>
      <p className="mt-3 text-[13px] leading-relaxed text-muted">{rule}</p>
      <p className="mt-2 text-[13px] text-muted">{detail}</p>
      {g.progress !== undefined && g.status !== "passed" && (
        <div className="mt-3 h-1 overflow-hidden rounded-full bg-surface-3">
          <div className={cn("h-full rounded-full transition-[width] duration-1000 ease-linear", s.bar)} style={{ width: `${g.progress * 100}%` }} />
        </div>
      )}
    </div>
  );
}
