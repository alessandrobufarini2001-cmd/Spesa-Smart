// Prova l'intero robot notturno con server e file finti (nessuna rete vera)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const execFileP = promisify(execFile);

const SRC = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ss-'));
for (const d of ['scripts', 'data', 'data/catalog', 'data/stations']) fs.mkdirSync(path.join(tmp, d), { recursive: true });
for (const f of fs.readdirSync(path.join(SRC, 'scripts'))) fs.copyFileSync(path.join(SRC, 'scripts', f), path.join(tmp, 'scripts', f));
fs.copyFileSync(path.join(SRC, 'planner.js'), path.join(tmp, 'planner.js'));
fs.copyFileSync(path.join(SRC, 'data/seed_brands.json'), path.join(tmp, 'data/seed_brands.json'));
for (const f of ['flyers.json', 'offers.json', 'price_drops.json', 'fuel.json', 'flyer_status.json', 'meta.json']) fs.copyFileSync(path.join(SRC, 'data', f), path.join(tmp, 'data', f));
const run = async (script, env = {}) => { const r = await execFileP('node', ['scripts/' + script], { cwd: tmp, env: { ...process.env, ...env }, encoding: 'utf8', timeout: 60000 }); return r.stdout + r.stderr; };
const J = (f) => JSON.parse(fs.readFileSync(path.join(tmp, f), 'utf8'));

// ---------- catalogo (dump Open Food Facts finto) ----------
const H = ['code', 'product_name', 'quantity', 'brands', 'categories_tags', 'countries_tags', 'image_front_small_url'];
const rows = [
  ['8001234567890', 'Ricottine', '200 g', 'Vallelata', 'en:dairies,en:cheeses', 'en:italy', 'https://images.openfoodfacts.org/images/products/800/123/456/7890/front_it.5.200.jpg'],
  ['8009999999991', 'Spaghetti n.5', '500 g', 'Tre Mulini', 'en:pastas', 'en:italy', ''],
  ['3000000000001', 'Soup', '1 kg', 'Foo', 'en:soups', 'en:france', ''],
  ['abc', 'Codice rotto', '', '', 'en:meats', 'en:italy', ''],
  ['8001234567890', 'Doppione', '', '', 'en:dairies', 'en:italy', ''],
  ['8005555555555', 'Latte intero UHT', '1 l', 'Granarolo', 'en:dairies,en:milks', 'en:italy,en:france', ''],
  ['8006666666666', 'Prosciutto cotto', '100 g', 'Aia', 'en:meats,en:hams', 'en:italy', ''],
];
fs.writeFileSync(path.join(tmp, 'off.csv'), [H.join('\t'), ...rows.map((r) => r.join('\t'))].join('\n'));
let out = await run('catalog.mjs', { OFF_FILE: path.join(tmp, 'off.csv'), CATALOG_MAX_AGE_DAYS: '0' });
const idx = J('data/catalog/index.json');
assert.equal(idx.total, 4 + 32, 'prodotti OFF italiani (4) + voci seed (32: "Spaghetti Tre Mulini" gia presente su OFF)');
const lat = J('data/catalog/latticini.json');
assert.deepEqual(lat.map((r) => r[0]).sort(), ['8001234567890', '8005555555555']);
assert.equal(lat.find((r) => r[0] === '8001234567890')[4], '800/123/456/7890/front_it.5.200.jpg', 'prefisso immagine accorciato');
assert.ok(J('data/catalog/salumi.json').some((r) => r[0] === '8006666666666'), 'prosciutto -> salumi');
assert.ok(J('data/catalog/salumi.json').some((r) => r[1].includes('San Daniele')), 'seed salumi Amo Essere Eccellente');
assert.ok(J('data/catalog/pasta.json').some((r) => r[1] === 'Penne rigate Tre Mulini Bronzo'), 'seed pasta Tre Mulini Bronzo');

