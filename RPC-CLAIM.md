# RPC Claim Pack — Solana Perps Hackathon (Pulse)
Disiapkan 2 Des 13:15 WIB oleh koordinator hari ke-2. BUTUH BROWSER TASK (parent) —
signup + Discord tidak bisa dari subagent. Akun: **erjeganteng3@gmail.com**.
Hackathon: **Perps and Prediction Markets** (hackathons.solana.com).
Sumber: halaman resmi hackathon, fetch 2 Des 13:09 WIB.

## 1. Helius — PRIORITAS UTAMA (lebih lama, lebih mudah)
- Hadiah: Developer plan ($49/bln) GRATIS 1 BULAN — 10M credits/bulan, 50 RPS,
  staked connections. "Nothing to judge here, this is infrastructure for everyone."
- Cara klaim (dari halaman):
  1. Sign up akun gratis di https://dashboard.helius.dev (email erjeganteng3@gmail.com).
  2. Submit project ke bounty Helius ini ("Free Helius RPC for All Hackathon
     Participants") — di kolom "How can judges reach you?" pakai EMAIL YANG SAMA
     dengan akun Helius, supaya mereka menemukan akunnya.
  3. Akun di-upgrade ke Developer plan 1 bulan.
- Catatan: submit bounty ini bisa dilakukan BERSAMAAN dengan submit proyek utama
  5 Des (atau lebih awal — "Submit early to get the most out of it").
- Setelah dapat endpoint: simpan di file ini / `keys/` (mode 600 kalau berupa
  API key), lalu pasang sebagai `NEXT_PUBLIC_RPC_URL` di env deploy (Vercel)
  dan `RPC_URL` untuk agent. JANGAN commit key ke repo.

## 2. OrbitFlare — cadangan (7 hari)
- Hadiah: Developer plan ($49/bln) GRATIS 7 HARI — low-latency Solana RPC +
  WebSocket, tanpa kartu.
- Cara klaim (dari halaman):
  1. Sign up di https://orbitflare.com (setelah hackathon mulai — sudah mulai 1 Des).
  2. Join Discord OrbitFlare (link ada di halaman hackathon — tombol "Discord",
     URL discord.gg, harus dibuka dari browser task karena tidak terlihat di text-fetch).
  3. Buka support ticket dengan: email akun + nama hackathon.
  4. Akun di-upgrade ke Developer Plan 7 hari.
- Draf isi tiket (copy-paste):
  > Hi OrbitFlare team, I'm a participant in the Solana "Perps and Prediction
  > Markets" hackathon (hackathons.solana.com). My OrbitFlare account email is
  > erjeganteng3@gmail.com. Please upgrade my account to the Developer Plan for
  > 7 days under the hackathon offer. Project: Pulse — a news-to-market AI agent
  > on the pm-AMM (devnet). Thank you!
- Setelah dapat endpoint: simpan seperti Helius di atas.

## Status klaim
- [x] Helius: signup dashboard.helius.dev — SELESAI 2 Des 13:26 WIB (via Google erjeganteng3, akun "Erjeganteng3", project "Boarshell", Free plan)
- [x] Helius: endpoint didapat — SELESAI 2 Des 13:26 WIB, devnet RPC + WS, tersimpan di keys/helius-rpc.json (mode 600, JANGAN commit ke repo). Upgrade Developer 1 bulan via submit bounty Helius, bisa bareng submit utama 5 Des.
- [x] OrbitFlare: signup orbitflare.com — SELESAI 2 Des 13:26 WIB (via Google erjeganteng3, profil "erje ganteng3", saldo $0.00, belum ada service/endpoint)
- [ ] OrbitFlare: tiket Discord dibuka — BLOKIR 2 Des 13:26 WIB: hCaptcha Discord di discord.com/invite/orbitflare ditolak 3x padahal dijawab benar (bot-challenge agent coba text + visual + reload), invite tidak pernah diterima, server tidak pernah kebuka. Tab t3 masih di halaman captcha. BUTUH USER: ambil alih browser, selesaikan captcha sendiri, accept invite, join server, buka tiket support dengan draf di atas.
- [ ] OrbitFlare: endpoint didapat — BELUM (baru ada setelah tiket + upgrade)
- [ ] Endpoint dipasang ke app (NEXT_PUBLIC_RPC_URL) + agent — BELUM (pasang saat deploy 3 Des; Helius endpoint sudah siap di keys/helius-rpc.json)

## Catatan teknis
- App sudah dukung ganti RPC via env: `app/lib/config.ts:5`
  `process.env.NEXT_PUBLIC_RPC_URL || "https://api.devnet.solana.com"`.
- Agent pakai RPC publik devnet (lihat agent/common.cjs) — ganti ke endpoint
  Helius/OrbitFlare saat keduanya didapat, untuk stabilitas loop.
- RPC publik masih jalan 2 Des (getBalance + fetchAllMarkets OK) — klaim ini
  untuk stabilitas, bukan blocker hari ini. Blocker sebenarnya tetap SOL = 0.
