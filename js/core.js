'use strict';
/* ============ utilita ============ */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nf = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' });
const eur = (n) => (n == null || isNaN(n) ? '—' : nf.format(n));
const num1 = (n) => Number(n).toFixed(1).replace('.', ',');
const TODAY = new Date().toLocaleDateString('sv-SE');
const dmy = (iso) => (iso ? iso.split('-').reverse().slice(0, 2).join('/') : '');
const dtIt = (iso) => (iso ? new Date(iso).toLocaleString('it-IT', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : '');
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const uid = () => Math.random().toString(36).slice(2, 10);
const norm = (s) => Planner.norm(s);
const CFG = window.SPESA_CONFIG || {};
const MIN_CONFIRMS = 2; // conferme di altri utenti perche' una correzione conti nei calcoli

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
const chainOf = (s) => { s = String(s || ''); for (const [n, re] of CHAINS) if (re.test(s)) return n; return null; };
const CAT_ICON = { latticini: '🧀', salumi: '🥓', carne: '🥩', pesce: '🐟', frutta: '🍎', verdura: '🥬', pane: '🍞', pasta: '🍝', colazione: '🥣', dolci: '🍫', bevande: '🥤', surgelati: '🧊', dispensa: '🫒', igiene: '🧴', casa: '🫒', altro: '🛒' };
const SRC = { flyer: 'Volantino', openprices: 'Open Prices', manual: 'Tuo', community: 'Segnalazione' };
const FUELS = ['benzina', 'gasolio', 'gpl', 'metano'];

/* ============ stato salvato (su questo telefono, e nel tuo account se hai fatto login) ============ */
const KEY = 'spesasmart.v2';
const freshState = () => ({ list: [], fav: {}, cards: [], photos: {}, manual: [], manualStores: [], fuelLocal: {}, seenDrops: '', settings: { home: null, radiusKm: 5, kml: 14, carName: '', fuelType: 'benzina', fuelOverride: null, maxStops: 2, theme: 'auto', accent: null, budget: null, region: '', province: '', city: '' }, storesCache: null });
let P = freshState();
function loadState() {
  let raw = null;
  try { raw = JSON.parse(localStorage.getItem(KEY) || 'null') || JSON.parse(localStorage.getItem('spesasmart.v1') || 'null'); } catch (e) { raw = null; }
  P = Object.assign(freshState(), raw || {});
  P.settings = Object.assign(freshState().settings, (raw && raw.settings) || {});
  if (raw && raw.settings && raw.settings.consumption && !raw.settings.kml) P.settings.kml = Math.round((100 / raw.settings.consumption) * 10) / 10; // dalla v1: litri/100km -> km/l
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(P)); } catch (e) { /* memoria piena o bloccata */ }
  if (typeof Cloud !== 'undefined') Cloud.schedule();
}
const syncable = () => { const { photos, storesCache, ...rest } = P; return rest; };
const S = { tab: 'home', sub: null, q: '', fChain: '', fPromo: false, view: 'priced', cat: '', page: 1, open: new Set(), plan: null, planBusy: false, planErr: '', geo: [], offRes: null, offBusy: false, loadAll: false };

/* ============ tema e colori ============ */
function applyTheme() {
  const r = document.documentElement; const s = P.settings;
  if (s.theme === 'light' || s.theme === 'dark') r.dataset.theme = s.theme; else delete r.dataset.theme;
  if (/^#[0-9a-f]{6}$/i.test(s.accent || '')) {
    const n = parseInt(s.accent.slice(1), 16); const lum = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
    r.style.setProperty('--accent', s.accent); r.style.setProperty('--accent-ink', lum > 0.5 ? '#10201a' : '#ffffff');
  } else { r.style.removeProperty('--accent'); r.style.removeProperty('--accent-ink'); }
  const m = document.querySelector('meta[name=theme-color]');
  if (m) m.content = getComputedStyle(r).getPropertyValue('--accent').trim() || '#059669';
}

/* ============ dati pubblici (aggiornati ogni notte dal robot) ============ */
const D = { meta: null, offers: [], drops: [], fuel: null, cat: null, shards: {}, stations: {}, brandChain: {}, corr: [], error: false };
let ALL = [];            // tutte le offerte valide oggi (volantini + Open Prices + tue + segnalazioni confermate)
let BY_KEY = new Map();  // pkey -> offerte
const pkeyOf = (o) => (o.pid ? 'ean:' + o.pid : 'g:' + norm(o.generic || o.name));

