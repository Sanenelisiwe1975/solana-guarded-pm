import { useState } from "react";
import { CreateMarketDialog } from "./components/CreateMarketDialog";
import { Header } from "./components/Header";
import { MarketDetail } from "./components/MarketDetail";
import { MarketList } from "./components/MarketList";
import { Overview } from "./components/Overview";
import { useSelectedMarket } from "./hooks/useHashRoute";

export function App() {
  const [selected, select] = useSelectedMarket();
  const [creating, setCreating] = useState(false);

  return (
    <div className="min-h-dvh">
      <Header onHome={() => select(null)} />
      <main className="mx-auto grid max-w-[1440px] gap-5 px-4 py-5 sm:px-6 lg:grid-cols-[300px_minmax(0,1fr)]">
        <div className={selected ? "hidden lg:sticky lg:top-[84px] lg:block lg:h-[calc(100dvh-104px)]" : "lg:sticky lg:top-[84px] lg:h-[calc(100dvh-104px)]"}>
          <MarketList selected={selected} onSelect={select} onCreate={() => setCreating(true)} />
        </div>
        <div className="min-w-0">
          {selected ? <MarketDetail key={selected} address={selected} onBack={() => select(null)} /> : <Overview onCreate={() => setCreating(true)} />}
        </div>
      </main>
      <CreateMarketDialog open={creating} onClose={() => setCreating(false)}
        onCreated={(a) => { setCreating(false); select(a); }} />
    </div>
  );
}
