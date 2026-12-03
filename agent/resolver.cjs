// Pulse agent — resolver.cjs
// Watches expired markets, reads the outcome price, publishes evidence JSON
// to agent/evidence/<marketId>.json, waits out the 60-min dispute window,
// then resolveMarket — ONLY when the builder wallet has SOL (guarded: SOL 0
// => skip + log, never attempt the tx).
// Price sources (all free, no key), tried in order, all recorded in evidence:
//   1. Pyth Hermes  (https://hermes.pyth.network — NOTE verified 1 Des 2026:
//      /v2/price_feeds lists feeds fine, but /v2/updates/price/latest returns
//      401 "unauthorized" from this VM. Kept as primary; code retries it and
//      falls through on failure. Re-test before demo day.)
//   2. Coinbase public spot (https://api.coinbase.com/v2/prices/<ASSET>-USD/spot)
//   3. Kraken public ticker (https://api.kraken.com/0/public/Ticker)
//   4. Binance public ticker — NOTE verified 1 Des 2026: HTTP 451 from this VM.
//   5. CoinGecko simple price (no key)
// Resolution requires >=2 agreeing sources within 1% (or 1 source + flagged
// needsReview). Disagreement => evidence written, outcome "disputed", NO resolve.
// News-event markets: LLM (Gemini via agent/gemini.cjs — connector helper or
// GEMINI_API_KEY) + 2 cited sources; without Gemini they are flagged
// needsReview and never auto-resolved.
// No tx is sent from this file unless resolveMarketLive is called explicitly.
const fs = require("fs");
const path = require("path");
const { Connection, Keypair, PublicKey } = require("@solana/web3.js");
const { AnchorProvider, Wallet } = require("@anchor-lang/core");
const { PmAmmClient } = require("@pm-amm/sdk");
const {
  RPC_URL, PROGRAM_ID, USDC_MINT, KEY_FILE, EVIDENCE_DIR,
  PYTH_FEED_SOL, PYTH_FEED_BTC, DISPUTE_WINDOW_SECS, ts, log, fetchJson, sleep,
} = require("./common.cjs");
const { getConnection, getClient, getBalances, MIN_SOL_FOR_TX } = require("./markets.cjs");
const { geminiGenerate, HELPER: GEMINI_HELPER } = require("./gemini.cjs");

const FEED_IDS = { SOL: PYTH_FEED_SOL, BTC: PYTH_FEED_BTC };

// --- price sources ---
async function pythPrice(asset) {
  const id = FEED_IDS[asset];
  if (!id) return null;
  const data = await fetchJson(
    `https://hermes.pyth.network/v2/updates/price/latest?ids[]=${id}`,
    { timeoutMs: 15000 },
  );
  const p = data?.parsed?.[0]?.price;
  if (!p) throw new Error("no parsed price in Hermes reply");
  return { price: Number(p.price) * 10 ** Number(p.expo), publishTime: Number(p.publish_time), feedId: id };
}

async function coinbasePrice(asset) {
  const data = await fetchJson(`https://api.coinbase.com/v2/prices/${asset}-USD/spot`, { timeoutMs: 15000 });
  if (!data?.data?.amount) throw new Error("no price in Coinbase reply");
  return { price: Number(data.data.amount), publishTime: Math.floor(Date.now() / 1000), feedId: null };
}

async function krakenPrice(asset) {
  const pair = { SOL: "SOLUSD", BTC: "XBTUSD", ETH: "ETHUSD" }[asset];
  if (!pair) return null;
  const data = await fetchJson(`https://api.kraken.com/0/public/Ticker?pair=${pair}`, { timeoutMs: 15000 });
  if (!data?.result || data.error?.length) throw new Error("no price in Kraken reply");
  const key = Object.keys(data.result)[0];
  const last = data.result[key]?.c?.[0];
  if (!last) throw new Error("no last trade in Kraken reply");
  return { price: Number(last), publishTime: Math.floor(Date.now() / 1000), feedId: null };
}

async function binancePrice(asset) {
  const sym = { SOL: "SOLUSDT", BTC: "BTCUSDT", ETH: "ETHUSDT" }[asset];
  if (!sym) return null;
  const data = await fetchJson(`https://api.binance.com/api/v3/ticker/price?symbol=${sym}`, { timeoutMs: 15000 });
  if (!data?.price) throw new Error("no price in Binance reply");
  return { price: Number(data.price), publishTime: Math.floor(Date.now() / 1000), feedId: null };
}

async function coingeckoPrice(asset) {
  const id = { SOL: "solana", BTC: "bitcoin", ETH: "ethereum" }[asset];
  if (!id) return null;
  const data = await fetchJson(
    `https://api.coingecko.com/api/v3/simple/price?ids=${id}&vs_currencies=usd`,
    { timeoutMs: 15000 },
  );
  if (!data?.[id]?.usd) throw new Error("no price in CoinGecko reply");
  return { price: Number(data[id].usd), publishTime: Math.floor(Date.now() / 1000), feedId: null };
}

