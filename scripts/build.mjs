// Ultimo passo del robot: unisce volantini + Open Prices, collega ogni prezzo al prodotto del catalogo
// (marca + nome + formato), trova i ribassi per gli avvisi e calcola i contatori -> data/offers.json, price_drops.json, meta.json
import fs from 'node:fs';
import { createRequire } from 'node:module';
const Planner = createRequire(import.meta.url)('../planner.js');

const today = new Date().toLocaleDateString('sv-SE');
const read = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return d; } };

const STOP = new Set(['di', 'del', 'della', 'dei', 'delle', 'al', 'alla', 'con', 'e', 'in', 'da', 'per', 'il', 'la', 'lo', 'le', 'i', 'un', 'una', 'g', 'kg', 'ml', 'l', 'cl', 'pz', 'gr', 'x', 'conf', 'confezione']);
export const tokens = (s) => Planner.norm(s).split(' ').filter((t) => t && !STOP.has(t) && !/^\d+$/.test(t));
const stemT = (t) => (t.length > 4 ? t.slice(0, -1) : t);

export function parseQty(s) {
  const m = String(s || '').toLowerCase().replace(',', '.').match(/(\d+(?:\.\d+)?)\s*(kg|g|gr|ml|cl|l|pz)\b/);
  if (!m) return null;
  let v = parseFloat(m[1]), u = m[2] === 'gr' ? 'g' : m[2];
  if (u === 'kg') { v *= 1000; u = 'g'; } else if (u === 'l') { v *= 1000; u = 'ml'; } else if (u === 'cl') { v *= 10; u = 'ml'; }
  return { v, u };
}
const offerQty = (o) => (o.qty ? parseQty(`${o.qty} ${o.unit}`) || parseQty(o.name) : parseQty(o.name));

export function buildIndex(catalog) {
  const byBrand = new Map();
  catalog.forEach((p, i) => {
    const b = Planner.norm(p.brand);
    if (!b) return;
    if (!byBrand.has(b)) byBrand.set(b, []);
    byBrand.get(b).push(i);
  });
  return byBrand;
}

/** Trova il prodotto del catalogo che corrisponde all'offerta (stessa marca, stesso nome, stesso formato). */
export function link(o, catalog, byBrand) {
  if (o.pid) return o.pid;
  const b = Planner.norm(o.brand);
  if (!b) return null;
  const cands = byBrand.get(b);
  if (!cands) return null;
  const bt = new Set(tokens(b));
  let want = [...new Set(tokens(o.name).filter((t) => !bt.has(t)).map(stemT))];
  if (!want.length) want = [...new Set(tokens(o.generic).filter((t) => !bt.has(t)).map(stemT))];
  if (!want.length) return null;
  const q = offerQty(o);
  let best = null, bestScore = 0, tie = false;
  for (const i of cands) {
    const p = catalog[i];
    const have = new Set(tokens(p.name).filter((t) => !bt.has(t)).map(stemT));
    if (!have.size) continue;
    const hit = want.filter((t) => have.has(t)).length;
    const recall = hit / want.length, prec = hit / have.size;
    if (recall < 0.8 || prec < 0.4) continue;
    const pq = parseQty(p.qty);
    if (q && pq && (q.u !== pq.u || Math.abs(q.v - pq.v) / q.v > 0.03)) continue; // formato diverso: non e' lo stesso prodotto
    const score = recall + prec * 0.5 - (String(p.code).startsWith('s:') ? 0.01 : 0); // meglio un prodotto vero di una voce "seed"
    if (score > bestScore + 1e-9) { best = p; bestScore = score; tie = false; } else if (Math.abs(score - bestScore) < 1e-9) tie = true;
  }
  return best && !tie ? best.code : null;
}

export const pkeyOf = (o) => (o.pid ? 'ean:' + o.pid : 'g:' + Planner.norm(o.generic || o.name));

