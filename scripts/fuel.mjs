// Scarica i prezzi dei carburanti (MIMIT Osservaprezzi, open data IODL 2.0)
// e calcola la media self-service della tua provincia -> data/fuel.json
import fs from 'node:fs';

const cfg = JSON.parse(fs.readFileSync('config.json', 'utf8'));
const PROV = String(cfg.provincia || '').trim().toUpperCase();
const BASE = process.env.FUEL_BASE || 'https://www.mimit.gov.it/images/exportCSV/';

async function get(name) {
  const res = await fetch(BASE + name, { headers: { 'user-agent': 'SpesaSmart/1.0 (open-data)' } });
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  return await res.text();
}

// Il separatore è "|" dal 10/02/2026 ma lo riconosco da solo, così non si rompe se cambia.
function parse(text) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  let h = 0;
  if (/^estrazione/i.test(lines[0])) h = 1; // prima riga: "Estrazione del AAAA-MM-GG"
  const header = lines[h];
  const sep = ['|', ';', '\t', ','].map((s) => [s, header.split(s).length]).sort((a, b) => b[1] - a[1])[0][0];
  const cols = header.split(sep).map((c) => c.trim().toLowerCase());
  return lines.slice(h + 1).map((l) => {
    const p = l.split(sep);
    const o = {};
    cols.forEach((c, i) => (o[c] = (p[i] || '').trim()));
    return o;
  });
}

function kind(desc) {
  const d = String(desc).toLowerCase();
  if (d.includes('gpl')) return 'gpl';
  if (d.includes('metano')) return 'metano';
  if (d === 'benzina') return 'benzina';
  if (d === 'gasolio') return 'gasolio';
  return null; // carburanti speciali (blu, hi-q...) ignorati
}

try {
  if (!PROV) throw new Error('provincia mancante in config.json');
  const [anag, prezzi] = await Promise.all([get('anagrafica_impianti_attivi.csv'), get('prezzo_alle_8.csv')]);
  const ids = new Set(parse(anag).filter((r) => (r.provincia || '').toUpperCase() === PROV).map((r) => r.idimpianto));
  if (!ids.size) throw new Error(`nessun impianto trovato per la provincia "${PROV}"`);

  const acc = {};
  for (const r of parse(prezzi)) {
    if (!ids.has(r.idimpianto)) continue;
    const k = kind(r.desccarburante);
    const price = parseFloat(String(r.prezzo).replace(',', '.'));
    if (!k || !(price > 0.5 && price < 4)) continue;
    const self = r.isself === '1' || /true|si|sì/i.test(r.isself);
    // preferisco il self-service (più economico, quello che usa chi fa la spesa)
    const slot = (acc[k] = acc[k] || { self: [], served: [] });
    (self ? slot.self : slot.served).push(price);
  }
  const prices = {};
  for (const [k, v] of Object.entries(acc)) {
    const arr = v.self.length >= 3 ? v.self : v.self.concat(v.served);
    if (arr.length) prices[k] = Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 1000) / 1000;
  }
  if (!Object.keys(prices).length) throw new Error('nessun prezzo valido calcolato');
  fs.writeFileSync('data/fuel.json', JSON.stringify({ updated: new Date().toISOString(), province: PROV, prices }, null, 1));
  console.log('Carburanti aggiornati:', PROV, prices);
} catch (e) {
  console.error('ATTENZIONE carburanti non aggiornati:', e.message);
  process.exitCode = 0; // non blocco il resto dell'aggiornamento
}
