import { AnchorProvider, BN, Program } from "@coral-xyz/anchor";
import { Buffer } from "buffer";
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import idlJson from "../../target/idl/guarded_pm.json";
import type { GuardedPm } from "../../target/types/guarded_pm";
import "./style.css";

// ---------- setup ----------

const RPC = import.meta.env.VITE_RPC_URL ?? "https://api.devnet.solana.com";
const conn = new Connection(RPC, "confirmed");
const idl = idlJson as GuardedPm;
const PROGRAM_ID = new PublicKey(idl.address);
const explorer = (kind: "tx" | "address", id: string) =>
  `https://explorer.solana.com/${kind}/${id}?cluster=devnet`;

type MarketAcc = Awaited<ReturnType<Program<GuardedPm>["account"]["market"]["fetch"]>>;
type PositionAcc = Awaited<ReturnType<Program<GuardedPm>["account"]["position"]["fetch"]>>;

let wallet: any = null; // injected wallet (Phantom / Solflare / Backpack)
let program = makeProgram();
let markets: { publicKey: PublicKey; account: MarketAcc }[] = [];
let selected: PublicKey | null = null;
let market: MarketAcc | null = null;
let position: PositionAcc | null = null;
let clockOffset = 0; // chain time minus local time, seconds
let busy = false;

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const setHTML = (id: string, html: string) => {
  const el = $(id);
  if (el.innerHTML !== html) el.innerHTML = html;
};

function makeProgram() {
  const noSign = async () => {
    throw new Error("Connect a wallet first");
  };
  const w = wallet?.publicKey
    ? {
        publicKey: wallet.publicKey as PublicKey,
        signTransaction: (tx: any) => wallet.signTransaction(tx),
        signAllTransactions: (txs: any[]) => wallet.signAllTransactions(txs),
      }
    : { publicKey: Keypair.generate().publicKey, signTransaction: noSign, signAllTransactions: noSign };
  return new Program<GuardedPm>(idl, new AnchorProvider(conn, w as any, { commitment: "confirmed" }));
}

const me = (): PublicKey | null => wallet?.publicKey ?? null;
const now = () => Math.floor(Date.now() / 1000 + clockOffset);

const marketPda = (creator: PublicKey, id: BN) =>
  PublicKey.findProgramAddressSync(
    [Buffer.from("market"), creator.toBuffer(), id.toArrayLike(Buffer, "le", 8)],
    PROGRAM_ID
  )[0];
const positionPda = (m: PublicKey, owner: PublicKey) =>
  PublicKey.findProgramAddressSync([Buffer.from("position"), m.toBuffer(), owner.toBuffer()], PROGRAM_ID)[0];

// ---------- formatting ----------

const sol = (lamports: BN | bigint | number) => {
  const n = Number(lamports.toString()) / LAMPORTS_PER_SOL;
  return `${n.toLocaleString(undefined, { maximumFractionDigits: 4 })} SOL`;
};
const toLamports = (s: string) => new BN(Math.round(parseFloat(s) * LAMPORTS_PER_SOL));
const short = (k: PublicKey) => `${k.toBase58().slice(0, 4)}…${k.toBase58().slice(-4)}`;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const dur = (secs: number) => {
  secs = Math.max(0, Math.floor(secs));
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  const pad = (x: number) => String(x).padStart(2, "0");
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
};
const stateName = (m: MarketAcc) => Object.keys(m.state)[0] as "open" | "paused" | "resolved" | "voided";
const side = (o: number) => (o === 0 ? "YES" : "NO");

type Phase = { key: string; label: string };
function phase(m: MarketAcc, t = now()): Phase {
  const st = stateName(m);
  const close = m.closeTs.toNumber();
  if (st === "paused") return { key: "paused", label: "Paused" };
  if (st === "voided") return { key: "voided", label: "Voided: refunds" };
  if (st === "resolved") {
    const ends = m.resolvedTs.toNumber() + m.disputeSecs.toNumber();
    return t < ends
      ? { key: "dispute", label: `${side(m.outcome!)} won · dispute window` }
      : { key: "claims", label: `${side(m.outcome!)} won · claims open` };
  }
  if (t < close - m.cooldownSecs.toNumber()) return { key: "open", label: "Open" };
  if (t < close) return { key: "cool", label: "Cool-down" };
  return { key: "closed", label: "Closed · awaiting result" };
}

