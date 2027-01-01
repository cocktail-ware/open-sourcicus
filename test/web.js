// Uses the built site like a person would, in a headless browser. Pictures go to .test-output/.   npm run build && npm run test:web
import { ITEMS, hold } from '../examples/hold.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright';
import { Model, bake, open } from '../src/node.js';

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.gif': 'image/gif', '.woff2': 'font/woff2', '.glb': 'model/gltf-binary' };
const server = http.createServer((q, r) => { let f = path.join('dist', decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/^\/site/, '')); if (f.endsWith('/')) f += 'index.html'; if (!path.resolve(f).startsWith(path.resolve('dist')) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': types[path.extname(f)] ?? 'application/octet-stream' }); r.end(fs.readFileSync(f)); }).listen(0);
const base = `http://localhost:${server.address().port}/site/`, out = '.test-output', wrong = []; fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })).newPage(); page.setDefaultTimeout(60000);
page.on('pageerror', e => wrong.push(`error: ${e.stack}`)); page.on('console', m => { if (m.type() === 'error') wrong.push(`console: ${m.text()}`); }); page.on('response', r => { if (r.status() >= 400) wrong.push(`${r.status()} ${r.url()}`); });
const pic = async n => { await page.waitForTimeout(350); await page.screenshot({ path: `${out}/web-${n}.png` }); }, step = async (n, f) => { await f(); console.log('ok  ', n); };
const angles = id => page.evaluate(id => studio.view.model.angles(studio.view.pose, id), id), keys = () => page.evaluate(() => Object.values(studio.S.clip.tracks).reduce((n, t) => n + (t.rotate?.length ?? 0) + (t.move?.length ?? 0), 0));
const exporting = async (kind, fill = async () => {}) => { await page.click('#export'); await page.click(`[data-kind=${kind}]`); await fill(); if (process.env.PICS) await pic(`export-${kind}`); const d = page.waitForEvent('download'); await page.click('#export-box .main'); const f = `${out}/${kind}-${(await d).suggestedFilename()}`; await (await d).saveAs(f); await page.waitForFunction(() => !document.getElementById('export-box').open); return f; };
const ready = () => page.waitForFunction(() => window.studio?.view.model && document.getElementById('loading').hidden);
const load = async f => { await page.setInputFiles('#file', f); await page.waitForTimeout(200); await ready(); };
try {
  await step('on a slow connection the controls wait for the model', async () => {
    let go; const slow = new Promise(r => { go = r; }); await page.route('**/*.glb', async r => { await slow; await r.continue(); }); await page.goto(`${base}studio/index.html`); await page.waitForSelector('#moves button');
    await page.click('#moves button:has-text("Slash")', { force: true }); await page.keyboard.press('k'); await page.keyboard.press('Space'); await pic('waiting'); assert.equal(await page.locator('#moves-box').evaluate(e => e.inert), true); assert.ok(await page.isVisible('#loading'));
    go(); await ready(); await page.unroute('**/*.glb'); assert.equal(await page.locator('#moves-box').evaluate(e => e.inert), false); await page.click('#moves button:has-text("Slash")'); await page.waitForFunction(() => studio.S.clip.name === 'Slash'); await page.evaluate(() => localStorage.clear());
  });
  await step('the studio opens with a body and a walk', async () => { await page.goto(`${base}studio/index.html`); await ready(); assert.equal(await page.inputValue('#clip >> nth=0'), '0'); assert.ok(await keys() > 100); await pic('studio'); });
  await step('a slider keys the joint and undo takes it back', async () => {
    await page.click('.menu.up summary'); await page.click('#clip-new'); assert.equal(await keys(), 0); await page.selectOption('#joint', 'lowerarm_r'); const n = page.locator('#angles input[type=number]').first(); await n.fill('80'); await n.press('Enter'); await n.blur();
    assert.equal(Math.round((await angles('lowerarm_r'))[0]), 80); assert.equal(await keys(), 1); await page.click('#undo'); assert.equal(await keys(), 0); await page.click('#redo'); assert.equal(await keys(), 1);
  });
  await step('keys at two moments animate between them', async () => {
    const t = page.locator('#time'); await t.fill('1'); await t.press('Enter'); await t.blur(); const n = page.locator('#angles input[type=number]').first(); await n.fill('0'); await n.press('Enter'); await n.blur(); await t.fill('0.5'); await t.press('Enter'); await t.blur(); const mid = (await angles('lowerarm_r'))[0]; assert.ok(mid > 20 && mid < 60, `half way is ${mid}`);
    await page.locator('#joint').blur(); await page.keyboard.press('Space'); await page.waitForTimeout(400); assert.ok(await page.evaluate(() => studio.S.playing)); await page.keyboard.press('Space');
  });
  await step('joints can be clicked and dragged in the view', async () => {
    await page.click('#clip'); await page.keyboard.press('Escape'); const spot = id => page.evaluate(id => { const r = document.getElementById('view').getBoundingClientRect(), p = studio.view.flat(studio.view.solved.at[id]); return [r.left + p[0], r.top + p[1]]; }, id);
    await page.keyboard.press('Home'); const h = await spot('hand_l'); await page.mouse.click(...h); assert.equal(await page.inputValue('#joint'), 'hand_l'); await page.keyboard.press('g'); await page.waitForTimeout(300); await pic('move');
    const before = await page.evaluate(() => studio.view.solved.at.hand_l), up = await page.evaluate(() => { const v = studio.view, r = document.getElementById('view').getBoundingClientRect(), a = v.solved.at.hand_l, d = v.camera.position.distanceTo(v.proxy.position) * Math.tan(v.camera.fov * Math.PI / 360) * .72 / 4 * 1.0 * .5 * 4 * .25, p = v.flat([a[0], a[1] + d * 2 / v.k, a[2]]); return [r.left + p[0], r.top + p[1]]; });
    await page.mouse.move(...up, { steps: 4 }); await page.mouse.down(); await page.mouse.move(up[0], up[1] - 90, { steps: 8 }); await page.mouse.up(); const after = await page.evaluate(() => studio.view.solved.at.hand_l); assert.ok(after[1] > before[1] + .05, `the hand went from ${before[1]} to ${after[1]}`); await pic('moved');
  });
  await step('moves and poses are added', async () => { await page.click('#moves button:has-text("Slash")'); await page.waitForFunction(() => studio.S.playing && document.getElementById('bones').style.visibility === 'hidden'); await pic('playing'); await page.waitForFunction(() => !studio.S.playing); await page.click('#poses button:has-text("Crouch")'); await pic('pose'); });
  await step('keys are picked, dragged, eased and deleted', async () => {
    const k = page.locator('.row:not(.ruler) .k').nth(3), all = await keys(), b = await k.boundingBox(), t = await k.evaluate(e => e.keys[0].t); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.mouse.move(b.x + 40, b.y + 5, { steps: 5 }); await page.mouse.up(); const picked = await page.evaluate(() => [...studio.line.picked].map(k => k.t)); assert.ok(picked.length && picked[0] > t, `${t} to ${picked[0]}`);
    await page.selectOption('#ease', 'snap'); assert.ok(await page.evaluate(() => [...studio.line.picked].every(k => k.ease === 'snap'))); await page.click('#key-delete'); assert.ok(await keys() < all); await page.locator('.row .name').nth(3).click(); await pic('rows');
  });
  await step('the build changes and keeps the animation', async () => {
    await page.click('#tab-build'); const set = async (text, v) => { const n = page.locator('#pane-build .slider', { hasText: text }).first().locator('input[type=number]'); await n.fill(v); await n.press('Enter'); await n.blur(); await page.waitForTimeout(250); }; const h = await page.evaluate(() => studio.S.model.unit); await set('Leg length', '1.25'); await set('Head size', '1.3'); await set('Belly', '0.8'); assert.ok(await page.evaluate(() => studio.S.model.unit) > h * 1.2); await page.click('[data-view=fit]'); await pic('build');
  });
  await step('exports: model, GIF, sheet, data, project', async () => {
    const glb = Model.read(fs.readFileSync(await exporting('glb'))); assert.ok(glb.human && glb.clips().length >= 3, 'clips in the model'); assert.ok(glb.unit > 1);
    const g = fs.readFileSync(await exporting('gif', () => page.selectOption('#export-box [name=size]', '256'))); assert.equal(g.subarray(0, 6).toString(), 'GIF89a'); assert.ok(g.length > 20000);
    const s = fs.readFileSync(await exporting('sheet')); assert.equal(s.readUInt32BE(16), 1024); const d = JSON.parse(fs.readFileSync(await exporting('data'))); assert.equal(d.format, 'sourcicus-clip'); const p = await exporting('project'); await page.click('#models [data-name=woman]'); await ready(); await page.waitForTimeout(300); await pic('woman'); await load(p); assert.equal(await page.textContent('#model-name'), 'Man'); assert.ok(await page.evaluate(() => studio.S.build.shapes.belly) === .8);
  });
  await step('work is still there after a reload', async () => { await page.reload(); await ready(); assert.equal(await page.evaluate(() => studio.S.build.shapes.belly), .8); });
  await step('the limbs can be coloured', async () => { await page.click('.top-right summary'); await page.check('#show-guide'); await pic('guide'); await page.uncheck('#show-guide'); await page.click('.top-right summary'); });
  await step('the dog wags', async () => { await page.click('#models [data-name=dog]'); await page.waitForFunction(() => studio.S.name === 'Dog'); await ready(); await page.click('#tab-pose'); await pic('dog'); });
  await step('a model with a sword in its hand is animated like any other', async () => {
    const f = `${out}/armed.glb`; fs.writeFileSync(f, hold(open('man'), ITEMS.sword()).toGlb()); await load(f); await page.click('#moves button:has-text("Slash")'); await page.waitForFunction(() => !studio.S.playing); await pic('armed');
  });
  await step('your own model opens, with its animations', async () => {
    const f = `${out}/mine.glb`; fs.writeFileSync(f, open('woman').toGlb([bake(open('woman'), 'run')])); await load(f); assert.equal(await page.textContent('#model-name'), 'mine'); assert.equal(await page.evaluate(() => studio.S.clip.name), 'Run'); fs.writeFileSync(`${out}/bad.glb`, 'nothing'); await page.setInputFiles('#file', `${out}/bad.glb`); await page.waitForFunction(() => /not a glTF/.test(document.getElementById('note').textContent));
  });
  const ext = fs.existsSync(`${out}/ext`) ? fs.readdirSync(`${out}/ext`) : [];
  for (const f of ext) await step(`sample: ${f}`, async () => { await load(`${out}/ext/${f}`); await page.waitForFunction(n => studio.S.name === n, f.replace(/\.\w+$/, '')); if (await page.evaluate(() => studio.S.model.human)) await page.click('#moves button:has-text("Walk")'); else await page.keyboard.press('Space'); await page.waitForTimeout(400); await page.evaluate(() => studio.view.playing || document.getElementById('play').click()); await pic(`ext-${f.replace(/\W+/g, '-')}`); await page.evaluate(() => { if (studio.S.playing) document.getElementById('play').click(); }); });
  await step('the view is still drawing', async () => { await page.evaluate(() => { studio.view.stale = true; }); await page.waitForFunction(() => studio.view.stale === false, null, { timeout: 5000 }); });
  await step('it fits a phone and the dark theme', async () => { await page.goto(`${base}studio/index.html?model=man`); await ready(); await page.emulateMedia({ colorScheme: 'dark' }); await pic('dark'); await page.setViewportSize({ width: 390, height: 844 }); await pic('phone'); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scroll'); await page.emulateMedia({ colorScheme: 'light' }); });
  for (const p of ['index.html', 'docs/index.html', 'docs/goals.html', 'docs/weapons.html', 'docs/sprites.html']) if (fs.existsSync(`dist/${p}`)) await step(`page: ${p}`, async () => { for (const [w, n] of [[1280, ''], [390, '-phone']]) { await page.setViewportSize({ width: w, height: 800 }); await page.goto(base + p); await page.waitForTimeout(400); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scroll'); await page.screenshot({ path: `${out}/web-${p.replace(/\W/g, '-')}${n}.png`, fullPage: true }); } for (const h of await page.$$eval('a[href]', a => a.map(x => x.href))) if (h.startsWith(base)) assert.ok((await page.request.get(h)).ok(), `link ${h}`); });
} catch (e) { wrong.push(e.stack); await pic('failed').catch(() => {}); } finally { await browser.close(); server.close(); }
const real = wrong.filter(w => !/GPU stall|GL Driver|This is not a glTF file/.test(w)); if (real.length) { console.error(real.join('\n')); process.exit(1); } console.log('all good');
