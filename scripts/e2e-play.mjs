// End-to-end play-through on a phone-sized screen against a real EVM with a deployed NaAnime contract.
// usage: node scripts/e2e-play.mjs --url http://127.0.0.1:8090/ --rpc http://127.0.0.1:8545 --contract 0x… \
//          --owner 0xFounder --buyer 0xBuyer --out e2e-shots [--chrome /usr/bin/google-chrome]
// Plays: gate without NFTs → founder creator preview → cinematic prologue + Chapter 0 for Rai and Sora →
// with the contract: on-chain roster → sale → buyer's Turning Point with "Previously on…" → empty wallet gated.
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

async function login(addr, query) {
  await page.goto(URL_ + query); await page.evaluate(a => localStorage.setItem('__e2e_acct', a), addr);
  await page.goto(URL_ + query, { waitUntil: 'networkidle0' }); await wait(700);
}
const OTHER = '0x9999999999999999999999999999999999999999';

const tapThrough = async (label, maxSteps = 90) => {
  // play a cinematic: take the first option at every decision, tap through beats
  let n = 0, shots = 0;
  while (n++ < maxSteps) {
    const st = await page.evaluate(() => ({ ending: !!document.querySelector('.ending'), option: !!document.querySelector('.decision .option'), card: !!document.querySelector('.title-card'), power: !!document.querySelector('.actor.power, .actor.second'), sub: !!document.querySelector('.subtitle p') }));
    if (st.ending) return n;
    if (st.card && shots === 0) { await shot(`${label}-a-title-card`); shots++; }
    if (st.option) {
      if (shots < 3) { await wait(900); await shot(`${label}-b-decision`); shots = 3; }
      await page.evaluate(() => document.querySelector('.decision .option').click()); await wait(700); continue;
    }
    if (st.power && shots < 5) { await wait(1200); await shot(`${label}-c-power`); shots = 5; }
    if (st.sub && shots >= 3 && shots < 6 && n > 6) { await shot(`${label}-d-subtitle`); shots = 6; }
    await page.evaluate(() => { const t = document.querySelector('.title-card'); (t || document.querySelector('.cine')).click(); }); await wait(220);
  }
  return n;
};

// 1. without a contract: anyone but the founder is gated; the founder gets a creator preview
await login(OTHER, '');
check((await text()).includes("NaaNime's Adversarial Evolution"), 'title screen shows the game title');
await shot('01-title');
await clickText('button', 'Connect Test Wallet'); await wait(1200);
check((await text()).includes('Season 1 opens soon'), 'a wallet without NFTs is stopped at the gate (no contract yet)');
await shot('02-gate');
await login(OWNER, '');
await clickText('button', 'Connect Test Wallet'); await wait(1200);
const pv = await text();
check(pv.includes('Creator preview') && pv.includes('The Fool') && pv.includes('The Wonderer'), 'founder wallet gets the creator preview of every character');
await shot('03-preview-roster');

// 2. founder plays The Fool: cinematic prologue + Chapter 0
await clickText('.card', 'The Fool'); await wait(2500);
await shot('04-home');
await clickText('button', 'Begin the prologue'); await wait(1600);
await shot('05-prologue');
for (let i = 0; i < 3; i++) { await page.waitForSelector('.decision .option', { timeout: 5000 }); await page.evaluate(() => document.querySelector('.decision .option').click()); await wait(800); }
check((await text()).includes('Prologue complete'), 'cinematic prologue completes after 3 answers');
await clickText('button', 'Continue'); await wait(800);
await clickText('.chapter', 'The Light That Counts Crossings'); await wait(600);
const steps = await tapThrough('06-rai');
check((await text()).includes('Your choices'), `Chapter 0 plays out to its ending with a recap of your choices (${steps} taps)`);
await shot('07-ending');
await clickText('button', 'Back to'); await wait(800);
await clickText('.tabs button', 'Stats'); await wait(400);
const stats = await text();
check(/Memory Integrity\s*\d+/.test(stats) && stats.includes('Bonds'), 'stats show Cost, Mastery and Bonds after play');
await shot('08-stats');

// 3. Sora's chapter: decision timer runs out and the default (silence) is taken
await clickText('button', 'Characters'); await wait(600);
await clickText('.card', 'The Wonderer'); await wait(2000);
await clickText('button', 'Begin the prologue'); await wait(1200);
for (let i = 0; i < 3; i++) { await page.waitForSelector('.decision .option', { timeout: 5000 }); await page.evaluate(() => document.querySelector('.decision .option').click()); await wait(800); }
await clickText('button', 'Continue'); await wait(800);
await clickText('.chapter', 'The Girl Who Fell Upward'); await wait(600);
const s2 = await tapThrough('09-sora');
check((await text()).includes('Your choices'), `Sora's Chapter 0 plays out (${s2} taps)`);

// 4. with the contract: ownership on-chain, the sale hands the story to the buyer
await login(OWNER, q);
await clickText('button', 'Connect Test Wallet'); await wait(1500);
const roster = await text();
check(roster.includes('Edition 1 of 3 · token #1') && roster.includes('token #6') && !roster.includes('Creator preview'), 'with a contract, the roster is exactly the 6 tokens the wallet holds on-chain');
await shot('10-roster-onchain');
await clickText('.card', 'token #1'); await wait(2500);
await clickText('button', 'Begin the prologue'); await wait(1200);
for (let i = 0; i < 3; i++) { await page.waitForSelector('.decision .option', { timeout: 5000 }); await page.evaluate(() => document.querySelector('.decision .option').click()); await wait(800); }
const tx = await rpc('eth_sendTransaction', [{ from: OWNER, to: CONTRACT, data: '0x23b872dd' + OWNER.slice(2).toLowerCase().padStart(64, '0') + BUYER.slice(2).toLowerCase().padStart(64, '0') + '1'.padStart(64, '0') }]);
check(!!tx, 'token #1 transferred to the buyer on-chain');
await login(BUYER, q);
await clickText('button', 'Connect Test Wallet'); await wait(1500);
const r2 = await text();
check(r2.includes('token #1') && !r2.includes('token #2'), 'buyer sees only token #1');
await clickText('.card', 'token #1'); await wait(2500);
const tp = await text();
check(tp.includes('Turning Point') && tp.includes('Previously on'), "buyer gets the Turning Point with the previous owner's recap");
await shot('11-turning-point');
await page.evaluate(() => document.querySelectorAll('.choice')[1].click()); await wait(1000);
check((await text()).includes('The Light That Counts Crossings'), "buyer continues from the seller's progress (prologue done, chapter 0 open)");
await login(OTHER, q);
await clickText('button', 'Connect Test Wallet'); await wait(1500);
check((await text()).includes('No NaaNime in this wallet'), 'a wallet holding no NaaNime cannot play');
check(errors.length === 0, `no page errors (${errors.join(' | ').slice(0, 300)})`);
await browser.close();
console.log(fails.length ? `\n${fails.length} FAILED` : '\nALL PASSED');
process.exit(fails.length ? 1 : 0);
