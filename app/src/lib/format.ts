const LAMPORTS = 1_000_000_000n;

/** Lamports → "1.2345 SOL". Truncates (never rounds up) so displayed payouts are never overstated. */
export function formatSol(lamports: bigint, maxDecimals = 4, unit = true): string {
  const neg = lamports < 0n;
  const abs = neg ? -lamports : lamports;
  const whole = abs / LAMPORTS;
  const frac = (abs % LAMPORTS).toString().padStart(9, "0").slice(0, maxDecimals).replace(/0+$/, "");
  const s = `${neg ? "-" : ""}${whole.toLocaleString("en-US")}${frac ? `.${frac}` : ""}`;
  return unit ? `${s} SOL` : s;
}

/** Exact decimal string → lamports. Returns null for anything that isn't a non-negative amount with ≤ 9 decimals. */
export function parseSol(input: string): bigint | null {
  const s = input.trim();
  if (!/^\d*(\.\d{0,9})?$/.test(s) || s === "" || s === ".") return null;
  const [w, f = ""] = s.split(".");
  return BigInt(w || "0") * LAMPORTS + BigInt(f.padEnd(9, "0"));
}

export const shortAddress = (a: string, n = 4) => `${a.slice(0, n)}…${a.slice(-n)}`;

/** Seconds → "1:02:03", "02:03". */
export function formatDuration(totalSecs: number): string {
  const s = Math.max(0, Math.floor(totalSecs));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const pad = (x: number) => String(x).padStart(2, "0");
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${pad(m)}:${pad(s % 60)}`;
}

/** Unix seconds relative to now → "12s ago", "5m ago", "3h ago", or a date. */
export function formatAgo(ts: number, now: number): string {
  const d = Math.max(0, now - ts);
  if (d < 60) return `${Math.floor(d)}s ago`;
  if (d < 3600) return `${Math.floor(d / 60)}m ago`;
  if (d < 86_400) return `${Math.floor(d / 3600)}h ago`;
  return new Date(ts * 1000).toLocaleDateString();
}

/** Seconds → "25s", "1m 30s", "2h", "1d 4h": for configured spans, not countdowns. */
export function formatSpan(totalSecs: number): string {
  const s = Math.max(0, Math.round(totalSecs));
  const parts: [number, string][] = [[Math.floor(s / 86_400), "d"], [Math.floor((s % 86_400) / 3600), "h"], [Math.floor((s % 3600) / 60), "m"], [s % 60, "s"]];
  const used = parts.filter(([n]) => n > 0).slice(0, 2);
  return used.length ? used.map(([n, u]) => `${n}${u}`).join(" ") : "0s";
}

export const formatPct = (bps: number) => `${(bps / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}%`;