// parimutuel payout, rounded down exactly like the program
function payout(stake: BN, winPool: BN, total: BN, feeBps: number): bigint {
  const s = BigInt(stake.toString());
  const w = BigInt(winPool.toString());
  if (s === 0n || w === 0n) return 0n;
  const gross = (s * BigInt(total.toString())) / w;
  return (gross * BigInt(10_000 - feeBps)) / 10_000n;
}

// ---------- log ----------

const GUARD_CODES = new Set(["BetExceedsShareCap", "LateBetTooLarge", "NotOpen", "Closed", "InDisputeWindow", "NotClosedYet"]);

function log(kind: "ok" | "refused" | "error" | "info", text: string, sig?: string) {
  const ol = $("log");
  ol.querySelector(".empty-log")?.remove();
  const li = document.createElement("li");
  li.className = kind;
  const t = new Date().toLocaleTimeString();
  li.innerHTML = `<span class="t">${t}</span><span>${esc(text)}</span>${
    sig ? `<a href="${explorer("tx", sig)}" target="_blank" rel="noopener">view tx ↗</a>` : ""
  }`;
  ol.prepend(li);
}

async function run(label: string, fn: () => Promise<string>) {
  if (busy) return;
  if (!me()) {
    log("error", "Connect a wallet first.");
    return;
  }
  busy = true;
  document.body.style.cursor = "progress";
  try {
    const sig = await fn();
    log("ok", `${label}: confirmed`, sig);
  } catch (e: any) {
    const code: string | undefined = e?.error?.errorCode?.code;
    const msg: string | undefined = e?.error?.errorMessage;
    if (code && GUARD_CODES.has(code)) log("refused", `${label}: refused on-chain: ${msg} (${code})`);
    else if (code) log("error", `${label}: ${msg} (${code})`);
    else if (/reject/i.test(String(e?.message))) log("info", `${label}: cancelled in wallet`);
    else log("error", `${label}: ${e?.message ?? e}`);
    console.error(e);
  } finally {
    busy = false;
    document.body.style.cursor = "";
    await refreshSelected();
    void refreshMarkets();
  }
}

// ---------- data ----------

async function syncClock() {
  try {
    const bt = await conn.getBlockTime(await conn.getSlot("confirmed"));
    if (bt) clockOffset = bt - Date.now() / 1000;
  } catch {
    /* keep last offset */
  }
}

async function refreshMarkets() {
  try {
    const all = await program.account.market.all();
    markets = all.sort((a, b) => b.account.closeTs.toNumber() - a.account.closeTs.toNumber());
  } catch (e) {
    console.error(e);
  }
  renderMarkets();
}

async function refreshSelected() {
  if (!selected) return;
  try {
    market = await program.account.market.fetchNullable(selected);
    const owner = me();
    position = owner && market ? await program.account.position.fetchNullable(positionPda(selected, owner)) : null;
  } catch (e) {
    console.error(e);
  }
  renderMarket();
}

function select(pk: PublicKey | null) {
  selected = pk;
  market = null;
  position = null;
  history.replaceState(null, "", pk ? `#${pk.toBase58()}` : location.pathname);
  renderMarkets();
  renderMarket();
  void refreshSelected();
}

// ---------- render ----------

function renderMarkets() {
  if (!markets.length) {
    setHTML("markets", `<li class="none">No markets yet.</li>`);
    return;
  }
  setHTML("markets", markets
    .map(({ publicKey, account: m }) => {
      const p = phase(m);
      const total = m.pool[0].add(m.pool[1]);
      const sel = selected?.equals(publicKey) ? "sel" : "";
      return `<li class="${sel}" data-market="${publicKey.toBase58()}">
        <span class="q">${esc(m.question)}</span>
        <span class="meta"><span class="badge ${p.key}">${p.label}</span>${sol(total)}</span>
      </li>`;
    })
    .join(""));
}

