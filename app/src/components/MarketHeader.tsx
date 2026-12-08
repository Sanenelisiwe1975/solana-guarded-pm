import { useWallet } from "@solana/wallet-adapter-react";
import { Clock } from "lucide-react";
import { useNow } from "../hooks/ChainClock";
import { formatDuration, formatPct, formatSol } from "../lib/format";
import { cooldownStart, disputeEnd, getPhase, SIDE_LABEL, totalPool, yesShare, type MarketView } from "../lib/market";
import { PHASE_UI } from "./phase";
import { Address } from "./ui/Address";
import { Badge } from "./ui/Badge";
import { Card } from "./ui/Card";

function countdown(m: MarketView, now: number): { value: string; caption: string } {
  const phase = getPhase(m, now);
  switch (phase) {
    case "open":
      return { value: formatDuration(m.closeTs - now), caption: `until close · cool-down in ${formatDuration(cooldownStart(m) - now)}` };
    case "cooldown":
      return { value: formatDuration(m.closeTs - now), caption: "until close · large bets refused" };
    case "awaiting":
      return { value: "Closed", caption: "waiting for the resolver" };
    case "paused":
      return { value: "Paused", caption: "by the guardian" };
    case "dispute":
      return { value: formatDuration(disputeEnd(m) - now), caption: "until claims open" };
    case "claimable":
      return { value: `${SIDE_LABEL[m.outcome!]} won`, caption: "claims are open" };
    case "voided":
      return { value: "Voided", caption: "every stake is refundable" };
  }
}

export function MarketHeader({ m }: { m: MarketView }) {
  const now = useNow();
  const { publicKey } = useWallet();
  const me = publicKey?.toBase58();
  const phase = getPhase(m, now);
  const ui = PHASE_UI[phase];
  const cd = countdown(m, now);
  const yes = yesShare(m);
  const total = totalPool(m);
  const winner = m.state === "resolved" ? m.outcome : null;

  return (
    <Card className="p-5 sm:p-6">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={ui.tone} dot pulse={ui.live}>{ui.label}</Badge>
            {winner !== null && <Badge tone={winner === 0 ? "yes" : "no"}>Result: {SIDE_LABEL[winner]}</Badge>}
          </div>
          <h1 className="mt-3 text-xl font-semibold leading-tight tracking-tight text-balance sm:text-2xl">{m.question}</h1>
        </div>
        <div className="shrink-0 sm:text-right" aria-live="off">
          <div className="flex items-center gap-2 text-2xl font-semibold tabular sm:justify-end">
            {(phase === "open" || phase === "cooldown" || phase === "dispute") && <Clock className="size-5 text-faint" aria-hidden />}
            {cd.value}
          </div>
          <p className="mt-0.5 text-xs text-muted">{cd.caption}</p>
        </div>
      </div>

      <div className="mt-6">
        <div className="flex items-end justify-between text-sm tabular">
          <div>
            <div className="text-xs font-semibold text-yes">YES · {(yes * 100).toFixed(0)}%</div>
            <div className="mt-0.5 font-semibold">{formatSol(m.pool[0])}</div>
          </div>
          <div className="text-center">
            <div className="text-xs text-faint">Total pool</div>
            <div className="mt-0.5 font-semibold">{formatSol(total)}</div>
          </div>
          <div className="text-right">
            <div className="text-xs font-semibold text-no">NO · {((1 - yes) * 100).toFixed(0)}%</div>
            <div className="mt-0.5 font-semibold">{formatSol(m.pool[1])}</div>
          </div>
        </div>
        <div className="mt-3 flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-surface-3" role="img" aria-label={`YES ${(yes * 100).toFixed(0)} percent of the pool`}>
          {total > 0n && (
            <>
              <div className="rounded-l-full bg-yes transition-[width] duration-700" style={{ width: `${yes * 100}%` }} />
              <div className="flex-1 rounded-r-full bg-no" />
            </>
          )}
        </div>
      </div>

      <dl className="mt-5 flex flex-wrap gap-x-5 gap-y-2 border-t border-line pt-4 text-xs">
        <div className="flex items-center gap-1.5"><dt className="text-faint">Fee</dt><dd className="text-muted tabular">{formatPct(m.feeBps)}</dd></div>
        <div className="flex items-center gap-1.5"><dt className="text-faint">Closes</dt><dd className="text-muted tabular">{new Date(m.closeTs * 1000).toLocaleString()}</dd></div>
        <Address label="Market" value={m.address} />
        <Address label="Resolver" value={m.resolver} you={m.resolver === me} />
        <Address label="Guardian" value={m.guardian} you={m.guardian === me} />
      </dl>
    </Card>
  );
}
