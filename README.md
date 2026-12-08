# Guarded PM (Solana Perps & Prediction Markets hackathon)

Submissions close Tue 8 Dec, 4pm ET (11pm SAST).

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

## Status
- `cargo test` compiles and passes (payout math).
- Resolution is done by a resolver key for now. A Pyth price-threshold resolver is the next upgrade if there's time.

## Ship it (in this order)
1. `anchor keys sync` (replaces the placeholder program ID), then `anchor build && anchor deploy --provider.cluster devnet`
2. Write a TS test covering create, bets on both sides, the cool-down refusal, resolve, the dispute wait, and claim.
3. Build a one-page UI: market card, YES/NO bet, a guard status badge, and a claim button.
4. Record a 3-minute demo: a normal bet, a whale bet refused by the cap, a late large bet refused, then the payout.
5. Submit on hackathons.solana.com with the repo and video.
