# Guarded PM (Solana Perps & Prediction Markets hackathon)

Submissions close Tue 8 Dec, 4pm ET (11pm SAST).

A parimutuel binary prediction market with built-in safety rules:
- **Anti-whale cap:** a single bet can't exceed a set share of the pool once the pool is large enough.
- **Cool-down window:** bets above a set size are refused in the final minutes before close. They're refused rather than pausing the market, so nobody can freeze it for free.
- **Guardian:** can pause and unpause, and can void during the dispute window. Can never resolve and can never move funds.
- **Dispute window:** claims open only after it ends. If nobody backed the winning side, the market is voided and everyone is refunded.

Funds are native SOL held in the market account. Payouts round down, so the account never pays out more than it holds.

## Status
- `cargo test` compiles and passes (payout math).
- Resolution is done by a resolver key for now. A Pyth price-threshold resolver is the next upgrade if there's time.

## Ship it (in this order)
1. `anchor keys sync` (replaces the placeholder program ID), then `anchor build && anchor deploy --provider.cluster devnet`
2. Write a TS test covering create, bets on both sides, the cool-down refusal, resolve, the dispute wait, and claim.
3. Build a one-page UI: market card, YES/NO bet, a guard status badge, and a claim button.
4. Record a 3-minute demo: a normal bet, a whale bet refused by the cap, a late large bet refused, then the payout.
5. Submit on hackathons.solana.com with the repo and video.
