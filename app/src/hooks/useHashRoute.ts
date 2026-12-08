import { useCallback, useEffect, useState } from "react";

const PREFIX = "#/market/";
const read = () => (location.hash.startsWith(PREFIX) ? location.hash.slice(PREFIX.length) : null);

/** Selected market lives in the URL (#/market/<address>) so links are shareable and back works. */
export function useSelectedMarket(): [string | null, (address: string | null) => void] {
  const [address, setAddress] = useState<string | null>(read);
  useEffect(() => {
    const on = () => setAddress(read());
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  const select = useCallback((a: string | null) => {
    location.hash = a ? `${PREFIX}${a}` : "";
  }, []);
  return [address, select];
}