function loadCatalog() {
  const idx = read('data/catalog/index.json', null);
  const out = [];
  if (!idx) return { out, total: 0 };
  for (const c of idx.cats) for (const r of read(`data/catalog/${c.id}.json`, [])) out.push({ code: r[0], name: r[1], brand: r[2], qty: r[3], img: r[4] || '', cat: c.id });
  return { out, total: idx.total || out.length };
}

export function main() {
  const prevOffers = read('data/offers.json', { offers: [] }).offers || [];
  const flyers = read('data/flyers.json', { offers: [] });
  const op = read('data/openprices.json', { offers: [] });
  const { out: catalog, total } = loadCatalog();
  const byBrand = buildIndex(catalog);
  const imgBy = new Map(catalog.filter((c) => c.img).map((c) => [c.code, c.img]));

  let all = [...(flyers.offers || []), ...(op.offers || [])].filter((o) => Planner.isValid(o, today));
  all = all.map((o, i) => {
    const pid = link(o, catalog, byBrand);
    const u = Planner.computeUnit(o.price, o.qty, o.unit);
    const r = { ...o, id: `o${i}`, ...(pid ? { pid } : {}), ...(pid && imgBy.get(pid) ? { img: imgBy.get(pid) } : {}) };
    if (u) { r.unitPrice = Math.round(u.unitPrice * 100) / 100; r.per = u.per; }
    return r;
  });

  // ribassi: confronto con il prezzo precedente della stessa catena (o con "prezzo prima" del volantino)
  const prevMin = new Map();
  for (const o of prevOffers) { const k = o.chain + '|' + pkeyOf(o); if (!prevMin.has(k) || o.price < prevMin.get(k)) prevMin.set(k, o.price); }
  const oldDrops = read('data/price_drops.json', { drops: [] }).drops.filter((d) => (Date.parse(today) - Date.parse(d.at)) / 864e5 <= 7);
  const seen = new Set(oldDrops.map((d) => `${d.chain}|${d.pkey}|${d.to}`));
  const drops = [...oldDrops];
  for (const o of all) {
    const k = o.chain + '|' + pkeyOf(o);
    const from = prevMin.has(k) ? prevMin.get(k) : o.oldPrice;
    if (from && o.price <= from * 0.99 && !seen.has(`${k}|${o.price}`)) {
      drops.push({ pkey: pkeyOf(o), name: o.name, brand: o.brand || '', chain: o.chain, from, to: o.price, at: today });
      seen.add(`${k}|${o.price}`);
    }
  }

  // contatori
  const catCodes = new Set(catalog.map((c) => c.code));
  const pidSet = new Set(all.filter((o) => o.pid).map((o) => o.pid));
  const linked = new Set([...pidSet].filter((p) => catCodes.has(p)));
  const extra = pidSet.size - linked.size; // prodotti con prezzo non ancora nel catalogo: li aggiungo al totale
  const standalone = new Set(all.filter((o) => !o.pid).map(pkeyOf));
  const priced = linked.size + extra + standalone.size;
  const totalProducts = total + extra + standalone.size;
  const meta = {
    updated: new Date().toISOString(),
    counts: { total: totalProducts, priced, waiting: Math.max(0, totalProducts - priced), offers: all.length },
    status: read('data/flyer_status.json', {}),
    fuelUpdated: read('data/fuel.json', {}).updated || null,
    catalogUpdated: read('data/catalog/index.json', {}).updated || null,
    catalogStatus: read('data/catalog_status.json', null),
  };
  fs.writeFileSync('data/offers.json', JSON.stringify({ updated: meta.updated, offers: all }));
  fs.writeFileSync('data/price_drops.json', JSON.stringify({ updated: meta.updated, drops }));
  fs.writeFileSync('data/meta.json', JSON.stringify(meta, null, 1));
  console.log(`Build: ${all.length} prezzi (${linked.size} collegati al catalogo), ${drops.length} ribassi, prodotti ${totalProducts} (con prezzo ${priced})`);
}

if (process.argv[1] && process.argv[1].endsWith('build.mjs')) main();
