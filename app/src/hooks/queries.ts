import { BorshCoder, EventParser } from "@coral-xyz/anchor";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { PublicKey, type VersionedTransactionResponse } from "@solana/web3.js";
import { useQueries, useQuery, type QueryClient } from "@tanstack/react-query";
import { POLL } from "../config";
import { toMarketView, toPositionView, type MarketView, type Side } from "../lib/market";
import { findPositionPda, IDL, PROGRAM_ID } from "../lib/program";
import { useProgram } from "./useProgram";

export const queryKeys = {
  markets: ["markets"] as const,
  market: (address: string) => ["market", address] as const,
  position: (market: string, owner: string) => ["position", market, owner] as const,
  balance: (owner: string) => ["balance", owner] as const,
  signatures: (market: string) => ["signatures", market] as const,
  tx: (sig: string) => ["tx", sig] as const,
};

/** Everything that can change after one of our transactions lands. */
export function invalidateMarket(qc: QueryClient, market?: string) {
  void qc.invalidateQueries({ queryKey: queryKeys.markets });
  void qc.invalidateQueries({ queryKey: ["balance"] });
  if (market) {
    void qc.invalidateQueries({ queryKey: queryKeys.market(market) });
    void qc.invalidateQueries({ queryKey: ["position", market] });
    void qc.invalidateQueries({ queryKey: queryKeys.signatures(market) });
  }
}

export function useMarkets() {
  const program = useProgram();
  return useQuery({
    queryKey: queryKeys.markets,
    queryFn: async (): Promise<MarketView[]> => {
      const all = await program.account.market.all();
      return all.map((a) => toMarketView(a.publicKey.toBase58(), a.account)).sort((a, b) => b.closeTs - a.closeTs);
    },
    refetchInterval: POLL.markets,
  });
}

export function useMarket(address: string | null) {
  const program = useProgram();
  return useQuery({
    queryKey: queryKeys.market(address ?? ""),
    enabled: !!address,
    queryFn: async () => {
      const acc = await program.account.market.fetchNullable(new PublicKey(address!));
      return acc ? toMarketView(address!, acc) : null;
    },
    refetchInterval: POLL.market,
  });
}

export function usePosition(market: string | null) {
  const program = useProgram();
  const { publicKey } = useWallet();
  const owner = publicKey?.toBase58();
  return useQuery({
    queryKey: queryKeys.position(market ?? "", owner ?? ""),
    enabled: !!market && !!owner,
    queryFn: async () => {
      const acc = await program.account.position.fetchNullable(findPositionPda(new PublicKey(market!), publicKey!));
      return acc ? toPositionView(acc) : null;
    },
    refetchInterval: POLL.market,
  });
}

export function useBalance() {
  const { connection } = useConnection();
  const { publicKey } = useWallet();
  return useQuery({
    queryKey: queryKeys.balance(publicKey?.toBase58() ?? ""),
    enabled: !!publicKey,
    queryFn: async () => BigInt(await connection.getBalance(publicKey!, "confirmed")),
    refetchInterval: POLL.balance,
  });
}

// ---------- on-chain activity ----------

export type ChainActivity =
  | { kind: "created"; sig: string; ts: number; actor: string }
  | { kind: "bet"; sig: string; ts: number; actor: string; side: Side; amount: bigint }
  | { kind: "paused" | "unpaused"; sig: string; ts: number }
  | { kind: "resolved"; sig: string; ts: number; outcome: Side; voided: boolean }
  | { kind: "voided"; sig: string; ts: number }
  | { kind: "claimed"; sig: string; ts: number; actor: string; amount: bigint };

const eventParser = new EventParser(PROGRAM_ID, new BorshCoder(IDL));
const ACTIVITY_LIMIT = 20;

function parseActivity(tx: VersionedTransactionResponse, market: string): ChainActivity[] {
  const logs = tx.meta?.logMessages ?? [];
  const sig = tx.transaction.signatures[0];
  const ts = tx.blockTime ?? 0;
  const out: ChainActivity[] = [];
  for (const ev of eventParser.parseLogs(logs)) {
    const d = ev.data as any;
    if (d.market?.toBase58?.() !== market) continue;
    switch (ev.name) {
      case "MarketCreated":
        out.push({ kind: "created", sig, ts, actor: tx.transaction.message.staticAccountKeys[0].toBase58() });
        break;
      case "BetPlaced":
        out.push({ kind: "bet", sig, ts, actor: d.bettor.toBase58(), side: d.side as Side, amount: BigInt(d.amount.toString()) });
        break;
      case "PauseChanged":
        out.push({ kind: d.paused ? "paused" : "unpaused", sig, ts });
        break;
      case "Resolved":
        out.push(d.outcome === 255 ? { kind: "voided", sig, ts } : { kind: "resolved", sig, ts, outcome: d.outcome as Side, voided: d.voided });
        break;
      case "Claimed":
        out.push({ kind: "claimed", sig, ts, actor: d.owner.toBase58(), amount: BigInt(d.payout.toString()) });
        break;
    }
  }
  return out;
}

/**
 * Recent program events for a market. Signatures are polled; each transaction is fetched once
 * and cached forever (confirmed transactions are immutable), so polling stays cheap.
 */
export function useMarketActivity(market: string | null) {
  const { connection } = useConnection();
  const sigs = useQuery({
    queryKey: queryKeys.signatures(market ?? ""),
    enabled: !!market,
    queryFn: () => connection.getSignaturesForAddress(new PublicKey(market!), { limit: ACTIVITY_LIMIT }, "confirmed"),
    refetchInterval: POLL.activity,
  });
  const ok = (sigs.data ?? []).filter((s) => !s.err).map((s) => s.signature);

  const items = useQueries({
    queries: ok.map((sig) => ({
      queryKey: queryKeys.tx(sig),
      queryFn: () => connection.getTransaction(sig, { commitment: "confirmed", maxSupportedTransactionVersion: 0 }),
      staleTime: Infinity,
      gcTime: 30 * 60_000,
      retry: 4,
      retryDelay: (n: number) => 500 * 2 ** n,
    })),
    combine: (results) => ({
      items: results.flatMap((r) => (r.data && market ? parseActivity(r.data, market) : [])),
      pending: results.some((r) => r.isPending),
    }),
  });

  return { items: items.items, isLoading: sigs.isPending || (items.pending && items.items.length === 0), error: sigs.error };
}
