// Prezzi inseriti dalla community su Open Prices (Open Food Facts) per l'Italia, collegati al codice a barre.
// Non blocca mai l'aggiornamento: se qualcosa va storto tiene i dati precedenti.
import fs from 'node:fs';

const cfg = JSON.parse(fs.readFileSync('config.json', 'utf8'));
const op = cfg.openPrices || {};
if (op.enabled === false) { console.log('Open Prices disattivato: salto.'); process.exit(0); }

const BASE = process.env.OP_BASE || 'https://prices.openfoodfacts.org';
const CHAINS = [
  ["Conad", /conad|spazio conad|margherita/i],
  ["Coop", /\bcoop\b|ipercoop|superstore coop|unicoop|novacoop|coop alleanza|coop lombardia|coop liguria|coop centro/i],
  ["Esselunga", /esselunga/i],
  ["Lidl", /lidl/i],
  ["Eurospin", /eurospin/i],
  ["MD", /^md\b|\bmd\b|md discount|md spa/i],
  ["Carrefour", /carrefour/i],
  ["Pam", /\bpam\b|panorama|pam local/i],
  ["Penny", /penny/i],
  ["Aldi", /\baldi\b/i],
  ["Despar", /despar|eurospar|interspar/i],
  ["Todis", /todis/i],
  ["Tigre", /\btigre\b/i],
  ["Famila", /famila/i],
  ["Bennet", /bennet/i],
  ["Dok", /\bdok\b/i],
  ["Sigma", /sigma/i],
  ["Crai", /\bcrai\b/i],
  ["In's", /\bin'?s\b/i],
  ["Elite", /\belite\b/i],
  ["Simply", /simply/i],
  ["Iperal", /iperal/i],
  ["Tigros", /tigros/i],
  ["Ld Market", /ld market/i],
  ["Prix", /\bprix\b/i],
  ["Sole365", /sole ?365/i],
  ["Oasi", /\boasi\b/i],
  ["Dipiù", /di ?pi[uù]\b/i],
  ["A&O", /\ba&o\b|a e o/i],
  ["Sidis", /sidis/i],
  ["Il Gigante", /il gigante|\bgigante\b/i],
  ["Ekom", /\bekom\b/i],
  ["Italmark", /italmark/i],
  ["Cadoro", /cadoro/i],
  ["Gros", /\bgros\b/i],
  ["Migross", /migross/i],
  ["Superconti", /superconti/i],
  ["Paghi Poco", /paghi ?poco/i],
  ["Decò", /\bdec[oò]\b/i],
  ["Gulliver", /gulliver/i],
  ["Bi1", /\bbi1\b/i],
  ["Basko", /basko/i],
  ["Alì", /\bal[iì]\b|alìper/i],
  ["Max Market", /max market/i],
  ["Unes", /\bunes\b|\bu2\b|viaggiator goloso/i],
  ["Lombardini", /lombardini/i],
  ["NaturaSì", /natura ?s[iì]/i],
  ["Tuodì", /tuod[iì]/i],
  ["Sisa", /\bsisa\b/i],
  ["Maxì", /\bmax[iì]\b/i],
  ["Interdis", /interdis/i],
  ["Mercatò", /mercat[oò]/i],
  ["Pewex", /pewex/i],
  ["Il Centro", /il centro/i],
  ["Dimar", /dimar/i],
  ["Maiora", /maiora/i],
  ["Il Lando", /il lando/i],
  ["Pellicano", /pellicano/i],
];
const chainOf = (s) => (CHAINS.find(([, re]) => re.test(s || '')) || [])[0] || (String(s || '').trim() || null);
const since = new Date(Date.now() - 45 * 864e5).toLocaleDateString('sv-SE');

try {
  const offers = [];
  for (let page = 1; page <= 5000; page++) { // nessun taglio: leggo tutte le pagine disponibili
    const url = `${BASE}/api/v1/prices?currency=EUR&date__gte=${since}&order_by=-date&size=100&page=${page}&include_product=true&include_location=true`;
    const res = await fetch(url, { headers: { 'user-agent': 'SpesaSmart/2.0' } });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const j = await res.json();
    for (const p of j.items || []) {
      const loc = p.location || {}, prod = p.product || {};
      if ((loc.osm_address_country_code || '').toUpperCase() !== 'IT') continue;
      const chain = chainOf(loc.osm_name || loc.osm_brand);
      const name = prod.product_name;
      if (!chain || !name || !(p.price > 0)) continue;
      const qty = Number(prod.product_quantity) || undefined;
      const unit = String(prod.product_quantity_unit || 'g').toLowerCase();
      offers.push({ chain, name, generic: name.toLowerCase(), brand: (prod.brands || '').split(',')[0].trim(), category: 'altro', price: p.price, qty, unit: ['g', 'kg', 'ml', 'l'].includes(unit) ? unit : 'g', promo: !!p.price_is_discounted, source: 'openprices', pid: p.product_code || undefined, validFrom: p.date, city: loc.osm_address_city || undefined });
    }
    if (!(j.items || []).length || page >= (j.pages || 1)) break;
  }
  // lo stesso prodotto nella stessa catena e citta visto piu volte: tengo la rilevazione piu recente (arrivano dalla piu recente)
  const seenK = new Set(), uniq = [];
  for (const o of offers) { const k = [o.chain, o.pid || o.generic, o.city || ''].join('|'); if (seenK.has(k)) continue; seenK.add(k); uniq.push(o); }
  if (uniq.length) fs.writeFileSync('data/openprices.json', JSON.stringify({ updated: new Date().toISOString(), offers: uniq }));
  console.log(`Open Prices: ${uniq.length} prezzi (${offers.length} rilevazioni)`);
} catch (e) {
  console.error('ATTENZIONE Open Prices non aggiornato:', e.message);
}
