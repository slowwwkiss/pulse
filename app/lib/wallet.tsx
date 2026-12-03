// Pulse — burner wallet (browser keypair, devnet only).
// 1-tap onboarding for judges: generate in-browser, store in localStorage,
// fund via the pm-AMM faucet API (1,000 mUSDC). The keypair NEVER leaves
// the browser. Devnet only — never reuse on mainnet.
"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { Keypair, PublicKey } from "@solana/web3.js";
import {
  BURNER_STORAGE_KEY,
  FAUCET_URL,
  MIN_SOL_FOR_TX,
  USDC_MINT,
} from "./config";
import { getConnection, getSolBalance, getTokenBalance } from "./solana";

export interface BurnerWallet {
  keypair: Keypair | null;
  address: string | null;
  sol: number | null;
  musdc: number | null;
  loading: boolean;
  faucetBusy: boolean;
  faucetMsg: string | null;
  createWallet: () => void;
  importWallet: (secretJson: string) => string | null;
  clearWallet: () => void;
  refreshBalances: () => Promise<void>;
  claimFaucet: () => Promise<void>;
  /** True when this wallet can afford an on-chain tx. */
  get canTransact(): boolean;
}

const Ctx = createContext<BurnerWallet | null>(null);

function loadStored(): Keypair | null {
  try {
    const raw = localStorage.getItem(BURNER_STORAGE_KEY);
    if (!raw) return null;
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return null;
    return Keypair.fromSecretKey(Uint8Array.from(arr));
  } catch {
    return null;
  }
}

export function BurnerWalletProvider({ children }: { children: ReactNode }) {
  const [keypair, setKeypair] = useState<Keypair | null>(null);
  const [sol, setSol] = useState<number | null>(null);
  const [musdc, setMusdc] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [faucetBusy, setFaucetBusy] = useState(false);
  const [faucetMsg, setFaucetMsg] = useState<string | null>(null);

  useEffect(() => {
    setKeypair(loadStored());
    setLoading(false);
  }, []);

  const refreshBalances = useCallback(async () => {
    const kp = loadStored();
    if (!kp) {
      setSol(null);
      setMusdc(null);
      return;
    }
    const conn = getConnection();
    try {
      const [s, u] = await Promise.all([
        getSolBalance(conn, kp.publicKey),
        getTokenBalance(conn, USDC_MINT, kp.publicKey),
      ]);
      setSol(s);
      setMusdc(u);
    } catch {
      // RPC hiccup — keep stale values, surface via null on next try
    }
  }, []);

  useEffect(() => {
    if (keypair) refreshBalances();
  }, [keypair, refreshBalances]);

  const createWallet = useCallback(() => {
    const kp = Keypair.generate();
    localStorage.setItem(
      BURNER_STORAGE_KEY,
      JSON.stringify(Array.from(kp.secretKey)),
    );
    setKeypair(kp);
    setSol(0);
    setMusdc(0);
    setFaucetMsg(null);
  }, []);

  const importWallet = useCallback((secretJson: string): string | null => {
    try {
      const arr = JSON.parse(secretJson);
      const kp = Keypair.fromSecretKey(Uint8Array.from(arr));
      localStorage.setItem(
        BURNER_STORAGE_KEY,
        JSON.stringify(Array.from(kp.secretKey)),
      );
      setKeypair(kp);
      setFaucetMsg(null);
      return null;
    } catch {
      return "Invalid secret key JSON (expected a byte array, e.g. [12,34,…]).";
    }
  }, []);

  const clearWallet = useCallback(() => {
    localStorage.removeItem(BURNER_STORAGE_KEY);
    setKeypair(null);
    setSol(null);
    setMusdc(null);
    setFaucetMsg(null);
  }, []);

  const claimFaucet = useCallback(async () => {
    const kp = loadStored();
    if (!kp) return;
    setFaucetBusy(true);
    setFaucetMsg(null);
    try {
      const res = await fetch(FAUCET_URL, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ wallet: kp.publicKey.toBase58() }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFaucetMsg(
          `Faucet error (${res.status}): ${body.error ?? "unknown error"}. ` +
            `Limit is 1 claim/wallet/hour, 5/IP/day.`,
        );
      } else {
        setFaucetMsg(
          `Faucet sent 1,000 mUSDC` +
            (body.sol ? ` + ${body.sol} devnet SOL` : ` (SOL drip dry — see below)`) +
            `. Tx: ${body.signature ?? "?"}`,
        );
        await refreshBalances();
      }
    } catch (e) {
      setFaucetMsg(`Faucet request failed: ${(e as Error).message}`);
    } finally {
      setFaucetBusy(false);
    }
  }, [refreshBalances]);

  const value = useMemo<BurnerWallet>(
    () => ({
      keypair,
      address: keypair ? keypair.publicKey.toBase58() : null,
      sol,
      musdc,
      loading,
      faucetBusy,
      faucetMsg,
      createWallet,
      importWallet,
      clearWallet,
      refreshBalances,
      claimFaucet,
      get canTransact() {
        return (sol ?? 0) >= MIN_SOL_FOR_TX;
      },
    }),
    [
      keypair,
      sol,
      musdc,
      loading,
      faucetBusy,
      faucetMsg,
      createWallet,
      importWallet,
      clearWallet,
      refreshBalances,
      claimFaucet,
    ],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useBurnerWallet(): BurnerWallet {
  const ctx = useContext(Ctx);
  if (!ctx)
    throw new Error("useBurnerWallet must be used inside BurnerWalletProvider");
  return ctx;
}

export function publicKeyOf(address: string | null): PublicKey | null {
  if (!address) return null;
  try {
    return new PublicKey(address);
  } catch {
    return null;
  }
}