// ---------- carburanti ----------
fs.mkdirSync(path.join(tmp, 'fuelsrv'));
fs.writeFileSync(path.join(tmp, 'fuelsrv/anagrafica_impianti_attivi.csv'), `Estrazione del 2026-12-05
idImpianto|Gestore|Bandiera|Tipo Impianto|Nome Impianto|Indirizzo|Comune|Provincia|Latitudine|Longitudine
1|A|Eni|Stradale|Eni 1|Via Roma 1|Roma|RM|41.9|12.5
2|B|Q8|Stradale|Q8 2|Via Po 2|Roma|RM|41.91|12.51
3|C|Ip|Stradale|Ip 3|Via Dante 3|Ancona|AN|43.6|13.5
4|D|Tamoil|Stradale|T 4|Via X|Nulla|XX|0|0
`);
fs.writeFileSync(path.join(tmp, 'fuelsrv/prezzo_alle_8.csv'), `Estrazione del 2026-12-05
idImpianto|descCarburante|prezzo|isSelf|dtComu
1|Benzina|1.700|1|2026-12-05
1|Benzina|1.800|0|2026-12-05
2|Benzina|1.750|1|2026-12-05
2|Gasolio|1.600|1|2026-12-05
3|Benzina|1.650|1|2026-12-05
3|Blue Super|1.900|1|2026-12-05
4|Benzina|1.500|1|2026-12-05
`);
let fuelSrv = http.createServer((req, res) => { try { res.end(fs.readFileSync(path.join(tmp, 'fuelsrv', path.basename(req.url)))); } catch (e) { res.statusCode = 404; res.end(); } }).listen(0);
await new Promise((r) => fuelSrv.once('listening', r));
await run('fuel.mjs', { FUEL_BASE: `http://localhost:${fuelSrv.address().port}/` });
fuelSrv.close();
const fuel = J('data/fuel.json');
assert.equal(fuel.byProvince.RM.benzina, 1.725);
assert.equal(fuel.byProvince.AN.benzina, 1.65);
assert.ok(!fuel.byProvince.XX, 'coordinate sbagliate scartate');
const rm = J('data/stations/RM.json');
assert.equal(rm.length, 2);
assert.equal(rm.find((s) => s.id === '1').pr.benzina, 1.7, 'preferisce il self');

