import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { useWallet } from "@solana/wallet-adapter-react";
import { Droplets } from "lucide-react";
import { FAUCET_URL } from "../config";
import { formatSol } from "../lib/format";
import { useBalance } from "../hooks/queries";
import { Badge } from "./ui/Badge";
import { Logo } from "./Logo";

export function Header({ onHome }: { onHome: () => void }) {
  const { connected } = useWallet();
  const balance = useBalance();
  const low = balance.data !== undefined && balance.data < 50_000_000n;

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-bg/80 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-6">
        <button type="button" onClick={onHome} className="flex items-center gap-2.5 rounded-lg" aria-label="Guarded PM home">
          <Logo className="size-7" />
          <span className="text-[15px] font-semibold tracking-tight">Guarded PM</span>
        </button>

        <div className="flex items-center gap-3">
          <Badge tone="warn" dot className="hidden sm:inline-flex">Devnet</Badge>
          {connected && balance.data !== undefined && (
            <span className="hidden items-center gap-2 text-sm text-muted tabular md:flex">
              {formatSol(balance.data, 3)}
              {low && (
                <a href={FAUCET_URL} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-medium text-accent-strong hover:underline">
                  <Droplets className="size-3.5" /> Get devnet SOL
                </a>
              )}
            </span>
          )}
          <WalletMultiButton />
        </div>
      </div>
    </header>
  );
}
