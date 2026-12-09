'use strict';
/* ============ icone ============ */
const IC = {
  cart: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 4h2l2.4 11.2a1 1 0 0 0 1 .8h8.8a1 1 0 0 0 1-.78L20 8H6"/><path d="M13 9v4M11 11h4"/><circle cx="9.5" cy="20" r="1.3"/><circle cx="17" cy="20" r="1.3"/></svg>',
  trash: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v6M14 11v6"/></svg>',
  edit: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>',
  heart: (on) => `<svg width="22" height="22" viewBox="0 0 24 24" fill="${on ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8z"/></svg>`,
  back: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>',
};
const known = new Map(); // prodotti mostrati (per riaprirli dal tocco)

/* ============ disegno ============ */
function render() {
  const f = { home: vHome, prices: vPrices, list: vList, plan: vPlan, map: vMap, more: vMore }[S.tab];
  $('#view').innerHTML = f();
  $$('nav button').forEach((b) => b.classList.toggle('on', b.dataset.tab === (S.tab === 'plan' ? 'list' : S.tab)));
  $('#fab').style.display = S.tab === 'prices' ? 'grid' : 'none';
  const c = P.list.length; $('#cnt').hidden = !c; $('#cnt').textContent = c;
  const a = newDrops().length; $('#cntAlert').hidden = !a; $('#cntAlert').textContent = a;
  if (S.tab === 'map') initMap();
}
const rerenderResults = () => { const r = $('#results'); if (r) r.innerHTML = resultsHtml(); };
const banner = (t, cls) => `<div class="banner ${cls || ''}">${t}</div>`;

/* ============ scheda prodotto (riga della lista) ============ */
function priceBlock(p) {
  const offers = effOffers(p.offers || []);
  if (!offers.length) return `<div class="wait">In attesa di prezzo</div>${p.chain ? `<div class="meta">Marchio ${esc(p.chain)}</div>` : ''}`;
  const b = offers[0], d = discPct(b);
  return `<div><span class="price">${eur(b.price)}</span><span class="unit">${esc(unitTxt(b))}</span>${d ? `<span class="badge">-${d}%</span>` : b.promo ? '<span class="badge">Offerta</span>' : ''}</div>
    <div><span class="chain">${esc(b.chain)}</span>${b.needsCard ? '' : b.loyalty ? '<span class="tag">con carta</span>' : ''}${offers.length > 1 ? `<span class="meta"> · +${offers.length - 1} supermercati</span>` : ''}</div>`;
}
function cardHtml(p) {
  known.set(p.key, p);
  return `<article class="card prod" data-act="open" data-v="${esc(p.key)}">${thumb(p)}
    <div class="pbody"><h3>${esc(p.name)}</h3><div class="meta">${[p.brand && !norm(p.name).includes(norm(p.brand)) ? esc(p.brand) : '', esc(p.qty || '')].filter(Boolean).join(' · ')}</div>${priceBlock(p)}</div>
    <div class="acts"><button class="iconbtn ${isFav(p.key) ? 'fav' : ''}" data-act="fav" data-v="${esc(p.key)}" aria-label="Preferito">${IC.heart(isFav(p.key))}</button><button class="iconbtn" data-act="addlist" data-v="${esc(p.key)}" aria-label="Aggiungi alla lista">${IC.cart}</button></div></article>`;
}

