# Guarded PM

Built for the Solana Perps & Prediction Markets hackathon.

**Demo video:** _add link_

Prediction markets get manipulated near close (one whale flips the pool seconds before lock) and drained by bad resolutions. Guarded PM enforces safety rules inside the program, so no front-end can skip them.

A parimutuel binary prediction market with built-in safety rules:
- **Anti-whale cap:** a single bet can't exceed a set share of the pool once the pool is large enough.
- **Cool-down window:** bets above a set size are refused in the final minutes before close. They're refused rather than pausing the market, so nobody can freeze it for free.
- **Guardian:** can pause and unpause, and can void during the dispute window. Can never resolve and can never move funds.
- **Dispute window:** claims open only after it ends. If nobody backed the winning side, the market is voided and everyone is refunded.

Funds are native SOL held in the market account. Payouts round down, so the account never pays out more than it holds.

## Deployed (devnet)
- Program: `14ikkiVjN8eDTYyYRmXnodPJGCAHgL1M8Ti8SMPRa81o` ([explorer](https://explorer.solana.com/address/14ikkiVjN8eDTYyYRmXnodPJGCAHgL1M8Ti8SMPRa81o?cluster=devnet))
- IDL is published on-chain (`anchor idl fetch 14ikki… --provider.cluster devnet`)

## Run the UI
```
cd app && npm install && npm run dev
```
Open the printed localhost URL, set your wallet (Phantom, Solflare, Backpack or any Wallet Standard wallet) to devnet, and connect. Use **New market** to create one; the resolver and guardian default to your wallet. Optional: copy `app/.env.example` to `app/.env` and set `VITE_RPC_URL` to a dedicated devnet RPC.

`npm run build` type-checks and builds to `app/dist`; `npm test` runs the unit tests for the market logic.

Stack: React 19, TypeScript, Vite, Tailwind v4, Solana wallet adapter, TanStack Query, Anchor client generated from the IDL.

```
app/src/
  lib/          pure logic, no React: market math and guard checks (mirrors the program), formatting, error decoding, instruction wrappers
  hooks/        data and side effects: RPC queries, the tx → toast → refetch loop, cluster-time clock, session log of refused attempts
  components/   UI; ui/ holds the primitives (Button, Card, Badge, Address…)
```
Notes:
- Countdowns use cluster time, not the browser clock, so they match what the program enforces.
- The bet ticket predicts guard refusals with the same checks, in the same order, as `place_bet`, but still lets you submit so the demo shows the program refusing it.
- Refused transactions fail in simulation and never land on-chain, so the activity feed merges on-chain program events with this session's refused attempts.

## Run the tests
```
npm install
ANCHOR_PROVIDER_URL=https://api.devnet.solana.com ANCHOR_WALLET=~/.config/solana/id.json npm test
```
End-to-end against the deployed program, about 2 minutes: create, bets on both sides, whale cap refusal, pause/unpause, cool-down refusal, resolve, dispute-window refusal, payout.

## Build from source
Needs the Agave CLI 4.x (`agave-install init stable`) and Anchor CLI 0.31.1. Devnet now only accepts SBPFv3 programs, which the 4.x toolchain builds by default.
```
cargo build-sbf            # or: anchor build
cargo test                 # payout math unit tests
anchor idl build -p guarded_pm -o target/idl/guarded_pm.json -t target/types/guarded_pm.ts
```
`Cargo.lock` pins `blake3` to 1.5.5 so the build works with the Rust shipped in the Solana platform tools.

## Known limitations
- **Trusted resolver.** A resolver key sets the outcome. The dispute window and guardian void limit the damage from a bad result; an oracle resolver (for example a Pyth price threshold) is the natural next step.
- **Fees stay in the market account.** There's no instruction yet for the creator to withdraw collected fees.
- **Accounts aren't closed.** Market and position accounts keep their rent after settlement; a close instruction would return it.
- **Devnet only.** Not audited.