function renderMarket() {
  const view = $("market-view");
  const empty = $("empty");
  if (!selected || !market) {
    view.hidden = true;
    empty.hidden = false;
    empty.textContent = selected ? "Loading market…" : "Pick a market on the left, or create one.";
    return;
  }
  view.hidden = false;
  empty.hidden = true;

  const m = market;
  const t = now();
  const p = phase(m, t);
  const close = m.closeTs.toNumber();
  const cdStart = close - m.cooldownSecs.toNumber();
  const disputeEnds = m.resolvedTs.toNumber() + m.disputeSecs.toNumber();
  const total = m.pool[0].add(m.pool[1]);
  const yesPct = total.isZero() ? 50 : (Number(m.pool[0].toString()) / Number(total.toString())) * 100;

  // clock
  let big = "";
  let sub = "";
  if (p.key === "open") [big, sub] = [dur(close - t), `until close · cool-down in ${dur(cdStart - t)}`];
  else if (p.key === "cool") [big, sub] = [dur(close - t), "until close · cool-down active"];
  else if (p.key === "closed") [big, sub] = ["Closed", "waiting for the resolver"];
  else if (p.key === "dispute") [big, sub] = [dur(disputeEnds - t), "until claims open"];
  else if (p.key === "claims") [big, sub] = [`${side(m.outcome!)} won`, "claims open"];
  else if (p.key === "paused") [big, sub] = ["Paused", "by the guardian"];
  else [big, sub] = ["Voided", "everyone can claim a refund"];

  setHTML("market", `
    <div class="row">
      <div>
        <span class="badge ${p.key}">${p.label}</span>
        <h3 style="margin-top:8px">${esc(m.question)}</h3>
      </div>
      <div class="clock"><div class="big">${big}</div><div class="sub">${sub}</div></div>
    </div>
    <div class="pool">
      <div class="bar"><div class="y" style="width:${yesPct}%"></div><div class="n" style="width:${100 - yesPct}%"></div></div>
      <div class="pool-legend">
        <span class="y">YES ${sol(m.pool[0])} · ${yesPct.toFixed(0)}%</span>
        <span>Pool ${sol(total)}</span>
        <span class="n">NO ${sol(m.pool[1])} · ${(100 - yesPct).toFixed(0)}%</span>
      </div>
    </div>
    <div class="addr">Market <a href="${explorer("address", selected.toBase58())}" target="_blank" rel="noopener">${short(selected)} ↗</a>
      · fee ${(m.feeBps / 100).toFixed(2)}% · resolver ${short(m.resolver)} · guardian ${short(m.guardian)}</div>`);

  // guards
  const capArmed = total.gte(m.minPoolForShareCap);
  const cap = total.muln(m.maxBetShareBps).divn(10_000);
  const betting = p.key === "open" || p.key === "cool";
  const guards = [
    {
      name: "Anti-whale cap",
      cls: !betting ? "" : capArmed ? "active" : "armed",
      desc: !betting
        ? `Betting has closed. One bet could be at most ${m.maxBetShareBps / 100}% of the pool once it held ${sol(m.minPoolForShareCap)}.`
        : capArmed
        ? `Armed. One bet can be at most ${m.maxBetShareBps / 100}% of the pool: <b>${sol(cap)}</b> right now.`
        : `Arms once the pool reaches ${sol(m.minPoolForShareCap)} (now ${sol(total)}). Then one bet can be at most ${m.maxBetShareBps / 100}% of the pool.`,
    },
    {
      name: "Cool-down",
      cls: p.key === "cool" ? "active" : p.key === "open" ? "armed" : "",
      desc:
        p.key === "cool"
          ? `Active. Bets over <b>${sol(m.cooldownMaxBet)}</b> are refused until close (${dur(close - t)}).`
          : p.key === "open"
            ? `Starts in ${dur(cdStart - t)}. In the last ${m.cooldownSecs.toNumber()}s, bets over ${sol(m.cooldownMaxBet)} are refused.`
            : `Ended. Betting has closed.`,
    },
    {
      name: "Guardian",
      cls: p.key === "paused" ? "active" : "ok",
      desc:
        p.key === "paused"
          ? `Market paused by ${short(m.guardian)}. Can unpause or void. Can never resolve or move funds.`
          : `${short(m.guardian)} can pause, or void during the dispute window. Can never resolve or move funds.`,
    },
    {
      name: "Dispute window",
      cls: p.key === "dispute" ? "active" : p.key === "claims" ? "ok" : "",
      desc:
        p.key === "dispute"
          ? `Claims are locked for ${dur(disputeEnds - t)} so a bad resolution can be voided.`
          : p.key === "claims"
            ? "Passed. Claims are open."
            : `Claims open ${m.disputeSecs.toNumber()}s after resolution.`,
    },
  ];
  setHTML("guards", guards
    .map((g) => `<div class="guard ${g.cls}"><div class="name"><span class="dot"></span>${g.name}</div><div class="desc">${g.desc}</div></div>`)
    .join(""));

  // bet hint
  const amtStr = $<HTMLInputElement>("amount").value;
  const amt = amtStr && parseFloat(amtStr) > 0 ? toLamports(amtStr) : null;
  const hints: string[] = [];
  if (!betting) hints.push("Betting is closed for this market.");
  if (betting && capArmed && amt && amt.gt(cap)) hints.push(`<span class="warn">Over the anti-whale cap (${sol(cap)}): the program will refuse it.</span>`);
  if (p.key === "cool" && amt && amt.gt(m.cooldownMaxBet)) hints.push(`<span class="warn">Over the cool-down limit (${sol(m.cooldownMaxBet)}): the program will refuse it.</span>`);
  if (!hints.length) hints.push("Bets go straight to the program; it enforces every guard on-chain.");
  setHTML("bet-hint", hints.join(" "));
  document.querySelectorAll<HTMLButtonElement>('[data-action="bet"]').forEach((b) => (b.disabled = !me()));

  renderPosition(m, p, t, disputeEnds, total);
  renderAdmin(m, p, t, close);
}

