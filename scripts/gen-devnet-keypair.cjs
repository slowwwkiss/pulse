// Generates a fresh Solana devnet keypair using ONLY Node stdlib (no npm deps,
// no pm-AMM kit code). Writes the 64-byte secret to keys/builder-devnet.json
// (mode 600) and prints ONLY the public key. Devnet only — worthless test funds.
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
function base58Encode(buf) {
  let n = 0n;
  for (const b of buf) n = (n << 8n) | BigInt(b);
  let s = "";
  while (n > 0n) { s = B58[Number(n % 58n)] + s; n /= 58n; }
  for (const b of buf) { if (b === 0) s = "1" + s; else break; }
  return s || "1";
}

const outDir = path.join(__dirname, "..", "keys");
fs.mkdirSync(outDir, { recursive: true });
const outFile = path.join(outDir, "builder-devnet.json");

if (fs.existsSync(outFile)) {
  const secret = JSON.parse(fs.readFileSync(outFile, "utf8"));
  const pub = base58Encode(Buffer.from(secret.slice(32)));
  console.log("EXISTING pubkey=" + pub);
  process.exit(0);
}

const { privateKey, publicKey } = crypto.generateKeyPairSync("ed25519");
const privDer = privateKey.export({ type: "pkcs8", format: "der" });
const pubDer = publicKey.export({ type: "spki", format: "der" });
const seed = privDer.subarray(privDer.length - 32);
const pub = pubDer.subarray(pubDer.length - 32);
const secret = Buffer.concat([seed, pub]);
fs.writeFileSync(outFile, JSON.stringify(Array.from(secret)));
fs.chmodSync(outFile, 0o600);
console.log("NEW pubkey=" + base58Encode(pub));
console.log("wrote " + outFile + " (mode 600)");
