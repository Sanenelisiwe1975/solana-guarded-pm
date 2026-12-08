import { useAnchorWallet, useConnection } from "@solana/wallet-adapter-react";
import { useMemo } from "react";
import { createProgram } from "../lib/program";

/** Anchor program bound to the connected wallet (or a read-only wallet before connect). */
export function useProgram() {
  const { connection } = useConnection();
  const wallet = useAnchorWallet();
  return useMemo(() => createProgram(connection, wallet), [connection, wallet]);
}
