// First-person play-through of both Chapter 0s on a phone-sized screen (founder Creator preview).
// usage: node scripts/e2e-fp.mjs --url http://127.0.0.1:8090/ --owner 0xFounder --out shots [--video out.webm]
// Uses the ?debug hook (window.__world) to walk to things the way a player would, then taps the real HUD.
import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';

const argv = process.argv.slice(2), opt = (k, d) => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : d; };
const OUT = opt('out', 'fp-shots'); mkdirSync(OUT, { recursive: true });
const wait = ms => new Promise(r => setTimeout(r, ms));
const WALK = argv.includes('--walk');   // demo footage: walk there like a player instead of stepping instantly
const fails = []; const check = (ok, what) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}`); if (!ok) fails.push(what); };

const browser = await puppeteer.launch({ executablePath: opt('chrome', '/usr/bin/google-chrome'), headless: 'new', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage();
const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: Number(opt('dpr', '1')), isMobile: true, hasTouch: true });
await page.evaluateOnNewDocument(acct => {
  const p = { request: async ({ method }) => (method === 'eth_requestAccounts' || method === 'eth_accounts' ? [acct] : null) };
  window.addEventListener('eip6963:requestProvider', () => window.dispatchEvent(new CustomEvent('eip6963:announceProvider', { detail: { info: { name: 'Wallet', uuid: 'fp' }, provider: p } })));
}, opt('owner'));
const URL_ = opt('url') + '?debug';
await page.goto(URL_, { waitUntil: 'networkidle0' }); await page.evaluate(() => localStorage.clear()); await page.goto(URL_, { waitUntil: 'networkidle0' });
const rec = opt('video') ? await page.screencast({ path: opt('video') }) : null;
let n = 0; const shot = name => page.screenshot({ path: `${OUT}/${String(++n).padStart(2, '0')}-${name}.png` });
const click = (sel, text = '') => page.evaluate((sel, text) => { const b = [...document.querySelectorAll(sel)].find(e => e.textContent.includes(text)); b?.click(); return !!b; }, sel, text);
const has = sel => page.evaluate(sel => !!document.querySelector(sel), sel);
const text = () => page.evaluate(() => document.body.textContent);
const down = sel => page.evaluate(sel => { const b = document.querySelector(sel); b?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); return !!b; }, sel);

/** Tap through a cutscene until first-person control or the ending; optionally pick a decision by text. */
async function cutscene(pickText = [], label = '') {
  for (let i = 0; i < (WALK ? 500 : 160); i++) {
    if (await has('.fp')) { await wait(1500); return 'fp'; }
    if (await has('.ending')) return 'end';
    if (await has('.decision .option')) {
      await wait(WALK ? 2200 : 400);
      const picked = await page.evaluate(want => { const o = [...document.querySelectorAll('.decision .option')]; const b = o.find(x => want.some(w => x.textContent.includes(w))) || o[0]; b.click(); return b.textContent; }, pickText);
      if (label) console.log(`   ${label} → ${picked.slice(0, 50)}`);
      await wait(600); continue;
    }
    if (WALK) { await wait(700); continue; }   // footage: let auto-play run the cutscene at its own pace
    await page.evaluate(() => { const t = document.querySelector('.title-card'); (t || document.querySelector('.cine'))?.click(); }); await wait(180);
  }
  return 'stuck';
}
async function go(at) {
  if (!WALK) { const ok = await page.evaluate(at => window.__world?.goto(at), at); await wait(700); return ok; }
  await page.evaluate(at => window.__world?.walk(at), at);
  for (let i = 0; i < 300; i++) { await wait(150); if (await page.evaluate(() => window.__world?.state().auto)) break; }
  await wait(900);
  // the walk ends near the thing; if the autopilot couldn't line it up, finish the approach directly
  if (typeof at === 'string' && await page.evaluate(() => window.__world?.state().target) !== at) { await page.evaluate(at => window.__world?.goto(at), at); await wait(500); }
  return true;
}
async function target() { return page.evaluate(() => window.__world?.state().target); }
async function fight(power) {
  for (let i = 0; i < (WALK ? 600 : 160); i++) {
    const st = await page.evaluate(() => window.__world?.state());
    if (!st || st.enemies === 0) break;
    if (await has('.fp .ending')) { await click('.ending button', 'Try again'); await wait(800); }
    await page.evaluate(w => w ? window.__world.walk(0, 3.2) : window.__world.goto(0, 3), WALK);
    if (i % 9 === 4 && power) await down(`.fp-btn.${power}`); else await down('.fp-btn.attack');
    await wait(260);
  }
  for (let i = 0; i < 30 && await has('.fp'); i++) await wait(300);   // the story takes over after the win
}
async function prologue(char) {
  const t0 = Date.now();
  await click('.card', char);
  await page.waitForSelector('.inner-voice', { timeout: 30000 });
  const ms = Date.now() - t0;
  await page.waitForFunction(() => document.querySelector('.world-host canvas'), { timeout: 15000 });
  console.log(`   prologue on screen after ${ms} ms, 3D world after ${Date.now() - t0} ms (software GL)`);
  check(await has('.inner-voice'), `${char}: tapping the character drops you straight into their 3D world (prologue in-world)`);
  await shot(`${char.split(' ')[1].toLowerCase()}-prologue`);
  for (let i = 0; i < 3; i++) { await page.waitForSelector('.voice-card .option', { timeout: 8000 }); await wait(WALK ? 1800 : 200); await click('.voice-card .option'); await wait(700); }
  await page.waitForSelector('.fp', { timeout: 8000 }); await wait(1200);
}

// ---------------- The Fool ----------------
await click('button', 'Connect'); await wait(1500);
await prologue('The Fool');
check(await has('.fp') && (await page.evaluate(() => window.__world.state().view)) === 'first', 'Rai: chapter 0 starts playable, first person, in the lamp room');
await shot('rai-gatehouse');
// sprint: the stick pushed past its rim
const z0 = await page.evaluate(() => window.__world.state());
await page.evaluate(() => { window.__world.input.moveY = 1; window.__world.input.sprint = true; }); await wait(600);
await page.evaluate(() => { window.__world.input.moveY = 0; window.__world.input.sprint = false; });
const z1 = await page.evaluate(() => window.__world.state());
check(Math.hypot(z1.x - z0.x, z1.z - z0.z) > 0.3, 'sprinting moves the player');
await go('logbook'); check(await target() === 'logbook', 'looking at the logbook targets it');
await shot('rai-target-logbook');
await down('.fp-prompt'); await wait(900);
check((await text()).includes('handwriting'), 'reading the logbook shows Rai\'s inner voice');
await go('photo'); await down('.fp-prompt'); await wait(600);
await go('lamp'); check((await text()).includes('Sapphire: Read the future'), 'the lamp asks for the Sapphire power');
await down('.fp-btn.power'); await wait(1500); await shot('rai-sapphire');
check(await cutscene([], 'foresight') === 'fp', 'Sapphire at the lamp → foresight cutscene → the harbour in first person');
await shot('rai-harbour');
await down('.fp-top .hud-btn[aria-label="Switch camera"]'); await wait(900);
check((await page.evaluate(() => window.__world.state().view)) === 'third' && (await text()).includes('3P'), 'the 1P/3P button switches to the over-the-shoulder third-person camera');
await go('poster'); await shot('rai-harbour-3p');
await down('.fp-top .hud-btn[aria-label="Switch camera"]'); await wait(500);
check((await page.evaluate(() => window.__world.state().view)) === 'first', 'and back to first person');
const perf = await page.evaluate(() => window.__world.state()); console.log(`   perf: ${perf.fps} fps · ${perf.quality} · ${perf.dpr}x (software GL)`);
await go('poster'); await down('.fp-prompt'); await wait(800); await shot('rai-poster');
await go('shop-door'); await down('.fp-prompt'); await wait(2500);
check(await has('.fp'), 'through the door into the clock shop, still in first person');
await shot('rai-clockshop');
await go('bookshelf'); await down('.fp-prompt'); await wait(900);
await go('sora'); check(await target() === 'sora', 'Sora stands in the shop and can be talked to');
await shot('rai-talk-sora');
await down('.fp-prompt'); await wait(1200);
const r1 = await cutscene(['There\'s a book', 'Step between'], 'decision');
check(r1 === 'fp', 'the bookshelf clue unlocked a new line; stepping between them starts the fight in first person');
check((await text()).includes('Redactors: 3'), 'three Redactors attack');
await wait(600); await shot('rai-fight');
for (let i = 0; i < 3; i++) { await page.evaluate(i => window.__world.goto(i, 2.1), i); await wait(350); await shot(`rai-monster-${i}`); }
await page.evaluate(() => window.__world.goto(0, 2.6));
await down('.fp-btn.small'); await wait(300);
check(await page.evaluate(() => window.__world.state().crouched), 'crouch to sneak');
await page.evaluate(() => window.__world.goto('behind')); await wait(500);
check((await target()) === '__takedown', 'behind an unaware Redactor the prompt offers a stealth takedown');
await shot('rai-takedown-prompt');
const before = await page.evaluate(() => window.__world.state().enemies);
await down('.fp-prompt'); await wait(900);
check((await page.evaluate(() => window.__world.state().enemies)) === before - 1, 'the takedown removes the Redactor silently');
await shot('rai-takedown'); await down('.fp-btn.small');
await fight('second');
await shot('rai-fight-end');
check(await cutscene() === 'end', 'winning the fight leads to the escape and the chapter ending');
check((await text()).includes('Your choices'), 'ending lists the choices, including clues found');
await shot('rai-ending');
await click('button', 'Back to'); await wait(1000);
check(await has('.free-roam'), 'after the last released chapter the player stays in the world');
await down('.free-roam .hud-btn'); await wait(400);
check(await has('.pause'), 'the pause menu opens over the world');
await shot('rai-pause');
await click('.pause button', 'Save & quit'); await wait(800);

// ---------------- The Wonderer ----------------
await prologue('The Wonderer');
check(await has('.fp'), 'Sora: chapter 0 starts playable in the clock shop');
await shot('sora-shop');
await go('stones'); await down('.fp-btn.power'); await wait(1200); await shot('sora-gravity');
check(await cutscene() === 'fp', 'Gravity on the stones moves the story on, back into first person at the window');
await go('window'); await down('.fp-btn.second'); await wait(1000);
check(await cutscene() === 'fp', 'Fold through the window → the cliff under the lighthouse, in first person');
await shot('sora-cliff');
await go('beam'); await down('.fp-prompt'); await wait(800); await shot('sora-beam');
await go('edge'); check(await target() === 'edge', 'the cliff edge is in reach'); await down('.fp-btn.second'); await wait(1200);
const r2 = await cutscene(['star eyes', 'Throw every stone'], 'decision');
check(r2 === 'fp', 'meeting Rai, then the stones decision starts Sora\'s fight in first person');
await wait(1500); await shot('sora-fight');
await fight('power');
check(await cutscene() === 'end', 'Sora wins and the chapter ends');
await shot('sora-ending');

if (rec) await rec.stop();
check(errors.length === 0, `no page errors ${errors.slice(0, 3).join(' | ')}`);
await browser.close();
console.log(fails.length ? `\n${fails.length} FAILED` : '\nALL PASSED');
process.exit(fails.length ? 1 : 0);
