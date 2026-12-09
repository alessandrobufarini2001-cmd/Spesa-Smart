'use strict';
/* ============ avvio e comandi ============ */
function shrink(file, max = 260) {
  return new Promise((res, rej) => {
    const img = new Image(), u = URL.createObjectURL(file);
    img.onload = () => { const k = Math.min(1, max / Math.max(img.width, img.height)); const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(u); res(c.toDataURL('image/jpeg', .8)); };
    img.onerror = () => rej(new Error('immagine non valida')); img.src = u;
  });
}
async function calc() {
  S.planBusy = true; S.planErr = ''; render();
  try {
    const stores = await fetchStores();
    if (!stores.length) S.planErr = 'Non trovo supermercati vicini: aumenta il raggio in Impostazioni oppure scrivi tu le distanze.';
    else S.plan = Planner.plan({ items: P.list, offers: ALL, stores, home: P.settings.home || {}, fuelPrice: fuelInfo().price, consumption: l100(), maxStops: P.settings.maxStops, region: P.settings.region, cards: cardChains(), today: TODAY });
  } catch (e) { S.planErr = 'Non riesco a trovare i supermercati vicini (mappe non raggiungibili). Riprova o scrivi le distanze a mano in Impostazioni.'; }
  S.planBusy = false; render();
}
const setTab = (t) => { if (t !== 'more' || S.tab === 'more') S.sub = null; S.tab = t; render(); window.scrollTo(0, 0); };
const reopen = (key) => { if ($('#dlg').open) openProduct(key); };

