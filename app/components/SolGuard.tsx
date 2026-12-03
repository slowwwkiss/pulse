// Pulse — SOL guard: blocks any on-chain action when the wallet is below
// MIN_SOL_FOR_TX and explains exactly how to fix it. Never sends a tx
// that is guaranteed to fail for lack of fees.
"use client";

import { MIN_SOL_FOR_TX, SOL_FAUCET_URL } from "@/lib/config";

export default function SolGuard({
  sol,
  action,
}: {
  sol: number | null;
  action: string;
}) {
  const bal = sol ?? 0;
  if (bal >= MIN_SOL_FOR_TX) return null;
  return (
    <div className="solguard">
      <strong>⛽ Trading blocked — devnet SOL needed.</strong>
      <p>
        {action} is an on-chain transaction and this wallet holds{" "}
        <strong>{bal.toFixed(4)} SOL</strong> (minimum {MIN_SOL_FOR_TX} SOL).
        No transaction was sent.
      </p>
      <p>
        Get free devnet SOL at{" "}
        <a href={SOL_FAUCET_URL} target="_blank" rel="noreferrer">
          faucet.solana.com
        </a>{" "}
        (paste your burner address), then refresh balances. The pm-AMM mUSDC
        faucet&apos;s SOL drip is currently dry, so it cannot fund fees.
      </p>
    </div>
  );
}
