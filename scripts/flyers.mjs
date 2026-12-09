// Volantini: trova da solo il volantino di ogni catena (PDF, testo della pagina o schermate della pagina),
// lo fa leggere a Gemini (piano gratuito) e scrive le offerte in data/flyers.json
// Per ogni catena scrive come e' andata in data/flyer_status.json (cosi l'app puo mostrarlo).
import fs from 'node:fs';

const cfg = JSON.parse(fs.readFileSync('config.json', 'utf8'));
const KEY = process.env.GEMINI_API_KEY;
const MODEL = process.env.GEMINI_MODEL || 'gemini-flash-latest';
const BASE = process.env.GEMINI_BASE || 'https://generativelanguage.googleapis.com';
const MAX_BYTES = 14 * 1024 * 1024;
const today = new Date().toLocaleDateString('sv-SE');
const UA = { 'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36', 'accept-language': 'it-IT,it;q=0.9' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const PROMPT = `Sei un estrattore di dati da volantini di supermercati italiani.
Leggi TUTTO il materiale (tutte le pagine) e restituisci SOLO un array JSON (nessun altro testo) con un oggetto per ogni prodotto alimentare o per la casa in offerta, con questi campi:
- "name": nome completo come stampato (es. "Ricottine Vallelata 200 g")
- "brand": marca, oppure "" se assente (per i prodotti a marchio del supermercato indica la marca stampata)
- "generic": nome generico breve in minuscolo, senza marca ne peso (es. "ricottine", "latte intero", "pasta spaghetti", "olio extravergine")
- "category": una tra latticini, salumi, carne, pesce, frutta, verdura, pane, pasta, colazione, dolci, bevande, surgelati, dispensa, igiene, altro
- "price": prezzo di vendita in euro (numero, punto decimale) PER LA CONFEZIONE/PEZZO indicato
- "oldPrice": prezzo prima dello sconto in euro, oppure null
- "qty": quantita della confezione come numero (es. 200), oppure null
- "unit": una tra "g","kg","ml","l","pz" (usa "pz" se non e' indicato un peso); per prodotti al chilo qty=1 e unit="kg"
- "validFrom": inizio validita AAAA-MM-GG oppure null
- "validTo": fine validita AAAA-MM-GG oppure null
- "loyalty": true se il prezzo vale solo con carta fedelta/app del supermercato, altrimenti false
- "note": condizioni particolari (es. "2x1", "minimo 2 pezzi") oppure ""
Regole: se c'e' uno sconto percentuale o un "2x1", calcola il prezzo finale per pezzo quando e' chiaro, altrimenti riporta il prezzo stampato e spiega in "note". Ignora prodotti senza prezzo leggibile. NON inventare nulla. Le date vanno dedotte dall'intestazione del volantino (es. "dal 5 al 15 dicembre"); l'anno corrente e' ${new Date().getFullYear()}.`;

async function fetchBuf(url) {
  const res = await fetch(url, { headers: UA, redirect: 'follow' });
  if (!res.ok) throw new Error(`HTTP ${res.status} per ${url}`);
  return Buffer.from(await res.arrayBuffer());
}
const htmlToText = (h) => h.replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&euro;/g, '€').replace(/\s+/g, ' ').trim();

