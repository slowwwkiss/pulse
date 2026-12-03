// Pulse — header wallet bar: burner wallet create / balances / faucet.
"use client";

import { useState } from "react";
import { useBurnerWallet } from "@/lib/wallet";
import { shortAddr } from "@/lib/solana";
import { MIN_SOL_FOR_TX, SOL_FAUCET_URL } from "@/lib/config";

export default function WalletBar() {
  const w = useBurnerWallet();
  const [showImport, setShowImport] = useState(false);
  const [importText, setImportText] = useState("");
  const [importErr, setImportErr] = useState<string | null>(null);

  if (w.loading) return <div className="walletbar">Loading wallet…</div>;

  if (!w.keypair || !w.address) {
    return (
      <div className="walletbar">
        <span className="muted">No wallet connected</span>
        <button className="btn primary" onClick={w.createWallet}>
          ⚡ Create burner wallet
        </button>
        <button className="btn" onClick={() => setShowImport((v) => !v)}>
          Import
        </button>
        {showImport && (
          <span className="importbox">
            <input
              placeholder="Paste secret-key JSON array"
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              size={32}
            />
            <button
              className="btn"
              onClick={() => {
                const err = w.importWallet(importText);
                setImportErr(err);
                if (!err) setShowImport(false);
              }}
            >
              Load
            </button>
            {importErr && <span className="err">{importErr}</span>}
          </span>
        )}
      </div>
    );
  }

  const solLow = (w.sol ?? 0) < MIN_SOL_FOR_TX;
  return (
    <div className="walletbar">
      <span title={w.address} className="addr">
        🔑 {shortAddr(w.address, 4)}
      </span>
      <span className={solLow ? "bal warn" : "bal"}>
        {(w.sol ?? 0).toFixed(3)} SOL
      </span>
      <span className="bal">{(w.musdc ?? 0).toLocaleString()} mUSDC</span>
      <button
        className="btn"
        onClick={w.claimFaucet}
        disabled={w.faucetBusy}
        title="Claim 1,000 mUSDC from the pm-AMM faucet (1/wallet/hour)"
      >
        {w.faucetBusy ? "Claiming…" : "🚰 Faucet +1,000 mUSDC"}
      </button>
      <button className="btn" onClick={w.refreshBalances} title="Refresh balances">
        ↻
      </button>
      <button className="btn danger" onClick={w.clearWallet} title="Forget this burner wallet (devnet only)">
        Forget
      </button>
      {w.faucetMsg && <span className="faucetmsg">{w.faucetMsg}</span>}
      {solLow && (
        <span className="solwarn">
          ⚠️ SOL below {MIN_SOL_FOR_TX} — trading is blocked until you fund devnet
          SOL:{" "}
          <a href={SOL_FAUCET_URL} target="_blank" rel="noreferrer">
            faucet.solana.com
          </a>{" "}
          (paste the address above). The mUSDC faucet&apos;s SOL drip is dry.
        </span>
      )}
    </div>
  );
}