// ---------- volantini (Gemini finto) ----------
const gOffers = [
  { name: 'Ricottine Vallelata 200 g', brand: 'Vallelata', generic: 'ricottine', category: 'latticini', price: '0,89', oldPrice: 1.19, qty: 200, unit: 'g', validFrom: '2026-12-01', validTo: '2099-12-20', loyalty: false },
  { name: 'Spaghetti Tre Mulini 500 g', brand: 'Tre Mulini', generic: 'pasta spaghetti', category: 'pasta', price: 0.79, qty: 500, unit: 'g', validTo: '2099-12-20', loyalty: true },
  { name: 'Scaduto', generic: 'x', price: 1, unit: 'pz', validTo: '2026-01-01' },
  { name: 'Senza prezzo', price: null },
];
let truncated = false;
const srv = http.createServer((req, res) => {
  if (req.url === '/vol') return res.end('<a href="/f/vol-2026.pdf?x=1&amp;y=2">scarica</a>');
  if (req.url === '/testo') return res.end('<html><body>' + 'Prodotto in offerta 1,99 € '.repeat(120) + '</body></html>');
  if (req.url.startsWith('/f/')) return res.end(Buffer.from('%PDF-1.4 finto'));
  if (req.url.includes(':generateContent')) {
    res.setHeader('content-type', 'application/json');
    let txt = '```json\n' + JSON.stringify(gOffers) + '\n```';
    if (truncated) txt = JSON.stringify(gOffers).slice(0, -40); // risposta troncata a meta
    return res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: txt }] } }] }));
  }
  res.statusCode = 404; res.end();
}).listen(0);
await new Promise((r) => srv.once('listening', r));
const port = srv.address().port;
const cfg = { flyers: [
  { id: 'Conad Lazio', enabled: true, chain: 'Conad', areas: ['Lazio'], pageUrl: `http://localhost:${port}/vol` },
  { id: 'Testo', enabled: true, chain: 'Lidl', pageUrl: `http://localhost:${port}/testo`, screenshots: false },
  { id: 'Rotto', enabled: true, chain: 'Penny', pageUrl: `http://localhost:${port}/nonesiste`, screenshots: false },
], openPrices: { enabled: false } };
fs.writeFileSync(path.join(tmp, 'config.json'), JSON.stringify(cfg));
// ora uso Node con un wrapper perche i test girano veloci (niente attese tra volantini)
const fast = fs.readFileSync(path.join(tmp, 'scripts/flyers.mjs'), 'utf8').replace('await sleep(5000)', 'await sleep(0)').replace('attempt * 20000', 'attempt * 10');
fs.writeFileSync(path.join(tmp, 'scripts/flyers.mjs'), fast);
out = await run('flyers.mjs', { GEMINI_API_KEY: 'x', GEMINI_BASE: `http://localhost:${port}` });
let fl = J('data/flyers.json');
assert.equal(fl.offers.filter((o) => o.chain === 'Conad').length, 2, 'scaduto e senza prezzo scartati');
assert.equal(fl.offers.filter((o) => o.chain === 'Lidl').length, 2, 'letto dal testo della pagina');
const rico = fl.offers.find((o) => o.generic === 'ricottine' && o.chain === 'Conad');
assert.equal(rico.price, 0.89); assert.deepEqual(rico.areas, ['Lazio']);
assert.equal(fl.offers.find((o) => o.generic === 'pasta spaghetti' && o.chain === 'Conad').loyalty, true);
let st = J('data/flyer_status.json');
assert.equal(st['Conad Lazio'].ok, true); assert.equal(st['Conad Lazio'].how, 'PDF');
assert.equal(st.Testo.how, 'testo della pagina');
assert.equal(st.Rotto.ok, false);

// risposta troncata: recupero parziale
truncated = true;
out = await run('flyers.mjs', { GEMINI_API_KEY: 'x', GEMINI_BASE: `http://localhost:${port}` });
st = J('data/flyer_status.json');
assert.equal(st['Conad Lazio'].ok, true, 'JSON troncato recuperato');
truncated = false;

// ---------- build: collegamento al catalogo, ribassi, contatori ----------
out = await run('build.mjs');
let offers = J('data/offers.json').offers;
const ric = offers.find((o) => o.generic === 'ricottine');
assert.equal(ric.pid, '8001234567890', 'Ricottine Vallelata 200 g collegata al barcode');
const spa = offers.find((o) => o.generic === 'pasta spaghetti');
assert.equal(spa.pid, '8009999999991', 'Spaghetti Tre Mulini collegato (marca+nome+formato)');
let meta = J('data/meta.json');
assert.equal(meta.counts.priced, 2, 'Conad e Lidl hanno gli stessi 2 prodotti: contati una volta sola');
assert.equal(meta.counts.total, 4 + 32);
assert.equal(meta.counts.offers, 4);
assert.equal(meta.counts.waiting, meta.counts.total - meta.counts.priced);
let drops = J('data/price_drops.json').drops;
assert.ok(drops.some((d) => d.chain === 'Conad' && d.from === 1.19 && d.to === 0.89), 'ribasso da "prezzo prima"');

// secondo giro: il prezzo scende ancora -> nuovo avviso, il precedente resta
gOffers[0].price = 0.69; gOffers[0].oldPrice = null;
await run('flyers.mjs', { GEMINI_API_KEY: 'x', GEMINI_BASE: `http://localhost:${port}` });
await run('build.mjs');
drops = J('data/price_drops.json').drops;
assert.ok(drops.some((d) => d.chain === 'Conad' && d.from === 0.89 && d.to === 0.69), 'ribasso rispetto alla notte prima');
srv.close();
console.log('Tutti i test del robot sono passati');
fs.rmSync(tmp, { recursive: true, force: true });
