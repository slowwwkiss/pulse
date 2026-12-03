# Pulse — frontend (Next.js, devnet only)

News-to-market agent on pm-AMM. Every headline becomes a tradable market.
This app is the demo judges open: market list, market detail + trade box,
create market, burner wallet, resolution evidence log.

**Devnet only. No mainnet, no real funds, no fees paid, no KYC.**

## Run

```bash
npm install
npm run dev        # http://localhost:3000
npm run build      # production build check
```

Env (optional, all have devnet defaults):

- `NEXT_PUBLIC_RPC_URL` — Solana RPC (default `https://api.devnet.solana.com`)

## What works right now (verified 1 Des, live devnet reads)

- **Market list** (`/`) — `fetchAllMarkets(443)` live from devnet, filtered
  live by `endTs`/`resolved`, YES% via `priceFromReserves` + `L_eff`,
  countdown to expiry, search, ended/resolved section. Auto-refresh 30s.
- **Market detail** (`/market/[pda]`) — live price, pool value, reserves,
  your YES/NO/LP position; trade box (buy YES/NO, sell YES/NO) with
  on-chain quotes (2% fee + 1% slippage bound); LP deposit / withdraw-all /
  claim residuals; claim winnings after resolution; resolve buttons for the
  market authority; evidence log + 60-min dispute-window countdown + flag
  button (flagged markets are held for manual review).
- **Create market** (`/create`) — name (1–64 bytes), duration (≥300s),
  seed price, seed liquidity → `client.send.createMarket`.
- **Burner wallet** — 1-tap keypair generated in the browser, stored in
  localStorage (`pulse-burner-wallet-v1`), never leaves the browser.
  Faucet button POSTs `https://pm-amm-devnet.vercel.app/api/faucet`
  (1,000 mUSDC, 1/wallet/hour).

## What is blocked — needs devnet SOL

Every on-chain transaction (trade, LP, claim, create, resolve) is guarded by
the SOL check: **wallet SOL must be ≥ 0.05**, otherwise the button is disabled
and a blocker explains how to get devnet SOL
(`https://faucet.solana.com` — paste the burner address). **No transaction
is ever sent while SOL is below the threshold.**

Current status (1 Des 17:xx WIB):

- Builder wallet `8wGc1q3oemp5ZfKHcBhxgHB78RSGQGQEuqkShs6TfBy2`: 1,000 mUSDC, **0 SOL**.
- pm-AMM faucet SOL drip is dry (`solSkipped: "reserve"`); public devnet
  airdrop is closed (410). SOL is being sourced by the parent agent via the
  browser faucet. Until it lands, the UI is fully usable for reads and the
  SOL blockers show exactly what is missing.
- No market has been created by Pulse yet (M1 blocked on SOL) — the list
  shows the existing devnet markets (2,049 total, ~125 live at probe time).

## Evidence log

`public/evidence.json` is the resolver evidence store the detail page reads
(`{version, entries: [{marketId, marketPda, outcome, source, price, feed,
timestamp, tx, note}]}`). Empty for now — the resolver loop (agent, 3 Des)
appends entries. The page shows "Belum ada evidence" until then.

## Stack / notes

- Next.js 16 (App Router) + React 19 + TypeScript.
- `@pm-amm/sdk` 0.2.0, `@solana/web3.js` 1.99, `@anchor-lang/core` 1.2,
  `@solana/spl-token` 0.4. Program `GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y`,
  mUSDC mint `3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ` (6 dp).
- All SDK use is client-side (`"use client"` pages) — no SSR of Anchor/BN.
- LP shares are I80F48 (u128, 2^48 scale) — verified against the program
  source (`anchor/programs/pm_amm/src/instructions/deposit_liquidity.rs`):
  display via `i80f48ToNumber`, withdraw passes the raw u128 as bigint.
- Sell quotes invert `estimateSwapOutput` by bisection (the SDK only models
  USDC→YES/NO buys).
- Fee: 2% on the USDC leg — quotes use 0.98× input, minOutput adds 1%
  slippage on top.
