// Pulse agent — markets.cjs
// pm-AMM market actions, same SDK usage as scripts/probe-reads.cjs.
// - fetchLiveMarkets(): read-only, no SOL needed.
// - buildCreateParams(candidate): pure, no network.
// - dryRunCreate(candidate): prints exactly what WOULD be sent, sends nothing.
// - createMarketLive(candidate): REAL tx. Guarded: requires SOL >= 0.05 and
//   explicit opt-in. DO NOT call until the builder wallet is funded with SOL.
// - tradeTowardFairValue(): same pattern — dryRun prints the intended swap;
//   live path only runs with SOL + a real market PDA.
// Units: createMarket depositUsdc = HUMAN units; swap amounts = RAW 6dp micro.
// Fee 2% on the USDC leg: quote on 0.98 x amountIn (see quickstart).
const fs = require("fs");
const { Connection, Keypair, PublicKey, LAMPORTS_PER_SOL } = require("@solana/web3.js");
const { AnchorProvider, Wallet } = require("@anchor-lang/core");
const { getAssociatedTokenAddressSync } = require("@solana/spl-token");
const { PmAmmClient } = require("@pm-amm/sdk");
const { i80f48ToNumber, priceFromReserves, estimateSwapOutput } = require("@pm-amm/sdk/math");
const {
  RPC_URL, PROGRAM_ID, USDC_MINT, BUILDER_WALLET, KEY_FILE,
  MIN_DURATION_SECS, SEED_USDC, decodeMarketName, log,
} = require("./common.cjs");

const MIN_SOL_FOR_TX = 0.05;

function loadKeypair() {
  const raw = fs.readFileSync(KEY_FILE, "utf8");
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(raw)));
}

function getConnection() {
  return new Connection(RPC_URL, "confirmed");
}

function getClient(conn, keypair) {
  if (keypair) {
    const provider = new AnchorProvider(conn, new Wallet(keypair), { commitment: "confirmed" });
    return PmAmmClient.fromProvider(provider, new PublicKey(PROGRAM_ID), new PublicKey(USDC_MINT));
  }
  return PmAmmClient.readOnly(conn, new PublicKey(PROGRAM_ID), new PublicKey(USDC_MINT));
}

async function getBalances(conn, ownerPubkey) {
  const sol = (await conn.getBalance(ownerPubkey)) / LAMPORTS_PER_SOL;
  let usdc = 0;
  try {
    const ata = getAssociatedTokenAddressSync(new PublicKey(USDC_MINT), ownerPubkey);
    usdc = Number((await conn.getTokenAccountBalance(ata)).value.uiAmount);
  } catch { /* no token account yet */ }
  return { sol, usdc };
}

// Read-only: list live (unresolved, unexpired) markets with current YES price.
// Same math as probe-reads.cjs / quickstart marketState().
async function fetchLiveMarkets({ limit = 20 } = {}) {
  const conn = getConnection();
  const client = getClient(conn, null);
  const rows = await client.fetchAllMarkets(443);
  const now = Math.floor(Date.now() / 1000);
  const live = [];
  for (const { publicKey, account: m } of rows) {
    if (m.resolved || m.endTs.toNumber() <= now) continue;
    const endTs = m.endTs.toNumber();
    const lEff = i80f48ToNumber(m.lZero) * Math.sqrt(Math.max(endTs - now, 1));
    const price = priceFromReserves(i80f48ToNumber(m.reserveYes), i80f48ToNumber(m.reserveNo), lEff);
    live.push({
      pda: publicKey.toBase58(),
      marketId: m.marketId.toString(),
      name: decodeMarketName(m.name),
      yesPrice: price,
      endTs,
      endsInMins: Math.round((endTs - now) / 60),
      resolved: m.resolved,
    });
  }
  live.sort((a, b) => a.endTs - b.endTs);
  return { total: rows.length, live: live.slice(0, limit), liveCount: live.length };
}

async function fetchMarketState(marketPda) {
  const conn = getConnection();
  const client = getClient(conn, null);
  const m = await client.fetchMarket(new PublicKey(marketPda));
  if (!m) return null;
  const now = Math.floor(Date.now() / 1000);
  const endTs = m.endTs.toNumber();
  const lEff = i80f48ToNumber(m.lZero) * Math.sqrt(Math.max(endTs - now, 1));
  const x = i80f48ToNumber(m.reserveYes);
  const y = i80f48ToNumber(m.reserveNo);
  return {
    marketId: m.marketId.toString(),
    name: decodeMarketName(m.name),
    yesPrice: priceFromReserves(x, y, lEff),
    endTs, resolved: m.resolved, x, y, lEff,
  };
}

