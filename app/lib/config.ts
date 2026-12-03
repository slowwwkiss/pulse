// Pulse — shared constants. DEVNET ONLY. No mainnet, no real funds.
import { PublicKey } from "@solana/web3.js";

export const RPC_URL =
  process.env.NEXT_PUBLIC_RPC_URL || "https://api.devnet.solana.com";

export const PROGRAM_ID = new PublicKey(
  "GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y",
);

// devnet mock USDC (mUSDC), 6 decimals
export const USDC_MINT = new PublicKey(
  "3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ",
);

export const FAUCET_URL = "https://pm-amm-devnet.vercel.app/api/faucet";
export const REF_APP_URL = "https://pm-amm-devnet.vercel.app";
export const SOL_FAUCET_URL = "https://faucet.solana.com";

// Minimum devnet SOL a wallet needs before any on-chain tx is attempted.
// Market creation / swaps need ~0.01–0.05 SOL in practice; we block below 0.05.
export const MIN_SOL_FOR_TX = 0.05;

// Resolver dispute window (see ARCHITECTURE.md): 60 min after expiry.
export const DISPUTE_WINDOW_SECS = 3600;

// localStorage key for the browser burner wallet (devnet only).
export const BURNER_STORAGE_KEY = "pulse-burner-wallet-v1";
export const FLAG_STORAGE_KEY = "pulse-flagged-markets-v1";
