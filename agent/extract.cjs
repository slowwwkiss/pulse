// Pulse agent — extract.cjs
// Headline -> { question (<=64 bytes), eventType, probability 1-99,
//   expiry (unix secs), sources, asset, strike, direction, needsReview }.
// LLM path: Gemini via agent/gemini.cjs (connector helper when no key env,
// direct REST with GEMINI_API_KEY when set). Without Gemini the rule-based
// fallback runs — price markets need no LLM for the number:
// strike/date come from the headline, probability from spot + vol.
// No transactions. Run: node agent/extract.cjs "Some headline..."
const { fetchJson, fairProbAbove, fairProbBelow, clampProb, DEFAULT_ANNUAL_VOL, log } = require("./common.cjs");
const { geminiGenerate } = require("./gemini.cjs");

const ASSETS = ["SOL", "BTC", "ETH", "USDC", "XRP", "DOGE", "ADA"];
const MONTHS = {
  january: 0, february: 1, march: 2, april: 3, may: 4, june: 5,
  july: 6, august: 7, september: 8, october: 9, november: 10, december: 11,
  jan: 0, feb: 1, mar: 2, apr: 3, jun: 5, jul: 6, aug: 7, sep: 8, sept: 8, oct: 9, nov: 10, dec: 11,
};

function detectAsset(text) {
  const up = ` ${text.toUpperCase()} `;
  for (const a of ASSETS) {
    if (up.includes(` ${a} `) || up.includes(` ${a}/`) || up.includes(`$${a}`)) return a;
  }
  if (/solana/i.test(text)) return "SOL";
  if (/bitcoin/i.test(text)) return "BTC";
  if (/ethereum/i.test(text)) return "ETH";
  return null;
}

// "above $150", "breaks above $100k", "below $90,000", "under $60k", "over $200"
function parseThreshold(text) {
  const m = text.match(/\b(above|over|exceeds?|exceeding|breaks?\s+(?:above|through)|surpasses?|tops?|below|under|drops?\s+below|falls?\s+below|underneath)\b[^$0-9]{0,12}\$?\s*([\d,]+(?:\.\d+)?)\s*(k|thousand|m|million)?/i);
  if (!m) return null;
  const dirWord = m[1].toLowerCase();
  const direction = /below|under|drops|falls/.test(dirWord) ? "below" : "above";
  let strike = parseFloat(m[2].replace(/,/g, ""));
  const mult = (m[3] || "").toLowerCase();
  if (mult === "k" || mult === "thousand") strike *= 1e3;
  if (mult === "m" || mult === "million") strike *= 1e6;
  if (!isFinite(strike) || strike <= 0) return null;
  return { strike, direction };
}

// Date from text: "Dec 31", "December 31, 2026", "by end of December".
// Returns unix seconds (UTC) or null. Year defaults to the current/next year
// that keeps the date in the future.
function parseDate(text, nowMs = Date.now()) {
  const now = new Date(nowMs);
  const m = text.match(/\b(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:\s*,?\s*(\d{4}))?/i);
  if (m) {
    const month = MONTHS[m[1].toLowerCase()];
    const day = parseInt(m[2], 10);
    let year = m[3] ? parseInt(m[3], 10) : now.getUTCFullYear();
    let d = new Date(Date.UTC(year, month, day, 23, 59, 0));
    if (!m[3] && d.getTime() <= nowMs) d = new Date(Date.UTC(year + 1, month, day, 23, 59, 0));
    return Math.floor(d.getTime() / 1000);
  }
  if (/end of (the )?(week|month|year)/i.test(text)) {
    const d = new Date(now);
    if (/week/i.test(text)) { d.setUTCDate(d.getUTCDate() + ((5 - d.getUTCDay() + 7) % 7 || 7)); }
    else if (/month/i.test(text)) { d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + 1); d.setUTCDate(0); }
    else { d.setUTCMonth(11); d.setUTCDate(31); }
    d.setUTCHours(23, 59, 0, 0);
    return Math.floor(d.getTime() / 1000);
  }
  if (/\bby friday\b/i.test(text) || /\bthis friday\b/i.test(text)) {
    const d = new Date(now);
    d.setUTCDate(d.getUTCDate() + ((5 - d.getUTCDay() + 7) % 7 || 7));
    d.setUTCHours(23, 59, 0, 0);
    return Math.floor(d.getTime() / 1000);
  }
  return null;
}

