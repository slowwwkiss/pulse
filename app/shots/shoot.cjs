// Visual check of the Pulse frontend (dev server on :3000).
// Screenshots: / , /create , /market/<live PDA>. No transactions, read-only.
const { chromium } = require('/home/hatch/workspace/makefun/node_modules/playwright-core');

const SHOTS = [
  { name: 'home', url: 'http://localhost:3000/' },
  { name: 'create', url: 'http://localhost:3000/create' },
  { name: 'market', url: 'http://localhost:3000/market/DRreKA8VUpGsKhJfgAkN4v4Zs2YPYRHaxz18e4yQXWo' },
];

(async () => {
  // VM egress goes through an authenticated proxy; Chromium needs it via
  // Playwright's proxy option (the --proxy-server flag errors out here).
  let proxyOpt;
  try {
    const u = new URL(process.env.HTTPS_PROXY || process.env.https_proxy || '');
    proxyOpt = { server: `${u.protocol}//${u.host}`, username: decodeURIComponent(u.username), password: decodeURIComponent(u.password), bypass: 'localhost,127.0.0.1' };
  } catch { proxyOpt = undefined; }
  const browser = await chromium.launch({
    executablePath: '/home/hatch/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell',
    args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'],
    ...(proxyOpt ? { proxy: proxyOpt } : {}),
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  // Workaround for this VM: the headless browser cannot open proxied CONNECT
  // tunnels at all (even example.com fails), while Node's fetch works fine.
  // Fulfill the app's devnet RPC calls from Node so the pages render with
  // real live data. No app code is changed.
  await page.route('https://api.devnet.solana.com/**', async route => {
    const req = route.request();
    try {
      const res = await fetch(req.url(), {
        method: req.method(),
        headers: { 'content-type': 'application/json' },
        body: req.method() === 'POST' ? req.postDataBuffer() : undefined,
      });
      const body = Buffer.from(await res.arrayBuffer());
      await route.fulfill({ status: res.status, headers: { 'content-type': 'application/json' }, body });
    } catch (e) {
      await route.abort('failed');
    }
  });
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  page.on('pageerror', e => errors.push('PAGEERROR: ' + String(e).slice(0, 200)));
  for (const s of SHOTS) {
    console.log('==', s.name, s.url);
    try {
      await page.goto(s.url, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForTimeout(9000); // let devnet market data load
      const bodyText = (await page.textContent('body')) || '';
      console.log('  text len:', bodyText.length, '| snippet:', bodyText.replace(/\s+/g, ' ').slice(0, 220));
      await page.screenshot({ path: `shots/${s.name}.png` });
      console.log('  saved shots/' + s.name + '.png');
    } catch (e) {
      console.log('  FAILED:', e.message.slice(0, 200));
    }
  }
  console.log('console errors:', errors.length ? errors : 'none');
  await browser.close();
})().catch(e => { console.error('FATAL:', e.message); process.exit(1); });
