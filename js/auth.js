'use strict';
/* ============ login (Supabase) ============ */
const Auth = { sb: null, user: null, configured: !!(CFG.supabaseUrl && CFG.supabaseAnonKey && window.supabase) };
const rememberOn = () => { try { return localStorage.getItem('ss.remember') !== '0'; } catch (e) { return true; } };
const authStorage = {
  getItem: (k) => { try { return localStorage.getItem(k) ?? sessionStorage.getItem(k); } catch (e) { return null; } },
  setItem: (k, v) => { try { (rememberOn() ? localStorage : sessionStorage).setItem(k, v); } catch (e) { /* bloccato */ } },
  removeItem: (k) => { try { localStorage.removeItem(k); sessionStorage.removeItem(k); } catch (e) { /* bloccato */ } },
};
const authMsg = (m) => {
  m = String(m || '');
  if (/invalid login/i.test(m)) return 'Email o password non corrette.';
  if (/not confirmed/i.test(m)) return 'Prima conferma l\'email: apri il link che ti ho mandato.';
  if (/already registered|already been registered/i.test(m)) return 'Esiste gia un account con questa email: prova ad accedere.';
  if (/password/i.test(m) && /(6|short|weak)/i.test(m)) return 'La password deve avere almeno 6 caratteri.';
  if (/rate limit|too many/i.test(m)) return 'Troppi tentativi: riprova tra qualche minuto.';
  if (/fetch|network/i.test(m)) return 'Connessione assente: riprova.';
  return m || 'Qualcosa e andato storto.';
};

async function initAuth() {
  if (!Auth.configured) return;
  Auth.sb = supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storage: authStorage } });
  const { data } = await Auth.sb.auth.getSession();
  Auth.user = data && data.session ? data.session.user : null;
  Auth.sb.auth.onAuthStateChange((ev, session) => {
    const u = session ? session.user : null;
    const changed = (u && u.id) !== (Auth.user && Auth.user.id);
    Auth.user = u;
    if (changed) setTimeout(onAuthChange, 0); // fuori dal callback, come richiesto dalla libreria
  });
}
async function onAuthChange() {
  if (Auth.user) { await Cloud.pull(); await loadCorrections(); applyTheme(); }
  renderGate(); render();
}
const userName = () => (Auth.user && ((Auth.user.user_metadata && Auth.user.user_metadata.name) || (Auth.user.email || '').split('@')[0])) || '';

async function signIn(email, password, remember) {
  try { localStorage.setItem('ss.remember', remember ? '1' : '0'); } catch (e) { /* ok */ }
  const { error } = await Auth.sb.auth.signInWithPassword({ email, password });
  return error ? authMsg(error.message) : null;
}
async function signUp(name, email, password, remember) {
  try { localStorage.setItem('ss.remember', remember ? '1' : '0'); } catch (e) { /* ok */ }
  const { data, error } = await Auth.sb.auth.signUp({ email, password, options: { data: { name }, emailRedirectTo: location.origin + location.pathname } });
  if (error) return authMsg(error.message);
  if (!data.session) return 'OK:Ti ho mandato un\'email di conferma: aprila, poi torna qui e accedi.';
  return null;
}
async function signInGoogle(remember) {
  try { localStorage.setItem('ss.remember', remember ? '1' : '0'); } catch (e) { /* ok */ }
  const { error } = await Auth.sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname } });
  return error ? authMsg(error.message) : null;
}
async function resetPassword(email) {
  const { error } = await Auth.sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
  return error ? authMsg(error.message) : null;
}
async function signOut() {
  Cloud.flushNow();
  await Auth.sb.auth.signOut();
  P = freshState(); save(); rebuildOffers(); D.corr = [];
}

/* schermata di accesso */
let gateMode = 'in';
function renderGate() {
  const g = $('#gate');
  if (!Auth.configured || Auth.user) { g.hidden = true; return; }
  g.hidden = false;
  const reg = gateMode === 'up';
  g.innerHTML = `<div class="gate-card"><div class="logo big"><svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 4h2l2.4 11.2a1 1 0 0 0 1 .8h8.8a1 1 0 0 0 1-.78L20 8H6"/><circle cx="9.5" cy="20" r="1.3"/><circle cx="17" cy="20" r="1.3"/></svg></div>
    <h2>${reg ? 'Crea il tuo account' : 'Accedi a SpesaSmart'}</h2><p class="muted" style="margin-top:0">I tuoi dati (lista, preferiti, carte, auto) sono privati: li vedi solo tu.</p>
    <form id="authForm">
      ${reg ? '<div class="field"><label>Nome</label><input name="name" autocomplete="name" required></div>' : ''}
      <div class="field"><label>Email</label><input name="email" type="email" autocomplete="email" required></div>
      <div class="field"><label>Password</label><input name="password" type="password" autocomplete="${reg ? 'new-password' : 'current-password'}" minlength="6" required></div>
      <label class="check"><input type="checkbox" name="remember" ${rememberOn() ? 'checked' : ''}> Resta collegato su questo telefono</label>
      <div id="authErr" class="banner" hidden></div>
      <button class="btn block" type="submit" style="margin-top:10px">${reg ? 'Registrati' : 'Accedi'}</button>
    </form>
    ${CFG.googleLogin ? '<button class="btn ghost block" data-act="google" style="margin-top:10px">Continua con Google</button>' : ''}
    <button class="linkbtn" data-act="gatemode">${reg ? 'Ho gia un account: accedi' : 'Non ho un account: registrati'}</button>
    ${reg ? '' : '<button class="linkbtn" data-act="forgot">Password dimenticata?</button>'}</div>`;
}
function gateMessage(msg) {
  const e = $('#authErr'); if (!e) return;
  const ok = msg.startsWith('OK:');
  e.hidden = !msg; e.textContent = ok ? msg.slice(3) : msg; e.classList.toggle('good', ok);
}

