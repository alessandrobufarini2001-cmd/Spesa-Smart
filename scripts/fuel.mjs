// Carburanti per tutta Italia (MIMIT Osservaprezzi, open data IODL 2.0)
// -> data/fuel.json (medie per provincia e nazionale) e data/stations/<PROV>.json (distributori con coordinate e prezzi)
import fs from 'node:fs';

const BASE = process.env.FUEL_BASE || 'https://www.mimit.gov.it/images/exportCSV/';

async function get(name) {
  const res = await fetch(BASE + name, { headers: { 'user-agent': 'SpesaSmart/2.0 (open-data)' } });
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  return await res.text();
}

// separatore e prima riga "Estrazione del ..." riconosciuti da soli, cosi non si rompe se cambiano
function parse(text) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  let h = /^estrazione/i.test(lines[0]) ? 1 : 0;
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

const kind = (d) => {
  d = String(d).toLowerCase();
  if (d.includes('gpl')) return 'gpl';
  if (d.includes('metano')) return 'metano';
  if (d === 'benzina') return 'benzina';
  if (d === 'gasolio') return 'gasolio';
  return null;
};
const avg = (a) => (a.length ? Math.round((a.reduce((x, y) => x + y, 0) / a.length) * 1000) / 1000 : null);

try {
  const [anag, prezzi] = await Promise.all([get('anagrafica_impianti_attivi.csv'), get('prezzo_alle_8.csv')]);
  const st = new Map();
  for (const r of parse(anag)) {
    const lat = parseFloat(String(r.latitudine).replace(',', '.')), lon = parseFloat(String(r.longitudine).replace(',', '.'));
    if (!r.idimpianto || !(lat > 35 && lat < 48) || !(lon > 6 && lon < 19)) continue; // scarto coordinate sbagliate
    st.set(r.idimpianto, { id: r.idimpianto, n: r['nome impianto'] || r.gestore || '', b: r.bandiera || '', a: [r.indirizzo, r.comune].filter(Boolean).join(', '), p: (r.provincia || '').toUpperCase(), lat, lon, pr: {} });
  }
  for (const r of parse(prezzi)) {
    const s = st.get(r.idimpianto); if (!s) continue;
    const k = kind(r.desccarburante); const price = parseFloat(String(r.prezzo).replace(',', '.'));
    if (!k || !(price > 0.5 && price < 4)) continue;
    const self = r.isself === '1' || /true|si|sì/i.test(r.isself);
    const cur = s.pr[k];
    // tengo il prezzo self (piu basso, e' quello che usa chi fa la spesa); se non c'e' uso quello servito
    if (!cur || (self && !cur.self) || (self === cur.self && price < cur.v)) s.pr[k] = { v: price, self };
  }
  const prov = {}, nat = {};
  for (const s of st.values()) {
    const flat = {}; for (const [k, v] of Object.entries(s.pr)) flat[k] = v.v;
    s.pr = flat;
    if (!Object.keys(flat).length) continue;
    (prov[s.p] = prov[s.p] || []).push(s);
    for (const [k, v] of Object.entries(flat)) { ((prov[s.p].acc ||= {})[k] ||= []).push(v); (nat[k] ||= []).push(v); }
  }
  if (!Object.keys(prov).length) throw new Error('nessun distributore con prezzi valido');
  fs.mkdirSync('data/stations', { recursive: true });
  const byProvince = {};
  for (const [p, list] of Object.entries(prov)) {
    const acc = list.acc || {}; delete list.acc;
    byProvince[p] = Object.fromEntries(Object.entries(acc).map(([k, a]) => [k, avg(a)]));
    fs.writeFileSync(`data/stations/${p || 'XX'}.json`, JSON.stringify(list));
  }
  const national = Object.fromEntries(Object.entries(nat).map(([k, a]) => [k, avg(a)]));
  fs.writeFileSync('data/fuel.json', JSON.stringify({ updated: new Date().toISOString(), national, byProvince }));
  console.log(`Carburanti aggiornati: ${st.size} impianti, ${Object.keys(prov).length} province`, national);
} catch (e) {
  console.error('ATTENZIONE carburanti non aggiornati:', e.message);
}