const ACT = {
  reload: async () => { S.offRes = null; await loadData(); await loadCorrections(); render(); toast('Dati ricaricati'); },
  report: (v) => openReport(v), open: (v) => openProduct(v),
  fav: (v, el) => { if (P.fav[v]) delete P.fav[v]; else { const p = known.get(v) || productByKey(v) || {}; P.fav[v] = { name: p.name || v, brand: p.brand || '', img: p.img || '', cat: p.cat || '' }; } save(); render(); if (el.dataset.dlg) openProduct(v); },
  addlist: (v) => addToList(v),
  qty: (v, el) => { const i = P.list.find((x) => x.id === v); if (!i) return; i.qty += +el.dataset.d; if (i.qty < 1) P.list = P.list.filter((x) => x !== i); S.plan = null; save(); render(); },
  rmitem: (v) => { P.list = P.list.filter((x) => x.id !== v); S.plan = null; save(); render(); },
  clearlist: () => { if (confirm('Svuotare la lista?')) { P.list = []; S.plan = null; save(); render(); } },
  goplan: () => { S.tab = 'plan'; S.plan = null; render(); calc(); },
  calc: () => calc(),
  view: (v) => { S.view = v; S.cat = ''; S.page = 1; S.loadAll = false; render(); },
  gotoview: (v) => { S.tab = 'prices'; S.view = v; S.cat = ''; S.q = ''; S.page = 1; S.loadAll = false; render(); },
  cat: async (v) => { S.cat = v; S.page = 1; if (v) { await loadShard(v); } render(); },
  more: () => { S.page++; rerenderResults(); },
  loadall: async () => { const b = $('[data-act=loadall]'); if (b) b.textContent = 'Carico…'; await Promise.all(((D.cat && D.cat.cats) || []).map((c) => loadShard(c.id))); S.loadAll = true; S.page = 1; rerenderResults(); },
  chain: (v) => { S.fChain = v; S.page = 1; render(); },
  promo: () => { S.fPromo = !S.fPromo; S.page = 1; render(); },
  theme: (v) => { P.settings.theme = v; save(); applyTheme(); render(); },
  accent: (v) => { P.settings.accent = v || null; save(); applyTheme(); render(); },
  geo: () => { if (!navigator.geolocation) return toast('Posizione non disponibile'); toast('Cerco la tua posizione…'); navigator.geolocation.getCurrentPosition(async (p) => { await setHome(p.coords.latitude, p.coords.longitude, 'La mia posizione'); render(); toast('Posizione impostata'); }, () => toast('Non riesco a leggere la posizione: consenti l\'accesso o cerca una città'), { enableHighAccuracy: false, timeout: 15000 }); },
  geosearch: async () => { const q = ($('#addr') || {}).value; if (!q) return; try { S.geo = await geoSearch(q); } catch (e) { toast('Ricerca non riuscita'); } render(); },
  geopick: async (v) => { const g = S.geo[+v]; if (!g) return; await setHome(+g.lat, +g.lon, g.display_name, g); S.geo = []; render(); toast('Posizione impostata'); },
  delstore: (v) => { P.manualStores.splice(+v, 1); save(); render(); },
  export: () => { const b = new Blob([JSON.stringify(syncable())], { type: 'application/json' }); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'spesasmart-backup.json'; a.click(); },
  wipe: () => { if (confirm('Cancellare tutti i tuoi dati su questo telefono?')) { P = freshState(); save(); rebuildOffers(); applyTheme(); render(); } },
  sub: (v, el) => { S.tab = 'more'; S.sub = v || null; if (el.dataset.tab) S.tab = el.dataset.tab; render(); window.scrollTo(0, 0); },
  servings: (v) => { S.servings = +v; render(); },
  recipeadd: (v) => { const r = RECIPES.find((x) => x.id === v), f = (S.servings || 4) / 4; for (const [name, q, u] of r.ing) { const need = fmtQty(q * f, u); const ex = P.list.find((i) => !i.pid && norm(i.q) === norm(name)); if (ex) ex.need = need; else P.list.push({ id: uid(), q: name, qty: 1, need }); } S.plan = null; save(); render(); toast('Ingredienti aggiunti alla lista'); },
  cardadd: () => openCardForm(''), cardedit: (v) => openCardForm(v), cardshow: (v) => showCard(v),
  carddel: (v) => { if (confirm('Eliminare la carta?')) { P.cards = P.cards.filter((c) => c.id !== v); S.plan = null; save(); render(); } },
  confirm: async (v, el) => { const e = await confirmCorrection(+v); toast(e || 'Grazie!'); reopen(el.dataset.k); render(); },
  close: () => closeDlg(),
  gatemode: () => { gateMode = gateMode === 'in' ? 'up' : 'in'; renderGate(); },
  google: async () => { const e = await signInGoogle(rememberOn()); if (e) gateMessage(e); },
  forgot: async () => { const em = ($('#authForm [name=email]') || {}).value; if (!em) return gateMessage('Scrivi la tua email, poi premi di nuovo.'); gateMessage((await resetPassword(em)) || 'OK:Ti ho mandato un\'email per scegliere una nuova password.'); },
  logout: async () => { await signOut(); renderGate(); render(); },
  mapsearch: async () => {
    const q = ($('#mapq') || {}).value;
    if (q) { try { const r = await geoSearch(q); if (!r.length) return toast('Luogo non trovato'); MS.center = { lat: +r[0].lat, lon: +r[0].lon, z: 13 }; MAP.setView([MS.center.lat, MS.center.lon], 13); } catch (e) { return toast('Ricerca non riuscita'); } }
    loadMapPoints();
  },
  mapgeo: () => { if (!navigator.geolocation) return toast('Posizione non disponibile'); navigator.geolocation.getCurrentPosition(async (p) => { await setHome(p.coords.latitude, p.coords.longitude, 'La mia posizione'); MS.center = { lat: p.coords.latitude, lon: p.coords.longitude, z: 13 }; render(); }, () => toast('Non riesco a leggere la posizione'), { timeout: 15000 }); },
  fuelrep: (v) => openFuelReport(v),
  fuelconfirm: async (v, el) => { const e = await confirmCorrection(+v); toast(e || 'Grazie!'); openFuelReport(el.dataset.k); loadMapPoints(); },
  maptoggle: (v) => { if (v === 'shop') MS.shopOn = !MS.shopOn; else MS.fuelOn = !MS.fuelOn; document.querySelectorAll('[data-act=maptoggle]').forEach((b) => b.classList.toggle('on', b.dataset.v === 'shop' ? MS.shopOn : MS.fuelOn)); loadMapPoints(); },
};