function shortDate(expirySecs) {
  const d = new Date(expirySecs * 1000);
  const mon = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getUTCMonth()];
  return `${mon} ${d.getUTCDate()}`;
}

// Build a <=64-byte question; shorten deterministically if over.
function buildQuestion(asset, direction, strike, expirySecs) {
  const strikeStr = strike >= 1000 ? `$${Math.round(strike).toLocaleString("en-US")}` : `$${strike}`;
  let q = `Will ${asset} close ${direction} ${strikeStr} by ${shortDate(expirySecs)}?`;
  if (Buffer.byteLength(q, "utf8") > 64) {
    q = `Will ${asset} ${direction} ${strikeStr} by ${shortDate(expirySecs)}?`;
  }
  if (Buffer.byteLength(q, "utf8") > 64) {
    q = `${asset} ${direction} ${strikeStr} by ${shortDate(expirySecs)}?`;
  }
  return q;
}

// Spot price without a key: CoinGecko simple price (free, no key).
// Returns { SOL, BTC, ETH } subset or {} on failure.
async function fetchSpotPrices() {
  try {
    const data = await fetchJson(
      "https://api.coingecko.com/api/v3/simple/price?ids=solana,bitcoin,ethereum&vs_currencies=usd",
      { timeoutMs: 15000 },
    );
    const out = {};
    if (data.solana?.usd) out.SOL = data.solana.usd;
    if (data.bitcoin?.usd) out.BTC = data.bitcoin.usd;
    if (data.ethereum?.usd) out.ETH = data.ethereum.usd;
    return out;
  } catch (e) {
    log("extract: spot price fetch failed", { error: e.message });
    return {};
  }
}

// --- Rule-based extraction (works with no key) ---
async function extractRuleBased(headline, { spot = null } = {}) {
  const { title, url, source } = headline;
  const asset = detectAsset(title);
  const th = parseThreshold(title);
  const expiry = parseDate(title);
  const nowSecs = Math.floor(Date.now() / 1000);

  if (asset && th && (asset === "SOL" || asset === "BTC" || asset === "ETH")) {
    // Price-threshold market. Expiry from headline, else +48h default.
    let exp = expiry;
    let expiryNote = "from headline";
    if (!exp || exp < nowSecs + 3600) { exp = nowSecs + 48 * 3600; expiryNote = "default +48h (no usable date in headline)"; }
    if (exp > nowSecs + 7 * 24 * 3600) { exp = nowSecs + 7 * 24 * 3600; expiryNote = "capped at +7d"; }
    const prices = spot || (await fetchSpotPrices());
    const s = prices[asset];
    let probability = 50;
    let probSource = "default 50 (no spot price)";
    if (s) {
      const vol = DEFAULT_ANNUAL_VOL[asset] || 1.0;
      const p = th.direction === "above"
        ? fairProbAbove(s, th.strike, exp - nowSecs, vol)
        : fairProbBelow(s, th.strike, exp - nowSecs, vol);
      if (p !== null) { probability = clampProb(p); probSource = `lognormal spot $${s} vol ${vol}`; }
    }
    return {
      question: buildQuestion(asset, th.direction, th.strike, exp),
      eventType: "price-threshold",
      probability,
      expiry: exp,
      sources: [url],
      asset, strike: th.strike, direction: th.direction,
      needsReview: false,
      method: "rule-based",
      notes: `expiry ${expiryNote}; prob ${probSource}`,
    };
  }

  // No usable threshold -> news-event market, default 50, needs human/LLM review.
  // Cap at +7d like the price-threshold path: parseDate can return a far-future
  // date from a stray month name ("since June 2022" once parsed to Jun 2027 =
  // 201-day market, useless for the hackathon and never resolvable in time).
  let exp = expiry && expiry > nowSecs + 3600 ? expiry : nowSecs + 48 * 3600;
  if (exp > nowSecs + 7 * 24 * 3600) exp = nowSecs + 7 * 24 * 3600;
  let q = title.replace(/\s+/g, " ").trim();
  if (q.length > 60) q = q.slice(0, 57) + "...";
  return {
    question: q,
    eventType: "news-event",
    probability: 50,
    expiry: exp,
    sources: [url],
    asset: asset || null, strike: null, direction: null,
    needsReview: true,
    method: "rule-based",
    notes: "no price threshold detected; probability default 50, needs LLM/human review",
  };
}