function renderPosition(m: MarketAcc, p: Phase, t: number, disputeEnds: number, total: BN) {
  if (!me()) {
    setHTML("position", `<p class="note">Connect a wallet to see your position.</p>`);
    return;
  }
  if (!position) {
    setHTML("position", `<p class="note">No bets from ${short(me()!)} in this market yet.</p>`);
    return;
  }
  const pos = position;
  const st = stateName(m);
  let claimable = 0n;
  let note = "";
  if (st === "voided") claimable = BigInt(pos.stake[0].add(pos.stake[1]).toString());
  if (st === "resolved") {
    const w = m.outcome!;
    claimable = payout(pos.stake[w], m.pool[w], total, m.feeBps);
    if (t < disputeEnds) note = `Claims open in ${dur(disputeEnds - t)}. Claiming earlier is refused by the program.`;
  }
  const ifYes = payout(pos.stake[0], m.pool[0], total, m.feeBps);
  const ifNo = payout(pos.stake[1], m.pool[1], total, m.feeBps);

  const rows = [
    ["Your YES stake", sol(pos.stake[0])],
    ["Your NO stake", sol(pos.stake[1])],
  ];
  if (st === "open" || st === "paused") {
    rows.push(["If YES wins", sol(ifYes)], ["If NO wins", sol(ifNo)]);
  } else {
    rows.push([st === "voided" ? "Refund" : "Payout", pos.claimed ? `${sol(claimable)} (claimed)` : sol(claimable)]);
  }
  const canClaim = !pos.claimed && claimable > 0n && (st === "voided" || st === "resolved");
  if (pos.claimed) note = "Already claimed.";
  else if (st === "resolved" && claimable === 0n) note = "Your side lost, so there's nothing to claim.";
  else if (st === "open" || st === "paused" || p.key === "closed") note = "Claims open after the market is resolved and the dispute window passes.";

  setHTML("position", `
    <dl class="kv">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")}</dl>
    <div class="actions">
      <button class="btn" data-action="claim" ${canClaim ? "" : "disabled"}>${canClaim ? `Claim ${sol(claimable)}` : "Claim"}</button>
      <span class="note">${note}</span>
    </div>`);
}

