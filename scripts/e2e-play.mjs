// End-to-end play-through on a phone-sized screen against a real EVM with a deployed NaAnime contract.
// usage: node scripts/e2e-play.mjs --url http://127.0.0.1:8090/ --rpc http://127.0.0.1:8545 --contract 0x… \
//          --owner 0xFounder --buyer 0xBuyer --out e2e-shots [--chrome /usr/bin/google-chrome]
// Plays: title → connect → roster (owned tokens read on-chain) → prologue → Chapter 0 to the end →
// token sold on-chain → buyer connects → Turning Point with "Previously on…" → Echo play.
import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';

const argv = process.argv.slice(2), opt = (k, d) => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : d; };
const URL_ = opt('url'), RPC = opt('rpc'), CONTRACT = opt('contract'), OWNER = opt('owner'), BUYER = opt('buyer'), OUT = opt('out', 'e2e-shots');
mkdirSync(OUT, { recursive: true });
const fails = [];
const check = (ok, what) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}`); if (!ok) fails.push(what); };
const wait = ms => new Promise(r => setTimeout(r, ms));

async function rpc(method, params) {
  const r = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
  const j = await r.json(); if (j.error) throw new Error(j.error.message); return j.result;
}

const browser = await puppeteer.launch({ executablePath: opt('chrome', '/usr/bin/google-chrome'), headless: 'new', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
const errors = [];
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
await page.evaluateOnNewDocument(() => {
  window.__acct = localStorage.getItem('__e2e_acct');
  const p = { request: async ({ method }) => { if (method === 'eth_requestAccounts' || method === 'eth_accounts') return [window.__acct]; throw new Error('unsupported ' + method); } };
  window.addEventListener('eip6963:requestProvider', () => window.dispatchEvent(new CustomEvent('eip6963:announceProvider', { detail: { info: { name: 'Test Wallet', uuid: 'e2e' }, provider: p } })));
});
const shot = n => page.screenshot({ path: `${OUT}/${n}.png` });
const clickText = async (sel, text) => {
  const ok = await page.evaluate((sel, text) => { const b = [...document.querySelectorAll(sel)].find(e => e.textContent.includes(text)); if (b) { b.click(); return true; } return false; }, sel, text);
  if (!ok) throw new Error(`no ${sel} with "${text}"`); await wait(350);
};
const text = () => page.evaluate(() => document.body.textContent);
const q = `?chain=114&contract=${CONTRACT}&rpc=${encodeURIComponent(RPC)}`;

async function login(addr) {
  await page.goto(URL_ + q); await page.evaluate(a => localStorage.setItem('__e2e_acct', a), addr);
  await page.goto(URL_ + q, { waitUntil: 'networkidle0' }); await wait(700);
}

// 1. title + connect + roster
await login(OWNER);
check((await text()).includes("NaaNime's Adversarial Evolution"), 'title screen shows the game title');
await shot('01-title');
await clickText('button', 'Connect Test Wallet'); await wait(1500);
const roster = await text();
check(roster.includes('Edition 1 of 3 · token #1') && roster.includes('token #6'), 'roster lists the 6 tokens the founder owns on-chain');
await shot('02-roster');

// 2. open token #1 → prologue
await clickText('.card', 'token #1'); await wait(2500);
check((await text()).includes('Begin the prologue'), 'new token starts at the prologue');
await shot('03-home');
await clickText('button', 'Begin the prologue'); await wait(800);
await shot('04-prologue');
for (let i = 0; i < 3; i++) { await page.evaluate(() => document.querySelectorAll('.choice')[0].click()); await wait(500); }
check((await text()).includes('Prologue complete'), 'prologue completes after 3 answers');
await clickText('button', 'Continue'); await wait(800);

// 3. Chapter 0 to the end, taking the first available choice every time
await clickText('.chapter', 'The Light That Counts Crossings'); await wait(1500);
await shot('05-reader');
let steps = 0;
while (steps++ < 40) {
  const t = await text();
  if (t.includes('End chapter')) { await clickText('button', 'End chapter'); break; }
  const hasChoice = await page.evaluate(() => { const c = document.querySelector('.choices .choice'); if (c) { c.click(); return true; } return false; });
  if (!hasChoice) await clickText('button', 'Continue');
  await wait(450);
  if (steps === 4) await shot('06-reader-choice');
}
await wait(500);
check((await text()).includes('complete'), `chapter 0 reached its ending in ${steps} steps`);
await shot('07-chapter-end');
await clickText('button', 'Back to'); await wait(800);
await clickText('.tabs button', 'Stats'); await wait(400);
const stats = await text();
check(/Memory Integrity\s*\d+/.test(stats) && stats.includes('Bonds'), 'stats tab shows Cost, Mastery and Bonds after play');
await shot('08-stats');

// 4. sell token #1 on-chain, buyer connects → turning point + recap
const tx = await rpc('eth_sendTransaction', [{ from: OWNER, to: CONTRACT, data: '0x23b872dd' + OWNER.slice(2).toLowerCase().padStart(64, '0') + BUYER.slice(2).toLowerCase().padStart(64, '0') + '1'.padStart(64, '0') }]);
check(!!tx, 'token #1 transferred to the buyer on-chain');
await login(BUYER);
await clickText('button', 'Connect Test Wallet'); await wait(1500);
const r2 = await text();
check(r2.includes('token #1') && !r2.includes('token #2'), 'buyer sees only token #1');
await clickText('.card', 'token #1'); await wait(2500);
const tp = await text();
check(tp.includes('Turning Point') && tp.includes('Previously on'), 'buyer gets the Turning Point with the previous owner\'s recap');
await shot('09-turning-point');
await page.evaluate(() => document.querySelectorAll('.choice')[1].click()); await wait(1000);
const after = await text();
check(after.includes('Completed') && !after.includes('Begin the prologue'), 'buyer continues from the seller\'s progress (chapter 0 already completed)');
await shot('10-buyer-home');

// 5. Echo play
await page.goto(URL_ + q, { waitUntil: 'networkidle0' }); await wait(500);
await clickText('button', 'Play free as an Echo'); await wait(600);
await clickText('.card', 'The Wonderer'); await wait(2000);
check((await text()).includes('Begin the prologue'), 'Echo of The Wonderer starts a fresh prologue');
await shot('11-echo');

check(errors.length === 0, `no page errors (${errors.join(' | ').slice(0, 300)})`);
await browser.close();
console.log(fails.length ? `\n${fails.length} FAILED` : '\nALL PASSED');
process.exit(fails.length ? 1 : 0);
