# PULSE — Solana Perps Hackathon — PROGRESS

**Product:** Pulse — news-to-market agent on pm-AMM. Agent reads news, auto-creates
binary markets on pm-AMM, seeds liquidity, trades on its own forecast, auto-resolves
via Pyth price feed + dispute window. Devnet only.
**Hackathon:** Perps and Prediction Markets — https://hackathons.solana.com/hackathons/perps-and-prediction-markets
**Prize:** $51,000 total — main $50,000 (1st $9,900 / 2nd $9,000 / 3rd $8,500 / 4th $8,000 / 5th $7,500 / 6th $7,100) + PREDICT $1,000 INVESTMENT (not grant, traction-weighted)
**Registered:** 1,075 — Submissions: 0 (checked 1 Des 20:30 WIB, official page; count tidak terlihat di text-fetch 2 Des — client-rendered)
**Repo (to create):** slowwwkiss/pulse (proposed — parent to create + push)
**Builder devnet wallet:** `8wGc1q3oemp5ZfKHcBhxgHB78RSGQGQEuqkShs6TfBy2`
  - key: `keys/builder-devnet.json` (mode 600, NEVER print/commit)
  - funded 1 Des ~17:19 WIB: 1,000 mUSDC via pm-AMM faucet (tx `7WXRtr3gSRc5aHdnf4DdFgoCnviGaURx8HBgBXuAc3f3nrqXukG2DbZ5cvFxhyTC9QrTJTsVvFaArv5ufNFyQM5`)
  - SOL: **0** (see blocker #2)

## Schedule (hard)
- 1 Des malam: setup + 1 market live devnet → **SETUP DONE, MARKET BLOCKED (see below)**
- 2 Des: core app (list/create/trade/claim + burner wallet) + **FREEZE SCOPE 2 Des sore**
- 3 Des: AI resolver + deploy live
- 4 Des: FREEZE + video (pitch ≤3 mnt + technical ≤5 mnt, narasi suara user)
- 5 Des: submit SORE WIB (internal target — TETAP, submit awal + edit diizinkan sampai close; official deadline **9 Des 04:00 WIB**, terverifikasi 2 Des — lihat KOREKSI DEADLINE di bawah)

## Verified facts (1 Des, from official page + kit docs)
- Official page (fetched 1 Des 17:14 WIB): $101K, 1,067 registered, 0 submissions,
  "Dec 1, 2026 in about 3 hours". **No explicit deadline time in fetched page text.**
  Deadline 5 Des 21:00 UTC = 6 Des 04:00 WIB comes from 2 secondary sources
  (Web3Voyager + KuCoin) — MUST confirm from registered dashboard (parent browser task).
- Submit requirements (repo publik + live demo devnet + pitch ≤3 mnt + technical ≤5 mnt
  + ≤3 sponsor track) were NOT in the fetched page text either — confirm via dashboard too.
- pm-AMM: program `GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y` (devnet + mainnet),
  mUSDC mint `3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ` (6 dp),
  RPC `https://api.devnet.solana.com`, ref app https://pm-amm-devnet.vercel.app,
  faucet POST https://pm-amm-devnet.vercel.app/api/faucet (1,000 mUSDC, 1/wallet/hour).
- SDK: `npm i @pm-amm/sdk @solana/web3.js @anchor-lang/core @solana/spl-token`.
  Key calls: `send.createMarket({name, durationSecs, initialPriceBps, depositUsdc})`,
  `send.swap(market, dir, amountInMicro, minOutputMicro)`, `send.depositLiquidity`,
  `send.claimWinnings`, `send.resolveMarket(market, side)` (authority-only, after expiry),
  `fetchAllMarkets(443)`, `math.priceFromReserves / estimateSwapOutput`.
- Resolution is MANUAL on pm-AMM (creator = authority). No oracle. Building the
  resolver is the wedge — kit authors list it as a suggested direction (§7 HACKATHON.md).
- Fee 2% on USDC leg (50% DAO / 50% creator). Markets ≥300 s. Names 1–64 bytes.
- PREDICT bounty judging: traction = biggest weight (real users/trades/volume/fees),
  why pm-AMM, narrative, depth of integration, product today, standalone potential.
- OrbitFlare free RPC: Developer plan free 1 week — signup orbitflare.com + Discord
  ticket with account email + hackathon name, no card. (Claim if public RPC throttles.)

- **Faucet retry 1 Des 18:25 WIB (cron solana-faucet-retry-1825, SATU kali, sesuai jadwal):** POST /api/faucet → HTTP 200 `{"ok":true,"signature":"4AHpgJWauzHbn9wMhXiKCfmzmfCFaConnFK35YfSgEZYouZRgtqBrnt292AFMj7KQTbmVBbgrU3wTCHUzGMqRVev","amount":1000,"sol":0,"solSkipped":"reserve"}` — TIDAK kena 429 (cooldown sudah lewat), tapi drip SOL tetap 0 karena mint authority di bawah reserve 2 SOL. Verifikasi RPC `getBalance` 8wGc…TfBy2 = **0 lamports** (slot 528.289.669). mUSDC 1.000 masuk lagi (wallet sudah punya 1.000). **KESIMPULAN: drip SOL faucet pm-AMM TIDAK jalan buat wallet ini — bukan cooldown, tapi reserve faucet kosong.** Quickstart TIDAK di-run (akan gagal identik di ensureSol). Jalur SOL devnet tanpa perangkat user HABIS (sudah diverifikasi semua: RPC airdrop 410, PoW faucet kosong on-chain, solfaucet 410, QuickNode minta saldo mainnet). Sisa opsi: user klik Turnstile di faucet.solana.com / minta SOL dari organizer/tetangga. M1 tetap BLOCKED on SOL only.

## Session 1 Des malam — post go-ahead (user 17:31 WIB "Gas, install + jalanin kit pm-AMM")
- **Blocker #1 RESOLVED.** `npm install` di workspace root: 81 packages, 2 mnt, sukses (@pm-amm/sdk + web3.js + anchor-lang/core + spl-token). Key file terverifikasi: derived pubkey = 8wGc1q3oemp5ZfKHcBhxgHB78RSGQGQEuqkShs6TfBy2 (match). Quickstart disalin ke `quickstart/` (vendor tetap murni).
- **Quickstart run (WALLET=keys/builder-devnet.json):** mUSDC faucet di-skip (sudah 1.000), lalu gagal bersih di `ensureSol` — `410 Gone: The RPC faucet is closed on this cluster. Request test SOL at https://faucet.solana.com`. Market creation tetap butuh ~0,05 SOL. Re-run quickstart begitu SOL masuk.
- **Read-only probe OK (`scripts/probe-reads.cjs`):** SDK + RPC + program hidup. 2.049 market total, 125 live, harga kehitung benar. PENTING: `fetchAllMarkets` mengembalikan `[{publicKey, account}]` — semua field di `.account`, `name` = byte array (decode Buffer). Quickstart `marketState` langsung pakai `m.endTs` (bentuk `fetchMarket` tunggal) — jangan pakai pola itu untuk list.
- **PoW faucet Ellipsis Labs — MATI, diverifikasi on-chain 1 Des ~18:00 WIB (subagent):** repo `jarry-xiao/proof-of-work-faucet` (CLI `devnet-pow`, program `PoWSNH2hEZogtCg1Zgm51FnkmJperzYDgPK4fvs8taL`) terverifikasi sah dari README + source resmi (genesis-hash check = devnet only, reward dibayar ke payer). TAPI: **24 spec faucet di devnet, SEMUA source-nya 0 SOL** (dicek 2x via RPC, `getProgramAccounts` + re-read balance) — satu-satunya yang berisi cuma faucet dust difficulty 2 reward 100 lamports (saldo ~1 SOL), reward-nya jauh di bawah biaya claim (fee 5.000 + receipt rent ~890.880 lamports), jadi tidak bisa diklaim. Bonus blocker: CLI stock gagal duluan buat wallet kosong — `request_airdrop` fallback 410 sebelum mining mulai. **Jalur SOL devnet tanpa perangkat user HABIS.** Sisa opsi: user klik Turnstile di faucet.solana.com (tab masih terbuka) / minta SOL dari organizer/tetangga. Quickstart + agent `--live` TIDAK di-re-run (akan gagal identik di ensureSol). Rustup install yang sempat dimulai DIBATALKAN (tidak ada gunanya membangun CLI untuk faucet yang kosong).
- **Frontend visual check + BUG FIX 1 Des ~18:02 WIB (subagent):** `npm run dev` + screenshot Playwright headless (`app/shots/` — home/create/market PNG). **Bug nyata ketemu + diperbaiki:** home list blank dengan error "Number can only safely store up to 53 bits" — 118/2.054 market devnet punya `marketId` u64 > 2^53 (hash-derived, mis. 7245832075796105669), `toMarketView` pakai `.toNumber()` dan satu market jelek mematikan SELURUH list. Fix di `app/lib/solana.ts`: `MarketView.marketId` jadi string (`toString()`), `fetchAllMarketViews` skip per-row pakai try/catch; `EvidenceEntry.marketId` di detail page ikut jadi string (cocok dengan agent yang sudah pakai string). `npm run build` LOLOS, home sekarang render **124 live · 2.054 total** (terverifikasi visual). Detail market render data live dengan benar (YES 100.0%, pool 1.722,32 mUSDC, dsb.). Form create + banner SolGuard render benar. Catatan: headless browser di VM ini TIDAK bisa keluar internet langsung (proxy tunnel gagal bahkan buat example.com) — screenshot pakai intersepsi RPC via Node (tanpa ubah kode app); di browser normal/demo deployed, fetch RPC client-side jalan biasa. Dev server ditinggal jalan di :3000.
- **Paralel non-SOL (jalan):** agent skeleton (agent/: RSS ingest, extract LLM+fallback, markets.cjs dryRun, resolver Pyth Hermes + evidence + dispute window) + frontend scaffolding (app/: Next.js, market list/detail/trade/create, burner wallet, evidence log) — dua subagent, lapor ke parent saat selesai.
- **Agent skeleton SELESAI 1 Des ~17:45 WIB (subagent), diverifikasi parent 17:46 WIB:** `agent/` lengkap (common/ingest/extract/markets/resolver/run.cjs + state.json + README). `node agent/run.cjs --dry-run` RUN OK end-to-end (ingest 4/4 RSS OK, 79 headline; extract teruji; dry-run create print params; state tersimpan; run ke-2 idempotent, 0 headline baru). TIDAK ada tx on-chain. Temuan: Pyth Hermes `/v2/updates/price/latest` 401 dari VM (fallback multi-sumber: Coinbase+Kraken+CoinGecko, spread ≤0,11%, butuh ≥2 sumber sepakat untuk auto-resolve); Binance ticker 451; CryptoPanic 403 Cloudflare (best-effort). Headline hari ini tidak ada yang price-threshold — kandidat terbaik news-event needsReview, live gate mencegah auto-create. **Bug ketemu + diperbaiki parent saat verifikasi:** news-event path di `extract.cjs` tidak punya cap expiry (headline "…since June 2022" ke-parse jadi Jun 2027 → market 201 hari, tidak akan pernah resolve saat judging) — ditambah cap +7d seperti path price-threshold, teruji unit: expiry sekarang 7,00 hari. Yang masih butuh: SOL (untuk `--live`) + Gemini key (3 Des, untuk news-event auto).
- **Frontend scaffolding SELESAI 1 Des ~17:53 WIB (subagent), diverifikasi parent:** `app/` Next.js 16.4.6 + TS + React 19, SDK 0.2.0, ~1.500 baris. Market list (fetchAllMarkets live, filter, YES% + countdown, auto-refresh 30 dtk), detail (harga live, trade box fee 2% + slippage 1%, LP deposit/withdraw/claim, claim winnings, resolve authority-only, evidence log + dispute countdown + flag), create form, burner wallet 1-tap (localStorage + tombol faucet mUSDC), SolGuard (SOL <0,05 → semua tombol tx disabled + banner). `npm run build` LOLOS (6/6 route, .next/BUILD_ID ada), dev server terserve `/`, `/create`, `/market/<PDA>`, `/evidence.json` semua HTTP 200. Probe ulang: 2.052 market, 125 live. Caveat: render visual di browser belum dilihat (subagent tidak bisa buka live browser) — parent sebaiknya cek sekali via browser ke `npm run dev`. Temuan teknis: Next 16 breaking (anchor `require("fs")` → alias Turbopack fs→empty.ts; `Date.now()` di initializer → useEffect; `useParams()` dalam Suspense); LP shares = I80F48 u128 skala 2^48 (diverifikasi dari source program). TIDAK ada tx on-chain; evidence log kosong sampai resolver menulis `public/evidence.json` (3 Des).

## BLOCKERS — need parent/user decision (do not proceed past these alone)
1. **Execution-risk check on pm-AMM kit — RESOLVED 1 Des 17:31 WIB.** Go-ahead eksplisit user ("Gas, install + jalanin kit pm-AMM"). Install + quickstart sudah jalan (lihat session di atas).
2. **Devnet SOL = 0.** Faucet SOL drip skipped (`"solSkipped":"reserve"` — mint
   authority below 2 SOL reserve). Devnet RPC airdrop CLOSED (410, "faucet is closed
   on this cluster"). Market creation needs ~0.05 SOL. Fix: claim SOL at
   https://faucet.solana.com via browser (parent browser task — may need CAPTCHA),
   or another SOL source. Do NOT loop the pm-AMM faucet (1/wallet/hour, 5/IP/day).

## Milestones
- [x] M0 (1 Des): workspace + docs read + builder wallet + 1,000 mUSDC
- [ ] M1 (1 Des): 1 market live on devnet — install + quickstart READY, BLOCKED on SOL only (#2)
- [ ] M2 (2 Des): core app + burner wallet + scope FREEZE — agent skeleton + frontend scaffolding in progress (non-SOL work)
- [ ] M3 (3 Des): AI resolver + deploy live — **AI resolver SELESAI +
  terverifikasi 3 Des; deploy BLOKIR: repo pulse belum dibuat (butuh user,
  App 403) + Vercel belum konek (butuh user)** — lihat Session 3 Des
- [ ] M4 (4 Des): freeze + videos recorded (user voice)
- [ ] M5 (5 Des sore): submit

## Open items for parent
- [x] Approve kit install/run (blocker #1) — DONE, user 1 Des 17:31 WIB
- [ ] Get devnet SOL for builder wallet (blocker #2) — SEMUA jalur agen HABIS 1 Des 18:25 WIB: pm-AMM faucet kasih 1.000 mUSDC lagi tapi SOL 0 (solSkipped="reserve", reserve faucet < 2 SOL); PoW faucet kosong on-chain; public RPC 410. Sisa: klik user di faucet.solana.com / minta organizer.
- [ ] Confirm deadline + submit requirements from registered dashboard (browser task)
- [ ] Create public repo slowwwkiss/pulse + push (parent holds GitHub)
- [ ] LLM key for the news agent (Gemini via parent connector) — needed 3 Des
- [ ] User recording slot 4 Des: pitch (≤3 mnt) + technical (≤5 mnt), voice = user

## Dashboard verification (parent, 1 Des 17:29 WIB, browser task)
- Registration VERIFIED: account erjeganteng3, button "Registered", profile shows "Perps and Prediction Markets — SCHEDULED, Registered". 1,069 registered, 0 submissions. Pool $101,000 ($100K main: 1st $50K / 2nd $30K / 3rd $20K + $1K PREDICT bounty).
- **KOREKSI 1 Des 20:30 WIB (cek live halaman setelah launch)**: halaman SUDAH LIVE ("Dec 1, 2026 less than a minute ago"), 1,075 registered, 0 submissions. **Pool sebenarnya $51,000 total — main $50,000 dibagi 6 tempat: 1st $9,900 / 2nd $9,000 / 3rd $8,500 / 4th $8,000 / 5th $7,500 / 6th $7,100** (bukan 1st $50K — angka $101K/1st $50K dari dashboard 17:29 SALAH / sudah berubah saat launch). PREDICT $1,000 investment bounty tetap. **Deadline: MASIH tanpa Timeline section di teks halaman — jam pasti belum terverifikasi; working deadline 6 Des 04:00 WIB TETAP (cek ulang besok).** Baru: bounty OrbitFlare — free RPC Developer plan ($49/mo) 7 hari buat peserta, klaim via signup orbitflare.com + tiket Discord (pakai email akun) — LEAD buat builder 2 Des (RPC publik sekarang masih jalan, tapi RPC gratis bakal bantu stabilitas).
- Submit requirements (from /how-it-works, "What to submit"): ALL SIX items OPTIONAL — GitHub repo (open-source), live demo (devnet or mainnet), pitch video (3 min max), technical video (5 min walkthrough), team members, sponsor tracks (up to 3). Stocklana precedent: at least one link (GitHub, live demo, or video) required. PREDICT bounty ($1,000) requires "Working code with a public repo and a short demo".
- PENDING — wallet link: account notification "Link your Solana wallet — Required to submit projects and receive prizes". Wallet NOT linked yet (browser task was read-only). **KEPUTUSAN PARENT 1 Des 17:43 WIB (user perintahkan cari opsi terbaik tanpa melibatkan dia): dompet hadiah = GK3QdS (GK3QdSkMekAqVNDYWhMPf3BNEFGTfBoXb5MxEhRRu8on, dompet payout user yang sudah terhubung ke make.fun). Link di akun hackathons.solana.com SAAT WAKTUNYA SUBMIT. Aturan: signature pesan biasa buat bukti kepemilikan BOLEH; JANGAN pernah sign transaksi on-chain dan JANGAN pindah dana apa pun — kalau linking minta lebih dari itu, BERHENTI dan laporkan ke parent.**

## Session 3 Des — AI resolver + deploy (subagent, 18:15–19:00 WIB)

### AI resolver — SELESAI, terverifikasi end-to-end
- **Gemini wired tanpa key mentah di mana pun**: `agent/gemini.cjs` baru —
  pakai `GEMINI_API_KEY` kalau ada, kalau tidak pakai connector helper
  `custom.gemini` (`gemini.py generate`, model `gemini-3-flash-preview`, key
  via surrogate). Terverifikasi `list-models` + generate langsung.
- **Split peran diperketat** (pelajaran dari dry-run pertama): headline
  dengan strike eksplisit → rule-based (strike persis + prob lognormal dari
  spot+vol; LLM TIDAK PERNAH set harga — dry-run pertama ketahuan Gemini
  ganti strike $150→$50 dan bikin market ALGO yang resolver tidak bisa
  resolve). News-event → Gemini (prompt melarang invent harga, asset hanya
  SOL/BTC/ETH, tanggal hari ini di-grounding). Retry 1x setelah 20 dtk
  untuk 429/503 free-tier; gagal total → fallback rule-based / needsReview.
- **Bukti**: extract `SOL above $150` → rule-based strike 150 p=1 (spot
  $64.38); `Solana ETF decision by Dec 31` → Gemini news-event p=35;
  resolver `--eval` SOL $60 → 3 sumber sepakat (Coinbase $64.23, Kraken
  $64.31, CoinGecko $64.56, spread 0.51%) → outcome YES, evidence tertulis,
  `canResolve: false` sampai dispute window 60 mnt habis. News-event verdict
  Gemini juga teruji (outcome `unknown` + alasan masuk akal → needsReview).
- **Dry-run penuh `node agent/run.cjs --dry-run` RUN OK 2x** (39 headline
  segar lalu 1): ingest 4/4 RSS, kandidat terbaik dry-run create print,
  state tersimpan. Spot saat run: BTC ≈ $52.959 (crash, headline konfirmasi),
  SOL ≈ $64.5, ETH ≈ $1.526. `agent/README.md` diperbarui (tabel file +
  bagian verifikasi 3 Des).
- Batas dikenal: pertanyaan Gemini kadang mismatch horizon expiry (mis.
  "before 2028" dengan expiry 7 hari) — resolver mengembalikan
  `unknown`/`needsReview` untuk itu, jadi tidak pernah auto-resolve.

### Dev server + Helius RPC — JALAN
- `app/.env.local` ditulis dari `keys/helius-rpc.json` (script, key tidak
  pernah di-print; `.gitignore` app menutup `.env*`). Dev server restart
  (mati sejak 1 Des; sempat mati lagi saat runtime restart 3 Des sore —
  /tmp ke-wipe, log pindah ke `dev-server.log` di workspace root) dengan
  `setsid nohup`, log `dev-server.log`. Verifikasi: `/` 200, `/create` 200,
  `/market/<pda>` 200, `npm run build` lolos (semua route).
- **Catatan**: dev server lokal di VM ini BUKAN demo publik — mati kalau
  runtime restart; cek ulang sebelum video 4 Des.

### Repo slowwwkiss/pulse — BLOKIR, butuh user (2 langkah, ~2 menit)
- Identitas GitHub terkonfirmasi slowwwkiss (id 200987294). `create_repository`
  via MCP **gagal 403 "Resource not accessible by integration"** — token
  GitHub App tidak bisa membuat repo di akun personal (bukan soal install;
  App hanya bisa akses repo yang sudah ada + dipilih). Langkah user:
  (1) buat repo kosong di https://github.com/new — nama `pulse`, Public,
  tanpa README; (2) pilih repo itu di instalasi GitHub App
  https://github.com/apps/meta-muse-ai/installations/new (sama seperti
  Kiroween). Setelah itu push tinggal satu perintah.
- **Push SUDAH disiapkan**: manifest 283 file / 2,9 MB (di bawah batas
  16 MiB) di `~/workspace/hackathon/pulse-manifest.txt` (NUL-delimited, di
  luar source dir); secret-scan 0 hit untuk Helius key; `keys/`,
  `node_modules`, `.next`, `.env*`, PNG/ICO, log di-exclude. Root
  `README.md` + `.gitignore` baru ditulis. Perintah push (setelah repo ada):
  `github push-files --owner slowwwkiss --repo pulse --branch main
  --message "Pulse: news-to-market agent on pm-AMM (initial snapshot)"
  --source-dir ~/workspace/hackathon/solana-perps-20261201
  --paths-file ~/workspace/hackathon/pulse-manifest.txt`, lalu simpan
  sync record di `solana-perps-20261201.muse-github-snapshot-sync.json`.

### Deploy Vercel — BLOKIR, butuh user (1 langkah)
- Konektor Vercel ada (`/opt/hatch/bin/vercel`, MCP) tapi
  `auth_status: not_connected`. Tidak ada token/CLI login di VM — deploy
  butuh user konek dulu di https://agent.meta.ai/connectors/connect/vercel
  (login Google erjeganteng3). Setelah konek: buat project dari repo pulse +
  env `NEXT_PUBLIC_RPC_URL` (nilai Helius, dari `keys/helius-rpc.json`) lalu
  deploy. Alternatif yang dipertimbangkan tapi TIDAK dikerjakan: static
  export ke GitHub Pages — butuh ubah kode (route dinamis `/market/[pda]`
  tanpa `generateStaticParams`), churn di hari freeze; Vercel tetap jalur
  utama.

### Status 3 Des 19:00 WIB — selesai vs blocked vs rencana
- SELESAI: AI resolver (Gemini) + dev server :3000 + build lolos + repo
  snapshot siap push + Vercel connect URL siap.
- BLOCKED (butuh user): (1) buat repo pulse + pilih di GitHub App install,
  (2) konek Vercel, (3) SOL devnet = 0 (tetap — M1 live market).
- RENCANA 4 Des: FREEZE + video (pitch ≤3 mnt + technical ≤5 mnt, narasi
  suara user) — demo = browsing live market devnet read-only + agent
  dry-run + evidence log (jujur: tanpa SOL, tidak ada aktivitas on-chain).
- RENCANA 5 Des sore: submit (internal target, TETAP). Deadline resmi
  9 Des 04:00 WIB.

### KOREKSI DEADLINE — TERVERIFIKASI DARI HALAMAN RESMI (2 Des 13:09 WIB)
- Halaman resmi sekarang punya Timeline section (tidak ada 1 Des):
  **"Submissions close: Tuesday 8 December, 4:00pm ET"** + "Judging: through 15 December.
  Winners announced here."
- Konversi terverifikasi via `date`: 8 Des 16:00 EST (UTC-5) = 8 Des 21:00 UTC =
  **9 Des 04:00 WIB**. Jadi deadline resmi = **9 Des 04:00 WIB** — BUKAN 6 Des 04:00 WIB.
  Angka lama (5 Des 21:00 UTC) dari Web3Voyager TERBUKTI SALAH/stale.
- Dikonfirmasi 4 sumber sekunder independen: Solana Compass, Crypto Briefing,
  The Grasp, SolanaHub — semuanya "Dec 8, 4:00pm ET". Prize $51.000 total juga
  dikonfirmasi ulang dari halaman (main $50K: 1st $9.900 … 6th $7.100 + PREDICT $1K).
- Dampak: +3 hari slack vs rencana lama. Internal submit target TETAP 5 Des sore
  (submit awal, edit diizinkan sampai close — tertulis di halaman "Edits are allowed
  until submissions close"). Registered/submission count TIDAK terlihat di text-fetch
  2 Des (client-rendered) — terakhir 1 Des 20:30: 1.075 registered, 0 submissions.
- Sumber: https://hackathons.solana.com/hackathons/perps-and-prediction-markets
  (fetch 2 Des 06:09 UTC / 13:09 WIB).

### OrbitFlare + Helius free RPC — klaim DIPERSIAPKAN, butuh browser task (parent)
- OrbitFlare (dari halaman hackathon): Developer plan $49/bln GRATIS 7 hari.
  Cara: signup orbitflare.com + join Discord + buka support ticket (email akun +
  nama hackathon "Perps and Prediction Markets"), tanpa kartu. Homepage orbitflare.com
  di-fetch 2 Des 13:09 WIB — free tier umum 10 RPS/1 TPS; link signup/Discord tidak
  terlihat di text-fetch (JS), harus diselesaikan di browser task.
- **TEMUAN BARU — Helius, bounty kedua di halaman yang sama (lebih bagus):**
  "Free Helius RPC for All Hackathon Participants — 1 month of Helius Developer plan"
  ($49/mo, 10M credits/bulan, 50 RPS, staked connections). Cara klaim LEBIH MUDAH:
  signup di dashboard.helius.dev, lalu submit project ke bounty Helius ini dengan
  email yang sama di "How can judges reach you?" — TANPA tiket Discord. Helius =
  prioritas utama (1 bulan vs 7 hari).
- Status: BELUM DIKLAIM — signup + Discord butuh browser (subagent tidak bisa).
  File klaim lengkap (langkah + draf tiket + email): `RPC-CLAIM.md`. Parent: jalankan
  SATU browser task untuk klaim keduanya (Helius dulu, lalu OrbitFlare).
- Teknis: app SUDAH dukung ganti RPC via env `NEXT_PUBLIC_RPC_URL` (app/lib/config.ts:5)
  — endpoint baru tinggal dipasang di env deploy, tanpa ubah kode. RPC publik devnet
  masih jalan; klaim RPC gratis untuk stabilitas demo + agent loop.

### Scope — FROZEN 2 Des 13:15 WIB
- SCOPE.md diubah DRAFT → FROZEN. IN/OUT final sesuai draft 1 Des (tidak ada
  pemotongan baru). Ditambahkan: contingency SOL=0 + deadline koreksi + freeze log.
- **Builder TIDAK di-spawn 2 Des** (keputusan koordinator): semua sisa kerja kode
  mentok di SOL (live create/trade test), Gemini key (baru 3 Des), atau login parent
  (repo slowwwkiss/pulse + Vercel deploy). Polish tanpa verifikasi on-chain = churn.
  Dev server :3000 saat ini DOWN (mati sejak sesi 1 Des) — restart saat deploy 3 Des.

### Status 2 Des 13:15 WIB — selesai vs blocked vs rencana
- SELESAI: agent skeleton (dry-run OK) + frontend Next.js (build lolos 6/6 route,
  bug u64 marketId diperbaiki, 124 live · 2.054 total) + scope FROZEN + deadline
  terverifikasi + klaim RPC dipersiapkan.
- BLOCKED: SOL devnet = 0 (re-verifikasi RPC 2 Des 13:09, slot 528.570.037) → M1
  (market pertama live) tetap blocked; repo belum dibuat (parent); wallet hadiah
  GK3QdS belum di-link (saat submit saja).
- RENCANA 3 Des: AI resolver + deploy (butuh Gemini key — parent; Vercel login — parent;
  restart dev server; pasang RPC Helius/OrbitFlare via NEXT_PUBLIC_RPC_URL).
- RENCANA 4 Des: FREEZE + video pitch ≤3 mnt + technical ≤5 mnt (narasi suara user).
- RENCANA 5 Des sore: submit (internal target, TETAP). Deadline resmi 9 Des 04:00 WIB.