/* ============ HOME ============ */
function vHome() {
  const m = D.meta, c = (m && m.counts) || { total: 0, priced: 0, waiting: 0, offers: 0 };
  let h = `<h2 class="hello">${Auth.user ? 'Ciao ' + esc(userName()) : 'Ciao'} 👋</h2>`;
  if (D.error) h += banner('Non riesco a caricare i dati. Apri l\'app dal suo indirizzo web e ricarica.');
  const st = (m && m.status) || {};
  h += `<div class="card status"><div class="meta">Ultimo aggiornamento automatico</div><div class="big2">${m && m.updated ? esc(dtIt(m.updated)) : 'non ancora avvenuto'}</div>
    ${Object.keys(st).length ? `<div class="chips2">${Object.entries(st).map(([id, s]) => `<span class="pill ${s.ok ? 'ok' : 'ko'}">${s.ok ? '✓' : '⚠'} ${esc(id)}${s.ok ? ' · ' + s.count : ''}</span>`).join('')}</div>${Object.entries(st).filter(([, s]) => !s.ok).map(([id, s]) => `<div class="meta">⚠ ${esc(id)}: ${esc(s.error || 'non riuscito')}</div>`).join('')}` : '<div class="meta" style="margin-top:6px">I prezzi arrivano con l\'aggiornamento automatico notturno.</div>'}
    ${m && m.catalogStatus ? `<div class="meta" style="margin-top:6px">Catalogo: ${(m.catalogStatus.total || 0).toLocaleString('it-IT')} prodotti${m.catalogStatus.mode === 'api' ? ' (si amplia ogni notte)' : ''}${m.catalogStatus.error ? ' · ⚠ ' + esc(m.catalogStatus.error) : ''}</div>` : ''}
    ${D.fuel && D.fuel.updated ? `<div class="meta" style="margin-top:6px">Carburanti: ${esc(dtIt(D.fuel.updated))}</div>` : ''}</div>`;
  h += `<div class="counters"><button data-act="gotoview" data-v="all"><b>${c.total.toLocaleString('it-IT')}</b>Totale prodotti</button><button data-act="gotoview" data-v="priced"><b>${c.priced.toLocaleString('it-IT')}</b>Con prezzo</button><button data-act="gotoview" data-v="waiting"><b>${c.waiting.toLocaleString('it-IT')}</b>In attesa di prezzo</button></div>`;
  // Oggi in offerta
  const promos = Planner.effective(ALL, { today: TODAY, region: P.settings.region, cards: cardChains() }).filter((o) => !o.needsCard && (o.promo || o.oldPrice) && o.source !== 'openprices').sort((a, b) => discPct(b) - discPct(a) || a.price - b.price);
  const seen = new Set(), top = [];
  for (const o of promos) { const k = pkeyOf(o) + o.chain; if (!seen.has(k)) { seen.add(k); top.push(o); } if (top.length >= 12) break; }
  h += '<h2>Oggi in offerta</h2>';
  if (top.length) h += `<div class="hscroll">${top.map((o) => { const p = { key: pkeyOf(o), name: o.name, brand: o.brand, img: o.img, cat: o.category, offers: BY_KEY.get(pkeyOf(o)) || [o] }; known.set(p.key, p); return `<article class="mini" data-act="open" data-v="${esc(p.key)}">${thumb(p)}<div class="mn">${esc(o.name)}</div><div><b>${eur(o.price)}</b>${discPct(o) ? `<span class="badge">-${discPct(o)}%</span>` : ''}</div><div class="meta">${esc(o.chain)}</div></article>`; }).join('')}</div>`;
  else h += `<div class="card empty2">Nessuna offerta caricata per ora.<br><span class="meta">Il robot legge i volantini ogni notte: torna domani mattina.</span></div>`;
  // Preferiti aggiornati
  h += '<h2>I tuoi preferiti</h2>';
  const favs = Object.entries(P.fav);
  const drops = favDrops();
  if (drops.length) h += drops.slice(0, 5).map((d) => `<div class="alert">📉 <b>${esc(d.name)}</b> è scesa da ${eur(d.from)} a <b>${eur(d.to)}</b> da ${esc(d.chain)}</div>`).join('');
  if (favs.length) h += favs.slice(0, 6).map(([k, f]) => favRow(k, f)).join('') + (favs.length > 6 ? '<button class="linkbtn" data-act="sub" data-v="fav">Vedi tutti</button>' : '');
  else h += '<div class="card empty2">Tocca il ❤ su un prodotto per seguirlo.<br><span class="meta">Ti avviso qui quando scende di prezzo: solo per i preferiti, niente spam.</span></div>';
  // Benzina
  const f = fuelInfo();
  h += `<h2>Benzina oggi</h2><div class="card"><div class="meta">${esc(P.settings.fuelType)} · ${esc(f.source)}</div><div class="big2">${f.auto ? eur(f.auto) + ' /l' : 'non ancora scaricata'}</div></div>`;
  if (!P.list.length) h += '<button class="btn block" data-tab="list" style="margin-top:12px">Crea la tua lista della spesa</button>';
  return h;
}
function favRow(k, f) {
  const p = productByKey(k) || { key: k, name: f.name, brand: f.brand || '', offers: [], cat: f.cat || 'altro', img: f.img || '' };
  known.set(k, p);
  return `<article class="card prod" data-act="open" data-v="${esc(k)}">${thumb(p)}<div class="pbody"><h3>${esc(p.name)}</h3>${priceBlock(p)}</div><div class="acts"><button class="iconbtn fav" data-act="fav" data-v="${esc(k)}">${IC.heart(true)}</button></div></article>`;
}

