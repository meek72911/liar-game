// Drives five real browser sessions through a full game and saves screenshots to ./shots
import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const PORT = 3055;
const BASE = `http://localhost:${PORT}`;
const OUT = new URL('../shots/', import.meta.url).pathname;
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

const server = spawn('npx', ['tsx', 'src/server/index.ts'], { env: { ...process.env, PORT: String(PORT) }, stdio: 'inherit' });
await sleep(3500);

const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'] });
const names = ['Maya', 'Dev', 'Rosa', 'Kai', 'Ines'];
const pages = [];
for (let i = 0; i < 5; i++) {
  const ctx = await browser.createBrowserContext();
  const p = await ctx.newPage();
  const desktop = i === 4;
  await p.setViewport(desktop ? { width: 1280, height: 800, deviceScaleFactor: 1 } : { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await p.evaluateOnNewDocument(() => localStorage.setItem('liar.settings.v1', '{"tutorialSeen":true}'));
  p.on('pageerror', (e) => log(`PAGEERROR ${names[i]}`, e.message));
  pages.push(p);
}
const shot = async (i, name) => { await pages[i].screenshot({ path: `${OUT}${name}.png` }); log('shot', name); };
const clickText = async (p, text, sel = 'button') => {
  const ok = await p.evaluate((text, sel) => {
    const b = [...document.querySelectorAll(sel)].find((x) => x.textContent.trim().startsWith(text) && !x.disabled);
    if (b) { b.click(); return true; } return false;
  }, text, sel);
  return ok;
};
const type = async (p, sel, v) => { await p.click(sel, { clickCount: 3 }); await p.type(sel, v); };

// 1 landing
await pages[0].goto(BASE, { waitUntil: 'networkidle0' });
await sleep(1500);
await shot(0, '01-landing');
await clickText(pages[0], 'Play with friends');
await sleep(400);
await type(pages[0], 'input', names[0]);
await shot(0, '02-create');
await clickText(pages[0], 'Create private room');
await pages[0].waitForSelector('.codecard');
const code = await pages[0].$eval('.codecard', (e) => e.textContent.trim());
log('room code', code);
// others join via invitation link
for (let i = 1; i < 5; i++) {
  await pages[i].goto(`${BASE}/?join=${code}`, { waitUntil: 'networkidle0' });
  if (i === 1) await shot(1, '03-join-via-invite-link');
  await type(pages[i], 'input', names[i]);
  await clickText(pages[i], 'Join room', 'form button');
  await pages[i].waitForSelector('.codecard');
}
await sleep(800);
await shot(0, '04-lobby-host-mobile');
await shot(4, '05-lobby-desktop');
// host picks a rule: 5s window
await clickText(pages[0], '5s', '.chip');
await sleep(300);
await clickText(pages[0], 'Deal 5 players in');
await Promise.all(pages.map((p) => p.waitForSelector('.table-screen')));
await sleep(1600);
await shot(0, '06-table-mobile-dealt');
await shot(4, '07-table-desktop');

// helper: state snapshot from DOM
const snap = (p) => p.evaluate(() => ({
  status: document.querySelector('.status')?.textContent ?? '',
  place: [...document.querySelectorAll('button')].some((b) => b.textContent.startsWith('Place') && !b.disabled),
  liar: [...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'LIAR!'),
  reveal: !!document.querySelector('.reveal'),
  finale: !!document.querySelector('.finale'),
  cards: document.querySelectorAll('.card.hand').length,
})).catch(() => ({ status: '', place: false, liar: false, reveal: false, finale: false, cards: 0 }));

let step = 0, shots = { play: false, challenge: false, reveal: false, reloaded: false, flip: false };
const t0 = Date.now();
while (Date.now() - t0 < 200000) {
  const s = await Promise.all(pages.map(snap));
  if (s.some((x) => x.finale)) break;
  const turnIdx = s.findIndex((x) => x.place || false);
  const hasCards = (i) => s[i].cards;
  // whose turn: the page whose status starts with "Your turn"
  const my = s.findIndex((x) => x.status.startsWith('Your turn'));
  if (my >= 0) {
    const n = Math.min(4, hasCards(my));
    const take = Math.max(1, Math.min(n, 2 + (step % 3)));
    for (let k = 0; k < take; k++) {
      await pages[my].evaluate((k) => document.querySelectorAll('.card.hand')[k]?.click(), k);
      await sleep(60);
    }
    if (!shots.play && my === 0) { await shot(0, '08-my-turn-cards-selected'); shots.play = true; }
    await clickText(pages[my], 'Place');
    step++;
    await sleep(200);
    continue;
  }
  const liarIdx = s.map((x, i) => (x.liar ? i : -1)).filter((i) => i >= 0);
  if (liarIdx.length) {
    if (!shots.challenge) { await sleep(300); await shot(liarIdx[0], '09-challenge-window-LIAR-button'); shots.challenge = true; }
    const challenge = step % 9 === 0 || !shots.reveal;
    if (challenge) {
      const who = liarIdx[0];
      await clickText(pages[who], 'LIAR!');
      step++;
      if (!shots.reveal) {
        await sleep(450); await shot(who, '10-reveal-stamp');
        await sleep(1500); await shot(who, '11-reveal-cards-flipping');
        await sleep(1800); await shot(who, '12-reveal-verdict');
        shots.reveal = true;
      }
      await sleep(500);
    } else {
      for (const i of liarIdx) await clickText(pages[i], 'Let it go');
      step++;
      await sleep(250);
    }
    continue;
  }
  if (!shots.reloaded && step > 6) {
    // refresh a browser mid-game: seat and hand must come back
    const before = await pages[2].evaluate(() => document.querySelectorAll('.card.hand').length);
    await pages[2].reload({ waitUntil: 'networkidle0' });
    await pages[2].waitForSelector('.table-screen', { timeout: 8000 });
    await sleep(1800);
    const after = await pages[2].evaluate(() => document.querySelectorAll('.card.hand').length);
    log('reload: cards before', before, 'after', after);
    await shot(2, '13-after-refresh-seat-restored');
    shots.reloaded = true;
  }
  await sleep(200);
}
await sleep(800);
const fin = await Promise.all(pages.map(snap));
log('finale on pages:', fin.map((x) => x.finale));
const wi = fin.findIndex((x) => x.finale);
if (wi >= 0) { await shot(0, '14-winner-mobile'); await shot(4, '15-winner-desktop'); }
log('turns played ~', step);
await browser.close();
server.kill();
process.exit(wi >= 0 ? 0 : 1);