// Returns { asset, price, sources: [{name, price, publishTime, feedId}], timestamp, agreement }
// price = median of responding sources. agreement = max spread / median.
async function getSpotPrices(asset) {
  const attempts = [
    { name: "pyth-hermes", fn: () => pythPrice(asset) },
    { name: "coinbase", fn: () => coinbasePrice(asset) },
    { name: "kraken", fn: () => krakenPrice(asset) },
    { name: "binance", fn: () => binancePrice(asset) },
    { name: "coingecko", fn: () => coingeckoPrice(asset) },
  ];
  const sources = [];
  for (const a of attempts) {
    try {
      const r = await a.fn();
      if (r) sources.push({ name: a.name, ...r });
    } catch (e) {
      log(`resolver: ${a.name} failed for ${asset}`, { error: String(e.message).slice(0, 100) });
    }
  }
  if (!sources.length) throw new Error(`no price source responded for ${asset}`);
  const sorted = sources.map((s) => s.price).sort((x, y) => x - y);
  const price = sorted[Math.floor(sorted.length / 2)];
  const spread = (sorted[sorted.length - 1] - sorted[0]) / price;
  return { asset, price, sources, timestamp: Math.floor(Date.now() / 1000), agreement: spread };
}

// --- evidence ---
function evidencePath(marketId) {
  return path.join(EVIDENCE_DIR, `${String(marketId).replace(/[^A-Za-z0-9_-]/g, "_")}.json`);
}

function writeEvidence(marketId, evidence) {
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
  const file = evidencePath(marketId);
  fs.writeFileSync(file, JSON.stringify(evidence, null, 2));
  log("resolver: evidence written", { marketId, file });
  return file;
}

function readEvidence(marketId) {
  try {
    return JSON.parse(fs.readFileSync(evidencePath(marketId), "utf8"));
  } catch {
    return null;
  }
}

// Resolve a PRICE market's outcome from spot evidence (pure decision logic).
// Returns evidence object; does NOT send any tx.
async function evaluatePriceMarket(market) {
  // market: { marketId, question, asset, strike, direction, expiry }
  const spot = await getSpotPrices(market.asset);
  const outcome = market.direction === "above"
    ? (spot.price > market.strike ? "yes" : "no")
    : (spot.price < market.strike ? "yes" : "no");
  const met = market.direction === "above" ? spot.price > market.strike : spot.price < market.strike;
  const agreed = spot.sources.length >= 2 && spot.agreement <= 0.01;
  const evidence = {
    marketId: market.marketId,
    question: market.question,
    type: "price-threshold",
    asset: market.asset,
    strike: market.strike,
    direction: market.direction,
    priceAtExpiry: spot.price,
    feedId: spot.sources.find((s) => s.feedId)?.feedId || null,
    sources: spot.sources,
    spotAgreementSpread: spot.agreement,
    outcome,
    outcomeReason: `${market.asset} $${spot.price} is ${met ? "" : "NOT "}${market.direction} $${market.strike} => ${outcome.toUpperCase()}`,
    timestamp: spot.timestamp,
    evaluatedAt: ts(),
    disputeUntil: spot.timestamp + DISPUTE_WINDOW_SECS,
    flagged: false,
    needsReview: !agreed,
    resolved: false,
    resolveTx: null,
  };
  if (!agreed) {
    evidence.notes = "sources disagree or only one responded — held for manual review, will NOT auto-resolve";
  }
  return evidence;
}

// News-event outcome: LLM when key present, else flagged for review.
// `citations` = [{title, url}] — at least 2 required for a YES/NO call.
async function evaluateNewsEvent(market, citations = []) {
  const base = {
    marketId: market.marketId,
    question: market.question,
    type: "news-event",
    sources: citations,
    timestamp: Math.floor(Date.now() / 1000),
    evaluatedAt: ts(),
    disputeUntil: Math.floor(Date.now() / 1000) + DISPUTE_WINDOW_SECS,
    flagged: false,
    resolved: false,
    resolveTx: null,
  };
  if (!process.env.GEMINI_API_KEY && !fs.existsSync(GEMINI_HELPER)) {
    return { ...base, outcome: "unknown", needsReview: true, notes: "no Gemini access (no GEMINI_API_KEY, no connector helper) — news-event outcome needs LLM/human review" };
  }
  if (citations.length < 2) {
    return { ...base, outcome: "unknown", needsReview: true, notes: "fewer than 2 cited sources — cannot resolve" };
  }
  // LLM verdict (shared Gemini helper — connector or key env).
  try {
    const today = new Date().toISOString().slice(0, 10);
    const prompt = `Today is ${today}. Did this happen? Question: "${market.question}"\nEvidence:\n${citations.map((c, i) => `${i + 1}. ${c.title} — ${c.url}`).join("\n")}\nReply with ONLY JSON: {"outcome": "yes" or "no" or "unknown", "reason": "one sentence citing the sources"}`;
    const text = await geminiGenerate(prompt);
    const parsed = JSON.parse(text.match(/\{[\s\S]*\}/)?.[0] || "{}");
    const outcome = ["yes", "no"].includes(parsed.outcome) ? parsed.outcome : "unknown";
    return { ...base, outcome, outcomeReason: parsed.reason || "", needsReview: outcome === "unknown", method: "gemini" };
  } catch (e) {
    return { ...base, outcome: "unknown", needsReview: true, notes: `LLM verdict failed: ${String(e.message).slice(0, 120)}` };
  }
}

