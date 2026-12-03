// Pulse agent — shared helpers (pure + I/O utilities).
// CommonJS only. No transactions here, no signing, no secrets logged.
const fs = require("fs");
const path = require("path");

const AGENT_DIR = __dirname;
const ROOT_DIR = path.resolve(__dirname, "..");
const LOG_FILE = path.join(AGENT_DIR, "agent.log");
const STATE_FILE = path.join(AGENT_DIR, "state.json");
const EVIDENCE_DIR = path.join(AGENT_DIR, "evidence");

const RPC_URL = process.env.RPC_URL || "https://api.devnet.solana.com";
const PROGRAM_ID = "GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y";
const USDC_MINT = "3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ";
const BUILDER_WALLET = "8wGc1q3oemp5ZfKHcBhxgHB78RSGQGQEuqkShs6TfBy2";
const KEY_FILE = path.join(ROOT_DIR, "keys", "builder-devnet.json");

// Pyth Hermes feed ids (verified 1 Des 2026 via /v2/price_feeds).
const PYTH_FEED_SOL = "ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d"; // Crypto.SOL/USD
const PYTH_FEED_BTC = "e62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43"; // Crypto.BTC/USD

const DISPUTE_WINDOW_SECS = 60 * 60; // 60 minutes, per ARCHITECTURE.md
const MIN_DURATION_SECS = 300; // pm-AMM on-chain minimum
const SEED_USDC = 50; // seed per market, per ARCHITECTURE.md

function ts() {
  return new Date().toISOString();
}

function log(msg, obj) {
  const line = `[${ts()}] ${msg}${obj !== undefined ? " " + JSON.stringify(obj) : ""}`;
  console.log(line);
  try {
    fs.appendFileSync(LOG_FILE, line + "\n");
  } catch (e) {
    console.error("log write failed:", e.message);
  }
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

// fetch with timeout + browser-ish UA (several news hosts reject bare clients).
async function fetchText(url, { timeoutMs = 15000, headers = {} } = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { "User-Agent": "PulseAgent/0.1 (Solana hackathon demo; devnet only)", Accept: "*/*", ...headers },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(t);
  }
}

async function fetchJson(url, opts) {
  return JSON.parse(await fetchText(url, opts));
}

// --- pure math: standard normal CDF (Abramowitz-Stegun erf approx) ---
function normCdf(x) {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const d = 0.3989423 * Math.exp((-x * x) / 2);
  let p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  if (x > 0) p = 1 - p;
  return p;
}

// Fair probability that spot ends ABOVE strike K at horizon T (years),
// lognormal, zero drift: P = 1 - Phi(ln(K/S) / (sigma * sqrt(T))).
// sigma = annualised vol. Defaults are ASSUMPTIONS for the demo, not market
// data: SOL ~120% annualised (~6%/day), BTC ~60% (~3%/day). Documented here
// so the pitch never pretends this is a calibrated model.
const DEFAULT_ANNUAL_VOL = { SOL: 1.2, BTC: 0.6, ETH: 0.9 };
function fairProbAbove(spot, strike, horizonSecs, annualVol) {
  if (!spot || !strike || spot <= 0 || strike <= 0) return null;
  const T = Math.max(horizonSecs / 31557600, 1 / 8760); // >= 1h floor
  const sigma = annualVol || 1.0;
  const d = Math.log(strike / spot) / (sigma * Math.sqrt(T));
  return Math.min(0.99, Math.max(0.01, 1 - normCdf(d)));
}
function fairProbBelow(spot, strike, horizonSecs, annualVol) {
  const p = fairProbAbove(spot, strike, horizonSecs, annualVol);
  return p === null ? null : 1 - p;
}

function clampProb(p) {
  return Math.min(99, Math.max(1, Math.round(p * 100)));
}

// Decode a pm-AMM market name (byte array -> utf8, strip NULs).
function decodeMarketName(name) {
  return Buffer.from(name).toString("utf8").replace(/\0/g, "");
}

function loadState() {
  try {
    return JSON.parse(fs.readFileSync(STATE_FILE, "utf8"));
  } catch {
    return { version: 1, createdAt: ts(), markets: [], positions: [], resolutions: [], seenUrls: [], lastRun: null };
  }
}

function saveState(state) {
  state.lastRun = ts();
  fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
}

module.exports = {
  AGENT_DIR, ROOT_DIR, LOG_FILE, STATE_FILE, EVIDENCE_DIR,
  RPC_URL, PROGRAM_ID, USDC_MINT, BUILDER_WALLET, KEY_FILE,
  PYTH_FEED_SOL, PYTH_FEED_BTC,
  DISPUTE_WINDOW_SECS, MIN_DURATION_SECS, SEED_USDC,
  ts, log, sleep, fetchText, fetchJson,
  normCdf, fairProbAbove, fairProbBelow, clampProb, DEFAULT_ANNUAL_VOL,
  decodeMarketName, loadState, saveState,
};
