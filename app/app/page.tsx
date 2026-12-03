// Pulse — market list: live devnet markets from pm-AMM.
// Reads via fetchAllMarkets(443), filters live by endTs/resolved, shows
// YES% + expiry countdown. Auto-refreshes every 30s.
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  countdown,
  fetchAllMarketViews,
  isLive,
  type MarketView,
} from "@/lib/solana";
import { useBurnerWallet } from "@/lib/wallet";

export default function Home() {
  const { address } = useBurnerWallet();
  const [markets, setMarkets] = useState<MarketView[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [showEnded, setShowEnded] = useState(false);
  const [fetchedAt, setFetchedAt] = useState<Date | null>(null);
  // 0 until mounted: Date.now() in a state initializer breaks prerender
  // under cacheComponents — set the clock in useEffect below.
  const [now, setNow] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const rows = await fetchAllMarketViews();
      setMarkets(rows);
      setFetchedAt(new Date());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setNow(Math.floor(Date.now() / 1000));
    load();
    const t = setInterval(load, 30_000);
    const clock = setInterval(
      () => setNow(Math.floor(Date.now() / 1000)),
      1000,
    );
    return () => {
      clearInterval(t);
      clearInterval(clock);
    };
  }, [load]);

  const { live, ended } = useMemo(() => {
    const all = markets ?? [];
    const q = query.trim().toLowerCase();
    const filtered = q
      ? all.filter((m) => m.name.toLowerCase().includes(q))
      : all;
    return {
      live: filtered
        .filter((m) => isLive(m, now))
        .sort((a, b) => a.endTs - b.endTs),
      ended: filtered
        .filter((m) => !isLive(m, now))
        .sort((a, b) => b.endTs - a.endTs)
        .slice(0, 30),
    };
  }, [markets, query, now]);

  return (
    <div>
      <h1>Prediction markets</h1>
      <p className="muted">
        Live binary markets on pm-AMM (Solana devnet). Every headline becomes
        a tradable market — Pulse&apos;s agent creates them from news, seeds
        liquidity, and resolves them via Pyth price + a 60-minute dispute
        window.
      </p>

      {!address && (
        <div className="notice">
          👆 <strong>No burner wallet yet.</strong> Click{" "}
          <strong>“Create burner wallet”</strong> in the header for 1-tap
          onboarding — no wallet install needed. Then claim 1,000 mUSDC from
          the faucet to trade. (Devnet SOL is still needed for fees — see the
          header warning.)
        </div>
      )}

      <div className="toolbar">
        <input
          placeholder="Search markets…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button className="btn" onClick={load} disabled={loading}>
          {loading ? "Loading…" : "↻ Refresh"}
        </button>
        <span className="muted">
          {markets === null
            ? ""
            : `${live.length} live · ${markets.length} total on-chain`}
          {fetchedAt ? ` · fetched ${fetchedAt.toLocaleTimeString()}` : ""}
        </span>
      </div>

      {error && (
        <div className="card">
          <span className="err">Failed to load markets: {error}</span>
          <p className="muted">
            The public devnet RPC can be slow or rate-limited — wait a few
            seconds and hit Refresh.
          </p>
        </div>
      )}

      {loading && markets === null && !error && (
        <div className="card">
          Loading {`2,000+`} markets from devnet… (first load can take
          10–30s on the public RPC)
        </div>
      )}

      {live.map((m) => (
        <div className="card" key={m.pda}>
          <div className="marketrow">
            <Link href={`/market/${m.pda}`} className="name">
              {m.name || "(unnamed market)"}
            </Link>
            <span className={`pct ${m.price >= 0.5 ? "yes" : "no"}`}>
              YES {(m.price * 100).toFixed(1)}%
            </span>
          </div>
          <div className="bar">
            <div style={{ width: `${(m.price * 100).toFixed(1)}%` }} />
          </div>
          <div className="marketrow">
            <span>
              <span className="pill live">● LIVE</span>{" "}
              <span className="muted">
                ends in {countdown(m.endTs, now)} · #{m.marketId} · seed{" "}
                {m.initialPriceBps
                  ? `${(m.initialPriceBps / 100).toFixed(0)}%`
                  : "50%"}
              </span>
            </span>
            <Link href={`/market/${m.pda}`} className="btn">
              Trade →
            </Link>
          </div>
        </div>
      ))}

      {!loading && markets !== null && live.length === 0 && !error && (
        <div className="card muted">
          No live markets right now — every market has expired or resolved.
          The Pulse agent creates new ones from fresh headlines; check back
          soon, or <Link href="/create">create one</Link>.
        </div>
      )}

      <p>
        <button className="btn" onClick={() => setShowEnded((v) => !v)}>
          {showEnded ? "▾ Hide" : "▸ Show"} ended / resolved markets (
          {ended.length} recent)
        </button>
      </p>
      {showEnded &&
        ended.map((m) => (
          <div className="card" key={m.pda}>
            <div className="marketrow">
              <Link href={`/market/${m.pda}`} className="name">
                {m.name || "(unnamed market)"}
              </Link>
              <span className={`pct ${m.price >= 0.5 ? "yes" : "no"}`}>
                YES {(m.price * 100).toFixed(1)}%
              </span>
            </div>
            <div className="marketrow">
              <span>
                {m.resolved ? (
                  <span className="pill resolved">
                    ✓ RESOLVED —{" "}
                    {m.winningSide === 0
                      ? "YES won"
                      : m.winningSide === 1
                        ? "NO won"
                        : "?"}
                  </span>
                ) : (
                  <span className="pill expired">EXPIRED — awaiting resolution</span>
                )}{" "}
                <span className="muted">
                  {countdown(m.endTs, now)} · #{m.marketId}
                </span>
              </span>
              <Link href={`/market/${m.pda}`} className="btn">
                Details →
              </Link>
            </div>
          </div>
        ))}
    </div>
  );
}
