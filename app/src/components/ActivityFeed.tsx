import { useWallet } from "@solana/wallet-adapter-react";
import { Activity, Ban, CircleDollarSign, Gavel, OctagonAlert, Pause, Play, Plus, ShieldAlert, TrendingUp } from "lucide-react";
import type { ReactNode } from "react";
import { explorerUrl } from "../config";
import { useActivityLog } from "../hooks/ActivityLog";
import { useNow } from "../hooks/ChainClock";
import { useMarketActivity, type ChainActivity } from "../hooks/queries";
import { formatAgo, formatSol, shortAddress } from "../lib/format";
import { SIDE_LABEL } from "../lib/market";
import { Card, CardBody, CardHeader } from "./ui/Card";
import { cn } from "./ui/cn";
import { Skeleton } from "./ui/Skeleton";

interface Row {
  id: string;
  ts: number;
  icon: ReactNode;
  tone: string;
  text: ReactNode;
  sub?: string;
  sig?: string;
}

export function ActivityFeed({ market }: { market: string }) {
  const { items, isLoading, error } = useMarketActivity(market);
  const { attempts } = useActivityLog();
  const { publicKey } = useWallet();
  const now = useNow();
  const me = publicKey?.toBase58();
  const who = (a: string) => (a === me ? "You" : shortAddress(a));

  const chainRows: Row[] = items.map((a: ChainActivity) => {
    const base = { id: `${a.sig}-${a.kind}`, ts: a.ts, sig: a.sig };
    switch (a.kind) {
      case "created": return { ...base, icon: <Plus />, tone: "text-accent-strong", text: <>{who(a.actor)} created the market</> };
      case "bet": return { ...base, icon: <TrendingUp />, tone: a.side === 0 ? "text-yes" : "text-no",
        text: <>{who(a.actor)} bet <b className="text-fg">{formatSol(a.amount)}</b> on <span className={a.side === 0 ? "text-yes" : "text-no"}>{SIDE_LABEL[a.side]}</span></> };
      case "paused": return { ...base, icon: <Pause />, tone: "text-warn", text: "Guardian paused the market" };
      case "unpaused": return { ...base, icon: <Play />, tone: "text-yes", text: "Guardian unpaused the market" };
      case "resolved": return { ...base, icon: <Gavel />, tone: "text-accent-strong",
        text: a.voided ? <>Resolved {SIDE_LABEL[a.outcome]}, nobody backed it, so voided</> : <>Resolved <b className={a.outcome === 0 ? "text-yes" : "text-no"}>{SIDE_LABEL[a.outcome]}</b></> };
      case "voided": return { ...base, icon: <Ban />, tone: "text-no", text: "Guardian voided the market: stakes refundable" };
      case "claimed": return { ...base, icon: <CircleDollarSign />, tone: "text-accent-strong", text: <>{who(a.actor)} claimed <b className="text-fg">{formatSol(a.amount)}</b></> };
    }
  });

  const localRows: Row[] = attempts
    .filter((a) => a.market === market)
    .map((a) => ({
      id: a.id,
      ts: a.ts,
      icon: a.kind === "refused" ? <ShieldAlert /> : <OctagonAlert />,
      tone: a.kind === "refused" ? "text-warn" : "text-no",
      text: <><b className={a.kind === "refused" ? "text-warn" : "text-no"}>{a.title}</b>: {a.label} was refused</>,
      sub: `${a.message} · rejected in simulation, never reached the chain`,
    }));

  const rows = [...chainRows, ...localRows].sort((a, b) => b.ts - a.ts);

  return (
    <Card>
      <CardHeader title="Activity" icon={<Activity className="size-4" />} action={<span className="text-xs text-faint">Program events, newest first</span>} />
      <CardBody>
        {isLoading && rows.length === 0 ? (
          <div className="space-y-3">{Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-9" />)}</div>
        ) : rows.length === 0 ? (
          <p className="py-4 text-center text-sm text-faint">{error ? "Couldn't load activity." : "No activity yet."}</p>
        ) : (
          <ol className="relative space-y-1">
            {rows.map((r) => (
              <li key={r.id} className={cn("flex items-start gap-3 rounded-lg px-2 py-2", r.sub && "bg-warn/[0.04]")}>
                <span className={cn("mt-0.5 grid size-6 shrink-0 place-items-center rounded-md bg-surface-3 [&>svg]:size-3.5", r.tone)}>{r.icon}</span>
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] leading-snug text-muted">{r.text}</p>
                  {r.sub && <p className="mt-0.5 truncate text-xs text-faint" title={r.sub}>{r.sub}</p>}
                </div>
                <span className="shrink-0 text-xs text-faint tabular">
                  {r.sig ? (
                    <a href={explorerUrl("tx", r.sig)} target="_blank" rel="noopener noreferrer" className="hover:text-fg hover:underline">{formatAgo(r.ts, now)}</a>
                  ) : formatAgo(r.ts, now)}
                </span>
              </li>
            ))}
          </ol>
        )}
      </CardBody>
    </Card>
  );
}