function normOffer(o) {
  const u = Planner.computeUnit(o.price, o.qty, o.unit);
  return Object.assign({}, o, { chain: chainOf(o.chain) || String(o.chain || '?').trim(), unitPrice: u ? u.unitPrice : o.unitPrice, per: u ? u.per : o.per || 'pz' });
}
function corrToOffer(c) {
  return normOffer({ id: 'c' + c.id, chain: c.chain, name: c.product_name || c.pkey, generic: c.product_name || c.pkey, pid: String(c.pkey).startsWith('ean:') ? c.pkey.slice(4) : undefined,
    price: Number(c.price), qty: c.qty || undefined, unit: c.unit || 'pz', validTo: c.valid_to || undefined, promo: false, source: 'community', confirms: c.confirms, corrId: c.id });
}
function rebuildOffers() {
  const base = D.offers.map(normOffer);
  const mine = P.manual.map((o) => normOffer(Object.assign({}, o, { source: 'manual' })));
  const mineIds = new Set(P.manual.map((m) => m.corrId).filter(Boolean));
  const comm = D.corr.filter((c) => !String(c.pkey).startsWith('fuel:') && c.confirms >= MIN_CONFIRMS && !mineIds.has(c.id)).map(corrToOffer);
  ALL = base.concat(mine, comm).filter((o) => o.price > 0 && o.name && Planner.isValid(o, TODAY));
  BY_KEY = new Map();
  for (const o of ALL) { const k = pkeyOf(o); if (!BY_KEY.has(k)) BY_KEY.set(k, []); BY_KEY.get(k).push(o); }
}
async function loadData() {
  const get = async (f) => { try { const r = await fetch(f, { cache: 'no-cache' }); if (!r.ok) throw new Error(r.status); return await r.json(); } catch (e) { return null; } };
  const [meta, off, drops, fuel, cat, seed] = await Promise.all([get('data/meta.json'), get('data/offers.json'), get('data/price_drops.json'), get('data/fuel.json'), get('data/catalog/index.json'), get('data/seed_brands.json')]);
  D.error = !meta && !off;
  D.meta = meta; D.offers = (off && off.offers) || []; D.drops = (drops && drops.drops) || []; D.fuel = fuel; D.cat = cat;
  D.brandChain = {};
  if (seed && seed.brands) for (const [ch, bs] of Object.entries(seed.brands)) for (const b of bs) D.brandChain[norm(b)] = ch;
  rebuildOffers();
  const el = $('#fresh');
  if (el) el.textContent = meta && meta.updated ? 'Aggiornato il ' + dtIt(meta.updated) : 'In attesa del primo aggiornamento';
}
async function loadShard(id) {
  if (D.shards[id]) return D.shards[id];
  try { const r = await fetch(`data/catalog/${id}.json`); if (!r.ok) throw new Error(r.status); D.shards[id] = await r.json(); } catch (e) { D.shards[id] = []; }
  return D.shards[id];
}
async function loadStations(prov) {
  if (!prov) return [];
  if (D.stations[prov]) return D.stations[prov];
  try { const r = await fetch(`data/stations/${prov}.json`); if (!r.ok) throw new Error(r.status); D.stations[prov] = await r.json(); } catch (e) { D.stations[prov] = []; }
  return D.stations[prov];
}

/* ============ prodotti ============ */
const imgUrl = (p) => (!p ? '' : /^https?:/.test(p) ? p : ((D.cat && D.cat.imgBase) || 'https://images.openfoodfacts.org/images/products/') + p);
const cardChains = () => P.cards.map((c) => c.chain);
const effOffers = (offers) => Planner.effective(offers, { today: TODAY, region: P.settings.region, cards: cardChains() }).sort((a, b) => (a.unitPrice ?? a.price) - (b.unitPrice ?? b.price) || a.price - b.price);

function productFromRow(r, cat) {
  const key = 'ean:' + r[0];
  return { key, pid: r[0], name: r[1], brand: r[2], qty: r[3], img: r[4], cat, seed: String(r[0]).startsWith('s:'), chain: r[5] || D.brandChain[norm(r[2])] || '', offers: BY_KEY.get(key) || [] };
}
function pricedProducts() {
  const map = new Map();
  for (const [k, offers] of BY_KEY) {
    const o = offers[0];
    const brandChain = D.brandChain[norm(o.brand)] || '';
    map.set(k, { key: k, pid: o.pid, name: k.startsWith('g:') ? cap(o.generic || o.name) + (o.brand ? ' ' + o.brand : '') : o.name, brand: o.brand || '', qty: o.qty ? `${o.qty} ${o.unit}` : '', img: offers.find((x) => x.img)?.img || '', cat: o.category || 'altro', chain: brandChain, offers });
  }
  return [...map.values()];
}
function productByKey(key) {
  const offers = BY_KEY.get(key) || [];
  if (offers.length) return pricedProducts().find((p) => p.key === key) || null;
  for (const [cat, rows] of Object.entries(D.shards)) { const r = rows.find((x) => 'ean:' + x[0] === key); if (r) return productFromRow(r, cat); }
  return null;
}
function thumb(p) {
  const label = (p.brand || p.name || '?').trim();
  let h = 0; for (const c of label) h = (h * 31 + c.charCodeAt(0)) % 360;
  const ini = label.split(/\s+/).slice(0, 2).map((w) => w[0] || '').join('').toUpperCase();
  const photo = P.photos[p.key] || (p.img ? imgUrl(p.img) : '');
  return `<div class="thumb" style="--h:${h}"><span class="ini">${esc(ini)}</span><span class="ci">${CAT_ICON[p.cat] || '🛒'}</span>${photo ? `<img src="${esc(photo)}" alt="" loading="lazy" onerror="this.remove()">` : ''}</div>`;
}
const discPct = (o) => (o.oldPrice > o.price ? Math.round((1 - o.price / o.oldPrice) * 100) : 0);
const sizeOf = (o) => (o.qty ? `${String(o.qty).replace('.', ',')} ${o.unit}` : '');
const unitTxt = (o) => (o.unitPrice != null ? `${eur(o.unitPrice)}/${o.per}` : '');
const isFav = (key) => !!P.fav[key];