async function gemini(parts) {
  const url = `${BASE}/v1beta/models/${MODEL}:generateContent`;
  for (let attempt = 1; attempt <= 4; attempt++) {
    const res = await fetch(url, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': KEY },
      body: JSON.stringify({ contents: [{ parts }], generationConfig: { responseMimeType: 'application/json', temperature: 0, maxOutputTokens: 32768 } }),
    });
    if (res.status === 429 || res.status >= 500) { await sleep(attempt * 20000); continue; }
    if (!res.ok) throw new Error(`Gemini HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const j = await res.json();
    return j.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
  }
  throw new Error('Gemini non risponde (limite del piano gratuito raggiunto?)');
}

// se la risposta e' stata troncata recupero comunque gli oggetti completi
export function parseOffers(text) {
  const t = text.trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  const a = t.indexOf('[');
  if (a < 0) throw new Error('risposta non valida');
  const b = t.lastIndexOf(']');
  try { return JSON.parse(t.slice(a, b + 1)); } catch (e) { /* provo a recuperare */ }
  const cut = t.lastIndexOf('},');
  if (cut < 0) throw new Error('risposta non leggibile');
  return JSON.parse(t.slice(a, cut + 1) + ']');
}

const num = (x) => (x == null || x === '' ? null : Number(String(x).replace(',', '.')));
const date = (x) => (/^\d{4}-\d{2}-\d{2}$/.test(String(x || '')) ? x : null);
export function clean(raw, src) {
  const out = [];
  for (const r of raw) {
    const price = num(r.price);
    const name = String(r.name || '').trim();
    if (!name || !(price > 0.05 && price < 500)) continue;
    const unit = ['g', 'kg', 'ml', 'l', 'pz'].includes(r.unit) ? r.unit : 'pz';
    const o = {
      chain: src.chain, name, generic: String(r.generic || name).trim().toLowerCase(), brand: String(r.brand || '').trim(),
      category: String(r.category || 'altro').toLowerCase(), price, qty: num(r.qty) || (unit === 'pz' ? 1 : undefined), unit, promo: true, source: 'flyer',
    };
    const old = num(r.oldPrice); if (old && old > price) o.oldPrice = old;
    if (date(r.validFrom)) o.validFrom = r.validFrom;
    if (date(r.validTo)) o.validTo = r.validTo;
    if (r.loyalty === true) o.loyalty = true;
    if (r.note) o.note = String(r.note).slice(0, 80);
    if (src.areas) o.areas = src.areas;
    if (o.validTo && o.validTo < today) continue;
    out.push(o);
  }
  return out;
}

// ---- raccolta del materiale da far leggere a Gemini ----
async function screenshots(src) {
  let chromium;
  try { ({ chromium } = await import('playwright')); } catch (e) { throw new Error('browser non disponibile per le schermate'); }
  const b = await chromium.launch();
  try {
    const pg = await b.newPage({ viewport: { width: 1000, height: 1400 }, userAgent: UA['user-agent'], locale: 'it-IT' });
    await pg.goto(src.pageUrl, { waitUntil: 'networkidle', timeout: 60000 });
    for (const t of ['Accetta tutti', 'Accetta', 'Accetto', 'OK']) { try { await pg.getByRole('button', { name: t, exact: false }).first().click({ timeout: 1500 }); break; } catch (e) { /* nessun banner */ } }
    const shots = [];
    const N = src.maxShots || 40;
    for (let i = 0; i < N; i++) {
      shots.push(await pg.screenshot({ type: 'jpeg', quality: 72 }));
      if (src.nextSelector) { try { await pg.click(src.nextSelector, { timeout: 2000 }); } catch (e) { break; } } else await pg.mouse.wheel(0, 1300);
      await pg.waitForTimeout(900);
    }
    try { fs.mkdirSync('data/debug', { recursive: true }); fs.writeFileSync(`data/debug/${String(src.id || src.chain).replace(/[^a-z0-9]+/gi, '-')}.jpg`, shots[0]); } catch (e) { /* facoltativo */ }
    return shots.map((s) => ({ inline_data: { mime_type: 'image/jpeg', data: s.toString('base64') } }));
  } finally { await b.close(); }
}

async function gather(src) {
  const how = [];
  if (src.imageUrls?.length) {
    const parts = [];
    for (const u of src.imageUrls.slice(0, 200)) parts.push({ inline_data: { mime_type: /\.png/i.test(u) ? 'image/png' : 'image/jpeg', data: (await fetchBuf(u)).toString('base64') } });
    return { parts, how: 'immagini' };
  }
  let pdf = src.pdfUrl, html = '';
  if (!pdf && src.pageUrl) {
    try {
      html = (await fetchBuf(src.pageUrl)).toString('utf8');
      const re = new RegExp(src.pdfRegex || '\\.pdf', 'i');
      const link = [...html.matchAll(/(?:href|src|data-[a-z-]+)=["']([^"']+)["']/gi)].map((m) => m[1]).find((l) => re.test(l));
      if (link) pdf = new URL(link.replace(/&amp;/g, '&'), src.pageUrl).href;
    } catch (e) { how.push('pagina: ' + e.message); }
  }
  if (pdf) {
    const buf = await fetchBuf(pdf);
    if (buf.length > MAX_BYTES) how.push(`PDF troppo grande (${(buf.length / 1048576).toFixed(1)} MB)`);
    else return { parts: [{ inline_data: { mime_type: 'application/pdf', data: buf.toString('base64') } }], how: 'PDF' };
  }
  const text = htmlToText(html);
  if (text.length > 1500 && (text.match(/€/g) || []).length > 8) return { parts: [{ text: 'TESTO DELLA PAGINA:\n' + text.slice(0, 200000) }], how: 'testo della pagina' };
  if (src.pageUrl && src.screenshots !== false) {
    try { return { parts: await screenshots(src), how: 'schermate della pagina' }; } catch (e) { how.push(e.message); }
  }
  throw new Error('nessun modo di leggere il volantino (' + how.join('; ') + ')');
}

export async function processSource(src) {
  const { parts, how } = await gather(src);
  const raw = await gemini([{ text: PROMPT }, ...parts]);
  let got = [];
  try { got = clean(parseOffers(raw), src); } catch (e) { got = []; }
  return { got, how, raw };
}

async function main() {
  const sources = (cfg.flyers || []).filter((s) => s.enabled && s.chain);
  if (!sources.length) { console.log('Nessun volantino attivo in config.json: salto.'); return; }
  if (!KEY) { console.error('ATTENZIONE: manca GEMINI_API_KEY (vedi GUIDA.md): volantini non aggiornati.'); return; }
  const file = 'data/flyers.json';
  const prev = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { offers: [] };
  let offers = (prev.offers || []).filter((o) => !o.validTo || o.validTo >= today);
  const statusFile = 'data/flyer_status.json';
  const status = fs.existsSync(statusFile) ? JSON.parse(fs.readFileSync(statusFile, 'utf8')) : {};
  let ok = 0;
  for (const src of sources) {
    const id = src.id || src.chain;
    console.log(`Volantino ${id}…`);
    try {
      const { got, how, raw } = await processSource(src);
      if (!got.length) throw new Error(`nessuna offerta estratta (letto da: ${how}; Gemini ha risposto: "${String(raw || '').replace(/\s+/g, ' ').slice(0, 120)}")`);
      offers = offers.filter((o) => !(o.chain === src.chain && JSON.stringify(o.areas || null) === JSON.stringify(src.areas || null))).concat(got);
      status[id] = { chain: src.chain, ok: true, at: new Date().toISOString(), count: got.length, how };
      ok++; console.log(`  ${got.length} offerte (letto da: ${how})`);
    } catch (e) {
      status[id] = { ...(status[id] || { chain: src.chain }), ok: false, at: new Date().toISOString(), error: String(e.message).slice(0, 320) };
      console.error(`  ERRORE ${id}: ${e.message} (tengo i dati precedenti)`);
    }
    await sleep(5000);
  }
  fs.writeFileSync(statusFile, JSON.stringify(status, null, 1));
  if (ok) {
    offers.forEach((o, i) => (o.id = `f${i}`));
    fs.writeFileSync(file, JSON.stringify({ updated: new Date().toISOString(), offers }));
    console.log(`Volantini aggiornati: ${offers.length} offerte totali`);
  } else console.log('Nessun volantino aggiornato.');
}

if (process.argv[1] && process.argv[1].endsWith('flyers.mjs')) await main();
