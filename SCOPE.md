# PULSE — Scope freeze (FROZEN 2 Des 13:15 WIB — koordinator hari ke-2)

Freeze rule: anything not in the IN list is cut, no exceptions. Perubahan setelah freeze
butuh keputusan parent. Deadline resmi TERKOREKSI: submissions close Selasa 8 Des 16:00 ET
= 9 Des 04:00 WIB (bukan 6 Des 04:00 WIB — angka lama dari Web3Voyager, sudah terbukti salah).
Internal submit target TETAP 5 Des sore (submit awal, edit diizinkan sampai close).

## IN SCOPE
**Frontend (Next.js, devnet, Vercel)**
- Market list (live filter by endTs/resolved) + market detail + live price
- Trade: buy YES/NO, sell to USDC, LP deposit/withdraw, claim winnings
- Create binary market (name, duration, seed price, seed liquidity)
- Burner wallet 1-tap (browser keypair, faucet-funded, no install)
- Faucet button (1,000 mUSDC)
- Resolution evidence log + dispute-window countdown per market

**News agent (Node .cjs)**
- RSS ingest (CoinDesk, Cointelegraph, Decrypt, The Block) + CryptoPanic free API
- LLM extract (Gemini): question, event type, probability, expiry, sources
- Auto-create + seed (50 mUSDC) + trade toward fair value
- Price markets (Pyth SOL/USD, BTC/USD thresholds) + news-event markets

**Resolver**
- Pyth price read at expiry → evidence published → 60-min dispute window →
  `resolveMarket` → winners claim
- News-event outcome via LLM + 2 cited sources, same dispute window
- Flagged markets held for manual review (never auto-resolved while flagged)

**Demo + submission**
- Live demo URL (Vercel, devnet) with burner wallets
- Public repo slowwwkiss/pulse
- Pitch video ≤3 min + technical video ≤5 min (user voice, scripts in VIDEO.md)
- Sponsor tracks: PREDICT pm-AMM bounty (secondary — investment, traction-weighted)

## OUT OF SCOPE (explicitly cut)
- Pure perps (funding rate, liquidation, oracle design from zero)
- Multi-outcome groups, commitment vaults, bet vaults (SDK has them; we don't ship them)
- Custom on-chain resolver/dispute program
- Mainnet, real funds, mobile app
- X/Twitter ingestion v1 (403 from cloud; RSS instead)
- Leaderboard / social features beyond the evidence log

## Decisions already made
- Product name: **Pulse** (provisional — parent can rename before repo creation)
- Build on pm-AMM SDK, do not rebuild the AMM
- Devnet only; builder wallet `8wGc1q3oemp5ZfKHcBhxgHB78RSGQGQEuqkShs6TfBy2`
- Agent is an on-chain user: its creates/seeds/trades are the traction evidence

## Contingency — SOL devnet masih 0 (status 2 Des 13:15 WIB, slot 528.570.037)
- Market pertama (M1) TETAP BLOCKED: create/trade/resolve on-chain butuh ~0,05 SOL,
  wallet builder 0 lamports. Semua jalur faucet agen HABIS 1 Des (pm-AMM drip
  solSkipped="reserve", RPC airdrop 410, PoW faucet kosong on-chain).
- JANGAN loop faucet pm-AMM lagi. Sisa jalur: klik user di faucet.solana.com
  (Turnstile) atau minta SOL dari organizer (Telegram PREDICT t.me/sparkdotfun/4496
  atau channel hackathon).
- Kalau SOL masih 0 saat 4 Des (video): demo = browsing live market devnet yang
  sudah ada (read-only, harga live) + agent dry-run + evidence log + walkthrough
  terekam. JANGAN pura-pura ada aktivitas on-chain yang tidak ada — pitch harus
  jujur soal apa yang live vs apa yang dry-run. Burner wallet judge juga butuh SOL
  untuk transaksi — tanpa SOL, demo trading interaktif tidak jalan.
- RPC: app sudah dukung `NEXT_PUBLIC_RPC_URL` (app/lib/config.ts) — ganti endpoint
  cukup via env, tanpa ubah kode. Klaim OrbitFlare (7 hari) + Helius (1 bulan)
  — lihat RPC-CLAIM.md; Helius lebih utama (lebih lama, 10M credits, tanpa tiket Discord).

## Freeze log
- 2 Des 13:15 WIB — FROZEN oleh koordinator hari ke-2. IN/OUT di atas final.
  Tidak ada pemotongan baru vs draft 1 Des; yang berubah: deadline resmi dikoreksi
  (9 Des 04:00 WIB), contingency SOL ditambahkan. Builder TIDAK di-spawn 2 Des:
  semua sisa kerja kode mentok di SOL (live test), Gemini key (3 Des), atau login
  parent (repo + Vercel deploy). Polish tanpa verifikasi on-chain tidak dikerjakan.
