// Prova l'app nel browser con dati e servizi esterni finti
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http';
import { createRequire } from 'node:module'; import assert from 'node:assert/strict';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
const SRC = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ssb-')); fs.cpSync(SRC, tmp, { recursive: true, filter: (s) => !/node_modules|\.zip/.test(s) });
const W = (f, o) => { fs.mkdirSync(path.dirname(path.join(tmp, f)), { recursive: true }); fs.writeFileSync(path.join(tmp, f), JSON.stringify(o)); };
const today = new Date().toLocaleDateString('sv-SE'), to = '2099-01-01';
const off = (id, chain, name, brand, price, extra = {}) => ({ id, chain, name, generic: name.toLowerCase(), brand, price, qty: 500, unit: 'g', validTo: to, promo: true, source: 'flyer', category: 'pasta', ...extra });
W('data/offers.json', { offers: [off('1', 'Eurospin', 'Spaghetti Tre Mulini', 'Tre Mulini', 0.69, { pid: '8009999999991', oldPrice: 0.99 }), off('2', 'Conad', 'Spaghetti Barilla', 'Barilla', 1.39, { pid: '8076800195057' }), off('3', 'Lidl', 'Spaghetti Combino', 'Combino', 0.89), off('4', 'Eurospin', 'Latte intero', 'Latte', 1.1, { qty: 1, unit: 'l', category: 'latticini' }), off('5', 'Conad', 'Latte intero', 'Granarolo', 1.15, { qty: 1, unit: 'l', category: 'latticini' })] });
W('data/price_drops.json', { drops: [{ pkey: 'ean:8009999999991', name: 'Spaghetti Tre Mulini', chain: 'Eurospin', from: 0.99, to: 0.69, at: today }] });
W('data/meta.json', { updated: new Date().toISOString(), counts: { total: 36, priced: 5, waiting: 31, offers: 5 }, status: { Eurospin: { ok: true, count: 2, how: 'pdf' }, Lidl: { ok: false, error: 'bloccato' } } });
W('data/fuel.json', { updated: new Date().toISOString(), national: { benzina: 1.8, gasolio: 1.7 }, byProvince: { RM: { benzina: 1.75 } } });
W('data/stations/RM.json', [{ id: '1', n: 'Q8', b: 'Q8', a: 'Via Roma, Roma', p: 'RM', lat: 41.9, lon: 12.5, pr: { benzina: 1.7 } }]);
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/json' };
const srv = http.createServer((q, r) => { let f = path.join(tmp, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html'; if (!fs.existsSync(f)) { r.statusCode = 404; return r.end(); } r.setHeader('content-type', mime[path.extname(f)] || 'application/octet-stream'); r.end(fs.readFileSync(f)); });
await new Promise((ok) => srv.listen(0, ok)); const base = 'http://127.0.0.1:' + srv.address().port + '/';
const HOME = { lat: 41.9, lon: 12.5 };
const el = (name, chain, dLat, dLon) => ({ type: 'node', lat: HOME.lat + dLat, lon: HOME.lon + dLon, tags: { name, brand: chain, shop: 'supermarket' } });
const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 390, height: 800 }, deviceScaleFactor: 2 }); const pg = await ctx.newPage();
const errs = []; pg.on('pageerror', (e) => errs.push(e.message)); pg.on('console', (m) => m.type() === 'error' && !/404|Failed to load resource/.test(m.text()) && errs.push(m.text()));
await pg.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => { const u = r.request().url();
  if (/overpass/.test(u)) return r.fulfill({ json: { elements: [el('Conad Vicino', 'Conad', 0.005, 0.0), el('Eurospin Lontano', 'Eurospin', 0.06, 0.03), el('Lidl Medio', 'Lidl', 0.02, 0.02)] } });
  if (/nominatim.*search/.test(u)) return r.fulfill({ json: [{ lat: String(HOME.lat), lon: String(HOME.lon), display_name: 'Roma, Lazio, Italia', address: { city: 'Roma', state: 'Lazio', 'ISO3166-2-lvl6': 'IT-RM' } }] });
  if (/nominatim.*reverse/.test(u)) return r.fulfill({ json: { address: { city: 'Roma', state: 'Lazio', 'ISO3166-2-lvl6': 'IT-RM' } } });
  if (/openfoodfacts.*search/.test(u)) return r.fulfill({ json: { products: [{ code: '3017620422003', product_name: 'Nutella', brands: 'Ferrero', quantity: '450 g', categories_tags: ['en:chocolate'] }] } });
  return r.fulfill({ status: 404, body: '' }); });
