import { clusterApiUrl } from "@solana/web3.js";

export const CLUSTER = "devnet" as const;
export const RPC_URL = import.meta.env.VITE_RPC_URL || clusterApiUrl(CLUSTER);

export const explorerUrl = (kind: "tx" | "address", id: string) =>
  `https://explorer.solana.com/${kind}/${id}?cluster=${CLUSTER}`;

export const FAUCET_URL = "https://faucet.solana.com";

/** Polling intervals (ms). Public devnet RPC is rate-limited, so keep these modest. */
export const POLL = { market: 4_000, markets: 15_000, activity: 8_000, balance: 15_000 } as const;
