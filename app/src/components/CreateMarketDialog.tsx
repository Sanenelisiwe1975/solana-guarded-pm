import { useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { PublicKey } from "@solana/web3.js";
import { ChevronDown, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useNow } from "../hooks/ChainClock";
import { useProgram } from "../hooks/useProgram";
import { useTransaction } from "../hooks/useTransaction";
import { parseSol } from "../lib/format";
import { createMarket, type CreateMarketInput } from "../lib/instructions";
import { Button } from "./ui/Button";
import { cn } from "./ui/cn";

interface FormState {
  question: string;
  closeMinutes: string;
  cooldownSecs: string;
  disputeSecs: string;
  feePct: string;
  sharePct: string;
  minPool: string;
  cooldownMax: string;
  resolver: string;
  guardian: string;
}

const PRESETS: Record<"demo" | "hour" | "day", { label: string; v: Partial<FormState> }> = {
  demo: { label: "5-min demo", v: { closeMinutes: "5", cooldownSecs: "90", disputeSecs: "30" } },
  hour: { label: "1 hour", v: { closeMinutes: "60", cooldownSecs: "600", disputeSecs: "300" } },
  day: { label: "1 day", v: { closeMinutes: "1440", cooldownSecs: "3600", disputeSecs: "3600" } },
};

const INITIAL: FormState = {
  question: "",
  closeMinutes: "5",
  cooldownSecs: "90",
  disputeSecs: "30",
  feePct: "1",
  sharePct: "50",
  minPool: "0.1",
  cooldownMax: "0.01",
  resolver: "",
  guardian: "",
};

type Errors = Partial<Record<keyof FormState, string>>;

function validate(f: FormState, me: PublicKey | null): { errors: Errors; input?: Omit<CreateMarketInput, "closeTs"> & { closeSecs: number } } {
  const e: Errors = {};
  const num = (k: keyof FormState) => Number(f[k]);
  const q = f.question.trim();
  if (!q) e.question = "Ask a yes/no question.";
  else if (new TextEncoder().encode(q).length > 200) e.question = "Keep it under 200 bytes.";

  const closeSecs = Math.round(num("closeMinutes") * 60);
  if (!(closeSecs >= 60)) e.closeMinutes = "At least 1 minute.";
  const cooldown = Math.round(num("cooldownSecs"));
  if (!(cooldown >= 0)) e.cooldownSecs = "0 or more.";
  else if (closeSecs && cooldown >= closeSecs - 15) e.cooldownSecs = "Must end well before close.";
  const dispute = Math.round(num("disputeSecs"));
  if (!(dispute >= 0)) e.disputeSecs = "0 or more.";
  const fee = num("feePct");
  if (!(fee >= 0 && fee <= 5)) e.feePct = "0–5%.";
  const share = num("sharePct");
  if (!(share > 0 && share <= 100)) e.sharePct = "1–100%.";
  const minPool = parseSol(f.minPool);
  if (minPool === null) e.minPool = "Enter a SOL amount.";
  const cdMax = parseSol(f.cooldownMax);
  if (cdMax === null) e.cooldownMax = "Enter a SOL amount.";

  const key = (k: "resolver" | "guardian") => {
    const v = f[k].trim();
    if (!v) return me;
    try { return new PublicKey(v); } catch { e[k] = "Not a valid address."; return null; }
  };
  const resolver = key("resolver");
  const guardian = key("guardian");

  if (Object.keys(e).length || !resolver || !guardian) return { errors: e };
  return {
    errors: e,
    input: {
      question: q, resolver, guardian, closeSecs, cooldownSecs: cooldown, disputeSecs: dispute,
      feeBps: Math.round(fee * 100), maxBetShareBps: Math.round(share * 100),
      minPoolForShareCap: minPool!, cooldownMaxBet: cdMax!,
    },
  };
}

export function CreateMarketDialog({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (address: string) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const { publicKey } = useWallet();
  const { setVisible } = useWalletModal();
  const program = useProgram();
  const now = useNow();
  const tx = useTransaction<{ signature: string; market: string }>();
  const [f, setF] = useState<FormState>(INITIAL);
  const [touched, setTouched] = useState(false);
  const [advanced, setAdvanced] = useState(false);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const { errors, input } = useMemo(() => validate(f, publicKey), [f, publicKey]);
  const show = (k: keyof FormState) => (touched ? errors[k] : undefined);
  const set = (k: keyof FormState) => (e: React.ChangeEvent<HTMLInputElement>) => setF((s) => ({ ...s, [k]: e.target.value }));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (!publicKey) return setVisible(true);
    if (!input) return;
    const { closeSecs, ...rest } = input;
    tx.mutate(
      { label: "Create market", send: () => createMarket(program, publicKey, { ...rest, closeTs: now + closeSecs }), signature: (r) => r.signature },
      {
        onSuccess: (r) => {
          setF(INITIAL);
          setTouched(false);
          onCreated(r.market);
        },
      }
    );
  };

  return (
    <dialog ref={ref} onClose={onClose} onCancel={onClose} aria-labelledby="create-title"
      className="m-auto w-[min(560px,calc(100vw-2rem))] rounded-2xl border border-line bg-surface p-0 text-fg shadow-2xl backdrop:bg-black/70 backdrop:backdrop-blur-sm">
      <form onSubmit={submit} noValidate>
        <header className="flex items-start justify-between border-b border-line px-6 py-5">
          <div>
            <h2 id="create-title" className="text-lg font-semibold">New market</h2>
            <p className="mt-0.5 text-sm text-muted">A YES/NO parimutuel pool with its guards set at creation. They can't be changed later.</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-muted hover:bg-surface-3 hover:text-fg" aria-label="Close"><X className="size-4" /></button>
        </header>

        <div className="max-h-[65vh] space-y-5 overflow-y-auto px-6 py-5">
          <Field label="Question" error={show("question")}>
            <input autoFocus value={f.question} onChange={set("question")} placeholder="Will SOL close above $200 on Friday?" className={input_(show("question"))} maxLength={200} />
          </Field>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-medium text-muted">Timing</span>
              <div className="flex gap-1">
                {Object.entries(PRESETS).map(([k, p]) => (
                  <button key={k} type="button" onClick={() => setF((s) => ({ ...s, ...p.v }))} className="h-6 rounded-md bg-surface-3 px-2 text-[11px] font-medium text-muted hover:text-fg">{p.label}</button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <Field label="Closes in" suffix="min" error={show("closeMinutes")}><input inputMode="decimal" value={f.closeMinutes} onChange={set("closeMinutes")} className={input_(show("closeMinutes"))} /></Field>
              <Field label="Cool-down" suffix="sec" error={show("cooldownSecs")}><input inputMode="numeric" value={f.cooldownSecs} onChange={set("cooldownSecs")} className={input_(show("cooldownSecs"))} /></Field>
              <Field label="Dispute window" suffix="sec" error={show("disputeSecs")}><input inputMode="numeric" value={f.disputeSecs} onChange={set("disputeSecs")} className={input_(show("disputeSecs"))} /></Field>
            </div>
          </div>

          <div>
            <span className="mb-2 block text-xs font-medium text-muted">Guards</span>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Max bet share of pool" suffix="%" error={show("sharePct")}><input inputMode="decimal" value={f.sharePct} onChange={set("sharePct")} className={input_(show("sharePct"))} /></Field>
              <Field label="Share cap arms at pool" suffix="SOL" error={show("minPool")}><input inputMode="decimal" value={f.minPool} onChange={set("minPool")} className={input_(show("minPool"))} /></Field>
              <Field label="Max bet in cool-down" suffix="SOL" error={show("cooldownMax")}><input inputMode="decimal" value={f.cooldownMax} onChange={set("cooldownMax")} className={input_(show("cooldownMax"))} /></Field>
              <Field label="Fee on winnings" suffix="%" error={show("feePct")}><input inputMode="decimal" value={f.feePct} onChange={set("feePct")} className={input_(show("feePct"))} /></Field>
            </div>
          </div>

          <div>
            <button type="button" onClick={() => setAdvanced((a) => !a)} aria-expanded={advanced} className="flex items-center gap-1 text-xs font-medium text-muted hover:text-fg">
              <ChevronDown className={cn("size-3.5 transition", advanced && "rotate-180")} /> Roles
              <span className="text-faint">· resolver and guardian default to your wallet</span>
            </button>
            {advanced && (
              <div className="mt-3 space-y-3">
                <Field label="Resolver (sets the result)" error={show("resolver")}><input value={f.resolver} onChange={set("resolver")} placeholder={publicKey?.toBase58() ?? "Your wallet"} className={cn(input_(show("resolver")), "font-mono text-xs")} /></Field>
                <Field label="Guardian (can pause and void)" error={show("guardian")}><input value={f.guardian} onChange={set("guardian")} placeholder={publicKey?.toBase58() ?? "Your wallet"} className={cn(input_(show("guardian")), "font-mono text-xs")} /></Field>
              </div>
            )}
          </div>
        </div>

        <footer className="flex items-center justify-end gap-2 border-t border-line px-6 py-4">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={tx.isPending}>{publicKey ? "Create market" : "Connect wallet"}</Button>
        </footer>
      </form>
    </dialog>
  );
}

const input_ = (err?: string) =>
  cn("h-10 w-full rounded-lg border bg-bg px-3 text-sm outline-none transition placeholder:text-faint focus:border-accent", err ? "border-no/60" : "border-line");

function Field({ label, suffix, error, children }: { label: string; suffix?: string; error?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs text-muted">{label}</span>
      <span className="relative block">
        {children}
        {suffix && <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs text-faint">{suffix}</span>}
      </span>
      {error && <span className="mt-1 block text-xs text-no">{error}</span>}
    </label>
  );
}
