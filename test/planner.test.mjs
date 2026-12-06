import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const require = createRequire(import.meta.url);
const P = require('../planner.js');

const today = '2026-12-06';
const mk = (chain, name, price, qty, unit, extra = {}) => {
  const u = P.computeUnit(price, qty, unit);
  return { chain, name, generic: name, price, qty, unit, unitPrice: u.unitPrice, per: u.per, ...extra };
};

// unità di misura
assert.equal(P.computeUnit(0.89, 200, 'g').unitPrice.toFixed(2), '4.45');
assert.equal(P.computeUnit(1.19, 1, 'l').unitPrice, 1.19);

// matching con plurali
assert.ok(P.matches('ricotta', { name: 'Ricottine' }));
assert.ok(!P.matches('pasta', { name: 'Ricottine' }));

// offerte scadute escluse
assert.ok(!P.isValid({ validTo: '2026-12-01' }, today));
assert.ok(P.isValid({ validTo: '2026-12-31' }, today));

const home = { lat: 41.9, lon: 12.5 };
// A vicino (1 km), B lontano (~9 km a vuoto)
const stores = [
  { chain: 'A', lat: 41.9, lon: 12.5115, name: 'A' },
  { chain: 'B', lat: 41.9, lon: 12.62, name: 'B' },
];
const offers = [
  mk('A', 'Latte', 1.2, 1, 'l'), mk('B', 'Latte', 1.1, 1, 'l'),
  mk('A', 'Pasta', 1.0, 500, 'g'), mk('B', 'Pasta', 0.6, 500, 'g'),
  mk('A', 'Olio', 7.0, 1, 'l'), mk('B', 'Olio', 6.0, 1, 'l'),
  mk('A', 'Scadenza', 0.1, 1, 'pz', { validTo: '2026-01-01' }),
];
const items = [{ id: 1, q: 'latte', qty: 1 }, { id: 2, q: 'pasta', qty: 4 }, { id: 3, q: 'olio', qty: 2 }];

// benzina quasi gratis: conviene B (spesa più bassa)
let r = P.plan({ items, offers, stores, home, fuelPrice: 0.01, consumption: 7, maxStops: 2, today });
assert.deepEqual(r.best.chains, ['B']);

// benzina carissima: conviene fermarsi solo al negozio vicino
r = P.plan({ items, offers, stores, home, fuelPrice: 50, consumption: 12, maxStops: 2, today });
assert.deepEqual(r.best.chains, ['A']);

// un solo prodotto introvabile viene segnalato
r = P.plan({ items: items.concat([{ id: 9, q: 'caviale', qty: 1 }]), offers, stores, home, fuelPrice: 1.8, consumption: 7, today });
assert.equal(r.unknown.length, 1);

// offerta scaduta ignorata
r = P.plan({ items: [{ id: 5, q: 'scadenza', qty: 1 }], offers, stores, home, fuelPrice: 1.8, consumption: 7, today });
assert.equal(r.best, null);

// distanze inserite a mano (senza coordinate)
r = P.plan({
  items, offers, home: {}, fuelPrice: 1.8, consumption: 7, today,
  stores: [{ chain: 'A', distKm: 1 }, { chain: 'B', distKm: 4 }],
});
assert.ok(r.best.km > 0);

console.log('Tutti i test del calcolo sono passati');