function renderAdmin(m: MarketAcc, p: Phase, t: number, close: number) {
  const owner = me();
  const isResolver = !!owner && owner.equals(m.resolver);
  const isGuardian = !!owner && owner.equals(m.guardian);
  $("admin-wrap").hidden = !(isResolver || isGuardian);
  const st = stateName(m);
  let html = "";
  if (isResolver) {
    const canResolve = st === "open" || st === "paused";
    html += `<div class="role"><h3>Resolver</h3>
      <p>${canResolve ? (t < close ? `Can resolve after close (${dur(close - t)}). Resolving early is refused on-chain.` : "Betting has closed. Pick the result.") : "Already resolved."}</p>
      <div class="actions">
        <button class="btn yes" data-action="resolve" data-side="0" ${canResolve ? "" : "disabled"}>Resolve YES</button>
        <button class="btn no" data-action="resolve" data-side="1" ${canResolve ? "" : "disabled"}>Resolve NO</button>
      </div></div>`;
  }
  if (isGuardian) {
    const canVoid = st === "paused" || p.key === "dispute";
    html += `<div class="role"><h3>Guardian</h3>
      <p>Can pause and unpause, and void a paused market or one in its dispute window. Can't resolve or move funds.</p>
      <div class="actions">
        ${st === "paused" ? `<button class="btn" data-action="pause" data-v="0">Unpause</button>` : `<button class="btn warn" data-action="pause" data-v="1" ${st === "open" ? "" : "disabled"}>Pause</button>`}
        <button class="btn danger" data-action="void" ${canVoid ? "" : "disabled"}>Void market</button>
      </div></div>`;
  }
  setHTML("admin", html);
}

// ---------- actions ----------

async function connect() {
  const w = window as any;
  const provider = w.phantom?.solana ?? w.solflare ?? w.backpack ?? w.solana;
  if (!provider) {
    log("error", "No Solana wallet found. Install Phantom, Solflare or Backpack, then reload.");
    return;
  }
  if (wallet) {
    await wallet.disconnect?.();
    wallet = null;
  } else {
    await provider.connect();
    wallet = provider;
    provider.on?.("accountChanged", (pk: PublicKey | null) => {
      if (!pk) wallet = null;
      program = makeProgram();
      updateConnectBtn();
      void refreshSelected();
    });
    log("info", `Connected ${short(wallet.publicKey)}. Make sure your wallet is set to devnet.`);
  }
  program = makeProgram();
  updateConnectBtn();
  await refreshSelected();
}

function updateConnectBtn() {
  const b = $("connect");
  b.textContent = me() ? `${short(me()!)} · Disconnect` : "Connect wallet";
  b.classList.toggle("ghost", !!me());
}

async function onAction(el: HTMLElement) {
  const action = el.dataset.action;
  if (!selected || !market) return;
  const mk = selected;
  const owner = me();
  if (action === "bet") {
    const s = Number(el.dataset.side);
    const raw = $<HTMLInputElement>("amount").value;
    if (!(parseFloat(raw) > 0)) return log("error", "Enter an amount above 0.");
    const amt = toLamports(raw);
    await run(`Bet ${sol(amt)} on ${side(s)}`, () =>
      program.methods.placeBet(s, amt).accountsPartial({ bettor: owner!, market: mk, position: positionPda(mk, owner!) }).rpc()
    );
  } else if (action === "claim") {
    await run("Claim", () =>
      program.methods.claim().accountsPartial({ owner: owner!, market: mk, position: positionPda(mk, owner!) }).rpc()
    );
  } else if (action === "resolve") {
    const o = Number(el.dataset.side);
    await run(`Resolve ${side(o)}`, () => program.methods.resolve(o).accountsPartial({ resolver: owner!, market: mk }).rpc());
  } else if (action === "pause") {
    const v = el.dataset.v === "1";
    await run(v ? "Pause" : "Unpause", () =>
      program.methods.setPaused(v).accountsPartial({ guardian: owner!, market: mk }).rpc()
    );
  } else if (action === "void") {
    await run("Void market", () => program.methods.voidMarket().accountsPartial({ guardian: owner!, market: mk }).rpc());
  }
}