/* ============ carburante e auto ============ */
function fuelInfo() {
  const s = P.settings;
  const prov = D.fuel && D.fuel.byProvince && D.fuel.byProvince[s.province] && D.fuel.byProvince[s.province][s.fuelType];
  const nat = D.fuel && D.fuel.national && D.fuel.national[s.fuelType];
  const auto = prov || nat || null;
  return { price: s.fuelOverride || auto || 1.8, auto, source: s.fuelOverride ? 'impostato da te' : prov ? `media provincia ${s.province} (Osservaprezzi MIMIT)` : nat ? 'media nazionale (Osservaprezzi MIMIT)' : 'stima: dati non ancora scaricati' };
}
const l100 = () => 100 / Math.max(1, P.settings.kml || 14);
const costPerKm = () => (l100() / 100) * fuelInfo().price;

/* ============ finestre, avvisi, geocodifica ============ */
function openDlg(html) { const d = $('#dlg'); d.innerHTML = html; if (!d.open) d.showModal(); return d; }
function closeDlg() { const d = $('#dlg'); if (d.open) d.close(); }
let toastT;
function toast(msg) {
  let t = $('#toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; document.body.appendChild(t); }
  t.textContent = msg; t.style.display = 'block'; clearTimeout(toastT); toastT = setTimeout(() => (t.style.display = 'none'), 2400);
}
async function geoSearch(q) {
  const r = await fetch('https://nominatim.openstreetmap.org/search?format=json&limit=6&addressdetails=1&countrycodes=it&q=' + encodeURIComponent(q));
  if (!r.ok) throw new Error('ricerca non riuscita');
  return await r.json();
}
async function geoReverse(lat, lon) {
  try { const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&zoom=10&addressdetails=1&lat=${lat}&lon=${lon}`); return r.ok ? await r.json() : null; } catch (e) { return null; }
}
const provOf = (g) => { const a = (g && g.address) || {}; const iso = a['ISO3166-2-lvl6'] || ''; return iso.startsWith('IT-') ? iso.slice(3) : ''; };
const regionOf = (g) => ((g && g.address && g.address.state) || '').replace(/^Regione /i, '');
async function setHome(lat, lon, label, g) {
  if (!g) g = await geoReverse(lat, lon);
  const a = (g && g.address) || {};
  Object.assign(P.settings, { home: { lat, lon, label }, province: provOf(g), region: regionOf(g), city: a.city || a.town || a.village || a.municipality || label.split(',')[0] });
  P.storesCache = null; S.plan = null; save();
}

/* ============ alerts sui preferiti ============ */
function favDrops() {
  const favKeys = new Set(Object.keys(P.fav));
  return D.drops.filter((d) => favKeys.has(d.pkey) || [...favKeys].some((k) => k.startsWith('g:') && d.pkey === k)).sort((a, b) => (b.at > a.at ? 1 : -1));
}
const newDrops = () => favDrops().filter((d) => d.at > (P.seenDrops || ''));

/* ============ prezzi dei distributori segnalati dagli utenti (valgono 2 giorni) ============ */
const FUEL_TTL = 2 * 864e5;
const fuelKey = (sid, ft) => `fuel:${sid}:${ft}`;
function stationPrice(s, ft) {
  const k = fuelKey(s.id, ft), now = Date.now();
  const loc = P.fuelLocal && P.fuelLocal[k];
  if (loc && now - loc.at < FUEL_TTL) return { v: loc.price, src: 'tuo' };
  const c = D.corr.filter((x) => x.pkey === k && now - Date.parse(x.created_at) < FUEL_TTL && (x.confirms >= MIN_CONFIRMS || x.mine)).sort((a, b) => (b.created_at > a.created_at ? 1 : -1))[0];
  if (c) return { v: Number(c.price), src: c.mine && c.confirms < MIN_CONFIRMS ? 'tuo' : 'utenti' };
  return { v: s.pr && s.pr[ft], src: 'ufficiale' };
}
