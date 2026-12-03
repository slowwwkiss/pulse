// Pulse agent — run.cjs (main loop, one pass)
//   node agent/run.cjs --dry-run   (default-safe: ingest real + extract +
//                                   dry-run create print; NO tx, NO SOL needed)
//   node agent/run.cjs --live      (REAL createMarket tx; requires SOL >= 0.05
//                                   in the builder wallet + explicit --live)
//   node agent/run.cjs --resolve   (evaluate expired state markets, write
//                                   evidence; resolve tx only with --live)
// Flow per pass:
//   1. ingest RSS (+ CryptoPanic best-effort)
//   2. extract candidates (Gemini if key, else rule-based)
//   3. pick best NEW candidate (price-threshold first, not needsReview)
//   4. dry-run create (or live create with --live + SOL guard)
//   5. resolver pass over state markets past expiry (evidence only in dry-run)
//   6. persist state.json + append agent.log
// State: agent/state.json (markets, positions, resolutions, seenUrls).
const fs = require("fs");
const path = require("path");
const { loadState, saveState, log, ts } = require("./common.cjs");
const { fetchAllNews } = require("./ingest.cjs");
const { extract } = require("./extract.cjs");
const { fetchLiveMarkets, dryRunCreate, createMarketLive, getBalances, loadKeypair, getConnection } = require("./markets.cjs");
const { evaluatePriceMarket, evaluateNewsEvent, writeEvidence, checkDispute, resolveMarketLive } = require("./resolver.cjs");

const args = new Set(process.argv.slice(2));
let LIVE = args.has("--live");
let DRY = args.has("--dry-run") || !LIVE;
const DO_RESOLVE = args.has("--resolve");

function pickCandidate(candidates) {
  const fresh = candidates.filter((c) => c && c.question);
  if (!fresh.length) return null;
  // Prefer a confident price-threshold market; fall back to anything new.
  return (
    fresh.find((c) => c.eventType === "price-threshold" && !c.needsReview) ||
    fresh.find((c) => !c.needsReview) ||
    fresh[0]
  );
}

async function resolverPass(state) {
  const now = Math.floor(Date.now() / 1000);
  const due = state.markets.filter((m) => m.expiry <= now && !m.resolved && m.marketPda);
  if (!due.length) { log("run: resolver pass — nothing due"); return; }
  for (const m of due) {
    try {
      const existing = checkDispute(m.marketId);
      let ev;
      if (m.eventType === "price-threshold") {
        ev = await evaluatePriceMarket(m);
      } else {
        ev = await evaluateNewsEvent(m, m.sources?.map((u) => ({ title: m.question, url: u })) || []);
      }
      ev.flagged = ev.flagged || !!m.flagged;
      writeEvidence(m.marketId, ev);
      state.resolutions.push({
        marketId: m.marketId, outcome: ev.outcome, evaluatedAt: ev.evaluatedAt,
        disputeUntil: ev.disputeUntil, needsReview: ev.needsReview, dryRun: DRY,
      });
      if (LIVE && ev.outcome !== "unknown" && !ev.needsReview && !ev.flagged) {
        // Only resolves after the dispute window; resolveMarketLive re-checks.
        const r = await resolveMarketLive(m.marketPda, ev.outcome, { marketId: m.marketId, allowLive: true });
        if (!r.skipped) { m.resolved = true; m.resolveTx = r.signature; }
        else log("run: resolve deferred", { marketId: m.marketId, reason: r.reason });
      } else {
        log("run: evidence ready, resolve deferred (dry-run or dispute window open)", { marketId: m.marketId, outcome: ev.outcome });
      }
    } catch (e) {
      log("run: resolver pass failed for market", { marketId: m.marketId, error: e.message });
    }
  }
}