document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-tab]');
  if (t && !t.dataset.act) { setTab(t.dataset.tab); return; }
  const a = e.target.closest('[data-act]');
  if (!a) return;
  if (a.matches('label') || a.closest('label')) return;
  // un tocco su un bottone dentro una scheda non deve aprire la scheda
  if (a.dataset.act === 'open' && e.target.closest('.acts')) return;
  const f = ACT[a.dataset.act]; if (!f) return;
  if (a.dataset.act !== 'open' || !e.target.closest('button')) { e.preventDefault(); f(a.dataset.v, a); }
});
document.addEventListener('input', (e) => {
  const t = e.target;
  if (t.id === 'q') { S.q = t.value; S.page = 1; S.offRes = null; rerenderResults(); offSearch(); }
  else if (t.id === 'customAccent') { P.settings.accent = t.value; applyTheme(); save(); }
});
document.addEventListener('change', async (e) => {
  const t = e.target;
  if (t.dataset && t.dataset.set) {
    const k = t.dataset.set; let v = t.value;
    if (['kml', 'fuelOverride', 'budget'].includes(k)) v = v === '' ? (k === 'kml' ? 14 : null) : Math.max(0, +v);
    if (['radiusKm', 'maxStops'].includes(k)) v = +v;
    P.settings[k] = v; if (k === 'radiusKm') P.storesCache = null; S.plan = null; save(); render();
  } else if (t.id === 'photoIn' && t.files[0]) {
    try { P.photos[t.dataset.key] = await shrink(t.files[0]); save(); render(); openProduct(t.dataset.key); toast('Foto salvata'); } catch (err) { toast('Foto non valida'); }
  } else if (t.id === 'imp' && t.files[0]) {
    try { const j = JSON.parse(await t.files[0].text()); P = Object.assign(freshState(), j); P.settings = Object.assign(freshState().settings, j.settings || {}); save(); rebuildOffers(); applyTheme(); render(); toast('Backup importato'); } catch (err) { toast('File non valido'); }
  }
});
document.addEventListener('submit', async (e) => {
  const f = e.target; e.preventDefault();
  const fd = Object.fromEntries(new FormData(f));
  if (f.id === 'authForm') {
    const btn = f.querySelector('button[type=submit]'); btn.disabled = true;
    const remember = !!fd.remember;
    const err = gateMode === 'up' ? await signUp((fd.name || '').trim(), fd.email.trim(), fd.password, remember) : await signIn(fd.email.trim(), fd.password, remember);
    btn.disabled = false; if (err) gateMessage(err);
  } else if (f.id === 'addItem') {
    const v = $('#newItem').value.trim(); if (!v) return;
    const ex = P.list.find((i) => !i.pid && norm(i.q) === norm(v)); if (ex) ex.qty++; else P.list.push({ id: uid(), q: v.toLowerCase(), qty: 1 });
    S.plan = null; save(); render(); $('#newItem').focus();
  } else if (f.id === 'addStore') {
    P.manualStores.push({ chain: fd.chain.trim(), distKm: +fd.km }); S.plan = null; save(); render();
  } else if (f.id === 'cardForm') {
    const c = { id: fd.cid || uid(), chain: fd.chain.trim(), number: fd.number.trim(), format: fd.format, points: fd.points.trim(), perks: fd.perks.trim() };
    const i = P.cards.findIndex((x) => x.id === c.id); if (i >= 0) P.cards[i] = c; else P.cards.push(c);
    S.plan = null; save(); closeDlg(); render();
  } else if (f.id === 'fuelForm') {
    const s = MS.stations[fd.sid]; const price = +fd.price;
    const err = await submitFuelReport(s, P.settings.fuelType, price, '');
    if (err) { const b = $('#fuelErr'); b.hidden = false; b.textContent = err; return; }
    closeDlg(); loadMapPoints(); toast('Grazie! Prezzo segnalato');
  } else if (f.id === 'reportForm') {
    const name = fd.name.trim(); const key = fd.key || 'g:' + norm(name);
    const err = await submitCorrection({ pkey: key, name, brand: fd.brand, chain: chainOf(fd.chain) || fd.chain.trim(), price: +fd.price, qty: fd.qty ? +fd.qty : null, unit: fd.unit, validTo: fd.validTo });
    if (err) { const b = $('#repErr'); b.hidden = false; b.textContent = err; return; }
    closeDlg(); render(); toast('Grazie! Prezzo salvato');
  }
});

(async function boot() {
  loadState(); applyTheme();
  try { await initAuth(); } catch (e) { console.warn('login non disponibile', e); }
  renderGate();
  await loadData();
  if (Auth.user) { try { await Cloud.pull(); await loadCorrections(); applyTheme(); } catch (e) { /* ok */ } }
  render(); renderGate();
})();
