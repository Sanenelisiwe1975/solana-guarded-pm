import { BN } from "@coral-xyz/anchor";
import { PublicKey } from "@solana/web3.js";
import type { Side } from "./market";
import { findMarketPda, findPositionPda, toBN, type GuardedPmProgram } from "./program";

/** Thin, typed wrappers over the program's instructions. Each returns the confirmed signature. */

export interface CreateMarketInput {
  question: string;
  resolver: PublicKey;
  guardian: PublicKey;
  closeTs: number;
  cooldownSecs: number;
  disputeSecs: number;
  feeBps: number;
  maxBetShareBps: number;
  minPoolForShareCap: bigint;
  cooldownMaxBet: bigint;
}

export async function createMarket(program: GuardedPmProgram, creator: PublicKey, input: CreateMarketInput) {
  const marketId = new BN(Date.now());
  const market = findMarketPda(creator, marketId);
  const signature = await program.methods
    .createMarket({
      marketId,
      question: input.question,
      resolver: input.resolver,
      guardian: input.guardian,
      closeTs: new BN(input.closeTs),
      cooldownSecs: new BN(input.cooldownSecs),
      disputeSecs: new BN(input.disputeSecs),
      feeBps: input.feeBps,
      maxBetShareBps: input.maxBetShareBps,
      minPoolForShareCap: toBN(input.minPoolForShareCap),
      cooldownMaxBet: toBN(input.cooldownMaxBet),
    })
    .accountsPartial({ creator, market })
    .rpc();
  return { signature, market: market.toBase58() };
}

export const placeBet = (p: GuardedPmProgram, market: PublicKey, bettor: PublicKey, side: Side, amount: bigint) =>
  p.methods
    .placeBet(side, toBN(amount))
    .accountsPartial({ bettor, market, position: findPositionPda(market, bettor) })
    .rpc();

export const claim = (p: GuardedPmProgram, market: PublicKey, owner: PublicKey) =>
  p.methods.claim().accountsPartial({ owner, market, position: findPositionPda(market, owner) }).rpc();

export const resolve = (p: GuardedPmProgram, market: PublicKey, resolver: PublicKey, outcome: Side) =>
  p.methods.resolve(outcome).accountsPartial({ resolver, market }).rpc();

export const setPaused = (p: GuardedPmProgram, market: PublicKey, guardian: PublicKey, paused: boolean) =>
  p.methods.setPaused(paused).accountsPartial({ guardian, market }).rpc();

export const voidMarket = (p: GuardedPmProgram, market: PublicKey, guardian: PublicKey) =>
  p.methods.voidMarket().accountsPartial({ guardian, market }).rpc();
