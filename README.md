# Pulse — news-to-market agent on pm-AMM

Every headline becomes a tradable market. Pulse reads crypto news, turns it
into binary prediction markets on [pm-AMM](https://github.com/ellipsis-labs/pm-amm)
(Solana devnet), seeds liquidity, trades on its own forecast, and resolves
automatically via a multi-source price feed + a 60-minute dispute window.

Built for the **Solana Perps and Prediction Markets hackathon**
(1–8 Dec 2026, submissions close 8 Dec 16:00 ET). Devnet only — no mainnet,
no real funds.

## How it works

```
RSS news → LLM extract → {question, probability, expiry} → createMarket (seed 50 mUSDC)
→ agent trades toward fair value → users trade via burner wallets → expiry
→ resolver reads spot price / LLM outcome → evidence published
→ 60-min dispute window → resolveMarket → winners claim
```

- **Price markets** ("Will SOL close above $150 by Dec 5?"): the strike comes
  from the headline, the probability from spot price + historical vol
  (lognormal) — the LLM never sets a price.
- **News-event markets** ("Will the SEC approve a spot Solana ETF by Dec 31?"):
  Gemini estimates the probability and, at expiry, the outcome from 2+ cited
  sources.
- **Resolver**: Pyth feed ids + 5 spot sources (Pyth Hermes, Coinbase,
  Kraken, Binance, CoinGecko); needs ≥2 agreeing sources within 1% to
  auto-resolve. Anything flagged or disputed is held for manual review and
  never auto-resolved.

## Repo layout

| Path | What it is |
|---|---|
| `app/` | Next.js frontend: market list/detail, trade box, LP, claim, create market, 1-tap burner wallet, evidence log, SolGuard |
| `agent/` | Node agent: RSS ingest, extract (Gemini + rule-based), markets, resolver, `run.cjs` loop |
| `quickstart/` | pm-AMM quickstart copy (vendor) |
| `vendor/pm-amm/` | pm-AMM kit docs |
| `ARCHITECTURE.md` | Design + data flow |
| `SCOPE.md` | Frozen scope (2 Dec 2026) |
| `PROGRESS.md` | Build log |
| `VIDEO.md` | Pitch + technical video scripts |

## Run it

```bash
# Agent (dry-run: no tx, no SOL needed)
node agent/run.cjs --dry-run
node agent/run.cjs --live        # real createMarket; needs devnet SOL >= 0.05

# Frontend
cd app && cp .env.example .env.local   # set NEXT_PUBLIC_RPC_URL to a devnet RPC
npm install && npm run dev             # http://localhost:3000
```

Gemini is optional: without a key the agent uses the registered
`custom.gemini` connector helper; without either, news-event markets stay
`needsReview` and are never auto-created or auto-resolved live.

## Status (3 Dec 2026)

- Agent dry-run end-to-end OK (ingest → extract → dry-run create → evidence).
- Frontend builds (all routes) and serves on `:3000` with a Helius devnet RPC.
- **Blocked on devnet SOL = 0** in the builder wallet: the first live market
  (create/trade/resolve on-chain) needs ~0.05 SOL and every agent-side faucet
  route is exhausted. Demo runs read-only + dry-run until SOL is funded
  (faucet.solana.com). See `PROGRESS.md`.
