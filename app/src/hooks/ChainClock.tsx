import { useConnection } from "@solana/wallet-adapter-react";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";

const localNow = () => Date.now() / 1000;
const ChainClockContext = createContext<number>(Math.floor(localNow()));

/**
 * Ticks once a second using cluster time, not the browser clock. The program checks deadlines
 * against Clock::unix_timestamp, so countdowns must use the same clock or they drift from what
 * the chain will accept.
 */
export function ChainClockProvider({ children }: { children: ReactNode }) {
  const { connection } = useConnection();
  const offset = useRef(0);
  const [now, setNow] = useState(() => Math.floor(localNow()));

  useEffect(() => {
    let cancelled = false;
    const sync = async () => {
      try {
        const t = await connection.getBlockTime(await connection.getSlot("confirmed"));
        if (t && !cancelled) offset.current = t - localNow();
      } catch {
        /* keep the previous offset */
      }
    };
    void sync();
    const id = setInterval(sync, 60_000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [connection]);

  useEffect(() => {
    const id = setInterval(() => setNow(Math.floor(localNow() + offset.current)), 1_000);
    return () => clearInterval(id);
  }, []);

  return <ChainClockContext.Provider value={now}>{children}</ChainClockContext.Provider>;
}

/** Current cluster time in unix seconds; re-renders the caller every second. */
export const useNow = () => useContext(ChainClockContext);
