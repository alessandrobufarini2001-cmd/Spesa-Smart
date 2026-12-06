// SPERIMENTALE: prezzi inseriti dalla community su Open Prices (Open Food Facts) per l'Italia.
// Attivo solo se in config.json "openPrices.enabled" è true. Non blocca mai l'aggiornamento.
import fs from 'node:fs';

const cfg = JSON.parse(fs.readFileSync('config.json', 'utf8'));
const op = cfg.openPrices || {};
if (!op.enabled) { console.log('Open Prices disattivato: salto.'); process.exit(0); }

const CHAINS = [['Conad', /conad/i], ['Coop', /\bcoop\b/i], ['Esselunga', /esselunga/i], ['Lidl', /lidl/i], ['Eurospin', /eurospin/i], ['MD', /^md\b/i], ['Carrefour', /carrefour/i], ['Pam', /\bpam\b/i], ['Penny', /penny/i], ['Aldi', /\baldi\b/i], ['Despar', /despar|eurospar|interspar/i], ['Todis', /todis/i]];
const chainOf = (s) => (CHAINS.find(([, re]) => re.test(s || '')) || [])[0] || null;
const since = new Date(Date.now() - 45 * 864e5).toLocaleDateString('sv-SE');

try {
  const offers = [];
  for (let page = 1; page <= 20; page++) {
    const url = `https://prices.openfoodfacts.org/api/v1/prices?currency=EUR&date__gte=${since}&order_by=-date&size=100&page=${page}&include_product=true&include_location=true`; // include_*: dati prodotto/negozio annidati
    const res = await fetch(url, { headers: { 'user-agent': 'SpesaSmart/1.0' } });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const j = await res.json();
    for (const p of j.items || []) {
      const loc = p.location || {}, prod = p.product || {};
      if ((loc.osm_address_country_code || '').toUpperCase() !== 'IT') continue;
      if (op.city && !String(loc.osm_address_city || '').toLowerCase().includes(op.city.toLowerCase())) continue;
      const chain = chainOf(loc.osm_name);
      const name = prod.product_name;
      if (!chain || !name || !(p.price > 0)) continue;
      const qty = Number(prod.product_quantity) || undefined;
      const unit = String(prod.product_quantity_unit || 'g').toLowerCase();
      offers.push({ chain, name, generic: name.toLowerCase(), brand: prod.brands || '', category: 'altro', price: p.price, qty, unit: ['g', 'kg', 'ml', 'l'].includes(unit) ? unit : 'g', promo: !!p.price_is_discounted, source: 'openprices', validFrom: p.date });
    }
    if (!(j.items || []).length || page >= (j.pages || 1)) break;
  }
  fs.writeFileSync('data/openprices.json', JSON.stringify({ updated: new Date().toISOString(), offers }, null, 1));
  console.log(`Open Prices: ${offers.length} prezzi`);
} catch (e) {
  console.error('ATTENZIONE Open Prices non aggiornato:', e.message);
}
