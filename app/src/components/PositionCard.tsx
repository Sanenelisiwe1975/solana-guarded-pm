import { useWallet } from "@solana/wallet-adapter-react";
import { PublicKey } from "@solana/web3.js";
import { Wallet } from "lucide-react";
import { useNow } from "../hooks/ChainClock";
import { usePosition } from "../hooks/queries";
import { useProgram } from "../hooks/useProgram";
import { useTransaction } from "../hooks/useTransaction";
import { formatDuration, formatSol } from "../lib/format";
import { claim } from "../lib/instructions";
import { claimableAmount, disputeEnd, getPhase, payout, SIDE_LABEL, totalPool, type MarketView } from "../lib/market";
import { Button } from "./ui/Button";
import { Card, CardBody, CardHeader } from "./ui/Card";
import { Skeleton } from "./ui/Skeleton";

export function PositionCard({ m }: { m: MarketView }) {
  const { publicKey } = useWallet();
  const position = usePosition(m.address);
  const program = useProgram();
  const tx = useTransaction();
  const now = useNow();

  if (!publicKey) return null;

  const body = () => {
    if (position.isPending) return <Skeleton className="h-20" />;
    const p = position.data;
    if (!p) return <p className="text-sm text-faint">You have no stake in this market.</p>;

    const phase = getPhase(m, now);
    const total = totalPool(m);
    const amount = claimableAmount(m, p);
    const settled = m.state === "resolved" || m.state === "voided";
    const lost = m.state === "resolved" && amount === 0n && !p.claimed;

    let note: string | null = null;
    if (p.claimed) note = "You've claimed this position.";
    else if (lost) note = `${SIDE_LABEL[m.outcome!]} won, so this stake didn't pay out.`;
    else if (phase === "dispute") note = `Claims open in ${formatDuration(disputeEnd(m) - now)}. Claiming earlier is refused on-chain.`;
    else if (!settled) note = "Claims open once the market is resolved and the dispute window passes.";

    return (
      <div className="space-y-4">
        <dl className="grid grid-cols-2 gap-3">
          {([0, 1] as const).map((s) => (
            <div key={s} className="rounded-xl bg-surface-2 p-3">
              <dt className={s === 0 ? "text-xs font-semibold text-yes" : "text-xs font-semibold text-no"}>{SIDE_LABEL[s]} stake</dt>
              <dd className="mt-1 font-semibold tabular">{formatSol(p.stake[s])}</dd>
              {!settled && p.stake[s] > 0n && (
                <dd className="mt-0.5 text-xs text-faint tabular">pays {formatSol(payout(p.stake[s], m.pool[s], total, m.feeBps))}</dd>
              )}
            </div>
          ))}
        </dl>
        {settled && !lost && (
          <div className="flex items-center justify-between rounded-xl border border-accent/30 bg-accent/[0.06] p-3.5">
            <span className="text-sm text-muted">{m.state === "voided" ? "Refund" : "Winnings"}</span>
            <span className="text-lg font-semibold tabular">{formatSol(p.claimed ? claimableAmountUnclaimed(m, p) : amount)}</span>
          </div>
        )}
        {settled && !p.claimed && amount > 0n && (
          <Button size="lg" className="w-full" loading={tx.isPending}
            onClick={() => tx.mutate({ label: `Claim ${formatSol(amount)}`, market: m.address, send: () => claim(program, new PublicKey(m.address), publicKey) })}>
            Claim {formatSol(amount)}
          </Button>
        )}
        {note && <p className="text-[13px] text-muted">{note}</p>}
      </div>
    );
  };

  return (
    <Card>
      <CardHeader title="Your position" icon={<Wallet className="size-4" />} />
      <CardBody>{body()}</CardBody>
    </Card>
  );
}

/** The amount a claimed position received, for display after the fact. */
const claimableAmountUnclaimed = (m: MarketView, p: { stake: [bigint, bigint]; claimed: boolean }) =>
  claimableAmount(m, { ...p, claimed: false });
