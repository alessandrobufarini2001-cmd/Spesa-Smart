// Prova l'app nel browser con dati e servizi esterni finti
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http';
import { createRequire } from 'node:module'; import assert from 'node:assert/strict';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
const SRC = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ssb-')); fs.cpSync(SRC, tmp, { recursive: true, filter: (s) => !/node_modules|\.zip/.test(s) });
const W = (f, o) => { fs.mkdirSync(path.dirname(path.join(tmp, f)), { recursive: true }); fs.writeFileSync(path.join(tmp, f), JSON.stringify(o)); };
const today = new Date().toLocaleDateString('sv-SE'), to = '2099-01-01';
const off = (id, chain, name, brand, price, extra = {}) => ({ id, chain, name, generic: name.toLowerCase(), brand, price, qty: 500, unit: 'g', validTo: to, promo: true, source: 'flyer', category: 'pasta', ...extra });
W('data/offers.json', { offers: [off('6', 'Conad', 'Nutella', 'Ferrero', 3.2, { pid: '3017620422003', loyalty: true, oldPrice: 4.5, qty: 450, category: 'dolci' }), off('1', 'Eurospin', 'Spaghetti Tre Mulini', 'Tre Mulini', 0.69, { pid: '8009999999991', oldPrice: 0.99 }), off('2', 'Conad', 'Spaghetti Barilla', 'Barilla', 1.39, { pid: '8076800195057' }), off('3', 'Lidl', 'Spaghetti Combino', 'Combino', 0.89), off('4', 'Eurospin', 'Latte intero', 'Latte', 1.1, { qty: 1, unit: 'l', category: 'latticini' }), off('5', 'Conad', 'Latte intero', 'Granarolo', 1.15, { qty: 1, unit: 'l', category: 'latticini' })] });
W('data/price_drops.json', { drops: [{ pkey: 'ean:8009999999991', name: 'Spaghetti Tre Mulini', chain: 'Eurospin', from: 0.99, to: 0.69, at: today }] });
W('data/meta.json', { updated: new Date().toISOString(), counts: { total: 36, priced: 5, waiting: 31, offers: 5 }, status: { Eurospin: { ok: true, count: 2, how: 'pdf' }, Lidl: { ok: false, error: 'bloccato' } } });
W('data/fuel.json', { updated: new Date().toISOString(), national: { benzina: 1.8, gasolio: 1.7 }, byProvince: { RM: { benzina: 1.75 } } });
W('data/stations/RM.json', [{ id: '1', n: 'Q8', b: 'Q8', a: 'Via Roma, Roma', p: 'RM', lat: 41.9, lon: 12.5, pr: { benzina: 1.7 } }]);
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/json' };
const srv = http.createServer((q, r) => { let f = path.join(tmp, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html'; if (!fs.existsSync(f)) { r.statusCode = 404; return r.end(); } r.setHeader('content-type', mime[path.extname(f)] || 'application/octet-stream'); r.end(fs.readFileSync(f)); });
await new Promise((ok) => srv.listen(0, ok)); const base = 'http://127.0.0.1:' + srv.address().port + '/';
const HOME = { lat: 41.9, lon: 12.5 };
const el = (name, chain, dLat, dLon) => ({ type: 'node', lat: HOME.lat + dLat, lon: HOME.lon + dLon, tags: { name, brand: chain, shop: 'supermarket' } });
fs.writeFileSync(tmp + '/config.js', "window.SPESA_CONFIG={supabaseUrl:'https://mock.supabase.co',supabaseAnonKey:'anon',googleLogin:true};");
const DB = {}; let logins = 0;
const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 390, height: 800 }, deviceScaleFactor: 2 }); const pg = await ctx.newPage();
const errs = []; pg.on('pageerror', (e) => errs.push(e.message)); pg.on('console', (m) => m.type() === 'error' && !/404|Failed to load resource/.test(m.text()) && errs.push(m.text()));
const jwt = (id) => 'x.' + Buffer.from(JSON.stringify({ sub: id, role: 'authenticated', exp: 4e9 })).toString('base64url') + '.y';
const sess = (email) => ({ access_token: jwt('u-' + email), token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'r-' + email, user: { id: 'u-' + email, email, aud: 'authenticated', role: 'authenticated', user_metadata: { name: email.split('@')[0] }, app_metadata: {}, created_at: '2020-01-01' } });
await pg.route(/^https?:\/\/(?!127\.0\.0\.1)/, async (r) => { const u = r.request().url(); const rq = r.request();
  if (/mock\.supabase/.test(u)) {
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (rq.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
    if (/auth\/v1\/token/.test(u)) { logins++; const body = JSON.parse(rq.postData() || '{}'); if (body.password === 'sbagliata') return r.fulfill({ status: 400, headers: cors, json: { error_description: 'Invalid login credentials', msg: 'Invalid login credentials' } }); if (body.refresh_token) return r.fulfill({ headers: cors, json: sess(body.refresh_token.slice(2)) }); return r.fulfill({ headers: cors, json: sess(body.email) }); }
    if (/auth\/v1\/user/.test(u)) { const id = (rq.headers().authorization || '').match(/x\.(.*)\.y/); const sub = id ? JSON.parse(Buffer.from(id[1], 'base64url')).sub : 'u-x'; return r.fulfill({ headers: cors, json: sess(sub.slice(2)).user }); }
    if (/rest\/v1\/user_data/.test(u)) {
      const sub = JSON.parse(Buffer.from(((rq.headers().authorization || '').match(/x\.(.*)\.y/) || [, 'e30'])[1], 'base64url')).sub;
      if (rq.method() === 'POST') { let j = JSON.parse(rq.postData()); if (Array.isArray(j)) j = j[0]; console.log('PUSH', rq.method(), u.slice(-60), Object.keys(j)); DB[j.user_id] = j.data; return r.fulfill({ status: 201, headers: cors, body: '' }); }
      if (!DB[sub]) return r.fulfill({ status: 406, headers: cors, json: { code: 'PGRST116', details: 'The result contains 0 rows', message: 'x' } });
      return r.fulfill({ headers: cors, json: { data: DB[sub] } });
    }
    if (/rest\/v1\/corrections/.test(u) && rq.method() === 'POST') { const j = JSON.parse(rq.postData()); logins += 0; DB.__corr = j; return r.fulfill({ status: 201, headers: cors, json: Object.assign({ id: 7 }, j) }); }
    return r.fulfill({ headers: cors, json: [] });
  }
  if (/overpass/.test(u)) return r.fulfill({ json: { elements: [el('Conad Vicino', 'Conad', 0.005, 0.0), el('Eurospin Lontano', 'Eurospin', 0.06, 0.03), el('Lidl Medio', 'Lidl', 0.02, 0.02)] } });
  if (/nominatim.*search/.test(u)) return r.fulfill({ json: [{ lat: String(HOME.lat), lon: String(HOME.lon), display_name: 'Roma, Lazio, Italia', address: { city: 'Roma', state: 'Lazio', 'ISO3166-2-lvl6': 'IT-RM' } }] });
  if (/nominatim.*reverse/.test(u)) return r.fulfill({ json: { address: { city: 'Roma', state: 'Lazio', 'ISO3166-2-lvl6': 'IT-RM' } } });
  if (/openfoodfacts.*search/.test(u)) return r.fulfill({ json: { products: [{ code: '3017620422003', product_name: 'Nutella', brands: 'Ferrero', quantity: '450 g', categories_tags: ['en:chocolate'] }] } });
  return r.fulfill({ status: 404, body: '' }); });

await pg.goto(base); await pg.waitForSelector('#gate .gate-card');
const txt = async () => (await pg.textContent('#view')).replace(/\s+/g, ' ');
// 8) login obbligatorio, errore password, accesso, resta collegato
assert.ok(await pg.isVisible('#gate'));
await pg.fill('#authForm [name=email]', 'anna@test.it'); await pg.fill('#authForm [name=password]', 'sbagliata'); await pg.click('#authForm [type=submit]');
await pg.waitForSelector('#authErr:not([hidden])'); assert.match(await pg.textContent('#authErr'), /non corrette/);
await pg.fill('#authForm [name=password]', 'giusta123'); await pg.click('#authForm [type=submit]');
await pg.waitForSelector('#gate', { state: 'hidden' }); assert.match(await txt(), /Ciao anna/);
// impostazioni: posizione + auto
await pg.click('nav [data-tab=more]'); await pg.click('[data-act=sub][data-v=settings]'); await pg.fill('#addr', 'Roma'); await pg.click('[data-act=geosearch]'); await pg.click('[data-act=geopick]');
await pg.fill('[data-set=kml]', '10'); await pg.dispatchEvent('[data-set=kml]', 'change'); await pg.fill('[data-set=carName]', 'Panda'); await pg.dispatchEvent('[data-set=carName]', 'change');
await pg.fill('[data-set=budget]', '3'); await pg.dispatchEvent('[data-set=budget]', 'change');
// 10) preferito: avviso solo su preferiti
await pg.click('nav [data-tab=prices]'); await pg.fill('#q', 'tre mulini'); await pg.click('#results [data-act=fav]'); await pg.fill('#q', '');
await pg.click('nav [data-tab=home]'); assert.match(await txt(), /Spaghetti Tre Mulini.*scesa da/);
assert.equal(((await txt()).match(/scesa da/g) || []).length, 1);
// 7) carta fedeltà: Nutella con carta 3,20 / senza 4,50
await pg.click('nav [data-tab=prices]'); await pg.fill('#q', 'nutella');
let t = await txt(); assert.match(t, /4,50/); assert.doesNotMatch(t, /3,20 €/);
await pg.click('nav [data-tab=more]'); await pg.click('[data-act=sub][data-v=cards]'); await pg.click('[data-act=cardadd]'); await pg.fill('#cardForm [name=chain]', 'Conad'); await pg.fill('#cardForm [name=number]', '2001234567893'); await pg.fill('#cardForm [name=points]', '120'); await pg.fill('#cardForm [name=perks]', '5 euro a 1000 punti'); await pg.click('#cardForm [type=submit]');
t = await txt(); assert.match(t, /Conad/); assert.match(t, /120 punti/);
await pg.click('[data-act=cardshow]'); await pg.waitForSelector('#bc rect, #bc path, #bc g'); await pg.screenshot({ path: '/tmp/claude-0/t/carta.png' }); await pg.click('#dlg [data-act=close]');
await pg.click('nav [data-tab=prices]'); await pg.fill('#q', 'nutella'); t = await txt(); assert.match(t, /3,20/);
// 9) ricette 2 persone
await pg.click('nav [data-tab=more]'); await pg.click('[data-act=sub][data-v=recipes]'); await pg.click('[data-act=sub][data-v="recipe:carbonara"]'); await pg.click('[data-act=servings][data-v="2"]'); await pg.click('[data-act=recipeadd]');
await pg.screenshot({ path: '/tmp/claude-0/t/ricetta.png' });
await pg.click('nav [data-tab=list]'); t = await txt(); assert.match(t, /spaghetti|guanciale/i); assert.match(t, /Servono/);
// 11) budget + 1) piano con carta
await pg.click('[data-act=goplan]'); await pg.waitForSelector('.verdict'); t = await txt(); assert.match(t, /Budget/); assert.match(t, /Sei oltre|Rientri/);
await pg.screenshot({ path: '/tmp/claude-0/t/piano2.png', fullPage: true });
// correzione prezzo
await pg.click('nav [data-tab=prices]'); await pg.click('#fab'); await pg.fill('#reportForm [name=name]', 'Ricottine Vallelata'); await pg.fill('#reportForm [name=chain]', 'Conad'); await pg.fill('#reportForm [name=price]', '1.49'); await pg.fill('#reportForm [name=qty]', '200'); await pg.click('#reportForm [type=submit]');
await pg.waitForSelector('#reportForm', { state: 'hidden' }); assert.equal(DB.__corr.price, 1.49);
// 6) mappa: clic su un punto -> distanza e benzina
await pg.click('nav [data-tab=map]'); await pg.waitForSelector('.pin.shop'); await pg.click('.pin.shop >> nth=0'); await pg.waitForSelector('.leaflet-popup'); assert.match(await pg.textContent('.leaflet-popup'), /Benzina andata e ritorno/);
await pg.click('.pin.fuel'); await pg.click('.leaflet-popup [data-act=fuelrep]'); await pg.fill('#fuelForm [name=price]', '1.599'); await pg.click('#fuelForm [type=submit]');
await pg.waitForFunction(() => document.querySelector('.pin.fuel.rep') && /1,60|1,59/.test(document.querySelector('.pin.fuel.rep').textContent)); assert.equal(DB.__corr.unit, 'l'); assert.match(DB.__corr.pkey, /^fuel:1:benzina$/);
await pg.fill('#mapq', 'Roma'); await pg.click('[data-act=mapsearch]'); await pg.waitForTimeout(500);
// dati salvati nel cloud, poi ricarico: resto collegato e ritrovo tutto
await pg.waitForTimeout(2000); console.log('DB', Object.keys(DB), JSON.stringify(DB['u-anna@test.it']||{}).slice(0,200)); assert.ok(DB['u-anna@test.it'] && DB['u-anna@test.it'].list.length > 0, 'dati non salvati nel cloud');
await pg.reload(); await pg.waitForSelector('.counters'); assert.ok(!(await pg.isVisible('#gate'))); await pg.click('nav [data-tab=list]'); assert.match(await txt(), /Servono/);
// utente diverso: non vede i dati di Anna
await pg.click('nav [data-tab=more]'); await pg.click('[data-act=sub][data-v=account]'); await pg.click('[data-act=logout]'); await pg.waitForSelector('#gate .gate-card', { state: 'visible' });
await pg.fill('#authForm [name=email]', 'luca@test.it'); await pg.fill('#authForm [name=password]', 'giusta123'); await pg.click('#authForm [type=submit]'); await pg.waitForSelector('#gate', { state: 'hidden' });
await pg.click('nav [data-tab=list]'); t = await txt(); assert.match(t, /La lista è vuota/);
await pg.click('nav [data-tab=more]'); await pg.click('[data-act=sub][data-v=cards]'); assert.match(await txt(), /Nessuna carta/);
console.log('ERRORI:', errs); assert.equal(errs.length, 0, errs.join('\n'));
await b.close(); srv.close(); console.log('BROWSER2 OK');
