import { Plus, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { useNow } from "../hooks/ChainClock";
import { useMarkets } from "../hooks/queries";
import { formatDuration, formatSol } from "../lib/format";
import { getPhase, isBettingPhase, totalPool, yesShare, type MarketView } from "../lib/market";
import { PHASE_UI } from "./phase";
import { Badge } from "./ui/Badge";
import { Button } from "./ui/Button";
import { cn } from "./ui/cn";
import { Skeleton } from "./ui/Skeleton";

type Filter = "all" | "live" | "settled" | "mine";
const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "live", label: "Live" },
  { id: "settled", label: "Settled" },
  { id: "mine", label: "Mine" },
];

export function MarketList({ selected, onSelect, onCreate }: { selected: string | null; onSelect: (a: string) => void; onCreate: () => void }) {
  const markets = useMarkets();
  const now = useNow();
  const { publicKey } = useWallet();
  const me = publicKey?.toBase58();
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (markets.data ?? []).filter((m) => {
      const p = getPhase(m, now);
      const live = isBettingPhase(p) || p === "awaiting" || p === "paused" || p === "dispute";
      if (filter === "live" && !live) return false;
      if (filter === "settled" && live) return false;
      if (filter === "mine" && ![m.creator, m.resolver, m.guardian].includes(me ?? "")) return false;
      return !q || m.question.toLowerCase().includes(q);
    });
  }, [markets.data, now, filter, query, me]);

  return (
    <aside className="flex min-h-0 flex-col rounded-2xl border border-line bg-surface">
      <div className="flex items-center justify-between px-4 pt-4">
        <h2 className="text-[13px] font-semibold text-muted">Markets</h2>
        <Button size="sm" variant="secondary" icon={<Plus className="size-3.5" />} onClick={onCreate}>
          New market
        </Button>
      </div>

      <div className="space-y-3 px-4 pt-3 pb-3">
        <label className="flex h-9 items-center gap-2 rounded-lg border border-line bg-bg px-3 focus-within:border-accent">
          <Search className="size-4 text-faint" aria-hidden />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search questions" className="w-full bg-transparent text-sm outline-none placeholder:text-faint" aria-label="Search markets" />
        </label>
        <div role="tablist" aria-label="Filter markets" className="grid grid-cols-4 rounded-lg bg-bg p-0.5">
          {FILTERS.map((f) => (
            <button key={f.id} type="button" role="tab" aria-selected={filter === f.id} onClick={() => setFilter(f.id)}
              className={cn("h-7 rounded-md text-xs font-semibold transition", filter === f.id ? "bg-surface-3 text-fg" : "text-faint hover:text-muted")}>
              {f.label}
            </button>
          ))}
        </div>
      </div>

      <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto px-2 pb-2">
        {markets.isPending &&
          Array.from({ length: 4 }, (_, i) => (
            <li key={i} className="space-y-2 rounded-xl p-3">
              <Skeleton className="h-4 w-4/5" />
              <Skeleton className="h-3 w-1/2" />
            </li>
          ))}
        {markets.isError && <li className="px-3 py-6 text-center text-sm text-no">Couldn't load markets. Retrying…</li>}
        {markets.isSuccess && visible.length === 0 && (
          <li className="px-3 py-8 text-center text-sm text-faint">
            {filter === "mine" && !me ? "Connect a wallet to see your markets." : "No markets here yet."}
          </li>
        )}
        {visible.map((m) => (
          <MarketRow key={m.address} m={m} now={now} active={m.address === selected} onSelect={onSelect} />
        ))}
      </ul>
    </aside>
  );
}

function MarketRow({ m, now, active, onSelect }: { m: MarketView; now: number; active: boolean; onSelect: (a: string) => void }) {
  const phase = getPhase(m, now);
  const ui = PHASE_UI[phase];
  const yes = Math.round(yesShare(m) * 100);
  return (
    <li>
      <button type="button" onClick={() => onSelect(m.address)} aria-current={active || undefined}
        className={cn("w-full rounded-xl border p-3 text-left transition", active ? "border-accent/60 bg-accent/[0.07]" : "border-transparent hover:bg-surface-2")}>
        <p className="line-clamp-2 text-sm font-medium leading-snug">{m.question}</p>
        <div className="mt-2 flex items-center gap-2 text-xs text-faint tabular">
          <Badge tone={ui.tone} dot pulse={ui.live}>{ui.label}</Badge>
          <span>{formatSol(totalPool(m), 2)}</span>
          {isBettingPhase(phase) && <span className="ml-auto">{formatDuration(m.closeTs - now)}</span>}
          {!isBettingPhase(phase) && (
            <span className="ml-auto">
              <span className="text-yes">{yes}%</span> / <span className="text-no">{100 - yes}%</span>
            </span>
          )}
        </div>
      </button>
    </li>
  );
}
