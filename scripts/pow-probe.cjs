// Probe the Ellipsis Labs PoW faucet on devnet WITHOUT the CLI:
// 1. list live faucet specs (difficulty, reward, source balance)
// 2. grind a test keypair meeting min difficulty
// 3. simulate the exact Airdrop claim tx with the EMPTY builder wallet as
//    fee payer, to answer: can a 0-balance fee payer claim (fee + receipt
//    rent funded by the reward inside the same tx)?
const { Connection, PublicKey, Keypair, Transaction, TransactionInstruction, SystemProgram } = require('@solana/web3.js');
const crypto = require('crypto');
const bs58 = require('bs58');

const POW_PROGRAM = new PublicKey('PoWSNH2hEZogtCg1Zgm51FnkmJperzYDgPK4fvs8taL');
const BUILDER = new PublicKey('8wGc1q3oemp5ZfKHcBhxgHB78RSGQGQEuqkShs6TfBy2');
const RPC = 'https://api.devnet.solana.com';

function anchorDisc(name) {
  return crypto.createHash('sha256').update('global:' + name).digest().subarray(0, 8);
}

(async () => {
  const c = new Connection(RPC, 'confirmed');
  // Spec accounts: 8 disc + 1 difficulty + 8 amount = 17 bytes
  const accts = await c.getProgramAccounts(POW_PROGRAM, { filters: [{ dataSize: 17 }] });
  console.log('spec accounts found:', accts.length);
  const faucets = [];
  for (const a of accts) {
    const data = a.account.data;
    const difficulty = data[8];
    const amount = Number(data.readBigUInt64LE(9));
    const [spec] = PublicKey.findProgramAddressSync(
      [Buffer.from('spec'), Buffer.from([difficulty]), Buffer.from(new BigUint64Array([BigInt(amount)]).buffer)],
      POW_PROGRAM);
    // spec PDA should equal the account's pubkey
    const [source] = PublicKey.findProgramAddressSync([Buffer.from('source'), spec.toBuffer()], POW_PROGRAM);
    const bal = await c.getBalance(source);
    faucets.push({ spec: a.pubkey.toBase58(), specMatch: spec.toBase58() === a.pubkey.toBase58(), difficulty, rewardSol: amount / 1e9, source: source.toBase58(), sourceBalSol: bal / 1e9 });
  }
  faucets.sort((x, y) => x.difficulty - y.difficulty || x.rewardSol - y.rewardSol);
  for (const f of faucets) console.log(JSON.stringify(f));
  const usable = faucets.filter(f => f.sourceBalSol >= f.rewardSol && f.rewardSol >= 0.05);
  console.log('usable (balance>=reward>=0.05):', usable.length);
  if (!usable.length) { console.log('NO USABLE FAUCET'); return; }
  const target = usable[0];
  console.log('target faucet:', JSON.stringify(target));

  // Grind a keypair with >= difficulty leading 'A's in base58
  const t0 = Date.now();
  let kp, prefix = 0, tries = 0;
  while (true) {
    kp = Keypair.generate();
    tries++;
    const s = bs58.encode(kp.publicKey.toBuffer());
    let n = 0; while (s[n] === 'A') n++;
    if (n >= target.difficulty) { prefix = n; break; }
    if (tries % 200000 === 0) console.log('grind tries:', tries, 'elapsed s:', ((Date.now() - t0) / 1000).toFixed(0));
  }
  console.log(`mined keypair ${kp.publicKey.toBase58()} prefix=${prefix} tries=${tries} secs=${((Date.now() - t0) / 1000).toFixed(1)}`);

  // Build the exact Airdrop instruction (Anchor)
  const amountBuf = Buffer.alloc(8); amountBuf.writeBigUInt64LE(BigInt(Math.round(target.rewardSol * 1e9)));
  const [specPda] = PublicKey.findProgramAddressSync(
    [Buffer.from('spec'), Buffer.from([target.difficulty]), amountBuf], POW_PROGRAM);
  const [sourcePda] = PublicKey.findProgramAddressSync([Buffer.from('source'), specPda.toBuffer()], POW_PROGRAM);
  const [receiptPda] = PublicKey.findProgramAddressSync(
    [Buffer.from('receipt'), kp.publicKey.toBuffer(), Buffer.from([target.difficulty])], POW_PROGRAM);
  console.log('spec PDA match:', specPda.toBase58() === target.spec);
  const ix = new TransactionInstruction({
    programId: POW_PROGRAM,
    keys: [
      { pubkey: BUILDER, isSigner: true, isWritable: true },
      { pubkey: kp.publicKey, isSigner: true, isWritable: false },
      { pubkey: receiptPda, isSigner: false, isWritable: true },
      { pubkey: specPda, isSigner: false, isWritable: false },
      { pubkey: sourcePda, isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: anchorDisc('airdrop'),
  });
  const { blockhash } = await c.getLatestBlockhash();
  const tx = new Transaction({ feePayer: BUILDER, blockhash, lastValidBlockHeight: 99999999 }).add(ix);
  tx.sign(kp); // builder sig left dummy; simulate with sigVerify=false
  const sim = await c.simulateTransaction(tx, { sigVerify: false, commitment: 'confirmed' });
  console.log('SIMULATION err:', JSON.stringify(sim.value.err));
  console.log('SIMULATION logs:', (sim.value.logs || []).join(' | '));
  console.log('units consumed:', sim.value.unitsConsumed);
})().catch(e => { console.error('ERROR:', e.message); process.exit(1); });
