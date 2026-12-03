# PULSE — Video scripts (DRAFT — record 4 Des, voice = USER)

Rule: pitch narration MUST be the user's human voice. No AI/fake narration.
Parent to schedule the recording slot with the user on 4 Des (freeze day).
Both scripts are drafts for the user to read in his own words — keep it natural,
not stiff. Suggested: record on phone, quiet room, screen-record the demo separately
and cut over the voice.

## Pitch video (≤3 min, ~400 words) — DRAFT
1. HOOK (0:00–0:20): "Prediction markets are broken. Every market today ends the
   same way — someone in a back room decides who won. No oracle, no dispute,
   no proof. And the news moves faster than any market can list it."
2. PROBLEM (0:20–0:50): "By the time a human lists a market on a headline,
   the price has already moved. Liquidity sits on order books that bleed
   market makers dry. So most headlines never become markets at all."
3. PRODUCT (0:50–1:40): "Pulse fixes both. It's an AI agent that reads the
   news, and the second a story breaks it creates a market — prices it, seeds
   it with liquidity, and trades on its own forecast. Built on the pm-AMM, the
   market maker designed for outcome tokens, so liquidity doesn't bleed out.
   And when the market ends, Pulse resolves it itself — from a Pyth price feed,
   with the evidence published and an hour for anyone to dispute it."
4. DEMO (1:40–2:30): [screen recording, voice over] "Here's a market Pulse
   created this morning from a headline. One tap — no wallet install — and I'm
   trading. This is live on Solana devnet right now."
5. CLOSE (2:30–3:00): "Every headline becomes a market. Every market resolves
   with proof. Try it — link's in the description."

## Technical video (≤5 min, ~650 words) — DRAFT
1. (0:00–0:45) Stack: Next.js frontend, pm-AMM program
   `GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y` on devnet, TS SDK
   `@pm-amm/sdk`, Node agent. "We didn't rebuild the AMM — the engine is done,
   we built the missing layer: the agent and the resolver."
2. (0:45–2:00) Agent loop, live code walk: RSS ingest → LLM extract
   (question, probability, expiry) → `createMarket` with seed →
   trades toward fair value. Show one real market + its transactions on Solscan.
3. (2:00–3:30) Resolver: Pyth price read at expiry → evidence log →
   60-minute dispute window → `resolveMarket` → `claimWinnings`.
   Show the evidence log in the app.
4. (3:30–4:30) Why pm-AMM: uniform LVR, dynamic liquidity `L_eff =
   L0·sqrt(T−t)`, 2% fee split DAO/creator. Show a trade + fee split.
5. (4:30–5:00) Traction: real on-chain numbers from the demo period
   (markets created, trades, volume, fees — read live, don't project).

## Shot list (record 4 Des)
- Screen: market list + one market page + one trade with burner wallet
- Screen: agent log creating a market from a headline
- Screen: Solscan transaction for a market creation + a resolution
- Voice: user reads both scripts (phone mic is fine)