async function main() {
  log(`run: start (mode=${LIVE ? "LIVE" : "DRY-RUN"}${DO_RESOLVE ? " +resolve" : ""})`);
  const state = loadState();
  state.seenUrls = state.seenUrls || [];
  state.markets = state.markets || [];
  state.positions = state.positions || [];
  state.resolutions = state.resolutions || [];

  // 0. Wallet snapshot (read-only).
  try {
    const conn = getConnection();
    const kp = loadKeypair();
    const bal = await getBalances(conn, kp.publicKey);
    console.log(`builder wallet ${kp.publicKey.toBase58()}: ${bal.sol} SOL, ${bal.usdc} mUSDC`);
    if (LIVE && bal.sol < 0.05) {
      console.log("LIVE requested but SOL < 0.05 — falling back to dry-run for all tx steps.");
      log("run: live requested, SOL too low, dry-run fallback");
      LIVE = false;
      DRY = true;
    }
  } catch (e) {
    log("run: balance check failed (continuing)", { error: e.message });
  }

  // 1. Ingest.
  const news = await fetchAllNews({ limitPerSource: 10 });
  console.log(`ingested ${news.length} headlines`);
  const fresh = news.filter((n) => !state.seenUrls.includes(n.url));
  console.log(`${fresh.length} unseen headlines`);
  if (!fresh.length) {
    log("run: no fresh headlines");
    await resolverPass(state);
    saveState(state);
    return;
  }

  // 2. Extract (cap: first 8 fresh headlines per pass).
  const candidates = [];
  for (const item of fresh.slice(0, 8)) {
    try {
      const c = await extract(item);
      candidates.push({ ...c, headline: item.title, source: item.source, url: item.url });
      console.log(`- [${c.eventType}${c.needsReview ? " needsReview" : ""}] p=${c.probability} ${c.question}`);
    } catch (e) {
      log("run: extract failed", { url: item.url, error: e.message });
    }
  }
  for (const n of fresh) if (!state.seenUrls.includes(n.url)) state.seenUrls.push(n.url);
  state.seenUrls = state.seenUrls.slice(-500);

  // 3. Pick + 4. create (dry-run default).
  const best = pickCandidate(candidates);
  if (!best) {
    log("run: no candidate");
  } else if (best.needsReview && LIVE) {
    // Live gate: never auto-create a market the extractor could not price
    // confidently. It stays in the log for LLM/human review (Gemini key).
    console.log(`SKIP live create (needsReview): ${best.question}`);
    log("run: live create skipped — candidate needsReview", { question: best.question });
  } else {
    console.log(`\nbest candidate: ${best.question} (p=${best.probability}, ${best.eventType}, ${best.method})`);
    if (best.needsReview) console.log("NOTE: needsReview — dry-run print only, would be SKIPPED in --live mode.");
    if (DRY) {
      dryRunCreate(best);
      state.markets.push({
        marketId: `dry-${Date.now()}`,
        question: best.question, eventType: best.eventType, probability: best.probability,
        asset: best.asset, strike: best.strike, direction: best.direction,
        expiry: best.expiry, sources: best.sources, headline: best.headline,
        dryRun: true, createdAt: ts(), marketPda: null, resolved: false,
      });
    } else {
      try {
        const res = await createMarketLive(best, { allowLive: true });
        state.markets.push({
          marketId: res.marketId, marketPda: res.marketPda, signature: res.signature,
          question: best.question, eventType: best.eventType, probability: best.probability,
          asset: best.asset, strike: best.strike, direction: best.direction,
          expiry: best.expiry, sources: best.sources, headline: best.headline,
          dryRun: false, createdAt: ts(), resolved: false,
        });
        state.positions.push({ marketId: res.marketId, seedUsdc: 50, createdAt: ts() });
        console.log(`market created: id=${res.marketId} pda=${res.marketPda} sig=${res.signature}`);
      } catch (e) {
        log("run: live create failed (no tx may have landed)", { error: e.message });
        console.log(`LIVE CREATE FAILED: ${e.message} — candidate kept in log only`);
      }
    }
  }

  // 5. Resolver pass (only when asked, or when due markets exist).
  if (DO_RESOLVE || state.markets.some((m) => m.marketPda && m.expiry <= Math.floor(Date.now() / 1000) && !m.resolved)) {
    await resolverPass(state);
  }

  saveState(state);
  log("run: done", { fresh: fresh.length, candidates: candidates.length, mode: LIVE ? "live" : "dry-run" });
  console.log("RUN OK");
}

main().catch((e) => {
  console.error("RUN FAILED:", e.message);
  process.exit(1);
});
