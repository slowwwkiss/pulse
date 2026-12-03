// Pulse agent — gemini.cjs
// Shared Gemini text generation for the agent (extract + resolver).
// Priority 1: GEMINI_API_KEY env (direct REST) — for deploys where a key exists.
// Priority 2: the registered custom.gemini connector helper, which holds the
//   key as a surrogate and swaps it in only for generativelanguage.googleapis.com.
//   The raw key is NEVER read, printed, logged, or placed in an env var here.
// Any failure throws so callers fall back to rule-based logic / needsReview.
// Model: gemini-3-flash-preview (verified working for this key 26 Nov 2026;
// gemini-2.5-flash 404s for this key, gemini-2.0-flash is the stale name the
// old code used — do not go back to it).
const { execFile } = require("child_process");
const path = require("path");
const os = require("os");

const MODEL = "gemini-3-flash-preview";
const HELPER = path.join(
  os.homedir(),
  "workspace/custom-connectors/custom.gemini/bin/gemini.py",
);

function generateViaHelper(prompt) {
  return new Promise((resolve, reject) => {
    execFile(
      "python3",
      [HELPER, "generate", "--model", MODEL, "--prompt", prompt],
      { timeout: 55000, maxBuffer: 1024 * 1024 },
      (err, stdout, stderr) => {
        if (err) {
          return reject(
            new Error(
              `gemini helper failed: ${String(err.message).slice(0, 200)}` +
                (stderr ? ` | ${String(stderr).slice(0, 300)}` : ""),
            ),
          );
        }
        const text = String(stdout || "").trim();
        if (!text) return reject(new Error("gemini helper returned empty output"));
        resolve(text);
      },
    );
  });
}

async function generateViaKey(prompt) {
  const key = process.env.GEMINI_API_KEY;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 30000);
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${encodeURIComponent(key)}`,
      {
        method: "POST",
        signal: ctrl.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
      },
    );
    if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
    const body = await res.json();
    const text = body?.candidates?.[0]?.content?.parts?.[0]?.text || "";
    if (!text) throw new Error("no text in Gemini reply");
    return text;
  } finally {
    clearTimeout(t);
  }
}

// One text answer from Gemini. Free-tier keys 429/503 intermittently under
// rapid calls, so retry once after a 20s backoff. Throws on any failure.
async function geminiGenerate(prompt, { retries = 1 } = {}) {
  const run = process.env.GEMINI_API_KEY ? generateViaKey : generateViaHelper;
  try {
    return await run(prompt);
  } catch (e) {
    if (retries > 0) {
      await new Promise((r) => setTimeout(r, 20000));
      return run(prompt);
    }
    throw e;
  }
}

module.exports = { geminiGenerate, MODEL, HELPER };
