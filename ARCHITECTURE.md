# PULSE — Architecture (wedge A: news-to-market agent on pm-AMM)

## Product in one line
Every headline becomes a tradable market. Pulse's agent reads news, creates a
binary market on pm-AMM, seeds it, trades on its own forecast, and resolves it
automatically via a Pyth price feed plus a dispute window.

## Why this wedge (and not pure perps)
Perps from zero in 4 days (oracle + funding rate + liquidation) cannot be
competitive. pm-AMM is already built, audited-by-tests (266 tests), live on
devnet with a 5-minute quickstart. The kit's own §7 lists resolution (oracle
adapter + dispute window + AI resolver) as the top open problem. We build the
missing layer on top of a finished engine — exactly what the PREDICT bounty
rewards (pm-AMM must be core, not a side feature).

## Components
1. **Frontend (Next.js, Vercel, devnet)** — the demo judges open.
   - Market list (`fetchAllMarkets(443)`, filter live by `endTs`/`resolved`)
   - Market detail: live price (`priceFromReserves` + `L_eff`), trade box
     (buy YES/NO, sell), LP deposit/withdraw, claim winnings
   - Create market (binary, custom seed price, duration)
   - Burner wallet: 1-tap judge onboarding — browser keypair, auto-funded via
     faucet API (role `player`: 1,000 mUSDC + 0.02 SOL), no wallet install
   - Resolution evidence log: every market shows its resolver's evidence
     (Pyth price + source + timestamp) and dispute-window countdown
2. **News agent (Node .cjs service, runs on VM loop)** — the product's brain.
   - Ingest: RSS (CoinDesk, Cointelegraph, Decrypt, The Block) + CryptoPanic
     free API as secondary. No X scraping for v1 (X is 403 from cloud; RSS is free).
   - Extract: LLM (Gemini, parent-held key) turns a headline into
     {question (≤64 bytes), event type (price-threshold vs news-event),
     probability 1–99%, expiry, sources}.
   - Price markets: "Will SOL close above $X on <date>?" — fair probability
     from Pyth spot + historical vol (no LLM needed for the number; LLM only
     picks the strike/date from the news).
   - News-event markets: LLM estimates probability from the story + sources.
   - Act: `createMarket` (seed 50 mUSDC at forecast price) → trade toward
     fair value as new info arrives → hold to expiry.
   - The agent is itself an on-chain user: every create/seed/trade is a real
     devnet transaction — that IS the traction story for the PREDICT bounty
     (users/trades/volume/fees, all verifiable on-chain).
3. **Resolver (same agent service, separate loop)**
   - Watches expired markets. Price markets: read Pyth SOL/USD + BTC/USD at
     resolution time (first check after `endTs`), publish evidence
     (price, feed, timestamp) to the evidence log, wait out the dispute window
     (60 min), then `resolveMarket(market, side)` as market authority.
   - News-event markets: LLM reads the outcome from 2+ cited sources,
     publishes the evidence, same dispute window, then resolves.
   - Dispute window (honest scope): time-delayed resolution + public evidence.
     Anyone can flag a wrong resolution in the app before the window closes;
     a flagged market is held for manual review and NOT auto-resolved.
     (A fully on-chain challenge mechanism needs a custom program — out of
     scope for 4 days; do not pretend otherwise in the pitch.)
   - After resolution: winners `claimWinnings` (1 mUSDC per winning token).

## Data flow (happy path)
RSS/news → LLM extract → {question, p, expiry} → createMarket(seed 50 mUSDC @ p)
→ agent trades toward fair value → users trade via burner wallets → expiry →
resolver reads Pyth / LLM outcome → evidence published → 60-min dispute window
→ resolveMarket → winners claim.

## Tech stack
- Frontend: Next.js + `@pm-amm/sdk` + `@solana/web3.js` + `@anchor-lang/core` +
  `@solana/spl-token` + `buffer` polyfill. One copy of web3.js.
- Agent: Node `.cjs` (CJS required — `@anchor-lang/core` is CJS, raw Node ESM
  fails on `BN`), `require()` style, same SDK.
- Units: `send.*` = human USDC except `send.swap`/`send.redeemPair` = raw 6dp.
  Fee 2% on USDC leg — quote on `0.98 × amountIn` for `minOutput`.
- RPC: `https://api.devnet.solana.com` (claim OrbitFlare Developer free week if throttled).
- LLM: Gemini (parent connector key, env only — never commit).

## Deployment
- Frontend: Vercel (public URL = live demo for judges + submission).
- Agent: loop process on the VM (parent's), logs to `agent/agent.log`;
  state in `agent/state.json` (markets created, positions, resolutions).
- All devnet. No mainnet, no real funds, no fees paid, no KYC.

## Risks
- Public devnet RPC rate-limited → OrbitFlare free week (signup + Discord ticket).
- Faucet SOL drip dry (reserve guard) → faucet.solana.com via browser.
- Devnet reset by Solana Labs → recreate markets (agent state is rebuildable).
- Traction weight: judges want real users — burner wallets + agent trading must
  produce visible on-chain volume; the pitch must show real numbers, not plans.