// Pure: candidate -> exact createMarket input. Throws on invalid input.
function buildCreateParams(candidate) {
  if (!candidate || !candidate.question) throw new Error("candidate.question required");
  const nameBytes = Buffer.byteLength(candidate.question, "utf8");
  if (nameBytes < 1 || nameBytes > 64) throw new Error(`question must be 1-64 bytes, got ${nameBytes}`);
  const now = Math.floor(Date.now() / 1000);
  const durationSecs = Math.max(MIN_DURATION_SECS, candidate.expiry - now);
  const initialPriceBps = Math.min(9900, Math.max(100, Math.round(candidate.probability * 100)));
  return {
    name: candidate.question,
    durationSecs,
    initialPriceBps,
    depositUsdc: SEED_USDC,
  };
}

// Dry run: print exactly what createMarket would send. No wallet, no tx.
function dryRunCreate(candidate) {
  const params = buildCreateParams(candidate);
  console.log("DRY-RUN createMarket (nothing sent):");
  console.log(JSON.stringify({ ...params, wallet: BUILDER_WALLET, program: PROGRAM_ID }, null, 2));
  log("dry-run createMarket", params);
  return params;
}

// Live create. Guarded twice: SOL balance + explicit allowLive flag.
async function createMarketLive(candidate, { allowLive = false } = {}) {
  if (!allowLive) throw new Error("live create requires { allowLive: true } — use dryRunCreate otherwise");
  const params = buildCreateParams(candidate);
  const conn = getConnection();
  const kp = loadKeypair();
  const { sol, usdc } = await getBalances(conn, kp.publicKey);
  if (sol < MIN_SOL_FOR_TX) throw new Error(`SOL too low for tx: ${sol} (need >= ${MIN_SOL_FOR_TX})`);
  if (usdc < SEED_USDC) throw new Error(`mUSDC too low: ${usdc} (need ${SEED_USDC})`);
  const client = getClient(conn, kp);
  log("createMarket live", params);
  const res = await client.send.createMarket(params);
  log("createMarket done", res);
  return res; // { marketId, marketPda, signature }
}

// Trade a market toward the agent's fair value.
// Dry run (default): prints direction + size, sends nothing.
// Live: buys the cheap side in small size (default 5 mUSDC) when the market
// price is >3pp away from fair value; minOutput via estimateSwapOutput on
// 0.98 x amountIn (2% fee) minus 1% slippage, per quickstart.
async function tradeTowardFairValue(marketPda, fairProb, { dryRun = true, sizeUsdc = 5, allowLive = false } = {}) {
  const state = await fetchMarketState(marketPda);
  if (!state) throw new Error(`market not found: ${marketPda}`);
  if (state.resolved) return { action: "skip", reason: "resolved", state };
  const diff = fairProb - state.yesPrice; // >0 => YES underpriced
  if (Math.abs(diff) < 0.03) return { action: "skip", reason: "price within 3pp of fair", state, fairProb };
  const direction = diff > 0 ? "usdcToYes" : "usdcToNo";
  const amountInMicro = Math.round(sizeUsdc * 1e6);
  const { output } = estimateSwapOutput(state.x, state.y, state.lEff, amountInMicro * 0.98, diff > 0 ? "yes" : "no");
  const minOut = Math.floor(output * 0.99);
  const plan = { action: "swap", marketPda, direction, amountInMicro, minOutputMicro: minOut, marketPrice: state.yesPrice, fairProb };
  if (dryRun || !allowLive) {
    console.log("DRY-RUN tradeTowardFairValue (nothing sent):", JSON.stringify(plan, null, 2));
    log("dry-run trade", plan);
    return { ...plan, dryRun: true };
  }
  const conn = getConnection();
  const kp = loadKeypair();
  const { sol } = await getBalances(conn, kp.publicKey);
  if (sol < MIN_SOL_FOR_TX) throw new Error(`SOL too low for tx: ${sol} (need >= ${MIN_SOL_FOR_TX})`);
  const client = getClient(conn, kp);
  const sig = await client.send.swap(new PublicKey(marketPda), direction, amountInMicro, minOut);
  log("trade done", { ...plan, signature: sig });
  return { ...plan, signature: sig };
}

module.exports = {
  MIN_SOL_FOR_TX, loadKeypair, getConnection, getClient, getBalances,
  fetchLiveMarkets, fetchMarketState, buildCreateParams,
  dryRunCreate, createMarketLive, tradeTowardFairValue,
};

if (require.main === module) {
  (async () => {
    const mode = process.argv[2] || "live";
    const { total, live, liveCount } = await fetchLiveMarkets({ limit: 5 });
    console.log(`markets total=${total} live=${liveCount}`);
    for (const m of live) {
      console.log(`- id=${m.marketId} YES=${(m.yesPrice * 100).toFixed(1)}% endsIn=${m.endsInMins}m ${m.name}`);
    }
    const kp = loadKeypair();
    const conn = getConnection();
    console.log("builder balances:", await getBalances(conn, kp.publicKey));
    if (mode === "dry") {
      dryRunCreate({
        question: "Will SOL close above $150 by Dec 31?",
        probability: 42,
        expiry: Math.floor(Date.now() / 1000) + 48 * 3600,
      });
    }
  })().catch((e) => {
    console.error("MARKETS FAILED:", e.message);
    process.exit(1);
  });
}
