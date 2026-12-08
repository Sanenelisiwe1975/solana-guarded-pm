/**
 * Pure market logic, mirroring the on-chain program in programs/guarded_pm/src/lib.rs.
 * Works on plain view models (bigint lamports, unix seconds) so it can be unit-tested
 * and used in render code without touching BN.
 */
import type { MarketAccount, PositionAccount } from "./program";

export const BPS = 10_000n;
export type Side = 0 | 1;
export const SIDE_LABEL = ["YES", "NO"] as const;

export type MarketState = "open" | "paused" | "resolved" | "voided";

export interface MarketView {
  address: string;
  creator: string;
  resolver: string;
  guardian: string;
  marketId: string;
  question: string;
  closeTs: number;
  cooldownSecs: number;
  disputeSecs: number;
  feeBps: number;
  maxBetShareBps: number;
  minPoolForShareCap: bigint;
  cooldownMaxBet: bigint;
  pool: [bigint, bigint];
  state: MarketState;
  outcome: Side | null;
  resolvedTs: number;
}

export interface PositionView {
  stake: [bigint, bigint];
  claimed: boolean;
}

const big = (x: { toString(): string }) => BigInt(x.toString());

export function toMarketView(address: string, m: MarketAccount): MarketView {
  return {
    address,
    creator: m.creator.toBase58(),
    resolver: m.resolver.toBase58(),
    guardian: m.guardian.toBase58(),
    marketId: m.marketId.toString(),
    question: m.question,
    closeTs: m.closeTs.toNumber(),
    cooldownSecs: m.cooldownSecs.toNumber(),
    disputeSecs: m.disputeSecs.toNumber(),
    feeBps: m.feeBps,
    maxBetShareBps: m.maxBetShareBps,
    minPoolForShareCap: big(m.minPoolForShareCap),
    cooldownMaxBet: big(m.cooldownMaxBet),
    pool: [big(m.pool[0]), big(m.pool[1])],
    state: Object.keys(m.state)[0] as MarketState,
    outcome: m.outcome === null ? null : (m.outcome as Side),
    resolvedTs: m.resolvedTs.toNumber(),
  };
}

export const toPositionView = (p: PositionAccount): PositionView => ({
  stake: [big(p.stake[0]), big(p.stake[1])],
  claimed: p.claimed,
});

// ---------- lifecycle ----------

/**
 * open      betting, no restrictions beyond the share cap
 * cooldown  betting, large bets refused
 * awaiting  betting closed, not resolved yet
 * paused    guardian paused it
 * dispute   resolved, claims locked while the guardian can still void
 * claimable resolved and the dispute window has passed
 * voided    everyone gets their stake back
 */
export type Phase = "open" | "cooldown" | "awaiting" | "paused" | "dispute" | "claimable" | "voided";

export const cooldownStart = (m: MarketView) => m.closeTs - m.cooldownSecs;
export const disputeEnd = (m: MarketView) => m.resolvedTs + m.disputeSecs;
export const totalPool = (m: MarketView) => m.pool[0] + m.pool[1];

export function getPhase(m: MarketView, now: number): Phase {
  switch (m.state) {
    case "paused":
      return "paused";
    case "voided":
      return "voided";
    case "resolved":
      return now < disputeEnd(m) ? "dispute" : "claimable";
    case "open":
      if (now >= m.closeTs) return "awaiting";
      return now >= cooldownStart(m) ? "cooldown" : "open";
  }
}

export const isBettingPhase = (p: Phase) => p === "open" || p === "cooldown";

/** Largest single bet the share cap allows right now, or null while the cap is not armed. */
export function shareCap(m: MarketView): bigint | null {
  const total = totalPool(m);
  if (total < m.minPoolForShareCap) return null;
  return (total * BigInt(m.maxBetShareBps)) / BPS;
}

export type BetVerdict =
  | { ok: true }
  | { ok: false; guard: "closed" | "paused" | "shareCap" | "cooldown"; limit?: bigint };