/* ============ PREZZI / CATALOGO ============ */
const PAGE = 40;
function matchP(p, q) { return Planner.matches(q, { name: p.name, generic: p.name, brand: p.brand }); }
function currentList() {
  const q = S.q.trim();
  if (S.view === 'priced') {
    return pricedProducts().filter((p) => (!S.fChain || p.offers.some((o) => o.chain === S.fChain)) && (!S.fPromo || p.offers.some((o) => o.promo)) && (!q || matchP(p, q))).sort((a, b) => a.name.localeCompare(b.name, 'it'));
  }
  const cats = S.cat ? [S.cat] : q || S.loadAll ? Object.keys(D.shards) : [];
  let out = [];
  for (const c of cats) for (const r of D.shards[c] || []) {
    const p = productFromRow(r, c);
    if (S.view === 'waiting' && effOffers(p.offers).length) continue;
    if (q && !matchP(p, q)) continue;
    out.push(p);
  }
  return out;
}
function resultsHtml() {
  const list = currentList();
  const shown = list.slice(0, S.page * PAGE);
  let h = '';
  if (S.view !== 'priced' && !S.cat && !S.q.trim() && !S.loadAll) {
    const cats = (D.cat && D.cat.cats) || [];
    if (!cats.length) return `<div class="empty">Il catalogo non è ancora stato scaricato.<br><span class="meta">Arriva con il primo aggiornamento automatico.</span></div>`;
    return `<div class="cats">${cats.map((c) => `<button class="catbtn" data-act="cat" data-v="${c.id}"><span>${CAT_ICON[c.id] || '🛒'}</span><b>${esc(c.label)}</b><small>${c.count.toLocaleString('it-IT')}</small></button>`).join('')}</div>`
      + `<button class="btn ghost block" data-act="loadall" style="margin-top:10px">Cerca in tutto il catalogo (${((D.cat && D.cat.total) || 0).toLocaleString('it-IT')} prodotti)</button>`;
  }
  if (!list.length) h = `<div class="empty">${S.view === 'priced' ? 'Nessun prodotto con prezzo trovato.<br><span class="meta">Prova a cercare nel catalogo completo o cambia filtro.</span>' : 'Nessun prodotto trovato in questa selezione.'}</div>`;
  else h = shown.map(cardHtml).join('') + (list.length > shown.length ? `<button class="btn ghost block" data-act="more">Mostra altri (${list.length - shown.length})</button>` : '');
  if (S.q.trim().length >= 3 && S.view === 'priced' && D.cat && D.cat.total) h += `<button class="btn ghost block" data-act="view" data-v="all" style="margin-top:8px">Cerca “${esc(S.q.trim())}” in tutto il catalogo</button>`;
  return h;
}
function vPrices() {
  const c = (D.meta && D.meta.counts) || { total: 0, priced: 0, waiting: 0 };
  const chains = [...new Set(ALL.map((o) => o.chain))].sort();
  const cats = (D.cat && D.cat.cats) || [];
  let h = `<div class="counters small">${[['all', c.total, 'Totale'], ['priced', c.priced, 'Con prezzo'], ['waiting', c.waiting, 'In attesa']].map(([v, n, l]) => `<button class="${S.view === v ? 'on' : ''}" data-act="view" data-v="${v}"><b>${n.toLocaleString('it-IT')}</b>${l}</button>`).join('')}</div>
  <div class="bar"><input id="q" type="search" placeholder="Cerca un prodotto o una marca…" value="${esc(S.q)}" autocomplete="off"></div>`;
  if (S.view === 'priced') h += `<div class="chips"><button class="chip ${!S.fChain ? 'on' : ''}" data-act="chain" data-v="">Tutti</button>${chains.map((x) => `<button class="chip ${S.fChain === x ? 'on' : ''}" data-act="chain" data-v="${esc(x)}">${esc(x)}</button>`).join('')}<button class="chip promo ${S.fPromo ? 'on' : ''}" data-act="promo">% Solo offerte</button></div>`;
  else h += `<div class="chips"><button class="chip ${!S.cat ? 'on' : ''}" data-act="cat" data-v="">Categorie</button>${cats.map((x) => `<button class="chip ${S.cat === x.id ? 'on' : ''}" data-act="cat" data-v="${x.id}">${CAT_ICON[x.id] || ''} ${esc(x.label)}</button>`).join('')}</div>`;
  h += `<div id="results">${resultsHtml()}</div><div id="offres">${offHtml()}</div>`;
  return h;
}
/* ricerca live su Open Food Facts */
function offHtml() {
  const r = S.offRes;
  if (S.q.trim().length < 3) return '';
  if (S.offBusy) return '<h2>Su Open Food Facts</h2><div class="meta">Cerco…</div>';
  if (!r || r.q !== S.q.trim()) return '';
  if (r.error) return `<h2>Su Open Food Facts</h2><div class="meta">Ricerca non disponibile in questo momento.</div>`;
  if (!r.items.length) return '<h2>Su Open Food Facts</h2><div class="meta">Nessun risultato.</div>';
  return `<h2>Su Open Food Facts</h2><div class="meta" style="margin-bottom:8px">Catalogo mondiale con foto e marche. Senza prezzo finché non arriva da un volantino.</div>${r.items.map(cardHtml).join('')}`;
}
let offTimer, offAbort;
function offSearch() {
  clearTimeout(offTimer);
  const q = S.q.trim();
  if (q.length < 3) { S.offRes = null; S.offBusy = false; const e = $('#offres'); if (e) e.innerHTML = ''; return; }
  offTimer = setTimeout(async () => {
    if (S.offRes && S.offRes.q === q) return;
    S.offBusy = true; { const e = $('#offres'); if (e) e.innerHTML = offHtml(); }
    try {
      if (offAbort) offAbort.abort();
      offAbort = new AbortController();
      const url = 'https://world.openfoodfacts.org/cgi/search.pl?search_simple=1&action=process&json=1&page_size=20&sort_by=unique_scans_n&tagtype_0=countries&tag_contains_0=contains&tag_0=italy&fields=code,product_name,brands,quantity,image_front_small_url,categories_tags&search_terms=' + encodeURIComponent(q);
      const res = await fetch(url, { signal: offAbort.signal });
      if (!res.ok) throw new Error(res.status);
      const j = await res.json();
      const items = (j.products || []).filter((x) => x.code && x.product_name).map((x) => {
        const key = 'ean:' + x.code; const cat = catGuess(x.categories_tags);
        return { key, pid: x.code, name: x.product_name, brand: (x.brands || '').split(',')[0].trim(), qty: x.quantity || '', img: x.image_front_small_url || '', cat, chain: D.brandChain[norm((x.brands || '').split(',')[0])] || '', offers: BY_KEY.get(key) || [] };
      });
      S.offRes = { q, items };
    } catch (e) { if (e.name === 'AbortError') return; S.offRes = { q, items: [], error: true }; }
    S.offBusy = false; const e = $('#offres'); if (e) e.innerHTML = offHtml();
  }, 600);
}
function catGuess(tags) { const s = (tags || []).join(' '); return /dairies|cheese|milk|yogurt/.test(s) ? 'latticini' : /pasta|rice/.test(s) ? 'pasta' : /meat|ham|sausage/.test(s) ? 'salumi' : /fruit/.test(s) ? 'frutta' : /vegetable/.test(s) ? 'verdura' : /beverage|water|juice/.test(s) ? 'bevande' : /chocolate|biscuit|snack|dessert/.test(s) ? 'dolci' : /bread/.test(s) ? 'pane' : 'altro'; }

