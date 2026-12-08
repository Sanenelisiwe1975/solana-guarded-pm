import { ConnectionProvider, WalletProvider } from "@solana/wallet-adapter-react";
import { WalletModalProvider } from "@solana/wallet-adapter-react-ui";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Toaster } from "sonner";
import { RPC_URL } from "./config";
import { ActivityLogProvider } from "./hooks/ActivityLog";
import { ChainClockProvider } from "./hooks/ChainClock";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 2_000, retry: 2, refetchOnWindowFocus: true },
    mutations: { retry: false },
  },
});

/**
 * Wallets come from the Wallet Standard (Phantom, Solflare, Backpack and others register
 * themselves), so no adapter list is needed.
 */
export function Providers({ children }: { children: ReactNode }) {
  return (
    <ConnectionProvider endpoint={RPC_URL} config={{ commitment: "confirmed" }}>
      <WalletProvider wallets={[]} autoConnect>
        <WalletModalProvider>
          <QueryClientProvider client={queryClient}>
            <ChainClockProvider>
              <ActivityLogProvider>
                {children}
                <Toaster theme="dark" position="bottom-right" richColors closeButton
                  toastOptions={{ style: { fontFamily: "var(--font-sans)" } }} />
              </ActivityLogProvider>
            </ChainClockProvider>
          </QueryClientProvider>
        </WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
}