/** Predicts what place_bet will do with this amount, checking guards in the program's order. */
export function checkBet(m: MarketView, amount: bigint, now: number): BetVerdict {
  if (m.state === "paused") return { ok: false, guard: "paused" };
  if (m.state !== "open" || now >= m.closeTs) return { ok: false, guard: "closed" };
  const cap = shareCap(m);
  if (cap !== null && amount > cap) return { ok: false, guard: "shareCap", limit: cap };
  if (now >= cooldownStart(m) && amount > m.cooldownMaxBet)
    return { ok: false, guard: "cooldown", limit: m.cooldownMaxBet };
  return { ok: true };
}

// ---------- money ----------

/** stake / winningPool × totalPool, minus fee, rounded down. Identical to parimutuel_payout on-chain. */
export function payout(stake: bigint, winningPool: bigint, total: bigint, feeBps: number): bigint {
  if (stake === 0n || winningPool === 0n) return 0n;
  const gross = (stake * total) / winningPool;
  return (gross * (BPS - BigInt(feeBps))) / BPS;
}

/** What a new bet would pay if its side wins and nobody else bets after it. */
export function projectedPayout(m: MarketView, side: Side, amount: bigint, existingStake = 0n): bigint {
  if (amount <= 0n && existingStake === 0n) return 0n;
  const winPool = m.pool[side] + amount;
  return payout(existingStake + amount, winPool, totalPool(m) + amount, m.feeBps);
}

/** YES share of the pool in [0, 1]; 0.5 for an empty pool. */
export function yesShare(m: MarketView): number {
  const t = totalPool(m);
  return t === 0n ? 0.5 : Number((m.pool[0] * 10_000n) / t) / 10_000;
}

/** Amount the position could claim now (ignores the dispute window). */
export function claimableAmount(m: MarketView, p: PositionView): bigint {
  if (p.claimed) return 0n;
  if (m.state === "voided") return p.stake[0] + p.stake[1];
  if (m.state === "resolved" && m.outcome !== null)
    return payout(p.stake[m.outcome], m.pool[m.outcome], totalPool(m), m.feeBps);
  return 0n;
}

// ---------- guards ----------

export type GuardStatus = "idle" | "armed" | "active" | "passed";

export interface GuardInfo {
  id: "shareCap" | "cooldown" | "guardian" | "dispute";
  status: GuardStatus;
  /** 0..1 progress toward the guard's next transition, when meaningful */
  progress?: number;
}

export function guardStatuses(m: MarketView, now: number): GuardInfo[] {
  const phase = getPhase(m, now);
  const betting = isBettingPhase(phase);
  const total = totalPool(m);

  const shareCapInfo: GuardInfo = {
    id: "shareCap",
    status: !betting ? "passed" : shareCap(m) !== null ? "active" : "armed",
    progress:
      m.minPoolForShareCap === 0n ? 1 : Math.min(1, Number((total * 1000n) / m.minPoolForShareCap) / 1000),
  };

  const cdStart = cooldownStart(m);
  const cooldown: GuardInfo = {
    id: "cooldown",
    status: phase === "cooldown" ? "active" : phase === "open" ? "armed" : "passed",
    progress:
      phase === "cooldown" && m.cooldownSecs > 0 ? Math.min(1, (now - cdStart) / m.cooldownSecs) : undefined,
  };

  const guardian: GuardInfo = {
    id: "guardian",
    status: phase === "paused" ? "active" : phase === "claimable" || phase === "voided" ? "passed" : "armed",
  };

  const dispute: GuardInfo = {
    id: "dispute",
    status: phase === "dispute" ? "active" : phase === "claimable" || phase === "voided" ? "passed" : "idle",
    progress:
      phase === "dispute" && m.disputeSecs > 0 ? Math.min(1, (now - m.resolvedTs) / m.disputeSecs) : undefined,
  };

  return [shareCapInfo, cooldown, guardian, dispute];
}
