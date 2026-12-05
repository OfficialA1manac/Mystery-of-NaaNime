// Record a chapter playing out in real time on a phone-sized screen (founder Creator preview), as a video.
// usage: node scripts/record-scenes.mjs --url http://127.0.0.1:8090/ --owner 0xFounder --character "The Fool" \
//          --chapter "The Light That Counts Crossings" --picks feel=foresight,harbour=kai,… --out rai.webm
// Decisions are taken after a short pause so the timer is visible; unlisted decisions take the first option.
import puppeteer from 'puppeteer-core';

const argv = process.argv.slice(2), opt = (k, d) => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : d; };
const picks = Object.fromEntries((opt('picks', '') || '').split(',').filter(Boolean).map(p => p.split('=')));
const prologue = (opt('prologue', '0,0,0')).split(',').map(Number);
const wait = ms => new Promise(r => setTimeout(r, ms));

const browser = await puppeteer.launch({ executablePath: opt('chrome', '/usr/bin/google-chrome'), headless: 'new',
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await page.evaluateOnNewDocument(acct => {
  const p = { request: async ({ method }) => (method === 'eth_requestAccounts' || method === 'eth_accounts' ? [acct] : null) };
  window.addEventListener('eip6963:requestProvider', () => window.dispatchEvent(new CustomEvent('eip6963:announceProvider', { detail: { info: { name: 'Wallet', uuid: 'rec' }, provider: p } })));
}, opt('owner'));
await page.goto(opt('url'), { waitUntil: 'networkidle0' });
await page.evaluate(() => localStorage.clear());
await page.goto(opt('url'), { waitUntil: 'networkidle0' });

const click = (sel, text) => page.evaluate((sel, text) => { const b = [...document.querySelectorAll(sel)].find(e => e.textContent.includes(text)); b?.click(); return !!b; }, sel, text);
const rec = await page.screencast({ path: opt('out'), speed: 1 });

await wait(2500);
await click('button', 'Connect'); await wait(2200);
await click('.card', opt('character')); await wait(3000);
await click('button', 'Begin the prologue'); await wait(1800);
for (const i of prologue) { await page.waitForSelector('.decision .option'); await wait(2600); await page.evaluate(i => document.querySelectorAll('.decision .option')[i].click(), i); await wait(1500); }
await wait(2000); await click('button', 'Continue'); await wait(1500);
await click('.chapter', opt('chapter'));

// let the chapter play itself (auto-play on); answer decisions as they come
const seen = new Set();
for (let i = 0; i < 400; i++) {
  await wait(500);
  const st = await page.evaluate(() => ({ end: !!document.querySelector('.ending'), opts: [...document.querySelectorAll('.decision .option span')].map(s => s.textContent) }));
  if (st.end) break;
  if (st.opts.length) {
    const node = await page.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k => k.startsWith('naanime.save.preview')) || '{}') || '{}').node);
    if (seen.has(node)) continue; seen.add(node);
    await wait(2800);
    const want = picks[node];
    await page.evaluate(want => {
      const btns = [...document.querySelectorAll('.decision .option')];
      const b = (want && btns.find(x => x.textContent.toLowerCase().includes(want.toLowerCase()))) || btns[0];
      b?.click();
    }, want ? want.replace(/_/g, ' ') : '');
  }
}
await wait(5000);
await rec.stop();
await browser.close();
console.log('recorded', opt('out'));