/* ============ dettaglio prodotto ============ */
function openProduct(key) {
  const p = known.get(key) || productByKey(key);
  if (!p) return;
  const all = (BY_KEY.get(key) || []).slice().sort((a, b) => (a.unitPrice ?? a.price) - (b.unitPrice ?? b.price));
  const eff = new Set(effOffers(all).map((o) => o.id));
  const pend = D.corr.filter((c) => c.pkey === key && c.confirms < MIN_CONFIRMS && !c.mine);
  const rows = all.length ? all.map((o) => `<div class="orow"><div><span class="chain">${esc(o.chain)}</span>${o.promo ? '<span class="badge">Offerta</span>' : ''}${o.loyalty ? `<span class="tag">${cardChains().some((c) => norm(c) === norm(o.chain)) ? 'con la tua carta' : 'solo con carta'}</span>` : ''}
      <div class="meta">${[sizeOf(o), SRC[o.source], o.validTo && o.promo ? 'fino al ' + dmy(o.validTo) : o.source === 'openprices' && o.validFrom ? 'visto il ' + dmy(o.validFrom) : '', o.areas ? esc(o.areas.join(', ')) : '', o.confirms ? o.confirms + ' conferme' : '', o.note ? esc(o.note) : ''].filter(Boolean).join(' · ')}</div></div>
      <div class="r"><b>${eur(o.price)}</b>${o.oldPrice ? `<s class="meta"> ${eur(o.oldPrice)}</s>` : ''}<div class="meta">${esc(unitTxt(o))}</div></div></div>`).join('') : '<div class="wait" style="margin:10px 0">In attesa di prezzo: non è ancora comparso in nessun volantino.</div>';
  openDlg(`<div class="dhead">${thumb(p)}<div><h2 style="margin:0">${esc(p.name)}</h2><div class="meta">${[p.brand, p.qty, p.chain ? 'Marchio ' + p.chain : ''].filter(Boolean).map(esc).join(' · ')}</div>${p.pid && !p.seed ? `<div class="meta">Codice ${esc(p.pid)}</div>` : ''}</div></div>
    <div class="dacts"><button class="btn small ${isFav(key) ? '' : 'ghost'}" data-act="fav" data-v="${esc(key)}" data-dlg="1">${IC.heart(isFav(key))} ${isFav(key) ? 'Nei preferiti' : 'Preferito'}</button><button class="btn small ghost" data-act="addlist" data-v="${esc(key)}">${IC.cart} In lista</button></div>
    <h2>Prezzi in ogni supermercato</h2><div class="olist">${rows}</div>
    ${all.some((o) => !eff.has(o.id)) ? '<div class="meta">I prezzi “solo con carta” contano nei calcoli solo se aggiungi la carta in Altro → Carte fedeltà.</div>' : ''}
    ${pend.length ? `<h2>Segnalazioni da confermare</h2>${pend.map((c) => `<div class="orow"><div><span class="chain">${esc(c.chain)}</span><div class="meta">${c.confirms}/${MIN_CONFIRMS} conferme${c.note ? ' · ' + esc(c.note) : ''}</div></div><div class="r"><b>${eur(c.price)}</b><br>${c.mineVote ? '<span class="meta">confermato</span>' : `<button class="btn small ghost" data-act="confirm" data-v="${c.id}" data-k="${esc(key)}">È giusto</button>`}</div></div>`).join('')}` : ''}
    <div class="dacts" style="margin-top:14px"><button class="btn small ghost" data-act="report" data-v="${esc(key)}">Il prezzo è sbagliato? Correggilo</button><label class="btn small ghost" style="cursor:pointer">Carica foto<input type="file" accept="image/*" id="photoIn" data-key="${esc(key)}" hidden></label></div>
    <button class="btn ghost block" data-act="close" style="margin-top:12px">Chiudi</button>`);
}
function openReport(key) {
  const p = key ? known.get(key) || productByKey(key) : null;
  const names = [...new Set(pricedProducts().map((x) => x.name))].slice(0, 300);
  const chains = [...new Set(CHAINS.map((c) => c[0]).concat(ALL.map((o) => o.chain)))];
  const shared = !!(Auth.sb && Auth.user);
  openDlg(`<form id="reportForm"><h2>${p ? 'Correggi un prezzo' : 'Segnala un prezzo'}</h2>
    <p class="meta" style="margin-top:0">${shared ? `La segnalazione la vedono tutti. Conta nei calcoli dopo ${MIN_CONFIRMS} conferme di altri utenti.` : 'Senza account la correzione vale solo su questo telefono.'}</p>
    <div class="field"><label>Prodotto</label><input name="name" required value="${esc(p ? p.name : '')}" list="rn" placeholder="es. Ricottine Vallelata"></div><datalist id="rn">${names.map((n) => `<option value="${esc(n)}">`).join('')}</datalist>
    <div class="field"><label>Supermercato</label><input name="chain" required list="rc" placeholder="es. Conad"></div><datalist id="rc">${chains.map((c) => `<option value="${esc(c)}">`).join('')}</datalist>
    <div class="two"><div class="field"><label>Prezzo (€)</label><input name="price" type="number" step="0.01" min="0.01" required inputmode="decimal"></div>
    <div class="field"><label>Confezione</label><div style="display:flex;gap:6px"><input name="qty" type="number" step="any" min="0" placeholder="200" style="min-width:0" value="${p && p.qty ? parseFloat(p.qty) || '' : ''}"><select name="unit">${['g', 'kg', 'ml', 'l', 'pz'].map((u) => `<option>${u}</option>`).join('')}</select></div></div></div>
    <div class="field"><label>Valido fino al (facoltativo)</label><input name="validTo" type="date"></div>
    <input type="hidden" name="key" value="${esc(p ? p.key : '')}"><input type="hidden" name="brand" value="${esc(p ? p.brand : '')}">
    <div id="repErr" class="banner" hidden></div>
    <div style="display:flex;gap:8px;margin-top:6px"><button type="button" class="btn ghost" style="flex:1" data-act="close">Annulla</button><button class="btn" style="flex:1" type="submit">Invia</button></div></form>`);
}

