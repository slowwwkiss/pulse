// Pulse agent — ingest.cjs
// RSS (CoinDesk, Cointelegraph, Decrypt, The Block) + CryptoPanic free API.
// Normalises to { title, url, source, publishedAt, description }.
// No keys, no signing, no transactions. Run: node agent/ingest.cjs
const { fetchText, fetchJson, log } = require("./common.cjs");

const RSS_FEEDS = [
  { source: "CoinDesk", url: "https://www.coindesk.com/arc/outboundfeeds/rss/" },
  { source: "Cointelegraph", url: "https://cointelegraph.com/rss" },
  { source: "Decrypt", url: "https://decrypt.co/feed" },
  { source: "The Block", url: "https://www.theblock.co/rss.xml" },
];

// CryptoPanic free tier (no key). NOTE (verified 1 Des 2026): this endpoint
// is Cloudflare-gated from this VM (returns a CF challenge page), so it is
// best-effort only — RSS is the primary source and a CryptoPanic failure
// never fails ingest. Re-test from another network before relying on it.
const CRYPTOPANIC_URL =
  "https://cryptopanic.com/api/free/v1/posts/?currencies=BTC,ETH,SOL&public=true";

function decodeEntities(s) {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, n) => String.fromCharCode(parseInt(n, 16)));
}

function stripTags(s) {
  return s.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

function tagText(block, tag) {
  // Matches <tag>...</tag> and <dc:date> style namespaced tags.
  const m = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, "i"));
  return m ? decodeEntities(m[1]).trim() : "";
}

// Minimal RSS 2.0 parser (regex-based, no deps). Handles <item> blocks;
// Atom <entry> feeds fall back to the same fields where present.
function parseRss(xml, source) {
  const items = [];
  const blocks = xml.match(/<(item|entry)[\s>][\s\S]*?<\/\1>/gi) || [];
  for (const b of blocks) {
    const title = stripTags(tagText(b, "title"));
    let url = tagText(b, "link");
    if (!url) {
      const lm = b.match(/<link[^>]+href="([^"]+)"/i);
      url = lm ? lm[1] : "";
    }
    const dateRaw = tagText(b, "pubDate") || tagText(b, "published") || tagText(b, "dc:date") || tagText(b, "updated");
    const publishedAt = dateRaw ? new Date(dateRaw) : new Date(0);
    const description = stripTags(tagText(b, "description") || tagText(b, "summary") || "").slice(0, 500);
    if (title && url) {
      items.push({ title, url, source, publishedAt: isNaN(publishedAt) ? new Date(0) : publishedAt, description });
    }
  }
  return items;
}

async function fetchRssFeed(feed) {
  try {
    const xml = await fetchText(feed.url, { timeoutMs: 20000 });
    const items = parseRss(xml, feed.source);
    log(`ingest: ${feed.source} ok`, { items: items.length });
    return items;
  } catch (e) {
    log(`ingest: ${feed.source} FAILED`, { error: e.message });
    return [];
  }
}

async function fetchCryptoPanic() {
  try {
    const data = await fetchJson(CRYPTOPANIC_URL, { timeoutMs: 15000 });
    if (!data || !Array.isArray(data.results)) throw new Error("unexpected shape");
    const items = data.results
      .filter((p) => p && p.title && p.url)
      .map((p) => ({
        title: p.title,
        url: p.url,
        source: "CryptoPanic",
        publishedAt: p.published_at ? new Date(p.published_at) : new Date(0),
        description: (p.currencies || []).map((c) => c.code).join(","),
      }));
    log("ingest: CryptoPanic ok", { items: items.length });
    return items;
  } catch (e) {
    log("ingest: CryptoPanic FAILED (best-effort, RSS continues)", { error: String(e.message).slice(0, 120) });
    return [];
  }
}

// Fetch all sources, dedupe by URL, newest first.
async function fetchAllNews({ limitPerSource = 20 } = {}) {
  const results = await Promise.all([...RSS_FEEDS.map(fetchRssFeed), fetchCryptoPanic()]);
  const seen = new Set();
  const all = [];
  for (const list of results) {
    for (const item of list.slice(0, limitPerSource)) {
      if (seen.has(item.url)) continue;
      seen.add(item.url);
      all.push(item);
    }
  }
  all.sort((a, b) => b.publishedAt - a.publishedAt);
  return all;
}

module.exports = { RSS_FEEDS, parseRss, fetchRssFeed, fetchCryptoPanic, fetchAllNews };

if (require.main === module) {
  (async () => {
    const items = await fetchAllNews();
    console.log(`\nFetched ${items.length} headlines (newest first):`);
    for (const it of items.slice(0, 5)) {
      console.log(`- [${it.source}] ${it.publishedAt.toISOString()} ${it.title}\n  ${it.url}`);
    }
    if (!items.length) process.exit(1);
  })().catch((e) => {
    console.error("INGEST FAILED:", e.message);
    process.exit(1);
  });
}
