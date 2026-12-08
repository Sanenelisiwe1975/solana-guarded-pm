import * as anchor from "@coral-xyz/anchor";
import { BN, Program } from "@coral-xyz/anchor";
import { Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram, Transaction } from "@solana/web3.js";
import { expect } from "chai";
import * as fs from "fs";
import * as path from "path";
import type { GuardedPm } from "../target/types/guarded_pm";

// Runs against the deployed program on the cluster in ANCHOR_PROVIDER_URL (devnet).
// Timings are short so the whole flow finishes in about two minutes.
const CLOSE_IN = 60; // seconds until betting closes
const COOLDOWN = 25; // last N seconds before close: large bets refused
const DISPUTE = 10; // seconds after resolve before claims open

const idl = JSON.parse(fs.readFileSync(path.join(__dirname, "../target/idl/guarded_pm.json"), "utf8"));

const sol = (x: number) => new BN(Math.round(x * LAMPORTS_PER_SOL));

describe("guarded_pm (devnet)", () => {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);
  const program = new Program<GuardedPm>(idl as GuardedPm, provider);
  const conn = provider.connection;
  const alice = provider.wallet; // also creator, resolver and guardian
  const bob = Keypair.generate();

  const marketId = new BN(Date.now());
  const [market] = PublicKey.findProgramAddressSync(
    [Buffer.from("market"), alice.publicKey.toBuffer(), marketId.toArrayLike(Buffer, "le", 8)],
    program.programId
  );
  const positionOf = (owner: PublicKey) =>
    PublicKey.findProgramAddressSync(
      [Buffer.from("position"), market.toBuffer(), owner.toBuffer()],
      program.programId
    )[0];

  let closeTs = 0;

  const chainNow = async () => (await conn.getBlockTime(await conn.getSlot("confirmed")))!;
  const waitUntil = async (ts: number) => {
    while ((await chainNow()) < ts) await new Promise((r) => setTimeout(r, 2000));
  };
  const expectErr = async (p: Promise<unknown>, code: string) => {
    try {
      await p;
    } catch (e: any) {
      const got = e?.error?.errorCode?.code ?? String(e);
      expect(got).to.contain(code);
      return;
    }
    expect.fail(`expected ${code}`);
  };
  const bet = (who: Keypair | null, side: number, amount: BN) => {
    const bettor = who ? who.publicKey : alice.publicKey;
    const b = program.methods
      .placeBet(side, amount)
      .accountsPartial({ bettor, market, position: positionOf(bettor) });
    return who ? b.signers([who]).rpc() : b.rpc();
  };

  before(async () => {
    // Fund a second bettor from the provider wallet (devnet airdrops are rate-limited).
    const tx = new Transaction().add(
      SystemProgram.transfer({ fromPubkey: alice.publicKey, toPubkey: bob.publicKey, lamports: 0.3 * LAMPORTS_PER_SOL })
    );
    await provider.sendAndConfirm(tx);
  });

  it("creates a market", async () => {
    closeTs = (await chainNow()) + CLOSE_IN;
    await program.methods
      .createMarket({
        marketId,
        question: "Guarded PM test: will YES win?",
        resolver: alice.publicKey,
        guardian: alice.publicKey,
        closeTs: new BN(closeTs),
        cooldownSecs: new BN(COOLDOWN),
        disputeSecs: new BN(DISPUTE),
        feeBps: 100, // 1%
        maxBetShareBps: 5000, // one bet <= 50% of pool...
        minPoolForShareCap: sol(0.1), // ...once the pool holds 0.1 SOL
        cooldownMaxBet: sol(0.01),
      })
      .accountsPartial({ creator: alice.publicKey, market })
      .rpc();
    const m = await program.account.market.fetch(market);
    expect(m.state).to.deep.equal({ open: {} });
  });

  it("takes bets on both sides", async () => {
    await bet(null, 0, sol(0.05)); // alice YES
    await bet(bob, 1, sol(0.05)); // bob NO
    const m = await program.account.market.fetch(market);
    expect(m.pool[0].toString()).to.equal(sol(0.05).toString());
    expect(m.pool[1].toString()).to.equal(sol(0.05).toString());
  });

  it("refuses a whale bet over the pool-share cap", async () => {
    await expectErr(bet(bob, 1, sol(0.2)), "BetExceedsShareCap");
  });

  it("guardian can pause (bets refused) and unpause", async () => {
    await program.methods.setPaused(true).accountsPartial({ guardian: alice.publicKey, market }).rpc();
    await expectErr(bet(bob, 1, sol(0.001)), "NotOpen");
    await program.methods.setPaused(false).accountsPartial({ guardian: alice.publicKey, market }).rpc();
  });

  it("refuses a large bet inside the cool-down window", async () => {
    await waitUntil(closeTs - COOLDOWN + 1);
    await expectErr(bet(bob, 1, sol(0.03)), "LateBetTooLarge");
  });

  it("resolves YES after close", async () => {
    await expectErr(
      program.methods.resolve(0).accountsPartial({ resolver: alice.publicKey, market }).rpc(),
      "NotClosedYet"
    );
    await waitUntil(closeTs + 1);
    await program.methods.resolve(0).accountsPartial({ resolver: alice.publicKey, market }).rpc();
    const m = await program.account.market.fetch(market);
    expect(m.state).to.deep.equal({ resolved: {} });
  });

  it("blocks claims during the dispute window, then pays the winner", async () => {
    const claim = (who: Keypair | null) => {
      const owner = who ? who.publicKey : alice.publicKey;
      const c = program.methods.claim().accountsPartial({ owner, market, position: positionOf(owner) });
      return who ? c.signers([who]).rpc() : c.rpc();
    };
    await expectErr(claim(null), "InDisputeWindow");

    const m = await program.account.market.fetch(market);
    await waitUntil(m.resolvedTs.toNumber() + DISPUTE + 1);

    const before = await conn.getBalance(market);
    await claim(null);
    const paid = before - (await conn.getBalance(market));
    // whole pool 0.1 SOL to the only YES bettor, minus 1% fee
    expect(paid).to.equal(0.099 * LAMPORTS_PER_SOL);

    await expectErr(claim(null), "AlreadyClaimed");
    await expectErr(claim(bob), "NothingToClaim");
  });

  after(async () => {
    // Return bob's leftover SOL to the provider wallet.
    const bal = await conn.getBalance(bob.publicKey);
    if (bal > 5000) {
      // bob pays the fee himself and sends the rest, so his account closes at 0
      const tx = new Transaction().add(
        SystemProgram.transfer({ fromPubkey: bob.publicKey, toPubkey: alice.publicKey, lamports: bal - 5000 })
      );
      tx.feePayer = bob.publicKey;
      tx.recentBlockhash = (await conn.getLatestBlockhash()).blockhash;
      tx.sign(bob);
      const sig = await conn.sendRawTransaction(tx.serialize());
      await conn.confirmTransaction(sig, "confirmed");
    }
  });
});
