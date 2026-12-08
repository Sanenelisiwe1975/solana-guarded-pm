import { ConnectionProvider, WalletProvider } from "@solana/wallet-adapter-react";
import { WalletModalProvider } from "@solana/wallet-adapter-react-ui";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { WalletError } from "@solana/wallet-adapter-base";
import { useCallback, type ReactNode } from "react";
import { toast, Toaster } from "sonner";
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
  // Without this, a failed connect is only logged to the console and the button looks dead.
  const onWalletError = useCallback((error: WalletError) => {
    console.error(error);
    const { title, description } = describeWalletError(error);
    toast.error(title, { description });
  }, []);

  return (
    <ConnectionProvider endpoint={RPC_URL} config={{ commitment: "confirmed" }}>
      <WalletProvider wallets={[]} autoConnect onError={onWalletError}>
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

function describeWalletError(e: WalletError): { title: string; description: string } {
  const msg = e.message || e.error?.message || "";
  switch (e.name) {
    case "WalletNotReadyError":
      return { title: "Wallet not detected", description: "Install Phantom, Solflare or Backpack in this browser, then reload the page." };
    case "WalletConnectionError":
      return /reject|denied|cancel/i.test(msg)
        ? { title: "Connection cancelled", description: "You declined the connection in your wallet." }
        : { title: "Couldn't connect", description: msg || "Unlock your wallet and try again. If a popup didn't appear, click the wallet's extension icon." };
    case "WalletWindowClosedError":
      return { title: "Wallet popup closed", description: "The wallet window was closed before approving." };
    case "WalletAccountError":
    case "WalletPublicKeyError":
      return { title: "No account available", description: "Create or unlock an account in your wallet, then connect again." };
    default:
      return { title: e.name.replace(/Error$/, "").replace(/([a-z])([A-Z])/g, "$1 $2") || "Wallet error", description: msg || "Check your wallet extension and try again." };
  }
}