// --- Gemini LLM extraction (via agent/gemini.cjs: connector helper when no
// GEMINI_API_KEY env is set; direct REST when it is). Any failure throws so
// the caller falls back to the rule-based extractor. ---
async function extractWithGemini(headline) {
  const today = new Date().toISOString().slice(0, 10);
  const prompt = `You turn a crypto news headline into a binary prediction market.
Today is ${today}. Use this date for any relative time reference; never use a year before ${today.slice(0, 4)}.
Headline: "${headline.title}"
Source: ${headline.source} (${headline.url})
${headline.description ? `Summary: ${headline.description}` : ""}
Rules: this is a NEWS-EVENT market only — do NOT invent a price level or
strike. The question must be answerable yes/no from future news coverage.
Reply with ONLY a JSON object, no markdown:
{"question": "short binary question, max 64 bytes", "eventType": "news-event", "probability": 1-99 integer, "expiryDays": 1-7 integer, "asset": "SOL"/"BTC"/"ETH" or null, "strike": null, "direction": null, "reason": "one sentence"}`;
  const text = await geminiGenerate(prompt);
  const jsonText = text.match(/\{[\s\S]*\}/)?.[0];
  if (!jsonText) throw new Error("no JSON in Gemini reply");
  const parsed = JSON.parse(jsonText);
  const nowSecs = Math.floor(Date.now() / 1000);
  const days = Math.min(7, Math.max(1, parseInt(parsed.expiryDays, 10) || 2));
  const out = {
    question: String(parsed.question || headline.title).slice(0, 64),
    eventType: "news-event",
    probability: Math.min(99, Math.max(1, parseInt(parsed.probability, 10) || 50)),
    expiry: nowSecs + days * 24 * 3600,
    sources: [headline.url],
    asset: ["SOL", "BTC", "ETH"].includes(parsed.asset) ? parsed.asset : null,
    strike: null,
    direction: null,
    needsReview: false,
    method: "gemini",
    notes: parsed.reason || "",
  };
  if (Buffer.byteLength(out.question, "utf8") > 64) out.needsReview = true;
  return out;
}

// Main entry:
// 1. Price-threshold headlines with an explicit strike in the text use the
//    rule-based path — the strike is exact and the probability comes from
//    spot + vol (lognormal), no LLM needed for the number (ARCHITECTURE.md).
// 2. Everything else (news-event) goes to Gemini for the probability +
//    question; on any LLM failure, fall back to the rule-based result.
async function extract(headline, opts = {}) {
  const rb = await extractRuleBased(headline, opts);
  if (rb.eventType === "price-threshold" && !rb.needsReview) return rb;
  try {
    const llm = await extractWithGemini(headline);
    if (llm) return llm;
  } catch (e) {
    log("extract: Gemini failed, falling back to rules", { error: String(e.message).slice(0, 120) });
  }
  return rb;
}

module.exports = {
  detectAsset, parseThreshold, parseDate, buildQuestion,
  fetchSpotPrices, extractRuleBased, extractWithGemini, extract,
};

if (require.main === module) {
  (async () => {
    const arg = process.argv[2];
    const samples = arg
      ? [{ title: arg, url: "https://example.com/test", source: "cli" }]
      : [
          { title: "Solana Breaks Above $150 as ETF Inflows Surge", url: "https://example.com/1", source: "test" },
          { title: "Bitcoin drops below $60,000 amid market selloff", url: "https://example.com/2", source: "test" },
          { title: "Solana ETF decision expected by Dec 31, analysts say", url: "https://example.com/3", source: "test" },
          { title: "Ethereum developers announce major upgrade timeline", url: "https://example.com/4", source: "test" },
        ];
    for (const h of samples) {
      const r = await extract(h);
      console.log(JSON.stringify({ headline: h.title, ...r }, null, 2));
    }
  })().catch((e) => {
    console.error("EXTRACT FAILED:", e.message);
    process.exit(1);
  });
}
