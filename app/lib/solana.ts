// Pulse — Solana / pm-AMM helpers (read + write paths).
// Read path mirrors scripts/probe-reads.cjs (verified working 1 Des).
import {
  Connection,
  Keypair,
  PublicKey,
  LAMPORTS_PER_SOL,
} from "@solana/web3.js";
import { AnchorProvider, Wallet } from "@anchor-lang/core";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import {
  PmAmmClient,
  decodeName,
  type MarketAccount,
} from "@pm-amm/sdk";
import {
  i80f48ToNumber,
  priceFromReserves,
  estimateSwapOutput,
} from "@pm-amm/sdk/math";
import { PROGRAM_ID, RPC_URL, USDC_MINT } from "./config";

export function getConnection(): Connection {
  return new Connection(RPC_URL, "confirmed");
}

/** Read-only client (no signing, no SOL needed). */
export function getReadOnlyClient(conn?: Connection): PmAmmClient {
  return PmAmmClient.readOnly(conn ?? getConnection(), PROGRAM_ID, USDC_MINT);
}

/** Signing client bound to a burner keypair (browser). */
export function getSigningClient(kp: Keypair, conn?: Connection): PmAmmClient {
  const connection = conn ?? getConnection();
  const provider = new AnchorProvider(connection, new Wallet(kp), {
    commitment: "confirmed",
  });
  return PmAmmClient.fromProvider(provider, PROGRAM_ID, USDC_MINT);
}

export interface MarketView {
  pda: string;
  marketId: string; // u64 as string: 118/2054 devnet markets have IDs > 2^53
  name: string;
  price: number; // YES probability 0..1
  endTs: number; // unix seconds
  startTs: number;
  resolved: boolean;
  winningSide: number; // 0 = yes, 1 = no, 255 = unresolved
  authority: string;
  reserveYes: number;
  reserveNo: number;
  lEff: number;
  totalLpShares: number;
  initialPriceBps: number;
  yesMint: string;
  noMint: string;
}

export function marketPrice(m: MarketAccount, nowSec?: number): number {
  const now = nowSec ?? Math.floor(Date.now() / 1000);
  const endTs = m.endTs.toNumber();
  const lEff =
    i80f48ToNumber(m.lZero) * Math.sqrt(Math.max(endTs - now, 1));
  return priceFromReserves(
    i80f48ToNumber(m.reserveYes),
    i80f48ToNumber(m.reserveNo),
    lEff,
  );
}

export function toMarketView(pda: PublicKey, m: MarketAccount): MarketView {
  const now = Math.floor(Date.now() / 1000);
  const endTs = m.endTs.toNumber();
  const lEff =
    i80f48ToNumber(m.lZero) * Math.sqrt(Math.max(endTs - now, 1));
  return {
    pda: pda.toBase58(),
    marketId: m.marketId.toString(), // never toNumber(): u64 IDs can exceed 2^53
    name: decodeName(m.name),
    price: priceFromReserves(
      i80f48ToNumber(m.reserveYes),
      i80f48ToNumber(m.reserveNo),
      lEff,
    ),
    endTs,
    startTs: m.startTs.toNumber(),
    resolved: m.resolved,
    winningSide: m.winningSide,
    authority: m.authority.toBase58(),
    reserveYes: i80f48ToNumber(m.reserveYes),
    reserveNo: i80f48ToNumber(m.reserveNo),
    lEff,
    totalLpShares: i80f48ToNumber(m.totalLpShares),
    initialPriceBps: m.initialPriceBps,
    yesMint: m.yesMint.toBase58(),
    noMint: m.noMint.toBase58(),
  };
}

export async function fetchAllMarketViews(
  client?: PmAmmClient,
): Promise<MarketView[]> {
  const c = client ?? getReadOnlyClient();
  const rows = await c.fetchAllMarkets(443);
  // One corrupt/unparseable market must never blank the whole list.
  const views: MarketView[] = [];
  for (const r of rows) {
    try {
      views.push(toMarketView(r.publicKey, r.account));
    } catch (e) {
      console.warn("skipping unparseable market", r.publicKey.toBase58(), e);
    }
  }
  return views;
}