/* ============ sincronizzazione dei dati privati ============ */
const Cloud = {
  timer: null,
  schedule() { if (!Auth.user || !Auth.sb) return; clearTimeout(this.timer); this.timer = setTimeout(() => this.push(), 1200); },
  flushNow() { if (this.timer) { clearTimeout(this.timer); this.timer = null; return this.push(); } },
  async push() {
    if (!Auth.user || !Auth.sb) return;
    this.timer = null;
    const { error } = await Auth.sb.from('user_data').upsert({ user_id: Auth.user.id, data: syncable(), updated_at: new Date().toISOString() });
    if (error) console.warn('salvataggio nel tuo account non riuscito', error.message);
  },
  async pull() {
    const { data, error } = await Auth.sb.from('user_data').select('data').eq('user_id', Auth.user.id).maybeSingle();
    if (error) { toast('Non riesco a leggere i tuoi dati salvati'); return; }
    if (data && data.data && Object.keys(data.data).length) {
      const keep = { photos: P.photos, storesCache: P.storesCache };
      P = Object.assign(freshState(), data.data, keep);
      P.settings = Object.assign(freshState().settings, data.data.settings || {});
      try { localStorage.setItem(KEY, JSON.stringify(P)); } catch (e) { /* ok */ }
      rebuildOffers();
    } else await this.push(); // primo accesso: porto nel tuo account quello che c'era su questo telefono
  },
};

/* ============ correzioni della community ============ */
async function loadCorrections() {
  if (!Auth.sb) return;
  const since = new Date(Date.now() - 14 * 864e5).toISOString();
  const [c, v] = await Promise.all([
    Auth.sb.from('corrections').select('*').gte('created_at', since).order('created_at', { ascending: false }).limit(1000),
    Auth.sb.from('correction_votes').select('correction_id,user_id').gte('created_at', since).limit(5000),
  ]);
  if (c.error) return;
  const votes = new Map(), mine = new Set();
  for (const x of (v.data || [])) { votes.set(x.correction_id, (votes.get(x.correction_id) || 0) + 1); if (Auth.user && x.user_id === Auth.user.id) mine.add(x.correction_id); }
  D.corr = (c.data || []).map((r) => Object.assign(r, { confirms: votes.get(r.id) || 0, mineVote: mine.has(r.id), mine: !!(Auth.user && r.user_id === Auth.user.id) }));
  rebuildOffers();
}
/** salva una correzione: per tutti se c'e il login, altrimenti solo su questo telefono */
async function submitCorrection(c) {
  const local = { id: 'm' + uid(), name: c.name, generic: c.name.toLowerCase(), brand: c.brand || '', chain: c.chain, price: c.price, qty: c.qty || undefined, unit: c.unit, validTo: c.validTo || undefined, pid: c.pkey.startsWith('ean:') ? c.pkey.slice(4) : undefined, promo: false };
  if (Auth.sb && Auth.user) {
    const { data, error } = await Auth.sb.from('corrections').insert({ pkey: c.pkey, chain: c.chain, product_name: c.name, price: c.price, qty: c.qty || null, unit: c.unit, valid_to: c.validTo || null, note: c.note || null }).select().single();
    if (error) return authMsg(error.message);
    local.corrId = data.id;
  }
  P.manual.push(local); save();
  await loadCorrections(); rebuildOffers();
  return null;
}
async function confirmCorrection(id) {
  if (!Auth.sb || !Auth.user) return 'Serve il login per confermare.';
  const { error } = await Auth.sb.from('correction_votes').insert({ correction_id: id });
  if (error) return /duplicate|unique/i.test(error.message) ? 'Hai gia confermato questa segnalazione.' : authMsg(error.message);
  await loadCorrections(); return null;
}

async function submitFuelReport(s, ft, price, note) {
  const k = fuelKey(s.id, ft);
  P.fuelLocal = P.fuelLocal || {}; P.fuelLocal[k] = { price, at: Date.now() }; save();
  if (Auth.sb && Auth.user) {
    const { error } = await Auth.sb.from('corrections').insert({ pkey: k, chain: 'Distributore', product_name: ((s.b ? s.b + ' ' : '') + (s.n || '') + ' ' + (s.a || '')).trim().slice(0, 200), price, qty: null, unit: 'l', valid_to: null, note: note || null });
    if (error) return authMsg(error.message);
    await loadCorrections();
  }
  return null;
}
