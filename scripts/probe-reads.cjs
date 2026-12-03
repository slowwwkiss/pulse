// Read-only probe: verifies SDK + RPC + pm-AMM program respond on devnet.
// No transactions, no signing, no SOL needed. Run: node scripts/probe-reads.cjs
const fs = require("fs");
const { Connection, Keypair, PublicKey } = require("@solana/web3.js");
const { AnchorProvider, Wallet } = require("@anchor-lang/core");
const { PmAmmClient } = require("@pm-amm/sdk");
const { i80f48ToNumber, priceFromReserves } = require("@pm-amm/sdk/math");

const RPC = process.env.RPC_URL || "https://api.devnet.solana.com";
const PROGRAM_ID = new PublicKey("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y");
const USDC_MINT = new PublicKey("3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ");

async function main() {
  const conn = new Connection(RPC, "confirmed");
  const kp = Keypair.fromSecretKey(
    Uint8Array.from(JSON.parse(fs.readFileSync("keys/builder-devnet.json", "utf8"))),
  );
  console.log("wallet", kp.publicKey.toBase58());
  console.log("SOL", (await conn.getBalance(kp.publicKey)) / 1e9);

  const provider = new AnchorProvider(conn, new Wallet(kp), { commitment: "confirmed" });
  const client = PmAmmClient.fromProvider(provider, PROGRAM_ID, USDC_MINT);

  const rows = await client.fetchAllMarkets(443);
  console.log("markets total:", rows.length);
  const now = Math.floor(Date.now() / 1000);
  // fetchAllMarkets returns [{publicKey, account}] — fields live under .account
  const markets = rows.map((r) => r.account);
  const live = markets.filter((m) => !m.resolved && m.endTs.toNumber() > now);
  console.log("live markets:", live.length);
  for (const m of live.slice(0, 5)) {
    const endTs = m.endTs.toNumber();
    const lEff = i80f48ToNumber(m.lZero) * Math.sqrt(Math.max(endTs - now, 1));
    const price = priceFromReserves(
      i80f48ToNumber(m.reserveYes),
      i80f48ToNumber(m.reserveNo),
      lEff,
    );
    const name = Buffer.from(m.name).toString("utf8").replace(/\0/g, "");
    console.log(
      `- id=${m.marketId.toString()} name=${name} YES=${(price * 100).toFixed(1)}% endsIn=${Math.round((endTs - now) / 60)}m resolved=${m.resolved}`,
    );
  }
  console.log("PROBE OK — reads work, SDK + RPC + program live");
}

main().catch((e) => {
  console.error("PROBE FAILED:", e.message);
  process.exit(1);
});
