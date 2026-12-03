// Pulse — market detail: live price, trade box, LP, claim, evidence log.
// Route: /market/[pda] (PDA, not numeric id — fetchMarket works on the PDA).
"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { PublicKey } from "@solana/web3.js";
import { estimateSwapOutput, i80f48ToNumber, poolValue } from "@pm-amm/sdk/math";
import { REF_APP_URL } from "@/lib/config";
import {
  countdown,
  estimateSellOutput,
  fetchMarketView,
  getConnection,
  getSigningClient,
  getTokenBalance,
  isLive,
  shortAddr,
  solscanAccountUrl,
  solscanTxUrl,
  type MarketView,
} from "@/lib/solana";
import { DISPUTE_WINDOW_SECS } from "@/lib/config";
import { useBurnerWallet } from "@/lib/wallet";
import SolGuard from "@/components/SolGuard";
import { FLAG_STORAGE_KEY } from "@/lib/config";

interface EvidenceEntry {
  marketId?: string; // agent writes string IDs (see agent/markets.cjs)
  marketPda?: string;
  outcome?: string;
  source?: string;
  price?: number;
  feed?: string;
  timestamp?: number;
  tx?: string;
  note?: string;
}

function loadFlags(): string[] {
  try {
    return JSON.parse(localStorage.getItem(FLAG_STORAGE_KEY) ?? "[]");
  } catch {
    return [];
  }
}

