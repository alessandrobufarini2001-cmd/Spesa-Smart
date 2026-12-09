'use strict';
/* ============ supermercati vicini (OpenStreetMap / Overpass) ============ */
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
async function overpass(q) {
  let err;
  for (const u of OVERPASS) {
    try { const r = await fetch(u, { method: 'POST', body: 'data=' + encodeURIComponent(q) }); if (!r.ok) throw new Error(r.status); return await r.json(); } catch (e) { err = e; }
  }
  throw err || new Error('mappe non raggiungibili');
}
/** supermercati di una catena nota attorno a un punto */
async function fetchStoresAround(lat, lon, km) {
  const c = P.storesCache;
  if (c && Math.abs(c.lat - lat) < 0.005 && Math.abs(c.lon - lon) < 0.005 && c.km >= km && Date.now() - c.at < 7 * 864e5) return c.stores;
  const j = await overpass(`[out:json][timeout:25];nwr["shop"~"^(supermarket|discount)$"](around:${Math.round(km * 1000)},${lat},${lon});out center tags;`);
  const stores = [];
  for (const e of j.elements || []) {
    const t = e.tags || {}, la = e.lat ?? (e.center && e.center.lat), lo = e.lon ?? (e.center && e.center.lon);
    const label = String(t.brand || t.name || t.operator || '').trim();
    const chain = chainOf([t.brand, t.name, t.operator].filter(Boolean).join(' ')) || label; // catena non in elenco: uso il nome che ha su OpenStreetMap
    if (!chain || la == null) continue;
    stores.push({ chain, name: t.name || chain, lat: la, lon: lo, addr: [t['addr:street'], t['addr:housenumber'], t['addr:city']].filter(Boolean).join(' ') });
  }
  P.storesCache = { lat, lon, km, at: Date.now(), stores }; save();
  return stores;
}
/** negozi per il calcolo: quelli sulla mappa nel raggio scelto + le distanze scritte a mano */
async function fetchStores() {
  const h = P.settings.home, out = [];
  if (h) {
    const all = await fetchStoresAround(h.lat, h.lon, P.settings.radiusKm);
    for (const s of all) { const d = Planner.dist({ lat: h.lat, lon: h.lon }, s, 1.3); if (d / 1.3 <= P.settings.radiusKm) out.push(Object.assign({}, s, { distKm: d })); }
  }
  for (const m of P.manualStores) out.push({ chain: chainOf(m.chain) || m.chain, name: m.chain, distKm: m.distKm });
  return out;
}

