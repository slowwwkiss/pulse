import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";
import { BurnerWalletProvider } from "@/lib/wallet";
import WalletBar from "@/components/WalletBar";

export const metadata: Metadata = {
  title: "Pulse — news-to-market agent on pm-AMM (devnet)",
  description:
    "Every headline becomes a tradable market. Pulse reads news, creates binary markets on pm-AMM, seeds them, trades, and resolves via Pyth + dispute window. Solana devnet only.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <BurnerWalletProvider>
          <header className="topbar">
            <Link href="/" className="logo">
              ⚡ Pulse
            </Link>
            <span className="tagline">
              news → market · pm-AMM · <b>DEVNET ONLY</b>
            </span>
            <nav>
              <Link href="/">Markets</Link>
              <Link href="/create">+ Create market</Link>
              <a
                href="https://pm-amm-devnet.vercel.app"
                target="_blank"
                rel="noreferrer"
              >
                ref app ↗
              </a>
            </nav>
            <WalletBar />
          </header>
          <main className="container">{children}</main>
          <footer className="footer">
            Pulse — Solana Perps &amp; Prediction Markets hackathon · devnet
            only, no real funds · program{" "}
            <code>GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y</code> · mUSDC{" "}
            <code>3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ</code>
          </footer>
        </BurnerWalletProvider>
      </body>
    </html>
  );
}