/* ============ LISTA ============ */
function addToList(key) {
  const p = known.get(key) || productByKey(key); if (!p) return;
  const ex = P.list.find((i) => (i.pid && i.pid === p.pid) || (!i.pid && !p.pid && norm(i.q) === norm(p.name)));
  if (ex) ex.qty++;
  else P.list.push({ id: uid(), q: p.pid ? p.name : p.name.toLowerCase(), pid: p.pid && !p.seed ? p.pid : undefined, qty: 1, brand: p.brand || '' });
  S.plan = null; save(); render(); toast(`“${cap(p.name)}” aggiunto alla lista`);
}
function vList() {
  const eff = Planner.effective(ALL, { today: TODAY, region: P.settings.region, cards: cardChains() });
  const names = [...new Set(pricedProducts().map((p) => p.name))].sort((a, b) => a.localeCompare(b, 'it')).slice(0, 400);
  const rows = P.list.map((it) => {
    const b = Planner.bestFor(it, eff, TODAY);
    return `<article class="card"><div class="item"><div class="name"><b>${esc(it.q)}</b>${it.need ? `<span class="meta">Servono ${esc(it.need)}</span>` : ''}${b ? `<span class="meta">Costa meno da <b>${esc(b.chain)}</b>: ${eur(b.price)} <span class="muted">(${esc(unitTxt(b))})</span></span>` : '<span class="meta est">In attesa di prezzo</span>'}</div>
      <div class="qty"><button data-act="qty" data-v="${esc(it.id)}" data-d="-1">−</button><b>${it.qty}</b><button data-act="qty" data-v="${esc(it.id)}" data-d="1">+</button></div>
      <button class="iconbtn" data-act="rmitem" data-v="${esc(it.id)}" aria-label="Rimuovi">${IC.trash}</button></div></article>`;
  }).join('');
  return `<form id="addItem" class="bar" style="display:flex;gap:8px;margin-bottom:12px"><input id="newItem" list="names" type="text" placeholder="Aggiungi un prodotto (es. latte)" autocomplete="off" style="flex:1"><button class="btn" type="submit">Aggiungi</button></form><datalist id="names">${names.map((n) => `<option value="${esc(n)}">`).join('')}</datalist>
  ${rows || '<div class="empty">La lista è vuota.<br><span class="meta">Aggiungi i prodotti che ti servono (o dalle Ricette), poi scopri dove conviene davvero comprarli.</span></div>'}
  ${P.list.length ? `<button class="btn block" data-act="goplan" style="margin-top:8px">Dove conviene fare la spesa?</button><button class="btn ghost block danger" data-act="clearlist" style="margin-top:8px">Svuota la lista</button>` : ''}`;
}

/* ============ RISPARMIO (costo totale reale) ============ */
function vPlan() {
  const s = P.settings;
  let h = `<button class="linkbtn back" data-tab="list">${IC.back} Lista</button>`;
  if (!P.list.length) return h + '<div class="empty">Prima aggiungi dei prodotti alla lista.</div>';
  if (!s.home && !P.manualStores.length) h += banner('Per calcolare i chilometri imposta la tua posizione (o le distanze) in <b>Altro → Impostazioni</b>.') + '<button class="btn block" data-act="sub" data-v="settings" data-tab="more">Apri Impostazioni</button>';
  else h += `<button class="btn block" data-act="calc" ${S.planBusy ? 'disabled' : ''}>${S.planBusy ? '<span class="spin"></span> Calcolo in corso…' : 'Calcola dove conviene fare la spesa'}</button>`;
  if (S.planErr) h += banner(esc(S.planErr));
  if (S.plan) h += planHtml(S.plan);
  return h;
}
function planHtml(r) {
  if (!r.best) return '<div class="empty">Non ho trovato prezzi validi per i prodotti in lista nei supermercati vicini.<br><span class="meta">I prodotti “in attesa di prezzo” non si possono confrontare finché non compaiono nei volantini.</span></div>';
  const b = r.best, v = r.verdict;
  let h = '';
  if (v && v.type === 'stay') {
    h += `<div class="verdict stay"><b>NON CONVIENE spostarsi: resta dove sei</b><div>Fai la spesa da <b>${esc(v.chain)}</b>.${v.alt ? ` Da ${esc(v.alt.chains.join(' + '))} spenderesti ${eur(v.goodsSaving)} in meno di spesa, ma ${eur(v.extraFuel)} in più di benzina.` : ' È anche il più economico.'}</div></div>`;
  } else if (v && v.type === 'go') {
    h += `<div class="verdict go"><b>CONVIENE andare${b.chains.length > 1 ? ' in ' + b.chains.length + ' supermercati' : ''}: ${esc(b.chains.join(' → '))}</b><div>Risparmi <b>${eur(v.saving)}</b> rispetto a fare tutto da ${esc(v.chain)} (spesa −${eur(v.goodsSaving)}, benzina +${eur(Math.max(0, v.extraFuel))}).</div></div>`;
  }
  h += `<div class="hero"><h2>Costo totale reale</h2><div class="big">${eur(b.total)}</div><div style="opacity:.9;font-size:.85rem">spesa + benzina andata e ritorno</div>
    <div class="grid"><div>Spesa<b>${eur(b.goods)}</b></div><div>Benzina<b>${eur(b.fuel)}</b></div><div>Percorso<b>${num1(b.km)} km</b></div></div></div>`;
  const bud = P.settings.budget;
  if (bud > 0) {
    const over = b.total - bud, pct = Math.min(100, Math.round((b.total / bud) * 100));
    const pricey = b.assignments.slice().sort((x, y) => y.cost - x.cost);
    let need = over, cut = [];
    for (const a of pricey) { if (need <= 0) break; cut.push(a); need -= a.cost; }
    h += `<div class="card"><div class="meta">Budget ${eur(bud)}</div><div class="bar2 ${over > 0 ? 'over' : ''}"><i style="width:${pct}%"></i></div>${over > 0 ? `<b class="est">Sei oltre di ${eur(over)}.</b> Per rientrare puoi togliere: ${cut.map((a) => esc(a.item.q)).join(', ')}.` : `<b>Rientri nel budget: ti restano ${eur(-over)}.</b>`}</div>`;
  }
  if (b.estimatedCount) h += banner(`${b.estimatedCount} prodott${b.estimatedCount > 1 ? 'i' : 'o'} non ${b.estimatedCount > 1 ? 'hanno' : 'ha'} prezzo in questi negozi: uso un prezzo medio stimato (≈).`);
  const byChain = {};
  b.assignments.forEach((a) => { (byChain[a.chain || '_'] = byChain[a.chain || '_'] || []).push(a); });
  (b.chains.concat(byChain._ ? ['_'] : [])).forEach((c) => {
    const st = c === '_' ? null : b.stores.find((x) => x.chain === c);
    h += `<h2>${c === '_' ? 'Da trovare dove capita' : esc(c)} ${st ? `<span class="muted" style="font-weight:400;font-size:.85rem">· ${num1(st.distKm)} km da casa${st.name && st.name !== c ? ' · ' + esc(st.name) : ''}</span>` : ''}</h2><div class="card">`;
    h += byChain[c].map((a) => `<div class="stop"><span>${a.estimated ? '<span class="est">≈ </span>' : ''}${esc(a.item.q)}${a.item.qty > 1 ? ' ×' + a.item.qty : ''}${a.offer && a.offer.loyalty ? '<span class="tag">carta</span>' : ''}<span class="meta"> ${a.offer ? esc(a.offer.name) : ''}</span></span><b>${eur(a.cost)}</b></div>`).join('');
    h += '</div>';
  });
  if (r.unknown.length) h += banner(`In attesa di prezzo (esclusi dal calcolo): ${r.unknown.map((u) => esc(u.q)).join(', ')}`);
  if (r.singles && r.singles.length) h += `<h2>Supermercato per supermercato</h2><div class="card tbl"><div class="stop th"><span>Negozio</span><span>Km A/R · benzina · spesa</span><b>Totale reale</b></div>${r.singles.map((p) => `<div class="stop"><span>${esc(p.chains[0])}${p === r.best ? ' ✓' : ''}<span class="meta"> ${num1(p.km)} km · ${eur(p.fuel)} · ${eur(p.goods)}${p.estimatedCount ? ' ≈' : ''}</span></span><b>${eur(p.total)}</b></div>`).join('')}</div>`;
  if (r.plans.length > 1) h += `<h2>Altre alternative</h2><div class="card">${r.plans.slice(1, 5).map((p) => `<div class="stop"><span>${esc(p.chains.join(' + '))}<span class="meta"> · ${num1(p.km)} km · benzina ${eur(p.fuel)}</span></span><b>${eur(p.total)}</b></div>`).join('')}</div>`;
  const f = fuelInfo();
  h += `<p class="meta">Benzina ${eur(f.price)}/l (${esc(f.source)}) · ${P.settings.kml} km/l${P.settings.carName ? ' · ' + esc(P.settings.carName) : ''}. Km stimati in linea d'aria +30% per le curve. Il confronto usa il prezzo al kg/litro più basso per ogni prodotto e considera le tue carte fedeltà.</p>`;
  return h;
}

