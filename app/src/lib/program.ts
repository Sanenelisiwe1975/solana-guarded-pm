import { AnchorProvider, BN, Program, type IdlAccounts } from "@coral-xyz/anchor";
import type { AnchorWallet } from "@solana/wallet-adapter-react";
import { Connection, PublicKey, type Transaction, type VersionedTransaction } from "@solana/web3.js";
import { Buffer } from "buffer";
import idlJson from "../../../target/idl/guarded_pm.json";
import type { GuardedPm } from "../../../target/types/guarded_pm";

export type { GuardedPm };
export const IDL = idlJson as GuardedPm;
export const PROGRAM_ID = new PublicKey(IDL.address);

export type MarketAccount = IdlAccounts<GuardedPm>["market"];
export type PositionAccount = IdlAccounts<GuardedPm>["position"];
export type GuardedPmProgram = Program<GuardedPm>;

/** Used for reads before a wallet connects. Any attempt to sign fails loudly. */
const readOnlyWallet: AnchorWallet = {
  publicKey: PublicKey.default,
  signTransaction: async <T extends Transaction | VersionedTransaction>(): Promise<T> => {
    throw new Error("Connect a wallet to sign transactions");
  },
  signAllTransactions: async <T extends Transaction | VersionedTransaction>(): Promise<T[]> => {
    throw new Error("Connect a wallet to sign transactions");
  },
};

export function createProgram(connection: Connection, wallet?: AnchorWallet): GuardedPmProgram {
  return new Program<GuardedPm>(
    IDL,
    new AnchorProvider(connection, wallet ?? readOnlyWallet, { commitment: "confirmed" })
  );
}

export function findMarketPda(creator: PublicKey, marketId: BN): PublicKey {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("market"), creator.toBuffer(), marketId.toArrayLike(Buffer, "le", 8)],
    PROGRAM_ID
  )[0];
}

export function findPositionPda(market: PublicKey, owner: PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("position"), market.toBuffer(), owner.toBuffer()],
    PROGRAM_ID
  )[0];
}

export const toBN = (x: bigint) => new BN(x.toString());
