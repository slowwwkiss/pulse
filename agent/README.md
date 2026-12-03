# Pulse agent — news-to-market skeleton (devnet only)

Node `.cjs` service (CommonJS — `@anchor-lang/core` is CJS, raw ESM fails on
`BN`). Reads news, turns headlines into pm-AMM binary markets, seeds them,
trades toward its own fair value, and resolves via spot-price evidence +
60-min dispute window. **No mainnet, no real funds.**

## Files

| File | What it does |
|---|---|
| `common.cjs` | Shared helpers: logging, fetch, normal-CDF + lognormal fair-probability math, state load/save, constants (RPC, program, Pyth feed ids, dispute window) |
| `ingest.cjs` | RSS (CoinDesk, Cointelegraph, Decrypt, The Block) + CryptoPanic free API (best-effort) → `{title, url, source, publishedAt}` |
| `gemini.cjs` | Shared Gemini text generation. Uses `GEMINI_API_KEY` direct REST when set, else the registered `custom.gemini` connector helper (`gemini.py generate`, key via surrogate — raw key never read/printed). Model `gemini-3-flash-preview`; one retry after 20 s on 429/503 |
| `extract.cjs` | Headline → `{question ≤64 byte, eventType, probability 1–99, expiry, sources}`. Price-threshold headlines with an explicit strike use the RULE-BASED path (exact strike + lognormal prob from spot + vol — the LLM never sets a price). All other headlines go to Gemini as NEWS-EVENT markets (prompt forbids inventing a price level; asset restricted to SOL/BTC/ETH); rule-based fallback on any LLM failure |
| `markets.cjs` | `fetchLiveMarkets` (read-only), `buildCreateParams` (pure), `dryRunCreate`, `createMarketLive` (SOL-guarded), `tradeTowardFairValue` (dry-run default) |
| `resolver.cjs` | Spot prices (Pyth Hermes → Coinbase → Kraken → Binance → CoinGecko), `evaluatePriceMarket` / `evaluateNewsEvent` (news-event verdict via Gemini + ≥2 cited sources, else `needsReview`), evidence JSON to `evidence/`, 60-min dispute window, `resolveMarketLive` (SOL + dispute-gated) |
| `run.cjs` | Main loop: ingest → extract → pick → dry-run/live create → resolver pass. Persists `state.json`, logs to `agent.log` |
| `state.json` | Markets created, positions, resolutions, seen URLs |
| `evidence/` | One JSON per evaluated market: price, feed id, sources, timestamp, outcome, dispute deadline |

## Run

```bash
# from the workspace root (~/workspace/hackathon/solana-perps-20261201)
node agent/ingest.cjs            # fetch headlines, print 5 newest
node agent/extract.cjs           # rule-based extraction samples
node agent/extract.cjs "Solana Breaks Above $150 as ETF Inflows Surge"
node agent/markets.cjs dry       # live markets + balances + dry-run create
node agent/resolver.cjs --prices # current SOL/BTC spot from all sources
node agent/run.cjs --dry-run     # full pass, no tx, no SOL, no key needed
node agent/run.cjs --live        # REAL createMarket; needs SOL >= 0.05
node agent/run.cjs --dry-run --resolve  # also evaluate expired markets
```

`--dry-run` is the default when `--live` is absent. `--live` with SOL < 0.05
automatically falls back to dry-run (and `createMarketLive` / trade / resolve
re-check SOL themselves). Live creation also refuses `needsReview`
candidates — those need the LLM key or human review.

## Env

| Var | Required? | Notes |
|---|---|---|
| `GEMINI_API_KEY` | No | Optional: direct REST path. Without it the agent uses the registered `custom.gemini` connector helper automatically — news-event extract + verdict work with no key in env. Set it only for deploys where the helper is unavailable |
| `RPC_URL` | No | Default `https://api.devnet.solana.com` |

No other secrets. The builder keypair lives at `../keys/builder-devnet.json`
(mode 600) and is **never printed or committed**.

## Verified live (1 Des 2026, this VM)

- RSS: all 4 feeds OK (79 headlines; run caps 10/source → 40/pass).
- CryptoPanic free API: **403 Cloudflare** from this VM — best-effort only.
- Spot prices at test time: SOL ≈ $73.4, BTC ≈ $61,180.
- Pyth Hermes `/v2/price_feeds` OK, but `/v2/updates/price/latest` → **401**
  from this VM. Binance ticker → **451**. Working price sources:
  **Coinbase, Kraken, CoinGecko** (3/3 agree, spread ≤0.11%).
  Resolver needs ≥2 agreeing sources (spread ≤1%) to auto-resolve; with one
  source it writes evidence with `needsReview: true` and never resolves.
- Devnet reads: `fetchAllMarkets` OK; builder wallet **0 SOL / 1,000 mUSDC**.
- Dry-run end-to-end OK: ingest → extract (8 candidates) → dry-run create
  print → state saved. Second run: 0 unseen headlines (idempotent).
- Pure functions unit-checked: threshold/date parsing, question ≤64 bytes,
  fair prob (SOL $73→$150/48h ≈ 1%, BTC below $60k ≈ 34%), 65-byte name rejected.

## Still blocked (needs parent/user)

1. **Devnet SOL = 0.** No on-chain tx has been sent or can be sent:
   createMarket / swap / resolve all need ~0.05 SOL. Get SOL via
   faucet.solana.com (browser task) or another source, then re-run
   `node agent/run.cjs --live`.
2. **Pyth Hermes 401** — re-test before demo day; if it stays blocked, the
   pitch must say the resolver uses Pyth feed ids + multi-source spot
   confirmation (Coinbase/Kraken/CoinGecko), not live Hermes reads.

## Verified live (3 Des 2026, this VM) — AI resolver wired

- Gemini via the `custom.gemini` connector helper (`gemini.py generate`,
  model `gemini-3-flash-preview`): extract news-event + resolver verdict both
  return `method: "gemini"` with no key in env. Free-tier 429/503 happens
  intermittently under rapid calls — `gemini.cjs` retries once after 20 s;
  any remaining failure falls back to rule-based extract / `needsReview`.
- Split verified: explicit-threshold headline → rule-based, exact strike
  (`SOL above $150` → strike 150, p=1 at spot $64.38); news-event headline
  → Gemini (`Solana ETF decision by Dec 31` → `Will the SEC approve a spot
  Solana ETF by Dec 31?`, p=35). Gemini is NEVER allowed to set a price
  level (prompt + output validation); price markets only for SOL/BTC/ETH.
- Resolver `--eval` on SOL $60 strike: 3 sources agree (Coinbase $64.23,
  Kraken $64.31, CoinGecko $64.56; spread 0.51%) → outcome YES, evidence
  written, `canResolve: false` until the 60-min dispute window expires.
- Full dry-run `node agent/run.cjs --dry-run` RUN OK twice (39 fresh
  headlines, then 1): ingest 4/4 RSS, best candidate dry-run create print,
  state saved. BTC spot at run time ≈ $52,959 (crash — headlines confirm).
- Known limits: Gemini questions can mismatch expiry horizon (e.g. "before
  2028" with a 7-day expiry) — the resolver returns `unknown`/`needsReview`
  for those at evaluation time, so they are never auto-resolved.