export async function fetchMarketView(
  pda: PublicKey,
  client?: PmAmmClient,
): Promise<MarketView | null> {
  const c = client ?? getReadOnlyClient();
  const m = await c.fetchMarket(pda);
  return m ? toMarketView(pda, m) : null;
}

export function isLive(m: MarketView, nowSec?: number): boolean {
  const now = nowSec ?? Math.floor(Date.now() / 1000);
  return !m.resolved && m.endTs > now;
}

/** Human countdown, e.g. "2h 14m" / "45s" / "ended 3h ago". */
export function countdown(endTs: number, nowSec?: number): string {
  const now = nowSec ?? Math.floor(Date.now() / 1000);
  const diff = endTs - now;
  const abs = Math.abs(diff);
  const d = Math.floor(abs / 86400);
  const h = Math.floor((abs % 86400) / 3600);
  const min = Math.floor((abs % 3600) / 60);
  const s = abs % 60;
  const str =
    d > 0 ? `${d}d ${h}h` : h > 0 ? `${h}h ${min}m` : min > 0 ? `${min}m ${s}s` : `${s}s`;
  return diff >= 0 ? str : `ended ${str} ago`;
}

export function shortAddr(addr: string, n = 4): string {
  return addr.length > 2 * n + 3
    ? `${addr.slice(0, n)}…${addr.slice(-n)}`
    : addr;
}

/** SPL token balance (human units) for an owner; 0 if no ATA yet. */
export async function getTokenBalance(
  conn: Connection,
  mint: PublicKey,
  owner: PublicKey,
): Promise<number> {
  const ata = getAssociatedTokenAddressSync(mint, owner);
  try {
    const bal = await conn.getTokenAccountBalance(ata);
    return bal.value.uiAmount ?? 0;
  } catch {
    return 0;
  }
}

export async function getSolBalance(
  conn: Connection,
  owner: PublicKey,
): Promise<number> {
  return (await conn.getBalance(owner)) / LAMPORTS_PER_SOL;
}

/**
 * Sell quote: how much USDC you get for selling `amountYes` YES tokens
 * (or NO, symmetric). estimateSwapOutput only models USDC -> YES/NO buys,
 * so invert it by bisection: find the USDC input whose buy output equals
 * the amount being sold. Fee-unaware (2% fee applies on the USDC leg),
 * so callers should quote on 0.98x and add slippage on top.
 */
export function estimateSellOutput(
  reserveYes: number,
  reserveNo: number,
  lEff: number,
  amountTokens: number,
  side: "yes" | "no",
): { output: number; priceAfter: number } {
  if (lEff <= 0 || amountTokens <= 0) return { output: 0, priceAfter: 0.5 };
  let lo = 0;
  let hi = Math.max(amountTokens * 2, 1);
  // expand hi until buy-output(hi) >= amountTokens
  for (let i = 0; i < 40; i++) {
    const out = estimateSwapOutput(reserveYes, reserveNo, lEff, hi, side).output;
    if (out >= amountTokens) break;
    hi *= 2;
  }
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    const out = estimateSwapOutput(reserveYes, reserveNo, lEff, mid, side).output;
    if (out < amountTokens) lo = mid;
    else hi = mid;
  }
  const usdcIn = (lo + hi) / 2;
  const { priceAfter } = estimateSwapOutput(reserveYes, reserveNo, lEff, usdcIn, side);
  return { output: usdcIn, priceAfter };
}

export function solscanTxUrl(sig: string): string {
  return `https://solscan.io/tx/${sig}?cluster=devnet`;
}

export function solscanAccountUrl(addr: string): string {
  return `https://solscan.io/account/${addr}?cluster=devnet`;
}
