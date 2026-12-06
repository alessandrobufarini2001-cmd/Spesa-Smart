// Legge i volantini (PDF o immagini) con l'intelligenza artificiale Gemini (piano gratuito)
// e scrive le offerte in data/flyers.json
import fs from 'node:fs';

const cfg = JSON.parse(fs.readFileSync('config.json', 'utf8'));
const KEY = process.env.GEMINI_API_KEY;
const MODEL = process.env.GEMINI_MODEL || 'gemini-flash-latest';
const MAX_BYTES = 14 * 1024 * 1024; // limite delle richieste dirette a Gemini (~20 MB in base64)
const today = new Date().toLocaleDateString('sv-SE');
const UA = { 'user-agent': 'Mozilla/5.0 (compatible; SpesaSmart/1.0)' };

const PROMPT = `Sei un estrattore di dati da volantini di supermercati italiani.
Leggi TUTTE le pagine e restituisci SOLO un array JSON (nessun altro testo) con un oggetto per ogni prodotto alimentare o per la casa in offerta, con questi campi:
- "name": nome completo come stampato (es. "Ricottine Vallelata 200 g")
- "brand": marca, oppure "" se assente
- "generic": nome generico breve in minuscolo, senza marca né peso (es. "ricottine", "latte intero", "pasta spaghetti", "olio extravergine")
- "category": una tra latticini, dolci, frutta, verdura, carne, pesce, pane, bevande, pasta, casa, colazione, surgelati, igiene, altro
- "price": prezzo di vendita in euro (numero, con il punto decimale) PER LA CONFEZIONE/PEZZO indicato
- "oldPrice": prezzo prima dello sconto in euro, oppure null
- "qty": quantità della confezione come numero (es. 200), oppure null se non indicata
- "unit": una tra "g","kg","ml","l","pz" (usa "pz" se non è indicato un peso); per prodotti venduti al chilo, qty=1 e unit="kg"
- "validFrom": data inizio validità AAAA-MM-GG oppure null
- "validTo": data fine validità AAAA-MM-GG oppure null
- "note": condizioni particolari (es. "con carta fedeltà", "2x1", "minimo 2 pezzi") oppure ""
Regole: se c'è uno sconto percentuale o un "2x1", calcola il prezzo finale per pezzo quando è chiaro, altrimenti riporta il prezzo stampato e spiega in "note". Ignora prodotti senza prezzo leggibile. Non inventare nulla. Le date vanno dedotte dall'intestazione del volantino (es. "dal 5 al 15 dicembre"); l'anno corrente è ${new Date().getFullYear()}.`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchBuf(url) {
  const res = await fetch(url, { headers: UA, redirect: 'follow' });
  if (!res.ok) throw new Error(`HTTP ${res.status} per ${url}`);
  return Buffer.from(await res.arrayBuffer());
}

async function findPdf(src) {
  if (src.pdfUrl) return src.pdfUrl;
  if (!src.pageUrl) return null;
  const html = (await fetchBuf(src.pageUrl)).toString('utf8');
  const re = new RegExp(src.pdfRegex || '\\.pdf', 'i');
  const links = [...html.matchAll(/(?:href|src|data-[a-z-]+)=["']([^"']+)["']/gi)].map((m) => m[1]).filter((l) => re.test(l));
  if (!links.length) return null;
  return new URL(links[0].replace(/&amp;/g, '&'), src.pageUrl).href;
}

