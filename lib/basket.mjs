import { offersOf } from './search.mjs';

// Input: readCatalog() snapshot (prices per pack in euros) and an untrusted
// list of {id, quantity}. Never accept a price, title or substitution from a client.
const byStore = (a, b) => a.store.localeCompare(b.store);
function badRequest(message) {
  throw Object.assign(new TypeError(message), {status:400, statusCode:400});
}

function quantities(items) {
  if (!Array.isArray(items) || items.length > 100)
    badRequest('O carrinho deve ter no máximo 100 artigos diferentes.');
  const result = new Map();
  for (const entry of items) {
    if (!entry || typeof entry.id !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/.test(entry.id))
      badRequest('Referência de produto inválida.');
    if (!Number.isInteger(entry.quantity) || entry.quantity < 1 || entry.quantity > 99)
      badRequest('Escolhe entre 1 e 99 unidades por artigo.');
    const n = (result.get(entry.id) || 0) + entry.quantity;
    if (n > 99) badRequest('O limite é de 99 unidades por artigo.');
    result.set(entry.id, n);
  }
  return result;
}

// The same bounds as the catalogue. Even at 100 × 99 packs all sums are safe
// integers. Reject sub-cent values rather than rounding a unit price into a pack.
function cents(euros) {
  if (!Number.isFinite(euros) || euros <= 0 || euros > 100000) return null;
  const n = Math.round(euros * 100);
  return n > 0 && Math.abs(euros * 100 - n) < 1e-6 ? n : null;
}

function checkoutLine(item, offer, store) {
  // readCatalog marks an expired campaign, disappeared offer or old reading
  // stale using the same Lisbon reference time as the search results.
  if (!store || store.stale || offer.stale || offer.verified === false ||
      offer.conditional || offer.requiresCard || offer.requiresCoupon || offer.memberOnly ||
      offer.requiresLoyaltyCard || offer.requiresMembership || offer.cardOnly) return null;
  const priceCents = cents(offer.price);
  if (priceCents === null) return null;
  const noDeposit = !offer.depositRequired && (offer.deposit == null || offer.deposit === 0);
  const perPack = noDeposit ? 0 : cents(offer.deposit);
  const {id, name, brand, pack, quantity, weightReference} = item;
  const subtotalCents = quantity * priceCents;
  // A published multipack deposit is for the whole pack, not for each bottle.
  const depositCents = perPack === null ? null : quantity * perPack;
  return {id, name, brand, pack, quantity, weightReference, store:store.id, storeName:store.name,
    priceCents, subtotalCents, depositCents,
    ...(depositCents===null && offer.depositUnconfirmed ? {depositUnconfirmed:true} : {}),
    totalCents:depositCents === null ? null : subtotalCents + depositCents,
    ...(store.regionalOnly||offer.regionalOnly ? {reference:true} : {}),
    observedAt:offer.observedAt ?? null, url:offer.url ?? null};
}

function totals(lines, complete) {
  let subtotalCents = 0, knownDepositCents = 0, pending = false;
  for (const line of lines) {
    subtotalCents += line.subtotalCents;
    if (line.depositCents == null) pending = true;
    else knownDepositCents += line.depositCents;
  }
  return {subtotalCents, knownDepositCents, depositCents:pending ? null : knownDepositCents,
    totalCents:complete && !pending ? subtotalCents + knownDepositCents : null};
}

// An unpriced mandatory deposit is strictly positive. Its lower bound can
// rule a shop out, but is never displayed as an actual checkout total.
function cheapest(rows) {
  if (!rows.length) return [];
  let min = Infinity, candidates = [];
  for (const r of rows) {
    const bound = r.totalCents ?? (r.subtotalCents + (r.knownDepositCents || 0));
    if (bound < min) { min = bound; candidates = []; }
    if (bound === min) candidates.push(r);
  }
  const known = candidates.filter(r => r.totalCents !== null);
  // When the applicability itself is uncertain, the charge could be zero.
  // Don't call a known shop the sole winner if the other total can tie.
  // For a split, still choose the fully priced line at the same lower bound.
  if(known.length && candidates.some(r=>r.totalCents===null &&
      r.lines?.every(line=>line.depositCents!==null || line.depositUnconfirmed)))return candidates.sort(byStore);
  return (known.length ? known : candidates).sort(byStore);
}