// Dispute-window status for a market with written evidence.
function checkDispute(marketId) {
  const ev = readEvidence(marketId);
  if (!ev) return { hasEvidence: false };
  const now = Math.floor(Date.now() / 1000);
  return {
    hasEvidence: true,
    disputeUntil: ev.disputeUntil,
    disputeExpired: now >= ev.disputeUntil,
    flagged: !!ev.flagged,
    needsReview: !!ev.needsReview,
    outcome: ev.outcome,
    resolved: !!ev.resolved,
    canResolve: !ev.flagged && !ev.needsReview && ev.outcome !== "unknown" && now >= ev.disputeUntil && !ev.resolved,
  };
}

// Live resolve. Guarded: SOL check first; dispute window + flags enforced;
// returns { skipped, reason } instead of throwing when it must not resolve.
async function resolveMarketLive(marketPda, side, { marketId = null, allowLive = false } = {}) {
  if (!allowLive) throw new Error("live resolve requires { allowLive: true }");
  if (marketId) {
    const status = checkDispute(marketId);
    if (!status.hasEvidence) return { skipped: true, reason: "no evidence on file — evaluate first" };
    if (!status.canResolve) {
      return { skipped: true, reason: `dispute gate: ${JSON.stringify(status)}` };
    }
  }
  const conn = getConnection();
  const kp = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(KEY_FILE, "utf8"))));
  const { sol } = await getBalances(conn, kp.publicKey);
  if (sol < MIN_SOL_FOR_TX) {
    log("resolver: SKIP resolve — SOL 0", { marketPda, sol });
    return { skipped: true, reason: `SOL ${sol} < ${MIN_SOL_FOR_TX} — resolve deferred until wallet funded` };
  }
  const provider = new AnchorProvider(conn, new Wallet(kp), { commitment: "confirmed" });
  const client = PmAmmClient.fromProvider(provider, new PublicKey(PROGRAM_ID), new PublicKey(USDC_MINT));
  const sig = await client.send.resolveMarket(new PublicKey(marketPda), side);
  log("resolver: resolveMarket done", { marketPda, side, signature: sig });
  if (marketId) {
    const ev = readEvidence(marketId);
    if (ev) { ev.resolved = true; ev.resolveTx = sig; writeEvidence(marketId, ev); }
  }
  return { skipped: false, signature: sig };
}

module.exports = {
  FEED_IDS, getSpotPrices, pythPrice, coinbasePrice, krakenPrice, binancePrice, coingeckoPrice,
  evidencePath, writeEvidence, readEvidence,
  evaluatePriceMarket, evaluateNewsEvent, checkDispute, resolveMarketLive,
};

if (require.main === module) {
  (async () => {
    const mode = process.argv[2] || "--prices";
    if (mode === "--prices") {
      for (const asset of ["SOL", "BTC"]) {
        const s = await getSpotPrices(asset);
        console.log(`${asset}: $${s.price} (median of ${s.sources.length} sources, spread ${(s.agreement * 100).toFixed(2)}%)`);
        for (const src of s.sources) console.log(`  - ${src.name}: $${src.price}${src.feedId ? ` feed ${src.feedId.slice(0, 12)}…` : ""}`);
      }
    } else if (mode === "--check") {
      console.log(JSON.stringify(checkDispute(process.argv[3]), null, 2));
    } else if (mode === "--eval") {
      // node resolver.cjs --eval <marketId> <asset> <strike> <above|below> "<question>"
      const [marketId, asset, strike, direction] = process.argv.slice(3, 7);
      const question = process.argv[7] || "";
      const ev = await evaluatePriceMarket({ marketId, question, asset, strike: Number(strike), direction });
      writeEvidence(marketId, ev);
      console.log(JSON.stringify(ev, null, 2));
    }
  })().catch((e) => {
    console.error("RESOLVER FAILED:", e.message);
    process.exit(1);
  });
}
