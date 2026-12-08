import { ArrowLeft } from "lucide-react";
import { useMarket } from "../hooks/queries";
import { ActivityFeed } from "./ActivityFeed";
import { BetTicket } from "./BetTicket";
import { GuardPanel } from "./GuardPanel";
import { MarketHeader } from "./MarketHeader";
import { PositionCard } from "./PositionCard";
import { RolePanel } from "./RolePanel";
import { Button } from "./ui/Button";
import { Card } from "./ui/Card";
import { Skeleton } from "./ui/Skeleton";

export function MarketDetail({ address, onBack }: { address: string; onBack: () => void }) {
  const market = useMarket(address);

  if (market.isPending)
    return (
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-5"><Skeleton className="h-56 rounded-2xl" /><Skeleton className="h-72 rounded-2xl" /></div>
        <Skeleton className="h-96 rounded-2xl" />
      </div>
    );

  if (!market.data)
    return (
      <Card className="p-10 text-center">
        <h2 className="font-semibold">{market.isError ? "Couldn't load this market" : "Market not found"}</h2>
        <p className="mt-1 text-sm text-muted">{market.isError ? "The RPC request failed. It will retry automatically." : "No Guarded PM market exists at this address on devnet."}</p>
        <Button variant="secondary" className="mt-5" icon={<ArrowLeft className="size-4" />} onClick={onBack}>All markets</Button>
      </Card>
    );

  const m = market.data;
  // One flat grid so small screens read header → ticket → guards → activity,
  // while wide screens pin the ticket column to the right.
  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px] xl:grid-rows-[auto_auto_1fr]">
      <button type="button" onClick={onBack} className="flex items-center gap-1.5 text-sm text-muted hover:text-fg lg:hidden">
        <ArrowLeft className="size-4" /> All markets
      </button>
      <div className="min-w-0 xl:col-start-1 xl:row-start-1"><MarketHeader m={m} /></div>
      <div className="space-y-5 xl:sticky xl:top-[84px] xl:col-start-2 xl:row-span-3 xl:row-start-1 xl:self-start">
        <BetTicket m={m} />
        <PositionCard m={m} />
        <RolePanel m={m} />
      </div>
      <div className="min-w-0 xl:col-start-1 xl:row-start-2"><GuardPanel m={m} /></div>
      <div className="min-w-0 xl:col-start-1 xl:row-start-3"><ActivityFeed market={m.address} /></div>
    </div>
  );
}
