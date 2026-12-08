// Catalogo prodotti: importa in blocco i prodotti italiani da Open Food Facts (dump ufficiale, gratuito)
// e li divide in file per categoria -> data/catalog/*.json   (eseguito al massimo 1 volta a settimana)
//   OFF_FILE=percorso  per provare con un file locale (anche non compresso .csv)
import fs from 'node:fs';
import zlib from 'node:zlib';
import readline from 'node:readline';
import { Readable } from 'node:stream';

const DUMP = process.env.OFF_URL || 'https://static.openfoodfacts.org/data/en.openfoodfacts.org.products.csv.gz';
const OUT = 'data/catalog';
const MAX_AGE_DAYS = Number(process.env.CATALOG_MAX_AGE_DAYS ?? 7);
const IMG = 'https://images.openfoodfacts.org/images/products/';

export const CATS = [
  ['latticini', 'Latticini e uova'], ['salumi', 'Salumi'], ['carne', 'Carne'], ['pesce', 'Pesce'],
  ['frutta', 'Frutta'], ['verdura', 'Verdura e legumi'], ['pane', 'Pane e forno'], ['pasta', 'Pasta e riso'],
  ['colazione', 'Colazione e cereali'], ['dolci', 'Dolci e snack'], ['bevande', 'Bevande'], ['surgelati', 'Surgelati'],
  ['dispensa', 'Dispensa, salse e olio'], ['igiene', 'Igiene e casa'], ['altro', 'Altro'],
];
// regole in ordine di priorita': la prima che combacia vince
const RULES = [
  ['surgelati', /frozen/], ['salumi', /cured-meat|charcuterie|hams?\b|sausages|salami|prosciutto|mortadella|bresaola|speck|pancetta/],
  ['carne', /\bmeats?\b|poultry|beef|pork|chicken/], ['pesce', /fish|seafood|tuna|salmon|shellfish/],
  ['latticini', /dairies|milks?\b|cheeses?|yogurts?|butters?|creams?\b|eggs?\b|fermented-milk/],
  ['pasta', /pastas?\b|rice|noodles|gnocchi|couscous|flours?\b/], ['pane', /breads?|bakery|crackers|breadsticks|grissini/],
  ['colazione', /breakfast|cereals|muesli|rusks|jams?\b|honeys?/], ['dolci', /chocolate|biscuits|cookies|cakes|desserts|confectioner|candies|sweet-snacks|snacks|spreads|ice-creams/],
  ['bevande', /beverages|waters?\b|juices|sodas|wines|beers|coffees|teas|drinks/],
  ['frutta', /fruits?\b|fresh-fruits/], ['verdura', /vegetables|legumes|pulses|salads|plant-based-foods/],
  ['dispensa', /oils?\b|sauces|condiments|canned|spices|vinegar|soups|groceries|olives/], ['igiene', /hygiene|cleaning|household|cosmetics|detergent/],
];
export const catOf = (s) => { s = String(s || '').toLowerCase(); for (const [c, re] of RULES) if (re.test(s)) return c; return 'altro'; };
const slug = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function fresh() {
  try {
    const idx = JSON.parse(fs.readFileSync(`${OUT}/index.json`, 'utf8'));
    return idx.updated && idx.total > 1000 && (Date.now() - new Date(idx.updated)) / 864e5 < MAX_AGE_DAYS;
  } catch (e) { return false; }
}

async function openStream() {
  if (process.env.OFF_FILE) {
    const raw = fs.createReadStream(process.env.OFF_FILE);
    return process.env.OFF_FILE.endsWith('.gz') ? raw.pipe(zlib.createGunzip()) : raw;
  }
  const res = await fetch(DUMP, { headers: { 'user-agent': 'SpesaSmart/2.0 (open-data import)' } });
  if (!res.ok) throw new Error('download del catalogo: HTTP ' + res.status);
  return Readable.fromWeb(res.body).pipe(zlib.createGunzip());
}