/* ============ mappa ============ */
let MAP = null, mapLayers = null;
const MS = { stations: {}, fuelOn: true, shopOn: true, center: null, busy: '' };
function vMap() {
  const s = P.settings;
  return `<div class="card" style="padding:10px"><div style="display:flex;gap:8px"><input id="mapq" type="search" placeholder="Città o indirizzo (tutta Italia)" style="flex:1;border:1px solid var(--line);background:var(--card);border-radius:14px;padding:10px 12px" value=""><button class="btn small" data-act="mapsearch">Cerca</button></div>
    <button class="btn small ghost block" data-act="mapgeo" style="margin-top:8px">📍 Usa la mia posizione</button>
    <div class="chips" style="padding-bottom:0"><button class="chip ${MS.shopOn ? 'on' : ''}" data-act="maptoggle" data-v="shop">🛒 Supermercati</button><button class="chip ${MS.fuelOn ? 'on' : ''}" data-act="maptoggle" data-v="fuel">⛽ Distributori (${esc(s.fuelType)})</button></div>
    <div id="mapstatus" class="meta">${esc(MS.busy || (s.home ? 'Tocca un punto per vedere distanza e costo benzina da casa tua.' : 'Cerca una città o usa la tua posizione.'))}</div></div>
    <div id="map" class="mapbox"></div>`;
}
const popup = (title, sub, la, lo) => {
  const h = P.settings.home; let d = '';
  if (h) { const km = Planner.dist(h, { lat: la, lon: lo }, 1.3); const cost = km * 2 * costPerKm(); d = `<div style="margin-top:4px">${num1(km)} km da casa · A/R ${num1(km * 2)} km<br>Benzina andata e ritorno: <b>${eur(cost)}</b></div>`; }
  return `<b>${esc(title)}</b><div>${sub}</div>${d}`;
};
async function initMap() {
  const el = $('#map'); if (!el || typeof L === 'undefined') return;
  if (MAP) { MAP.remove(); MAP = null; }
  const h = P.settings.home, c = MS.center || (h ? { lat: h.lat, lon: h.lon } : { lat: 42.5, lon: 12.5, z: 6 });
  MAP = L.map(el).setView([c.lat, c.lon], c.z || 13);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(MAP);
  mapLayers = L.layerGroup().addTo(MAP);
  if (h) L.circleMarker([h.lat, h.lon], { radius: 8, color: '#2563eb', fillColor: '#2563eb', fillOpacity: .9 }).addTo(MAP).bindPopup('Casa tua');
  MAP.on('click', (e) => { const km = h ? Planner.dist(h, { lat: e.latlng.lat, lon: e.latlng.lng }, 1.3) : null; L.popup().setLatLng(e.latlng).setContent(h ? `Distanza da casa: <b>${num1(km)} km</b> (A/R ${num1(km * 2)})<br>Benzina A/R: <b>${eur(km * 2 * costPerKm())}</b>` : 'Imposta prima la tua posizione.').openOn(MAP); });
  if (MS.center || h) loadMapPoints();
}
async function loadMapPoints() {
  if (!MAP) return;
  const ctr = MAP.getCenter(); mapLayers.clearLayers();
  const status = (t) => { MS.busy = t; const e = $('#mapstatus'); if (e) e.textContent = t; };
  const zoomKm = Math.min(12, Math.max(2, 40075 * Math.cos(ctr.lat * Math.PI / 180) / Math.pow(2, MAP.getZoom() + 8) * (MAP.getSize().x / 2)));
  let ns = 0, nf = 0;
  if (MS.shopOn) {
    status('Cerco i supermercati…');
    try { const st = await fetchStoresAround(ctr.lat, ctr.lng, Math.max(3, zoomKm)); ns = st.length;
      for (const s of st) L.marker([s.lat, s.lon], { icon: L.divIcon({ className: '', html: `<div class="pin shop">${esc(s.chain.slice(0, 2))}</div>`, iconSize: [30, 30], iconAnchor: [15, 15] }) }).addTo(mapLayers).bindPopup(popup(s.name, esc(s.chain) + (s.addr ? ' · ' + esc(s.addr) : ''), s.lat, s.lon));
    } catch (e) { status('Mappa dei supermercati non raggiungibile in questo momento.'); }
  }
  if (MS.fuelOn) {
    const g = await geoReverse(ctr.lat, ctr.lng); const prov = provOf(g);
    if (prov) {
      const sts = await loadStations(prov); const ft = P.settings.fuelType;
      const near = sts.filter((s) => s.pr && s.pr[ft] && Math.abs(s.lat - ctr.lat) < zoomKm / 111 && Math.abs(s.lon - ctr.lng) < zoomKm / 80);
      nf = near.length;
      for (const s of near.slice(0, 250)) {
        MS.stations[s.id] = s; const pr = stationPrice(s, ft);
        L.marker([s.lat, s.lon], { icon: L.divIcon({ className: '', html: `<div class="pin fuel ${pr.src !== 'ufficiale' ? 'rep' : ''}">${pr.v.toFixed(2).replace('.', ',')}</div>`, iconSize: [44, 24], iconAnchor: [22, 12] }) }).addTo(mapLayers)
          .bindPopup(popup((s.b ? s.b + ' · ' : '') + (s.n || 'Distributore'), `${esc(ft)} <b>${eur(pr.v)}/l</b> <span class="meta">${pr.src === 'ufficiale' ? 'dato ufficiale MIMIT' : pr.src === 'utenti' ? 'segnalato dagli utenti' : 'segnalato da te'}</span><br>${esc(s.a)}<br><button class="btn small ghost" data-act="fuelrep" data-v="${esc(s.id)}" style="margin-top:6px">Costa di meno o di più? Segnala il prezzo</button>`, s.lat, s.lon));
      }
    }
  }
  status(`${ns} supermercati · ${nf} distributori in questa zona. Sposta la mappa e premi Cerca per aggiornare.`);
}

function openFuelReport(sid) {
  const s = MS.stations[sid]; if (!s) return; const ft = P.settings.fuelType, k = fuelKey(sid, ft), cur = stationPrice(s, ft);
  const pend = D.corr.filter((x) => x.pkey === k && Date.now() - Date.parse(x.created_at) < FUEL_TTL && x.confirms < MIN_CONFIRMS && !x.mine);
  openDlg(`<form id="fuelForm"><h2>Prezzo ${esc(ft)}</h2><p class="meta" style="margin-top:0">${esc((s.b ? s.b + ' · ' : '') + (s.n || ''))}<br>${esc(s.a)}<br>Ora: <b>${eur(cur.v)}/l</b> (${cur.src === 'ufficiale' ? 'dato ufficiale' : 'segnalato'})</p>
    <p class="meta">${Auth.sb && Auth.user ? `La segnalazione la vedono tutti dopo ${MIN_CONFIRMS} conferme di altri utenti e vale 2 giorni.` : 'Senza account la segnalazione vale solo per te, per 2 giorni.'}</p>
    <div class="field"><label>Prezzo che hai visto (€/l)</label><input name="price" type="number" step="0.001" min="0.5" max="4" required inputmode="decimal"></div>
    <input type="hidden" name="sid" value="${esc(sid)}"><div id="fuelErr" class="banner" hidden></div>
    ${pend.map((x) => `<div class="orow"><div>Segnalato ${eur(x.price)}/l<div class="meta">${x.confirms}/${MIN_CONFIRMS} conferme</div></div><div class="r">${x.mineVote ? '<span class="meta">confermato</span>' : `<button type="button" class="btn small ghost" data-act="fuelconfirm" data-v="${x.id}" data-k="${esc(sid)}">È giusto</button>`}</div></div>`).join('')}
    <div style="display:flex;gap:8px;margin-top:8px"><button type="button" class="btn ghost" style="flex:1" data-act="close">Annulla</button><button class="btn" style="flex:1" type="submit">Invia</button></div></form>`);
}
