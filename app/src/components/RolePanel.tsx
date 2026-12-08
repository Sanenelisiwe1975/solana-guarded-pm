import { useWallet } from "@solana/wallet-adapter-react";
import { PublicKey } from "@solana/web3.js";
import { Ban, Gavel, Pause, Play, ShieldHalf } from "lucide-react";
import { useNow } from "../hooks/ChainClock";
import { useProgram } from "../hooks/useProgram";
import { useTransaction } from "../hooks/useTransaction";
import { formatDuration } from "../lib/format";
import { resolve, setPaused, voidMarket } from "../lib/instructions";
import { getPhase, type MarketView, type Side } from "../lib/market";
import { Button } from "./ui/Button";
import { Card, CardBody, CardHeader } from "./ui/Card";

/** Resolver and guardian controls. Only rendered for the wallet holding the role. */
export function RolePanel({ m }: { m: MarketView }) {
  const { publicKey } = useWallet();
  const program = useProgram();
  const now = useNow();
  const resolveTx = useTransaction();
  const guardTx = useTransaction();

  const me = publicKey?.toBase58();
  const isResolver = me === m.resolver;
  const isGuardian = me === m.guardian;
  if (!publicKey || (!isResolver && !isGuardian)) return null;

  const key = new PublicKey(m.address);
  const phase = getPhase(m, now);
  const unresolved = m.state === "open" || m.state === "paused";
  const canVoid = m.state === "paused" || phase === "dispute";
  const doResolve = (o: Side) =>
    resolveTx.mutate({ label: `Resolve ${o === 0 ? "YES" : "NO"}`, market: m.address, send: () => resolve(program, key, publicKey, o) });

  return (
    <Card>
      <CardHeader title="Your roles" icon={<ShieldHalf className="size-4" />} />
      <CardBody className="space-y-5">
        {isResolver && (
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold"><Gavel className="size-4 text-muted" />Resolver</h3>
            <p className="mt-1 text-[13px] text-muted">
              {!unresolved ? "This market is already settled."
                : now < m.closeTs ? `You can resolve after close, in ${formatDuration(m.closeTs - now)}. Resolving early is refused on-chain.`
                : "Betting has closed. Set the result."}
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Button variant="yes" disabled={!unresolved} loading={resolveTx.isPending && resolveTx.variables?.label.endsWith("YES")} onClick={() => doResolve(0)}>Resolve YES</Button>
              <Button variant="no" disabled={!unresolved} loading={resolveTx.isPending && resolveTx.variables?.label.endsWith("NO")} onClick={() => doResolve(1)}>Resolve NO</Button>
            </div>
          </div>
        )}
        {isGuardian && (
          <div className={isResolver ? "border-t border-line pt-5" : undefined}>
            <h3 className="flex items-center gap-2 text-sm font-semibold"><ShieldHalf className="size-4 text-muted" />Guardian</h3>
            <p className="mt-1 text-[13px] text-muted">Pause or unpause betting. Void a paused market, or a resolved one during its dispute window, to refund everyone. You can never resolve or move funds.</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {m.state === "paused" ? (
                <Button variant="secondary" icon={<Play className="size-4" />} loading={guardTx.isPending && guardTx.variables?.label === "Unpause market"}
                  onClick={() => guardTx.mutate({ label: "Unpause market", market: m.address, send: () => setPaused(program, key, publicKey, false) })}>Unpause</Button>
              ) : (
                <Button variant="warn" icon={<Pause className="size-4" />} disabled={m.state !== "open"} loading={guardTx.isPending && guardTx.variables?.label === "Pause market"}
                  onClick={() => guardTx.mutate({ label: "Pause market", market: m.address, send: () => setPaused(program, key, publicKey, true) })}>Pause</Button>
              )}
              <Button variant="danger" icon={<Ban className="size-4" />} disabled={!canVoid} loading={guardTx.isPending && guardTx.variables?.label === "Void market"}
                onClick={() => {
                  if (confirm("Void this market? Every stake becomes refundable and it can't be undone.")) guardTx.mutate({ label: "Void market", market: m.address, send: () => voidMarket(program, key, publicKey) });
                }}>Void</Button>
            </div>
          </div>
        )}
      </CardBody>
    </Card>
  );
}