/* ============ ALTRO ============ */
function vMore() {
  const sub = S.sub;
  if (!sub) {
    const n = newDrops().length;
    const items = [['fav', '❤', 'Preferiti e avvisi', n ? `${n} nuovi ribassi` : `${Object.keys(P.fav).length} prodotti`], ['cards', '💳', 'Carte fedeltà', `${P.cards.length} carte`], ['recipes', '👩‍🍳', 'Ricette', 'Ingredienti in un tocco'], ['settings', '⚙️', 'Impostazioni', 'Aspetto, auto, posizione'], ['account', '👤', 'Account', Auth.user ? userName() : Auth.configured ? 'Accedi' : 'Login non attivo']];
    return `<div class="menu">${items.map(([k, i, t, d]) => `<button class="menurow" data-act="sub" data-v="${k}"><span class="mi">${i}</span><span><b>${t}</b><small>${esc(d)}</small></span><span class="chev">›</span></button>`).join('')}</div>`;
  }
  const back = `<button class="linkbtn back" data-act="sub" data-v="">${IC.back} Altro</button>`;
  if (sub === 'fav') return back + vFav();
  if (sub === 'cards') return back + vCards();
  if (sub === 'recipes') return back + vRecipes();
  if (sub.startsWith('recipe:')) return back.replace('data-v=""', 'data-v="recipes"') + vRecipe(sub.slice(7));
  if (sub === 'settings') return back + vSettings();
  if (sub === 'account') return back + vAccount();
  return back;
}
function vFav() {
  const favs = Object.entries(P.fav), drops = favDrops();
  let h = '<h2 style="margin-top:4px">Preferiti</h2>';
  if (drops.length) h += drops.map((d) => `<div class="alert">📉 <b>${esc(d.name)}</b> è scesa da ${eur(d.from)} a <b>${eur(d.to)}</b> da ${esc(d.chain)} <span class="meta">(${dmy(d.at)})</span></div>`).join('');
  else if (favs.length) h += '<div class="meta" style="margin-bottom:8px">Nessun ribasso recente sui tuoi preferiti.</div>';
  h += favs.length ? favs.map(([k, f]) => favRow(k, f)).join('') : '<div class="empty">Non hai ancora preferiti.<br><span class="meta">Tocca il ❤ su un prodotto: ti avviso solo quando scende di prezzo.</span></div>';
  if (P.seenDrops !== TODAY) { P.seenDrops = TODAY; save(); const a = $('#cntAlert'); if (a) a.hidden = true; }
  return h;
}
function vCards() {
  let h = `<h2 style="margin-top:4px">Carte fedeltà</h2><p class="meta" style="margin-top:0">Se hai la carta, i prezzi “solo con carta” contano nel confronto.</p>`;
  h += P.cards.map((c) => `<article class="card"><div class="item"><div class="name"><b>${esc(c.chain)}</b><span class="meta">${esc(c.number)}${c.points ? ' · ' + esc(c.points) + ' punti' : ''}</span>${c.perks ? `<span class="meta">${esc(c.perks)}</span>` : ''}</div>
    <button class="btn small" data-act="cardshow" data-v="${esc(c.id)}">Mostra codice</button><button class="iconbtn" data-act="cardedit" data-v="${esc(c.id)}">${IC.edit}</button><button class="iconbtn" data-act="carddel" data-v="${esc(c.id)}">${IC.trash}</button></div></article>`).join('') || '<div class="empty">Nessuna carta salvata.</div>';
  return h + '<button class="btn block" data-act="cardadd" style="margin-top:8px">Aggiungi una carta</button>';
}
function openCardForm(id) {
  const c = P.cards.find((x) => x.id === id) || { chain: '', number: '', format: 'CODE128', points: '', perks: '' };
  openDlg(`<form id="cardForm"><h2>${id ? 'Modifica carta' : 'Nuova carta'}</h2>
    <div class="field"><label>Supermercato</label><input name="chain" required value="${esc(c.chain)}" list="cc" placeholder="es. Conad"></div><datalist id="cc">${CHAINS.map((x) => `<option value="${x[0]}">`).join('')}</datalist>
    <div class="field"><label>Numero della carta</label><input name="number" required value="${esc(c.number)}" inputmode="numeric"></div>
    <div class="two"><div class="field"><label>Tipo di codice</label><select name="format">${[['CODE128', 'Codice a barre'], ['EAN13', 'EAN-13'], ['QR', 'QR code']].map(([v, l]) => `<option value="${v}" ${c.format === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
    <div class="field"><label>Punti</label><input name="points" value="${esc(c.points)}" inputmode="numeric"></div></div>
    <div class="field"><label>Vantaggi (sconto, buono…)</label><input name="perks" value="${esc(c.perks)}" placeholder="es. 5 € di buono a 1000 punti"></div>
    <input type="hidden" name="cid" value="${esc(id || '')}"><div style="display:flex;gap:8px"><button type="button" class="btn ghost" style="flex:1" data-act="close">Annulla</button><button class="btn" style="flex:1" type="submit">Salva</button></div></form>`);
}
function showCard(id) {
  const c = P.cards.find((x) => x.id === id); if (!c) return;
  let code = '';
  if (c.format === 'QR') { const q = qrcode(0, 'M'); q.addData(String(c.number)); q.make(); code = q.createSvgTag({ cellSize: 6, margin: 0, scalable: true }); }
  else code = '<svg id="bc"></svg>';
  openDlg(`<div class="cardshow"><h2 style="margin-top:0">${esc(c.chain)}</h2><div class="codebox">${code}</div><div class="big2">${esc(c.number)}</div>${c.points ? `<div class="meta">${esc(c.points)} punti</div>` : ''}${c.perks ? `<div class="meta">${esc(c.perks)}</div>` : ''}<p class="meta">Alza la luminosità dello schermo e avvicina il telefono al lettore della cassa.</p><button class="btn ghost block" data-act="close">Chiudi</button></div>`);
  if (c.format !== 'QR') {
    let ok = true;
    try { JsBarcode('#bc', String(c.number), { format: c.format, width: 3, height: 110, displayValue: false, margin: 0, valid: (v) => (ok = v) }); } catch (e) { ok = false; }
    if (!ok) { try { JsBarcode('#bc', String(c.number), { format: 'CODE128', width: 3, height: 110, displayValue: false, margin: 0 }); toast('Numero non valido per EAN-13: uso il codice a barre standard'); } catch (e) { $('.codebox').textContent = 'Codice non valido'; } }
  }
}
function vRecipes() {
  return `<h2 style="margin-top:4px">Ricette</h2><div class="cats">${RECIPES.map((r) => `<button class="catbtn" data-act="sub" data-v="recipe:${r.id}"><span>${r.emoji}</span><b>${esc(r.name)}</b><small>${r.time} min</small></button>`).join('')}</div>`;
}
const fmtQty = (q, u) => { q = Math.round(q * 10) / 10; const s = String(q).replace('.', ','); return u === 'pz' ? `${s}` : `${s} ${u}`; };
function vRecipe(id) {
  const r = RECIPES.find((x) => x.id === id); if (!r) return '';
  const n = S.servings || 4, f = n / 4;
  return `<h2 style="margin-top:4px">${r.emoji} ${esc(r.name)}</h2><div class="meta">${r.time} minuti</div>
    <div class="seg" style="grid-template-columns:repeat(2,1fr);margin:10px 0">${[2, 4].map((x) => `<button class="${n === x ? 'on' : ''}" data-act="servings" data-v="${x}">${x} persone</button>`).join('')}</div>
    <div class="card">${r.ing.map(([name, q, u]) => { const best = Planner.bestFor({ q: name }, Planner.effective(ALL, { today: TODAY, region: P.settings.region, cards: cardChains() }), TODAY); return `<div class="stop"><span>${esc(cap(name))}<span class="meta"> ${fmtQty(q * f, u === 'pz' ? 'pz' : u)}</span></span><span class="meta">${best ? eur(best.price) + ' ' + esc(best.chain) : ''}</span></div>`; }).join('')}</div>
    <button class="btn block" data-act="recipeadd" data-v="${r.id}">Aggiungi ingredienti alla lista</button>
    <h2>Preparazione</h2><ol class="steps">${r.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>`;
}
function vSettings() {
  const s = P.settings, f = fuelInfo();
  const PALETTE = ['#059669', '#2563eb', '#7c3aed', '#db2777', '#dc2626', '#ea580c', '#d97706', '#0d9488', '#334155'];
  return `<h2 style="margin-top:4px">Aspetto</h2>
  <div class="card"><div class="field"><label>Tema</label><div class="seg">${[['auto', 'Automatico'], ['light', 'Chiaro'], ['dark', 'Scuro']].map(([k, n]) => `<button class="${s.theme === k ? 'on' : ''}" data-act="theme" data-v="${k}">${n}</button>`).join('')}</div></div>
    <div class="field" style="margin-bottom:0"><label>Colore dell'app</label><div class="swatches">${PALETTE.map((c) => `<button class="sw ${(s.accent || '').toLowerCase() === c ? 'on' : ''}" style="background:${c}" data-act="accent" data-v="${c}" aria-label="Colore ${c}"></button>`).join('')}<input type="color" id="customAccent" value="${s.accent || '#059669'}" aria-label="Colore personalizzato"></div>
    <button class="linkbtn" data-act="accent" data-v="">Ripristina il colore originale</button></div></div>
  <h2>La tua posizione</h2>
  <div class="card"><div class="muted" style="margin-bottom:8px">${s.home ? '📍 ' + esc(s.city || s.home.label) + (s.province ? ' (' + esc(s.province) + ')' : '') + (s.region ? ' · ' + esc(s.region) : '') : 'Non impostata'}</div>
    <button class="btn block ghost" data-act="geo">Usa la posizione del telefono</button>
    <div class="field" style="margin-top:10px"><label>…oppure cerca una città o un indirizzo</label><div style="display:flex;gap:8px"><input id="addr" type="text" placeholder="Via, città" style="flex:1"><button class="btn" data-act="geosearch">Cerca</button></div></div>
    <div class="list-res">${S.geo.map((g, i) => `<button data-act="geopick" data-v="${i}">${esc(g.display_name)}</button>`).join('')}</div></div>
  <h2>La tua auto</h2>
  <div class="card"><div class="field"><label>Nome dell'auto (facoltativo)</label><input type="text" value="${esc(s.carName)}" data-set="carName" placeholder="es. Panda"></div>
  <div class="two"><div class="field"><label>Consumo (km con un litro)</label><input type="number" step="0.1" min="2" max="40" value="${s.kml}" data-set="kml"></div>
    <div class="field"><label>Carburante</label><select data-set="fuelType">${FUELS.map((x) => `<option ${s.fuelType === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div></div>
  <div class="field"><label>Prezzo carburante €/l (vuoto = uso la media: ${f.auto ? eur(f.auto) : 'non ancora scaricata'})</label><input type="number" step="0.001" min="0" value="${s.fuelOverride ?? ''}" data-set="fuelOverride" placeholder="${f.auto ? f.auto.toFixed(3) : '1.800'}"></div>
  <div class="two"><div class="field"><label>Raggio di ricerca</label><select data-set="radiusKm">${[3, 5, 8, 12, 20].map((x) => `<option value="${x}" ${s.radiusKm === x ? 'selected' : ''}>${x} km</option>`).join('')}</select></div>
    <div class="field"><label>Massimo di tappe</label><select data-set="maxStops">${[1, 2, 3].map((x) => `<option value="${x}" ${s.maxStops === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div></div></div>
  <h2>Budget</h2><div class="card"><div class="field" style="margin-bottom:0"><label>Quanto vuoi spendere a settimana (€, facoltativo)</label><input type="number" min="0" step="1" value="${s.budget ?? ''}" data-set="budget" placeholder="es. 80"></div></div>
  <h2>Distanze inserite a mano</h2>
  <div class="card"><p class="meta" style="margin-top:0">Facoltativo: se un supermercato non compare sulla mappa, scrivi tu i km da casa.</p>
    ${P.manualStores.map((m, i) => `<div class="stop"><span>${esc(m.chain)} · ${m.distKm} km</span><button class="iconbtn" data-act="delstore" data-v="${i}" style="width:30px;height:30px">${IC.trash}</button></div>`).join('')}
    <form id="addStore" class="two" style="margin-top:8px"><input name="chain" list="chainlist" placeholder="Supermercato" required><div style="display:flex;gap:8px"><input name="km" type="number" step="0.1" min="0.1" placeholder="km" required><button class="btn small" type="submit">＋</button></div></form><datalist id="chainlist">${CHAINS.map((c) => `<option value="${c[0]}">`).join('')}</datalist></div>
  <h2>Dati</h2>
  <div class="card"><p class="meta" style="margin-top:0">${Auth.user ? 'I tuoi dati sono salvati nel tuo account.' : 'I tuoi dati restano su questo telefono: fai un backup ogni tanto.'}</p>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn ghost small" data-act="export">Esporta backup</button><label class="btn ghost small" style="cursor:pointer">Importa backup<input type="file" accept="application/json" id="imp" hidden></label><button class="btn ghost small danger" data-act="wipe">Cancella tutto</button></div></div>
  <p class="meta" style="text-align:center">SpesaSmart · catalogo e foto: Open Food Facts (ODbL) · carburanti: MIMIT (IODL 2.0) · mappe: © OpenStreetMap</p>`;
}
function vAccount() {
  if (!Auth.configured) return '<h2 style="margin-top:4px">Account</h2>' + banner('Il login non è ancora attivo: per ora i tuoi dati restano su questo telefono. Chi ha messo online l\'app può attivarlo seguendo la GUIDA (parte “Login”).');
  return `<h2 style="margin-top:4px">Account</h2><div class="card"><b>${esc(userName())}</b><div class="meta">${esc(Auth.user && Auth.user.email)}</div><p class="meta">Resti collegato finché non premi “Esci”. Lista, preferiti, carte e impostazioni sono visibili solo a te.</p><button class="btn ghost block danger" data-act="logout">Esci</button></div>`;
}