// The minimum price is additive per product. Among ties, prefer fewer stops:
// find the smallest set of shops covering at least one minimum for every item.
// Bound this secondary optimisation if a much larger catalogue is added later.
function chooseStops(choices) {
  const ids = [...new Set(choices.flatMap(lines => lines.map(l => l.store)))].sort();
  if (ids.length > 16 || choices.every(lines => lines.length === 1)) return choices.map(lines => lines[0]);
  const bits = new Map(ids.map((id,i) => [id, 1 << i]));
  const sets = [...new Set(choices.map(lines => lines.reduce((acc,l) => acc | bits.get(l.store), 0)))];
  let selected = 0, fewest = Infinity;
  for (let mask = 1; mask < (1 << ids.length); mask++) {
    let count = 0;
    for (let m = mask; m; m &= m - 1) count++;
    if (count >= fewest || !sets.every(set => set & mask)) continue;
    selected = mask;
    fewest = count;
    if (count === 1) break;
  }
  return choices.map(lines => lines.find(l => selected & bits.get(l.store)));
}

function splitBasket(choices, best) {
  const selected = chooseStops(choices);
  const groups = new Map();
  for (const line of selected) {
    if (!groups.has(line.store)) groups.set(line.store, {
      store:line.store, storeName:line.storeName, complete:true, lines:[], missing:[],
    });
    groups.get(line.store).lines.push(line);
  }
  const summary = totals(selected, true);
  return {...summary, uncertain:summary.totalCents === null,
    groups:[...groups.values()].sort(byStore).map(g => ({...g, ...totals(g.lines, true)})),
    savingsCents:best && summary.totalCents !== null ? best.totalCents - summary.totalCents : null};
}

export function compareBasket(catalog, input) {
  const requested = quantities(input);
  const result = {items:[], quantity:0, stores:[], best:null, winners:[], mix:null, unavailable:[], uncertain:false};
  if (!requested.size) return result;
  const products = new Map();
  for (const p of catalog.products) if (requested.has(p.id)) products.set(p.id, p);
  const stores = new Map(catalog.stores.map(s => [s.id, s]));
  const rows = new Map(catalog.stores.map(s => [s.id, {store:s.id, storeName:s.name, ...(s.regionalOnly?{reference:true,scope:s.scope}:{}), lines:[], missing:[]}]));
  const choices = [];
  for (const [id, quantity] of requested) {
    const p = products.get(id);
    const item = {id, quantity, name:p?.name ?? 'Artigo fora do catálogo',
      weightReference:/·\s*ao peso\s*$/i.test(p?.name) && /^1\s*kg$/i.test(p?.pack),
      brand:p?.brand ?? null, pack:p?.pack ?? null, image:p?.image ?? null};
    const offers = new Map();
    for (const o of p ? offersOf(p) : []) {
      const line = checkoutLine(item, o, stores.get(o.store));
      if (line) offers.set(o.store, line);
    }
    for (const row of rows.values()) {
      const line = offers.get(row.store);
      if (line) row.lines.push(line);
      else row.missing.push(id);
    }
    const lines = [...offers.values()];
    const eligible = lines.filter(l=>!l.reference);
    const shown = eligible.length ? eligible : lines;
    const referenceOnly = lines.length>0 && !eligible.length;
    const minPriceCents = shown.length ? Math.min(...shown.map(l => l.priceCents)) : null;
    result.items.push({...item, minPriceCents, unavailable:!lines.length, ...(referenceOnly?{referenceOnly:true}:{}),
      subtotalCents:minPriceCents === null ? null : minPriceCents * quantity});
    result.quantity += quantity;
    if (!eligible.length) result.unavailable.push(id);
    else choices.push(cheapest(eligible));
    if(referenceOnly)(result.referenceOnly ||= []).push(id);
  }
  for (const row of rows.values()) {
    const complete = !row.missing.length;
    result.stores.push({...row, complete, ...totals(row.lines, complete)});
  }
  result.stores.sort((a,b) => Number(!!a.reference)-Number(!!b.reference) || a.missing.length - b.missing.length ||
    (a.totalCents ?? Infinity) - (b.totalCents ?? Infinity) || byStore(a,b));
  const winners = cheapest(result.stores.filter(r => r.complete && !r.reference));
  result.uncertain = winners.some(r => r.totalCents === null);
  if (!result.uncertain && winners.length) {
    result.best = winners[0];
    result.winners = winners.map(r => r.store);
  }
  if (!result.unavailable.length) result.mix = splitBasket(choices, result.best);
  return result;
}