await pg.goto(base); await pg.waitForSelector('.counters');
const txt = async () => (await pg.textContent('#view')).replace(/\s+/g, ' ');
let t = await txt(); assert.match(t, /Ultimo aggiornamento automatico/); assert.match(t, /Oggi in offerta/); assert.match(t, /Spaghetti Tre Mulini/); assert.doesNotMatch(t, /scesa da/); assert.match(t, /Benzina oggi/);
await pg.screenshot({ path: tmp + '/home.png' }); fs.copyFileSync(tmp + '/home.png', '/tmp/claude-0/t/home.png');
// avviso solo se preferito
await pg.click('nav [data-tab=prices]'); await pg.fill('#q', 'tre mulini'); await pg.click('#results [data-act=fav]'); await pg.fill('#q', '');
await pg.click('nav [data-tab=home]'); t = await txt(); assert.match(t, /scesa da/);
// posizione
await pg.click('nav [data-tab=more]'); await pg.click('[data-act=sub][data-v=settings]'); await pg.fill('#addr', 'Roma'); await pg.click('[data-act=geosearch]'); await pg.click('[data-act=geopick]');
await pg.fill('[data-set=kml]', '10'); await pg.dispatchEvent('[data-set=kml]', 'change');
t = await txt(); assert.match(t, /Roma/); assert.match(t, /media: 1,75/);
// catalogo con "in attesa"
await pg.click('nav [data-tab=prices]'); t = await txt(); assert.match(t, /Con prezzo/); assert.match(t, /In attesa/);
await pg.screenshot({ path: '/tmp/claude-0/t/prezzi.png' });
// punto 14: aprendo un prodotto si vedono i prezzi di TUTTI i supermercati
await pg.fill('#q', 'latte'); await pg.click('#results .prod h3'); await pg.waitForSelector('#dlg .orow');
{ const d = await pg.textContent('#dlg'); assert.match(d, /Eurospin/); assert.match(d, /Conad/); assert.equal((await pg.$$('#dlg .orow')).length, 2); }
await pg.click('#dlg [data-act=close]'); await pg.fill('#q', '');
// cerca live
await pg.fill('#q', 'nutella'); await pg.waitForSelector('#offres .prod'); assert.match(await pg.textContent('#offres'), /Nutella/);
// lista + calcolo
await pg.click('nav [data-tab=list]');
for (const v of ['spaghetti', 'latte']) { await pg.fill('#newItem', v); await pg.press('#newItem', 'Enter'); }
await pg.click('[data-act=goplan]'); await pg.waitForSelector('.verdict'); t = await txt();
console.log(t.slice(0, 700)); assert.match(t, /Costo totale reale/); assert.match(t, /Supermercato per supermercato/);
await pg.screenshot({ path: '/tmp/claude-0/t/piano.png', fullPage: true });
// mappa
await pg.click('nav [data-tab=map]'); await pg.waitForSelector('.pin.shop'); await pg.waitForSelector('.pin.fuel'); await pg.screenshot({ path: '/tmp/claude-0/t/mappa.png' });
// preferiti, ricette, carte
await pg.click('nav [data-tab=more]'); await pg.click('[data-act=sub][data-v=recipes]'); await pg.click('[data-act=sub][data-v="recipe:carbonara"]'); await pg.click('[data-act=recipeadd]');
await pg.click('nav [data-tab=more]'); await pg.click('[data-act=sub][data-v=cards]'); await pg.click('[data-act=cardadd]'); await pg.fill('#cardForm [name=chain]', 'Conad'); await pg.fill('#cardForm [name=number]', '1234567890128'); await pg.click('#cardForm [type=submit]'); await pg.click('[data-act=cardshow]'); await pg.waitForSelector('#bc rect, #bc g, #bc path'); await pg.click('#dlg [data-act=close]');
console.log('ERRORI:', errs); assert.equal(errs.length, 0, errs.join('\n'));
await b.close(); srv.close(); console.log('BROWSER OK');