async function createMarket(form: HTMLFormElement) {
  const f = new FormData(form);
  const owner = me();
  if (!owner) return log("error", "Connect a wallet first.");
  const num = (k: string) => parseFloat(String(f.get(k)));
  const key = (k: string) => {
    const v = String(f.get(k) ?? "").trim();
    return v ? new PublicKey(v) : owner;
  };
  let resolver: PublicKey, guardian: PublicKey;
  try {
    resolver = key("resolver");
    guardian = key("guardian");
  } catch {
    return log("error", "Resolver or guardian is not a valid address.");
  }
  await syncClock();
  const marketId = new BN(Date.now());
  const mk = marketPda(owner, marketId);
  const args = {
    marketId,
    question: String(f.get("question")),
    resolver,
    guardian,
    closeTs: new BN(now() + Math.round(num("closeMin") * 60)),
    cooldownSecs: new BN(Math.round(num("cooldown"))),
    disputeSecs: new BN(Math.round(num("dispute"))),
    feeBps: Math.round(num("fee") * 100),
    maxBetShareBps: Math.round(num("share") * 100),
    minPoolForShareCap: toLamports(String(f.get("minPool"))),
    cooldownMaxBet: toLamports(String(f.get("cdMax"))),
  };
  await run("Create market", () => program.methods.createMarket(args).accountsPartial({ creator: owner, market: mk }).rpc());
  form.hidden = true;
  await refreshMarkets();
  if (markets.some((m) => m.publicKey.equals(mk))) select(mk);
}

// ---------- wire up ----------

$("connect").addEventListener("click", () => void connect().catch((e) => log("error", String(e?.message ?? e))));
$("toggle-create").addEventListener("click", () => {
  const f = $("create");
  f.hidden = !f.hidden;
});
$<HTMLFormElement>("create").addEventListener("submit", (e) => {
  e.preventDefault();
  void createMarket(e.target as HTMLFormElement);
});
// Act on press, not click: the per-second redraw can replace an element between
// mousedown and mouseup, which would swallow a click. Keyboard activation still uses click.
const onPress = (e: Event) => {
  if (e.type === "click" && (e as MouseEvent).detail !== 0) return;
  if (e.type === "mousedown" && (e as MouseEvent).button !== 0) return;
  const t = e.target as HTMLElement;
  const li = t.closest<HTMLElement>("[data-market]");
  if (li) return select(new PublicKey(li.dataset.market!));
  const el = t.closest<HTMLElement>("[data-action]");
  if (el && !(el as HTMLButtonElement).disabled) void onAction(el);
};
document.addEventListener("mousedown", onPress);
document.addEventListener("click", onPress);
$("amount").addEventListener("input", () => renderMarket());

$("log").innerHTML = `<li class="empty-log">Transactions and guard refusals show up here.</li>`;
if (location.hash.length > 30) {
  try {
    selected = new PublicKey(location.hash.slice(1));
  } catch {
    /* ignore bad hash */
  }
}

async function init() {
  await syncClock();
  await Promise.all([refreshMarkets(), refreshSelected()]);
}
void init();
setInterval(() => {
  renderMarket();
  renderMarkets();
}, 1000);
setInterval(() => void refreshSelected(), 4000);
setInterval(() => void refreshMarkets(), 15000);
setInterval(() => void syncClock(), 60000);