async function gemini(parts) {
  const url = `${process.env.GEMINI_BASE || 'https://generativelanguage.googleapis.com'}/v1beta/models/${MODEL}:generateContent`;
  for (let attempt = 1; attempt <= 4; attempt++) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': KEY },
      body: JSON.stringify({ contents: [{ parts }], generationConfig: { responseMimeType: 'application/json', temperature: 0 } }),
    });
    if (res.status === 429 || res.status >= 500) { await sleep(attempt * 15000); continue; } // limite del piano gratuito: aspetto e riprovo
    if (!res.ok) throw new Error(`Gemini HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const j = await res.json();
    const text = j.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
    return text;
  }
  throw new Error('Gemini non risponde (limite raggiunto)');
}

function parseOffers(text) {
  let t = text.trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  const a = t.indexOf('['), b = t.lastIndexOf(']');
  if (a < 0 || b < 0) throw new Error('risposta non valida');
  return JSON.parse(t.slice(a, b + 1));
}

const num = (x) => (x == null || x === '' ? null : Number(String(x).replace(',', '.')));
const date = (x) => (/^\d{4}-\d{2}-\d{2}$/.test(String(x || '')) ? x : null);

function clean(raw, chain) {
  const out = [];
  for (const r of raw) {
    const price = num(r.price);
    const name = String(r.name || '').trim();
    if (!name || !(price > 0.05 && price < 500)) continue;
    const unit = ['g', 'kg', 'ml', 'l', 'pz'].includes(r.unit) ? r.unit : 'pz';
    const o = {
      chain, name, generic: String(r.generic || name).trim().toLowerCase(), brand: String(r.brand || '').trim(),
      category: String(r.category || 'altro').toLowerCase(), price, qty: num(r.qty) || (unit === 'pz' ? 1 : undefined), unit,
      promo: true, source: 'flyer',
    };
    const old = num(r.oldPrice); if (old && old > price) o.oldPrice = old;
    if (date(r.validFrom)) o.validFrom = r.validFrom;
    if (date(r.validTo)) o.validTo = r.validTo;
    if (r.note) o.note = String(r.note).slice(0, 80);
    if (o.validTo && o.validTo < today) continue; // già scaduta
    out.push(o);
  }
  return out;
}

async function processSource(src) {
  const parts = [{ text: PROMPT }];
  if (src.imageUrls?.length) {
    for (const u of src.imageUrls.slice(0, 40)) {
      const buf = await fetchBuf(u);
      parts.push({ inline_data: { mime_type: /\.png/i.test(u) ? 'image/png' : 'image/jpeg', data: buf.toString('base64') } });
    }
  } else {
    const pdf = await findPdf(src);
    if (!pdf) throw new Error('non trovo il PDF del volantino nella pagina');
    const buf = await fetchBuf(pdf);
    if (buf.length > MAX_BYTES) throw new Error(`PDF troppo grande (${(buf.length / 1048576).toFixed(1)} MB, massimo 14): usa imageUrls`);
    parts.push({ inline_data: { mime_type: 'application/pdf', data: buf.toString('base64') } });
    console.log(`  PDF: ${pdf}`);
  }
  return clean(parseOffers(await gemini(parts)), src.chain);
}

const sources = (cfg.flyers || []).filter((s) => s.enabled && s.chain);
if (!sources.length) { console.log('Nessun volantino attivo in config.json: salto.'); process.exit(0); }
if (!KEY) { console.error('ATTENZIONE: manca GEMINI_API_KEY (vedi GUIDA.md): volantini non aggiornati.'); process.exit(0); }

const file = 'data/flyers.json';
const prev = JSON.parse(fs.readFileSync(file, 'utf8'));
const isDemo = !!prev.demo;
let offers = isDemo ? [] : (prev.offers || []).filter((o) => !o.validTo || o.validTo >= today);
let ok = 0;
for (const src of sources) {
  console.log(`Volantino ${src.chain}…`);
  try {
    const got = await processSource(src);
    if (!got.length) throw new Error('nessuna offerta estratta');
    offers = offers.filter((o) => o.chain !== src.chain).concat(got); // sostituisco le vecchie offerte di questa catena
    ok++;
    console.log(`  ${got.length} offerte`);
  } catch (e) {
    console.error(`  ERRORE ${src.chain}: ${e.message} (tengo i dati precedenti)`);
  }
  await sleep(4000); // gentile con i limiti del piano gratuito
}
if (ok) {
  offers.forEach((o, i) => (o.id = `f${i}`));
  fs.writeFileSync(file, JSON.stringify({ updated: new Date().toISOString(), offers }, null, 1));
  console.log(`Volantini aggiornati: ${offers.length} offerte totali`);
} else console.log('Nessun volantino aggiornato.');