function MarketDetailInner() {
  const params = useParams<{ pda: string }>();
  const pdaStr = params.pda;
  const w = useBurnerWallet();

  const [market, setMarket] = useState<MarketView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState(0); // set on mount (see page.tsx note)

  // wallet positions on this market
  const [yesBal, setYesBal] = useState(0);
  const [noBal, setNoBal] = useState(0);
  // LP shares are I80F48 (u128, 2^48 scale) — same as reserves. Keep the raw
  // BN for withdraw (sharesToBurn is raw u128) and display via i80f48.
  const [lpSharesRaw, setLpSharesRaw] = useState<string>("0");
  const lpShares = i80f48ToNumber({ toString: () => lpSharesRaw });

  // trade box
  const [amount, setAmount] = useState("10");
  const [txBusy, setTxBusy] = useState<string | null>(null);
  const [txMsg, setTxMsg] = useState<string | null>(null);
  const [txErr, setTxErr] = useState<string | null>(null);

  // evidence + dispute
  const [evidence, setEvidence] = useState<EvidenceEntry[]>([]);
  const [flagged, setFlagged] = useState(false);

  const load = useCallback(async () => {
    if (!pdaStr) return;
    setLoading(true);
    setError(null);
    try {
      const pda = new PublicKey(pdaStr);
      const m = await fetchMarketView(pda);
      if (!m) setError("Market not found on devnet.");
      setMarket(m);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [pdaStr]);

  const loadPositions = useCallback(async () => {
    if (!w.keypair || !market) return;
    const conn = getConnection();
    try {
      const [y, n] = await Promise.all([
        getTokenBalance(conn, new PublicKey(market.yesMint), w.keypair.publicKey),
        getTokenBalance(conn, new PublicKey(market.noMint), w.keypair.publicKey),
      ]);
      setYesBal(y);
      setNoBal(n);
      const client = getSigningClient(w.keypair, conn);
      const lp = await client.fetchLpPosition(
        new PublicKey(market.pda),
        w.keypair.publicKey,
      );
      setLpSharesRaw(lp ? lp.shares.toString() : "0");
    } catch {
      // balances are best-effort; trade box still works
    }
  }, [w.keypair, market]);

  useEffect(() => {
    setNow(Math.floor(Date.now() / 1000));
    load();
    const t = setInterval(load, 15_000);
    const clock = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000);
    return () => {
      clearInterval(t);
      clearInterval(clock);
    };
  }, [load]);

  useEffect(() => {
    loadPositions();
  }, [loadPositions]);

  useEffect(() => {
    setFlagged(loadFlags().includes(pdaStr));
    fetch("/evidence.json")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        const list: EvidenceEntry[] = Array.isArray(j) ? j : (j?.entries ?? []);
        setEvidence(list);
      })
      .catch(() => setEvidence([]));
  }, [pdaStr]);

  const marketEvidence = useMemo(
    () =>
      evidence.filter(
        (e) =>
          e.marketPda === pdaStr ||
          (market && e.marketId === market.marketId),
      ),
    [evidence, pdaStr, market],
  );

  const amt = parseFloat(amount) || 0;
  const quote = useMemo(() => {
    if (!market || amt <= 0) return null;
    // Fee 2% on the USDC leg: quote on 0.98x input, accept 1% slippage.
    const effIn = amt * 0.98;
    const buyYes = estimateSwapOutput(market.reserveYes, market.reserveNo, market.lEff, effIn, "yes");
    const buyNo = estimateSwapOutput(market.reserveYes, market.reserveNo, market.lEff, effIn, "no");
    const sellYes = estimateSellOutput(market.reserveYes, market.reserveNo, market.lEff, amt, "yes");
    const sellNo = estimateSellOutput(market.reserveYes, market.reserveNo, market.lEff, amt, "no");
    return { buyYes, buyNo, sellYes, sellNo };
  }, [market, amt]);

  async function runTx(label: string, fn: (client: ReturnType<typeof getSigningClient>) => Promise<string>) {
    if (!w.keypair || !market) return;
    setTxBusy(label);
    setTxMsg(null);
    setTxErr(null);
    try {
      const client = getSigningClient(w.keypair);
      const sig = await fn(client);
      setTxMsg(`${label} confirmed — ${sig}`);
      await load();
      await loadPositions();
      await w.refreshBalances();
    } catch (e) {
      setTxErr(`${label} failed: ${(e as Error).message}`);
    } finally {
      setTxBusy(null);
    }
  }

  const pda = useMemo(() => {
    try {
      return new PublicKey(pdaStr);
    } catch {
      return null;
    }
  }, [pdaStr]);

  const disputeEnds = market ? market.endTs + DISPUTE_WINDOW_SECS : 0;
  const inDispute = market ? !market.resolved && now > market.endTs && now < disputeEnds : false;
  const canResolve = market
    ? !market.resolved && now >= disputeEnds && w.address === market.authority && !flagged
    : false;
  const isAuthority = market && w.address === market.authority;

  function flagMarket() {
    const flags = loadFlags();
    if (!flags.includes(pdaStr)) {
      flags.push(pdaStr);
      localStorage.setItem(FLAG_STORAGE_KEY, JSON.stringify(flags));
    }
    setFlagged(true);
  }

  if (loading && !market) return <div className="card">Loading market…</div>;
  if (error || !market || !pda)
    return (
      <div className="card">
        <span className="err">{error ?? "Market not found."}</span>
        <p>
          <a href="/">← Back to markets</a>
        </p>
      </div>
    );

  const live = isLive(market, now);
  const poolVal = poolValue(market.price, market.lEff);
  const yesPct = (market.price * 100).toFixed(1);
  const noPct = (100 - market.price * 100).toFixed(1);

  return (
    <div>
      <p>
        <a href="/">← All markets</a> ·{" "}
        <a href={`${REF_APP_URL}/market/${market.marketId}`} target="_blank" rel="noreferrer">
          open in ref app ↗
        </a>{" "}
        ·{" "}
        <a href={solscanAccountUrl(market.pda)} target="_blank" rel="noreferrer">
          Solscan ↗
        </a>
      </p>
      <h1>{market.name || "(unnamed market)"}</h1>
      <p className="muted">
        #{market.marketId} · authority {shortAddr(market.authority, 6)} ·{" "}
        {live ? (
          <span className="pill live">● LIVE</span>
        ) : market.resolved ? (
          <span className="pill resolved">
            ✓ RESOLVED — {market.winningSide === 0 ? "YES won" : market.winningSide === 1 ? "NO won" : "?"}
          </span>
        ) : (
          <span className="pill expired">EXPIRED — awaiting resolution</span>
        )}{" "}
        · ends in {countdown(market.endTs, now)}
      </p>

      <div className="card">
        <div className="marketrow">
          <span className="pct yes">YES {yesPct}%</span>
          <span className="pct no">NO {noPct}%</span>
        </div>
        <div className="bar">
          <div style={{ width: `${yesPct}%` }} />
        </div>
        <div className="kv"><span>Pool value (est.)</span><span>{poolVal.toFixed(2)} mUSDC</span></div>
        <div className="kv"><span>Reserve YES / NO</span><span>{market.reserveYes.toFixed(2)} / {market.reserveNo.toFixed(2)}</span></div>
        <div className="kv"><span>Total LP shares</span><span>{market.totalLpShares.toLocaleString()}</span></div>
        <div className="kv"><span>Seed price</span><span>{market.initialPriceBps ? `${(market.initialPriceBps / 100).toFixed(0)}%` : "50%"}</span></div>
        <div className="kv"><span>Expiry</span><span>{new Date(market.endTs * 1000).toLocaleString()}</span></div>
        <div className="kv"><span>Your position</span><span>{yesBal.toFixed(2)} YES · {noBal.toFixed(2)} NO · {lpShares.toFixed(2)} LP shares</span></div>
      </div>

      <div className="grid2">
        {/* TRADE */}
        <div className="card">
          <h3>Trade</h3>
          {!w.keypair && (
            <p className="muted">Create a burner wallet from the header to trade.</p>
          )}
          <SolGuard sol={w.sol} action="Trading" />
          <label>
            Amount (mUSDC for buys / tokens for sells)
            <input
              type="number"
              min="0"
              step="1"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </label>
          {quote && amt > 0 && (
            <div className="muted" style={{ fontSize: 13 }}>
              ≈ {quote.buyYes.output.toFixed(2)} YES for {amt} mUSDC · ≈{" "}
              {quote.buyNo.output.toFixed(2)} NO · sell {amt} YES ≈{" "}
              {(quote.sellYes.output * 0.98).toFixed(2)} mUSDC · sell {amt} NO ≈{" "}
              {(quote.sellNo.output * 0.98).toFixed(2)} mUSDC
              <br />
              (quotes fee-unaware; 2% fee on the USDC leg, 1% slippage bound)
            </div>
          )}
          <div className="toolbar">
            <button
              className="btn yes"
              disabled={!w.keypair || !w.canTransact || !live || amt <= 0 || !!txBusy}
              onClick={() =>
                runTx("Buy YES", (c) => {
                  const effIn = Math.floor(amt * 1e6);
                  const minOut = Math.floor((quote?.buyYes.output ?? 0) * 0.99 * 1e6);
                  return c.send.swap(pda, "usdcToYes", effIn, minOut);
                })
              }
            >
              Buy YES
            </button>
            <button
              className="btn no"
              disabled={!w.keypair || !w.canTransact || !live || amt <= 0 || !!txBusy}
              onClick={() =>
                runTx("Buy NO", (c) => {
                  const effIn = Math.floor(amt * 1e6);
                  const minOut = Math.floor((quote?.buyNo.output ?? 0) * 0.99 * 1e6);
                  return c.send.swap(pda, "usdcToNo", effIn, minOut);
                })
              }
            >
              Buy NO
            </button>
          </div>
          <div className="toolbar">
            <button
              className="btn"
              disabled={!w.keypair || !w.canTransact || !live || amt <= 0 || amt > yesBal || !!txBusy}
              onClick={() =>
                runTx("Sell YES", (c) => {
                  const raw = Math.floor(amt * 1e6);
                  const minOut = Math.floor((quote?.sellYes.output ?? 0) * 0.98 * 0.99 * 1e6);
                  return c.send.swap(pda, "yesToUsdc", raw, minOut);
                })
              }
            >
              Sell YES ({yesBal.toFixed(1)})
            </button>
            <button
              className="btn"
              disabled={!w.keypair || !w.canTransact || !live || amt <= 0 || amt > noBal || !!txBusy}
              onClick={() =>
                runTx("Sell NO", (c) => {
                  const raw = Math.floor(amt * 1e6);
                  const minOut = Math.floor((quote?.sellNo.output ?? 0) * 0.98 * 0.99 * 1e6);
                  return c.send.swap(pda, "noToUsdc", raw, minOut);
                })
              }
            >
              Sell NO ({noBal.toFixed(1)})
            </button>
          </div>
          {txBusy && <p className="muted">Sending {txBusy}… confirm in your wallet (burner signs automatically).</p>}
          {txMsg && (
            <p className="ok txlog">
              ✓ {txMsg.split(" — ")[0]} —{" "}
              <a href={solscanTxUrl(txMsg.split(" — ")[1])} target="_blank" rel="noreferrer">
                {shortAddr(txMsg.split(" — ")[1], 8)} ↗
              </a>
            </p>
          )}
          {txErr && <p className="err">{txErr}</p>}
        </div>

        {/* LP + CLAIM */}
        <div className="card">
          <h3>Liquidity &amp; winnings</h3>
          {!w.keypair && <p className="muted">Create a burner wallet from the header first.</p>}
          <SolGuard sol={w.sol} action="LP / claim actions" />
          <label>
            Deposit liquidity (mUSDC)
            <input
              type="number"
              min="0"
              step="1"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </label>
          <div className="toolbar">
            <button
              className="btn"
              disabled={!w.keypair || !w.canTransact || !live || amt <= 0 || !!txBusy}
              onClick={() => runTx("Deposit LP", (c) => c.send.depositLiquidity(pda, amt))}
            >
              Deposit LP
            </button>
            <button
              className="btn"
              disabled={!w.keypair || !w.canTransact || lpShares <= 0 || !!txBusy}
              onClick={() =>
                runTx("Withdraw LP", (c) =>
                  // sharesToBurn is raw u128 (I80F48 bits) — pass as bigint.
                  c.send.withdrawLiquidity(pda, BigInt(lpSharesRaw)),
                )
              }
            >
              Withdraw all LP ({lpShares.toFixed(1)} shares)
            </button>
          </div>
          <div className="toolbar">
            <button
              className="btn"
              disabled={!w.keypair || !w.canTransact || !!txBusy}
              onClick={() => runTx("Claim LP residuals", (c) => c.send.claimLpResiduals(pda))}
            >
              Claim LP residuals
            </button>
            <button
              className="btn primary"
              disabled={
                !w.keypair ||
                !w.canTransact ||
                !market.resolved ||
                (market.winningSide === 0 ? yesBal <= 0 : market.winningSide === 1 ? noBal <= 0 : true) ||
                !!txBusy
              }
              onClick={() => runTx("Claim winnings", (c) => c.send.claimWinnings(pda))}
            >
              Claim winnings (1 mUSDC / winning token)
            </button>
          </div>
          <p className="muted" style={{ fontSize: 13 }}>
            Claim is only enabled after resolution and only if you hold the
            winning side.
          </p>
        </div>
      </div>

      {/* RESOLUTION / EVIDENCE */}
      <div className="card">
        <h3>Resolution &amp; evidence</h3>
        {market.resolved ? (
          <p>
            Resolved:{" "}
            <strong>{market.winningSide === 0 ? "YES" : "NO"}</strong> won.
            Winners can claim 1 mUSDC per winning token above.
          </p>
        ) : live ? (
          <p className="muted">
            Market is live. After expiry the Pulse resolver publishes its
            evidence here (Pyth price + source + timestamp), then a 60-minute
            dispute window runs before the market is resolved on-chain.
          </p>
        ) : inDispute ? (
          <p>
            <span className="warn">⏳ Dispute window open</span> — ends in{" "}
            {countdown(disputeEnds, now)}. If the evidence below is wrong, flag
            it now; a flagged market is held for manual review and is NOT
            auto-resolved.
          </p>
        ) : (
          <p className="muted">
            Dispute window has closed.{" "}
            {isAuthority
              ? "You are the market authority — you can resolve it below."
              : "The market authority can now resolve it."}
          </p>
        )}

        {marketEvidence.length === 0 ? (
          <p className="muted">Belum ada evidence — no resolver evidence published for this market yet.</p>
        ) : (
          marketEvidence.map((e, i) => (
            <div key={i} className="kv">
              <span>
                {e.source ?? "resolver"} ·{" "}
                {e.timestamp ? new Date(e.timestamp * 1000).toLocaleString() : ""}
              </span>
              <span>
                {e.outcome ?? ""} {e.feed ? `· ${e.feed} ${e.price ?? ""}` : ""}{" "}
                {e.tx ? (
                  <a href={solscanTxUrl(e.tx)} target="_blank" rel="noreferrer">
                    tx ↗
                  </a>
                ) : (
                  ""
                )}
                {e.note ? ` · ${e.note}` : ""}
              </span>
            </div>
          ))
        )}

        <div className="toolbar">
          {!market.resolved && !live && (
            <button
              className="btn"
              disabled={flagged}
              onClick={flagMarket}
            >
              {flagged ? "⚑ Flagged — held for manual review" : "⚑ Flag this resolution as wrong"}
            </button>
          )}
          {canResolve && (
            <>
              <button
                className="btn primary"
                disabled={!!txBusy}
                onClick={() =>
                  runTx("Resolve YES", (c) => c.send.resolveMarket(pda, "yes"))
                }
              >
                Resolve YES
              </button>
              <button
                className="btn primary"
                disabled={!!txBusy}
                onClick={() =>
                  runTx("Resolve NO", (c) => c.send.resolveMarket(pda, "no"))
                }
              >
                Resolve NO
              </button>
            </>
          )}
          {!market.resolved && !live && !canResolve && !isAuthority && (
            <span className="muted" style={{ fontSize: 13 }}>
              Only the market authority ({shortAddr(market.authority, 6)}) can
              resolve on-chain.
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

// useParams() is a runtime-only client hook — Next 16 requires it behind
// <Suspense> so the route can prerender.
export default function MarketDetail() {
  return (
    <Suspense fallback={<div className="card">Loading market…</div>}>
      <MarketDetailInner />
    </Suspense>
  );
}
