import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

/**
 * Attempts the chain never saw: refused bets fail in simulation, so they never land on-chain
 * and can't come from the RPC. We keep them for the session so the feed shows guards tripping.
 */
export interface LocalAttempt {
  id: string;
  market: string;
  ts: number;
  kind: "refused" | "failed";
  label: string;
  title: string;
  message: string;
}

interface Ctx {
  attempts: LocalAttempt[];
  record: (a: Omit<LocalAttempt, "id" | "ts">) => void;
}

const ActivityLogContext = createContext<Ctx | null>(null);

export function ActivityLogProvider({ children }: { children: ReactNode }) {
  const [attempts, setAttempts] = useState<LocalAttempt[]>([]);
  const record = useCallback((a: Omit<LocalAttempt, "id" | "ts">) => {
    setAttempts((xs) => [{ ...a, id: crypto.randomUUID(), ts: Date.now() / 1000 }, ...xs].slice(0, 100));
  }, []);
  const value = useMemo(() => ({ attempts, record }), [attempts, record]);
  return <ActivityLogContext.Provider value={value}>{children}</ActivityLogContext.Provider>;
}

export function useActivityLog() {
  const ctx = useContext(ActivityLogContext);
  if (!ctx) throw new Error("useActivityLog must be used inside ActivityLogProvider");
  return ctx;
}