async function importOff() {
  const rl = readline.createInterface({ input: await openStream(), crlfDelay: Infinity });
  let col = null, n = 0;
  const seen = new Set();
  const byCat = Object.fromEntries(CATS.map(([id]) => [id, []]));
  for await (const line of rl) {
    if (!col) {
      const h = line.split('\t').map((x) => x.trim());
      const at = (...names) => { for (const nm of names) { const i = h.indexOf(nm); if (i >= 0) return i; } return -1; };
      col = {
        code: at('code'), name: at('product_name', 'product_name_it'), generic: at('generic_name'), qty: at('quantity'), brands: at('brands'),
        cats: at('categories_tags', 'categories_en', 'categories'), countries: at('countries_tags', 'countries_en', 'countries'),
        img: at('image_front_small_url', 'image_small_url', 'image_front_url', 'image_url'),
      };
      if (col.code < 0 || col.name < 0 || col.countries < 0) throw new Error('formato del dump non riconosciuto (colonne mancanti)');
      continue;
    }
    n++;
    const p = line.split('\t');
    if (!/italy|italia/i.test(p[col.countries] || '')) continue;
    const code = (p[col.code] || '').trim();
    const name = (p[col.name] || (col.generic >= 0 ? p[col.generic] : '') || '').trim();
    if (!/^\d{8,14}$/.test(code) || name.length < 2 || seen.has(code)) continue;
    seen.add(code);
    const brand = (p[col.brands] || '').split(',')[0].trim();
    let img = col.img >= 0 ? (p[col.img] || '').trim() : '';
    img = img.startsWith(IMG) ? img.slice(IMG.length) : img.startsWith('https://') ? img : '';
    byCat[catOf(p[col.cats])].push([code, name.slice(0, 120), brand.slice(0, 60), (p[col.qty] || '').trim().slice(0, 30), img]);
  }
  console.log(`  righe lette: ${n}, prodotti italiani: ${seen.size}`);
  return byCat;
}

function seeds() {
  const cfg = JSON.parse(fs.readFileSync('data/seed_brands.json', 'utf8'));
  const out = [];
  for (const s of cfg.seeds || []) for (const it of s.items) {
    out.push({ cat: s.category, item: it, row: [`s:${slug(s.chain + '-' + s.brand + '-' + it)}`, `${it} ${s.brand}`, s.brand, '', '', s.chain] });
  }
  return out;
}

export async function run() {
  if (fresh()) { console.log('Catalogo gia aggiornato di recente: salto.'); return; }
  let byCat;
  try { byCat = await importOff(); } catch (e) {
    console.error('ATTENZIONE catalogo non aggiornato:', e.message);
    if (!fs.existsSync(`${OUT}/index.json`)) byCat = Object.fromEntries(CATS.map(([id]) => [id, []]));
    else return;
  }
  // le voci "seed" (elenco del proprietario) si aggiungono solo se Open Food Facts non ha gia lo stesso prodotto
  const tk = (x) => String(x).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z0-9]+/).filter(Boolean);
  const have = new Map();
  for (const rows of Object.values(byCat)) for (const r of rows) { const b = tk(r[2]).join(' '); if (!b) continue; if (!have.has(b)) have.set(b, []); have.get(b).push(new Set(tk(r[1]))); }
  for (const { cat, row, item } of seeds()) {
    const want = tk(item), same = (have.get(tk(row[2]).join(' ')) || []).some((set) => want.every((t) => set.has(t)));
    if (!same) byCat[cat].push(row);
  }
  fs.mkdirSync(OUT, { recursive: true });
  let total = 0;
  const cats = [];
  for (const [id, label] of CATS) {
    const rows = byCat[id].sort((a, b) => a[1].localeCompare(b[1], 'it'));
    if (!rows.length) { fs.rmSync(`${OUT}/${id}.json`, { force: true }); continue; }
    fs.writeFileSync(`${OUT}/${id}.json`, JSON.stringify(rows));
    cats.push({ id, label, count: rows.length });
    total += rows.length;
  }
  fs.writeFileSync(`${OUT}/index.json`, JSON.stringify({ updated: new Date().toISOString(), total, cats, imgBase: IMG }));
  console.log(`Catalogo salvato: ${total} prodotti in ${cats.length} categorie`);
}

if (process.argv[1] && process.argv[1].endsWith('catalog.mjs')) await run();
