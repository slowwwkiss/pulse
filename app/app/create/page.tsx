// Pulse — create market: name, duration, seed price, seed liquidity.
// Wired to client.send.createMarket. SOL-guarded: below MIN_SOL_FOR_TX the
// form is blocked and no tx is ever attempted.
"use client";

import { useMemo, useState } from "react";
import { useBurnerWallet } from "@/lib/wallet";
import { getSigningClient, solscanTxUrl, shortAddr } from "@/lib/solana";
import { MIN_SOL_FOR_TX } from "@/lib/config";
import SolGuard from "@/components/SolGuard";

const DURATIONS = [
  { label: "1 hour", secs: 3600 },
  { label: "6 hours", secs: 6 * 3600 },
  { label: "24 hours", secs: 24 * 3600 },
  { label: "3 days", secs: 3 * 24 * 3600 },
  { label: "7 days", secs: 7 * 24 * 3600 },
];

export default function CreateMarket() {
  const w = useBurnerWallet();
  const [name, setName] = useState("");
  const [durationSecs, setDurationSecs] = useState(24 * 3600);
  const [pricePct, setPricePct] = useState(50);
  const [deposit, setDeposit] = useState(50);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ marketId: number; marketPda: string; signature: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const nameBytes = useMemo(() => new TextEncoder().encode(name).length, [name]);
  const nameOk = nameBytes >= 1 && nameBytes <= 64;
  const priceOk = pricePct >= 1 && pricePct <= 99;
  const depositOk = deposit >= 1;
  const durationOk = durationSecs >= 300;
  const formOk = nameOk && priceOk && depositOk && durationOk;

  async function submit() {
    if (!w.keypair || !w.canTransact || !formOk) return;
    setBusy(true);
    setErr(null);
    setResult(null);
    try {
      const client = getSigningClient(w.keypair);
      const res = await client.send.createMarket({
        name: name.trim(),
        durationSecs,
        initialPriceBps: Math.round(pricePct * 100),
        depositUsdc: deposit,
      });
      setResult(res);
      await w.refreshBalances();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <h1>Create a market</h1>
      <p className="muted">
        Binary market on pm-AMM (devnet). You become the market authority —
        after expiry you resolve it (the Pulse agent does this automatically
        for its own markets after the 60-minute dispute window).
      </p>

      {!w.keypair && (
        <div className="notice">
          Create a burner wallet from the header first — it signs the
          transaction in-browser.
        </div>
      )}
      <SolGuard sol={w.sol} action="Market creation" />

      <div className="card" style={{ maxWidth: 640 }}>
        <label>
          Question / market name{" "}
          <span className="hint">({nameBytes}/64 bytes, 1–64 required)</span>
          <input
            placeholder="Will SOL close above $200 on Dec 5?"
            value={name}
            maxLength={64}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        {!nameOk && name.length > 0 && (
          <p className="err">Name must be 1–64 bytes UTF-8.</p>
        )}

        <label>
          Duration <span className="hint">(minimum 300s, enforced on-chain)</span>
          <select
            value={durationSecs}
            onChange={(e) => setDurationSecs(Number(e.target.value))}
          >
            {DURATIONS.map((d) => (
              <option key={d.secs} value={d.secs}>
                {d.label}
              </option>
            ))}
          </select>
        </label>

        <label>
          Seed YES price (%){" "}
          <span className="hint">(1–99; 50 = even odds)</span>
          <input
            type="number"
            min={1}
            max={99}
            step={1}
            value={pricePct}
            onChange={(e) => setPricePct(Number(e.target.value))}
          />
        </label>
        {!priceOk && <p className="err">Seed price must be 1–99%.</p>}

        <label>
          Seed liquidity (mUSDC){" "}
          <span className="hint">
            — your balance: {(w.musdc ?? 0).toLocaleString()} mUSDC
          </span>
          <input
            type="number"
            min={1}
            step={1}
            value={deposit}
            onChange={(e) => setDeposit(Number(e.target.value))}
          />
        </label>
        {!depositOk && <p className="err">Seed liquidity must be ≥ 1 mUSDC.</p>}
        {deposit > (w.musdc ?? 0) && (
          <p className="warn">
            Deposit exceeds your mUSDC balance — claim the faucet first (header
            button).
          </p>
        )}

        <div className="toolbar">
          <button
            className="btn primary big"
            disabled={
              !w.keypair || !w.canTransact || !formOk || busy || deposit > (w.musdc ?? 0)
            }
            onClick={submit}
          >
            {busy ? "Creating…" : "Create market"}
          </button>
          {!w.canTransact && w.keypair && (
            <span className="warn">
              Blocked: wallet holds {(w.sol ?? 0).toFixed(4)} SOL, need{" "}
              {MIN_SOL_FOR_TX} SOL.
            </span>
          )}
        </div>

        {err && <p className="err">Create failed: {err}</p>}
        {result && (
          <div className="notice">
            <p className="ok">✓ Market created!</p>
            <div className="kv"><span>Market ID</span><span>#{result.marketId}</span></div>
            <div className="kv"><span>Market PDA</span><span>{shortAddr(result.marketPda, 8)}</span></div>
            <div className="kv">
              <span>Tx</span>
              <span className="txlog">
                <a href={solscanTxUrl(result.signature)} target="_blank" rel="noreferrer">
                  {shortAddr(result.signature, 8)} ↗
                </a>
              </span>
            </div>
            <p>
              <a href={`/market/${result.marketPda}`}>Open the market →</a>
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
