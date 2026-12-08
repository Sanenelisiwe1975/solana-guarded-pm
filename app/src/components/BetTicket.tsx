import { useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { PublicKey } from "@solana/web3.js";
import { AlertTriangle, Info } from "lucide-react";
import { useId, useState } from "react";
import { useNow } from "../hooks/ChainClock";
import { useBalance, usePosition } from "../hooks/queries";
import { useProgram } from "../hooks/useProgram";
import { useTransaction } from "../hooks/useTransaction";
import { formatSol, parseSol } from "../lib/format";
import { placeBet } from "../lib/instructions";
import { checkBet, getPhase, isBettingPhase, projectedPayout, shareCap, SIDE_LABEL, type BetVerdict, type MarketView, type Side } from "../lib/market";
import { Button } from "./ui/Button";
import { Card, CardBody, CardHeader } from "./ui/Card";
import { cn } from "./ui/cn";

const PRESETS = ["0.01", "0.05", "0.1", "0.25"];

function verdictText(v: BetVerdict): string | null {
  if (v.ok) return null;
  switch (v.guard) {
    case "shareCap": return `Over the anti-whale cap of ${formatSol(v.limit!)}. The program will refuse this bet.`;
    case "cooldown": return `Over the cool-down limit of ${formatSol(v.limit!)}. The program will refuse this bet.`;
    case "paused": return "The guardian has paused this market.";
    case "closed": return "Betting has closed.";
  }
}

export function BetTicket({ m }: { m: MarketView }) {
  const now = useNow();
  const program = useProgram();
  const { publicKey } = useWallet();
  const { setVisible } = useWalletModal();
  const balance = useBalance();
  const position = usePosition(m.address);
  const tx = useTransaction();
  const amountId = useId();

  const [side, setSide] = useState<Side>(0);
  const [raw, setRaw] = useState("0.05");
  const amount = parseSol(raw);
  const phase = getPhase(m, now);
  const open = isBettingPhase(phase);
  const verdict = amount !== null && amount > 0n ? checkBet(m, amount, now) : null;
  const guardWarning = verdict ? verdictText(verdict) : null;
  const cap = shareCap(m);
  const existing = position.data?.stake[side] ?? 0n;
  const payout = amount && amount > 0n ? projectedPayout(m, side, amount, existing) : 0n;
  const multiple = amount && amount > 0n ? Number((payout * 1000n) / (existing + amount)) / 1000 : null;
  const insufficient = balance.data !== undefined && amount !== null && amount > balance.data;

  const submit = () => {
    if (!publicKey || !amount) return;
    tx.mutate({
      label: `Bet ${formatSol(amount)} on ${SIDE_LABEL[side]}`,
      market: m.address,
      send: () => placeBet(program, new PublicKey(m.address), publicKey, side, amount),
    });
  };

  if (!open)
    return (
      <Card>
        <CardHeader title="Place a bet" />
        <CardBody>
          <div className="rounded-xl bg-surface-2 p-4 text-center">
            <p className="text-sm font-semibold">{phase === "paused" ? "Market paused" : "Betting has closed"}</p>
            <p className="mt-1 text-[13px] text-muted">
              {phase === "paused" ? "The guardian paused betting. It reopens if they unpause."
                : phase === "awaiting" ? "Waiting for the resolver to set the result."
                : phase === "voided" ? "This market was voided. Every stake is refundable."
                : `${SIDE_LABEL[m.outcome!]} won. Winners can claim below.`}
            </p>
          </div>
        </CardBody>
      </Card>
    );

  return (
    <Card>
      <CardHeader title="Place a bet" />
      <CardBody className="space-y-4">
        <div role="radiogroup" aria-label="Outcome" className="grid grid-cols-2 gap-2">
          {([0, 1] as Side[]).map((s) => (
            <button key={s} type="button" role="radio" aria-checked={side === s} onClick={() => setSide(s)}
              className={cn("h-11 rounded-xl border text-sm font-semibold transition",
                side === s
                  ? s === 0 ? "border-yes bg-yes/10 text-yes" : "border-no bg-no/10 text-no"
                  : "border-line text-muted hover:border-line-strong hover:text-fg")}>
              {SIDE_LABEL[s]}
            </button>
          ))}
        </div>

        <div>
          <div className="flex items-baseline justify-between">
            <label htmlFor={amountId} className="text-xs font-medium text-muted">Amount</label>
            {balance.data !== undefined && <span className="text-xs text-faint tabular">Balance {formatSol(balance.data, 3)}</span>}
          </div>
          <div className={cn("mt-1.5 flex h-12 items-center rounded-xl border bg-bg px-3.5 focus-within:border-accent", amount === null && raw !== "" ? "border-no/60" : "border-line")}>
            <input id={amountId} inputMode="decimal" autoComplete="off" value={raw}
              onChange={(e) => setRaw(e.target.value.replace(",", "."))}
              className="w-full bg-transparent text-lg font-semibold tabular outline-none" aria-invalid={amount === null} />
            <span className="text-sm font-medium text-faint">SOL</span>
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {PRESETS.map((p) => (
              <button key={p} type="button" onClick={() => setRaw(p)} className="h-7 rounded-md bg-surface-3 px-2.5 text-xs font-medium text-muted tabular hover:text-fg">{p}</button>
            ))}
            {cap !== null && open && (
              <button type="button" onClick={() => setRaw(formatSol(cap, 9, false).replace(/,/g, ""))} className="h-7 rounded-md bg-surface-3 px-2.5 text-xs font-medium text-muted hover:text-fg">Max allowed</button>
            )}
          </div>
        </div>

        <dl className="space-y-2 rounded-xl bg-surface-2 p-3.5 text-sm">
          <div className="flex justify-between"><dt className="text-muted">Payout if {SIDE_LABEL[side]} wins</dt><dd className="font-semibold tabular">{formatSol(payout)}</dd></div>
          <div className="flex justify-between"><dt className="text-muted">Return</dt><dd className="tabular">{multiple ? `${multiple.toFixed(2)}×` : "-"}</dd></div>
          {existing > 0n && <div className="flex justify-between text-xs"><dt className="text-faint">Includes your existing {SIDE_LABEL[side]} stake</dt><dd className="tabular text-faint">{formatSol(existing)}</dd></div>}
          <p className="flex gap-1.5 pt-1 text-xs text-faint"><Info className="mt-px size-3.5 shrink-0" aria-hidden />Parimutuel: the payout shifts as others bet, until close.</p>
        </dl>

        {guardWarning && open && (
          <div role="status" className="flex gap-2 rounded-xl border border-warn/30 bg-warn/[0.06] p-3 text-[13px] text-warn">
            <AlertTriangle className="mt-px size-4 shrink-0" aria-hidden />
            <span>{guardWarning} <span className="text-warn/70">You can still submit it to see the guard trip on-chain.</span></span>
          </div>
        )}

        {!publicKey ? (
          <Button size="lg" className="w-full" onClick={() => setVisible(true)}>Connect wallet to bet</Button>
        ) : (
          <Button size="lg" variant={side === 0 ? "yes" : "no"} className="w-full" loading={tx.isPending}
            disabled={!open || !amount || amount <= 0n || insufficient} onClick={submit}>
            {!open ? (phase === "paused" ? "Market paused" : "Betting closed")
              : insufficient ? "Insufficient balance"
              : `Bet ${amount ? formatSol(amount) : ""} on ${SIDE_LABEL[side]}`}
          </Button>
        )}
      </CardBody>
    </Card>
  );
}
