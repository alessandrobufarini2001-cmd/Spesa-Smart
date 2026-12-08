/* SpesaSmart - motore di calcolo (corrispondenza prodotti + piano spesa con costo benzina).
   Funziona sia nel browser (window.Planner) sia in Node (per i test). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Planner = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const norm = (s) =>
    String(s == null ? '' : s)
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9% ]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const stem = (t) => (t.length > 4 ? t.slice(0, -1) : t);

  /** Il prodotto cercato (es. "ricotta") corrisponde all'offerta? Tutte le parole devono comparire. */
  function matches(query, offer) {
    const q = norm(query).split(' ').filter(Boolean);
    if (!q.length) return false;
    const hay = norm([offer.name, offer.generic, offer.brand].join(' '));
    return q.every((t) => hay.includes(stem(t)));
  }

  function isValid(o, today) {
    if (o.validTo && o.validTo < today) return false;
    if (o.validFrom && o.validFrom > today) return false;
    return true;
  }

  /** Prezzo al kg / litro / pezzo. */
  function computeUnit(price, qty, unit) {
    price = Number(price);
    qty = Number(qty);
    if (!(price > 0) || !(qty > 0)) return null;
    switch (String(unit || '').toLowerCase()) {
      case 'g': return { unitPrice: (price / qty) * 1000, per: 'kg' };
      case 'kg': return { unitPrice: price / qty, per: 'kg' };
      case 'ml': return { unitPrice: (price / qty) * 1000, per: 'l' };
      case 'cl': return { unitPrice: (price / qty) * 100, per: 'l' };
      case 'l': return { unitPrice: price / qty, per: 'l' };
      case 'pz': return { unitPrice: price / qty, per: 'pz' };
      default: return null;
    }
  }

  const rad = (d) => (d * Math.PI) / 180;
  function haversine(a, b) {
    const R = 6371;
    const dLat = rad(b.lat - a.lat);
    const dLon = rad(b.lon - a.lon);
    const x = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(x));
  }

  /** Distanza stradale stimata (km) = distanza in linea d'aria x fattore strada. */
  function dist(a, b, roadFactor) {
    const hasA = a.lat != null && a.lon != null;
    const hasB = b.lat != null && b.lon != null;
    if (hasA && hasB) return haversine(a, b) * roadFactor;
    // distanze inserite a mano: stimo passando da casa
    return (a.home ? 0 : a.distKm || 0) + (b.home ? 0 : b.distKm || 0);
  }

  function permutations(a) {
    if (a.length <= 1) return [a];
    const out = [];
    a.forEach((x, i) => {
      permutations(a.slice(0, i).concat(a.slice(i + 1))).forEach((p) => out.push([x].concat(p)));
    });
    return out;
  }

  function combos(arr, k) {
    const out = [];
    (function rec(start, cur) {
      if (cur.length === k) { out.push(cur.slice()); return; }
      for (let i = start; i < arr.length; i++) { cur.push(arr[i]); rec(i + 1, cur); cur.pop(); }
    })(0, []);
    return out;
  }

  /** Percorso più corto casa -> negozi -> casa. */
  function bestRoute(home, stores, roadFactor) {
    let best = null;
    for (const perm of permutations(stores)) {
      let km = 0;
      let prev = home;
      for (const s of perm) { km += dist(prev, s, roadFactor); prev = s; }
      km += dist(prev, home, roadFactor);
      if (!best || km < best.km) best = { km, order: perm };
    }
    return best;
  }

  function unitOf(o) {
    return o.unitPrice != null ? o.unitPrice : o.price;
  }

  /** Offerta più conveniente (€/kg) per un prodotto in un dato supermercato. */
  function matchItem(item, o) {
    return item.pid ? o.pid === item.pid : matches(item.q, o);
  }

  function cheapest(item, chain, offers) {
    let best = null;
    for (const o of offers) {
      if (o.chain !== chain || !matchItem(item, o)) continue;
      if (!best || unitOf(o) < unitOf(best) || (unitOf(o) === unitOf(best) && o.price < best.price)) best = o;
    }
    return best;
  }

  /** Dove costa meno un prodotto (senza considerare la strada). */
  function bestFor(item, offers, today) {
    let best = null;
    for (const o of offers) {
      if (!isValid(o, today) || !matchItem(item, o)) continue;
      if (!best || unitOf(o) < unitOf(best) || (unitOf(o) === unitOf(best) && o.price < best.price)) best = o;
    }
    return best;
  }

  /** Offerte valide oggi, nella regione dell'utente, con le regole delle carte fedelta. */
  function effective(offers, opts) {
    opts = opts || {};
    const today = opts.today || new Date().toLocaleDateString('sv-SE');
    const region = norm(opts.region || '');
    const cards = new Set((opts.cards || []).map(norm));
    return (offers || [])
      .filter((o) => isValid(o, today))
      .filter((o) => !o.areas || !o.areas.length || !region || o.areas.some((a) => norm(a) === region))
      .map((o) => {
        if (o.loyalty && !cards.has(norm(o.chain))) {
          // offerta solo con carta e io non ce l'ho: vale il prezzo "prima", se noto; altrimenti non la considero
          if (!(o.oldPrice > o.price)) return null;
          return Object.assign({}, o, { unitPrice: o.unitPrice != null ? (o.unitPrice * o.oldPrice) / o.price : undefined, price: o.oldPrice, needsCard: true });
        }
        return o;
      })
      .filter(Boolean);
  }

  /**
   * Calcola il piano migliore.
   * opts: { items:[{id,q,qty}], offers, stores:[{chain,lat,lon,distKm,name}], home:{lat,lon},
   *         fuelPrice (€/l), consumption (l/100km), maxStops, roadFactor, today }
   */
  function plan(opts) {
    const items = opts.items || [];
    const roadFactor = opts.roadFactor || 1.3;
    const maxStops = Math.max(1, Math.min(3, opts.maxStops || 2));
    const today = opts.today || new Date().toLocaleDateString('sv-SE');
    const home = Object.assign({ home: true }, opts.home || {});
    const costPerKm = ((opts.consumption || 7) / 100) * (opts.fuelPrice || 1.8);
    const live = effective(opts.offers, { today, region: opts.region, cards: opts.cards });

    // un solo negozio (il più vicino) per ogni catena
    const nearest = {};
    for (const s of opts.stores || []) {
      const d = s.distKm != null ? s.distKm : dist(home, s, roadFactor);
      if (!nearest[s.chain] || d < nearest[s.chain].distKm) nearest[s.chain] = Object.assign({}, s, { distKm: d });
    }
    const chainsAll = Object.keys(nearest);

    // matrice prodotto x supermercato
    const cell = items.map((it) => {
      const row = {};
      for (const c of chainsAll) {
        const o = cheapest(it, c, live);
        if (o) row[c] = { offer: o, cost: o.price * (it.qty || 1) };
      }
      return row;
    });
    const active = [];
    const unknown = [];
    items.forEach((it, i) => (Object.keys(cell[i]).length ? active : unknown).push(i));
    if (!active.length) return { plans: [], best: null, unknown: unknown.map((i) => items[i]), chainsConsidered: chainsAll };

    // prezzo stimato (media) per i prodotti che un supermercato non ha
    const est = {};
    for (const i of active) {
      const costs = Object.values(cell[i]).map((x) => x.cost);
      est[i] = costs.reduce((a, b) => a + b, 0) / costs.length;
    }

    const coverage = (c) => active.filter((i) => cell[i][c]).length;
    const covered = chainsAll.filter((c) => coverage(c) > 0);
    const nearestChain = covered.slice().sort((a, b) => nearest[a].distKm - nearest[b].distKm)[0] || null;
    const candidates = covered
      .sort((a, b) => coverage(b) - coverage(a) || nearest[a].distKm - nearest[b].distKm)
      .slice(0, 12);
    if (nearestChain && !candidates.includes(nearestChain)) candidates.push(nearestChain);

    const plans = [];
    for (let k = 1; k <= Math.min(maxStops, candidates.length); k++) {
      for (const subset of combos(candidates, k)) {
        let goods = 0;
        const used = new Set();
        const assignments = [];
        for (const i of active) {
          let best = null;
          for (const c of subset) {
            const x = cell[i][c];
            if (x && (!best || x.cost < best.cost)) best = { chain: c, cost: x.cost, offer: x.offer };
          }
          if (best) {
            used.add(best.chain);
            goods += best.cost;
            assignments.push({ item: items[i], chain: best.chain, cost: best.cost, offer: best.offer, estimated: false });
          } else {
            goods += est[i];
            assignments.push({ item: items[i], chain: null, cost: est[i], offer: null, estimated: true });
          }
        }
        if (used.size !== subset.length) continue; // tappa inutile: esiste già un piano più corto
        const route = bestRoute(home, subset.map((c) => nearest[c]), roadFactor);
        const fuel = route.km * costPerKm;
        plans.push({
          chains: route.order.map((s) => s.chain),
          stores: route.order,
          goods,
          km: route.km,
          fuel,
          total: goods + fuel,
          assignments,
          estimatedCount: assignments.filter((a) => a.estimated).length,
        });
      }
    }
    plans.sort((a, b) => a.total - b.total);

    let noTravel = 0;
    for (const i of active) noTravel += Math.min(...Object.values(cell[i]).map((x) => x.cost));

    // verdetto: conviene spostarsi rispetto al supermercato piu vicino, oppure "resta dove sei"?
    const nearestPlan = plans.find((p) => p.chains.length === 1 && p.chains[0] === nearestChain) || null;
    let verdict = null;
    if (plans[0] && nearestPlan) {
      if (plans[0] === nearestPlan) {
        const cheaperBasket = plans.filter((p) => p !== nearestPlan && p.goods < nearestPlan.goods).sort((a, b) => a.goods - b.goods)[0] || null;
        verdict = { type: 'stay', chain: nearestChain, plan: nearestPlan, alt: cheaperBasket,
          goodsSaving: cheaperBasket ? nearestPlan.goods - cheaperBasket.goods : 0, extraFuel: cheaperBasket ? cheaperBasket.fuel - nearestPlan.fuel : 0 };
      } else {
        verdict = { type: 'go', chain: nearestChain, plan: plans[0], saving: nearestPlan.total - plans[0].total,
          goodsSaving: nearestPlan.goods - plans[0].goods, extraFuel: plans[0].fuel - nearestPlan.fuel };
      }
    }

    return {
      verdict, nearestChain, nearestPlan,
      plans: plans.slice(0, 6),
      singles: plans.filter((x) => x.chains.length === 1),
      best: plans[0] || null,
      bestSingle: plans.find((p) => p.chains.length === 1) || null,
      bestMulti: plans.find((p) => p.chains.length > 1) || null,
      unknown: unknown.map((i) => items[i]),
      noTravelLowerBound: noTravel,
      chainsConsidered: chainsAll,
      costPerKm,
    };
  }

  return { norm, matches, matchItem, effective, isValid, computeUnit, haversine, dist, bestRoute, cheapest, bestFor, plan };
});
