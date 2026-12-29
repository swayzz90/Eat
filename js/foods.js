// Lebensmittel finden: Bundeslebensmittelschlüssel und Markenprodukte (beides liegt in der App),
// Open Food Facts online und eigene Einträge.
import { data, put, newId } from './store.js';
import { KEYS, known } from './nutri.js';

const FOLD = { ä: 'a', ö: 'o', ü: 'u', ß: 'ss' };
export const fold = s => String(s).toLowerCase().replace(/[äöüß]/g, c => FOLD[c]).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const words = s => fold(s).split(/[^a-z0-9%]+/).filter(Boolean);

// ---------- Bundeslebensmittelschlüssel ----------
let bls = [], loading;
const everyday = () => bls.filter(b => b.order !== null).sort((a, b) => a.order - b.order);
export function loadBls() {
  loading ??= fetch('data/bls.json').then(r => { if (!r.ok) throw new Error('Lebensmittelliste fehlt'); return r.json(); }).then(d => {
    bls = d.foods.map(([code, name, values, day]) => ({
      code, name: day ? day[1] : name, full: name, values, fields: d.felder, order: day ? day[0] : null,
      portions: day ? day[2] : [], group: day ? day[4] : '', text: ' ' + words(`${day ? day[1] + ' ' + day[3] : ''} ${name}`).join(' '),
      head: words(day ? day[1] : name).join(' '),
    }));
  }).catch(e => { loading = null; throw e; });
  return loading;
}
const fromBls = b => ({
  id: 'bls:' + b.code, src: 'bls', name: b.name, full: b.full,
  n: Object.fromEntries(b.fields.map((k, i) => [k, b.values[i]])),
  portions: b.portions.map(([n, g]) => ({ n, g })),
  // Q = Fette und Öle, R = Gewürze, Soßen und Zutaten
  ...(/^[QR]/.test(b.code) ? { noScore: true } : {}),
});
export const byCode = code => { const b = bls.find(x => x.code === code); return b ? withSaved(b) : null; };
export const bakery = () => bls.filter(b => b.group === 'back').sort((a, b) => a.order - b.order).map(withSaved);
// Hat man ein Lebensmittel schon benutzt, gilt die gespeicherte Fassung (mit letzter Menge und Favorit).
const withSaved = b => data.foods.get('bls:' + b.code) || fromBls(b);

function rank(text, head, query) {
  let points = 0;
  for (const w of query) {
    if (!text.includes(w)) return -1;
    points += text.includes(' ' + w + ' ') || text.endsWith(' ' + w) ? 6 : text.includes(' ' + w) ? 4 : 1;
  }
  if (head.startsWith(query[0])) points += 5;
  return points - head.length / 40;
}

export const everydayFoods = () => everyday().map(withSaved);

export const matches = (q, text) => { const t = ' ' + words(text).join(' '); return words(q).every(w => t.includes(w)); };
export function searchLocal(q, limit = 40) {
  const query = words(q);
  if (!query.length) return [];
  const hits = [];
  for (const f of data.foods.values()) {
    if (f.src === 'rec') continue;               // Rezepte haben eine eigene Suche
    const r = rank(' ' + words(`${f.name} ${f.brand || ''} ${f.full || ''}`).join(' '), words(f.name).join(' '), query);
    if (r >= 0) hits.push([r + 20 + Math.min(5, f.used || 0), f]);
  }
  for (const b of bls) {
    if (data.foods.has('bls:' + b.code)) continue;
    const r = rank(b.text, b.head, query);
    // Alltagsnamen zuerst, fertige Gerichte (X, Y) zuletzt
    if (r >= 0) hits.push([r + (b.order !== null ? 10 : 0) - (/^[XY]/.test(b.code) && b.order === null ? 3 : 0), b]);
  }
  return hits.sort((a, b) => b[0] - a[0]).slice(0, limit).map(([, x]) => (x.code ? fromBls(x) : x));
}

// ---------- Markenprodukte, die in der App liegen ----------
// Auszug aus Open Food Facts, gebaut mit tools/produkte.py. Die Zeilen stehen nach Beliebtheit.
let lines = [], keys = [], listing;
export function loadProducts() {
  listing ??= fetch('data/produkte.txt').then(r => { if (!r.ok) throw new Error('Produktliste fehlt'); return r.text(); }).then(text => {
    lines = text.split('\n').filter(l => l && l[0] !== '#');
    keys = lines.map(l => { const x = l.split('\t'); return ` ${words(`${x[1]} ${x[2]} ${x[14]}`).join(' ')} `; });
  }).catch(e => { listing = null; throw e; });
  return listing;
}
export const productsReady = () => lines.length > 0;
function fromLine(line) {
  const [code, name, brand, unit, kcal, p, c, f, fib, sug, sat, salt, serving, whole] = line.split('\t');
  const value = v => (v === '' ? null : Number(v));
  const n = { ...Object.fromEntries(KEYS.map(k => [k, null])), kcal: value(kcal), p: value(p), c: value(c), f: value(f), fib: value(fib), sug: value(sug), sat: value(sat), salt: value(salt) };
  return { id: 'off:' + code, src: 'off', ean: code, name, brand, unit: unit || 'g', n, portions: offPortions(Number(serving), Number(whole)) };
}
const offPortions = (serving, whole) => [
  ...(serving > 0 && serving <= 1000 ? [{ n: '1 Portion', g: tidy(serving) }] : []),
  ...(whole > 0 && whole !== serving && whole <= 2000 ? [{ n: 'Ganze Packung', g: tidy(whole) }] : []),
];
// Ganzes Wort vor Wortanfang vor Wortteil. Kurze Wörter wie „ja“ oder „ei“ zählen nur ganz.
function hit(key, query) {
  let points = 0;
  for (const w of query) {
    if (key.includes(` ${w} `)) points += 3;
    else if (w.length < 3 || !key.includes(w)) return -1;
    else points += key.includes(` ${w}`) ? 2 : 1;
  }
  return points;
}
export function searchProducts(q, limit = 25) {
  const query = words(q);
  if (!query.length) return [];
  const hits = [];
  for (let i = 0; i < keys.length; i++) { const r = hit(keys[i], query); if (r >= 0) hits.push([r, i]); }
  hits.sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  // Dasselbe Produkt in mehreren Packungsgrößen nur einmal zeigen
  const seen = new Set(), out = [];
  for (const [, i] of hits) {
    const x = lines[i].split('\t'), same = fold(`${x[1]}|${x[2]}|${x[4]}|${x[5]}`);
    if (seen.has(same)) continue;
    seen.add(same);
    out.push(data.foods.get('off:' + x[0]) || fromLine(lines[i]));
    if (out.length === limit) break;
  }
  return out;
}
async function listed(ean) {
  try { await loadProducts(); } catch { return null; }
  const line = lines.find(l => sameEan(l.slice(0, l.indexOf('\t')), ean));
  return line ? fromLine(line) : null;
}

// ---------- Open Food Facts online ----------
const FIELDS = 'code,product_name,product_name_de,brands,quantity,product_quantity,product_quantity_unit,serving_quantity,serving_quantity_unit,nutriments';
const OFF = {
  p: ['proteins', 1], c: ['carbohydrates', 1], f: ['fat', 1], fib: ['fiber', 1], sug: ['sugars', 1], sat: ['saturated-fat', 1], salt: ['salt', 1],
  A: ['vitamin-a', 1e6], D: ['vitamin-d', 1e6], E: ['vitamin-e', 1e3], Kv: ['vitamin-k', 1e6], B1: ['vitamin-b1', 1e3], B2: ['vitamin-b2', 1e3],
  B3: ['vitamin-pp', 1e3], B6: ['vitamin-b6', 1e3], Fol: ['vitamin-b9', 1e6], B12: ['vitamin-b12', 1e6], C: ['vitamin-c', 1e3],
  Kal: ['potassium', 1e3], Ca: ['calcium', 1e3], Mg: ['magnesium', 1e3], Ph: ['phosphorus', 1e3], Fe: ['iron', 1e3], Zn: ['zinc', 1e3], Jod: ['iodine', 1e6],
};
const number = v => { const x = typeof v === 'string' && v.trim() ? Number(v) : v; return known(x) && x >= 0 ? x : null; };
const tidy = x => Math.round(x * 100) / 100;

export function fromOff(p) {
  const nu = p.nutriments || {}, n = Object.fromEntries(KEYS.map(k => [k, null]));
  const kcal = number(nu['energy-kcal_100g']), kj = number(nu['energy-kj_100g'] ?? nu.energy_100g);
  n.kcal = kcal !== null ? Math.round(kcal) : kj !== null ? Math.round(kj / 4.184) : null;
  for (const [k, [name, factor]] of Object.entries(OFF)) { const v = number(nu[name + '_100g']); if (v !== null) n[k] = tidy(v * factor); }
  // Unmögliche Werte (Tippfehler in der Datenbank) nicht übernehmen
  if (n.kcal > 900) n.kcal = null;
  for (const k of ['p', 'c', 'f', 'fib', 'sug', 'sat', 'salt']) if (n[k] > 100) n[k] = null;
  const brand = (Array.isArray(p.brands) ? p.brands : String(p.brands || '').split(','))
    .map(b => String(b).replace(/^xx:/, '').trim()).filter(Boolean)[0] || '';
  const unit = /\d\s*(ml|cl|l)\b/i.test(p.quantity || '') || /^(ml|cl|l)$/i.test(p.product_quantity_unit || '') ? 'ml' : 'g';
  const portions = offPortions(number(p.serving_quantity), number(p.product_quantity));
  return { id: 'off:' + p.code, src: 'off', ean: String(p.code), name: (p.product_name_de || p.product_name || '').trim(), brand, unit, n, portions };
}

async function getJson(url) {
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 12000);
  try {
    const r = await fetch(url, { signal: stop.signal });
    if (r.status === 404) return null;
    if (r.status === 429) throw new Error('Zu viele Anfragen. Bitte warte eine Minute.');
    if (!r.ok) throw new Error('Open Food Facts antwortet gerade nicht.');
    return await r.json();
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('Open Food Facts braucht zu lange. Versuch es gleich noch einmal.');
    if (e instanceof TypeError) throw new Error(navigator.onLine === false ? 'Kein Internet.' : 'Open Food Facts ist nicht erreichbar.');
    throw e;
  } finally { clearTimeout(timer); }
}

// Ein Strichcode kann als UPC (12 Stellen) oder EAN-13 gespeichert sein.
export const sameEan = (a, b) => String(a).replace(/^0+/, '') === String(b).replace(/^0+/, '');
export const byEan = ean => {
  const all = [...data.foods.values()].filter(f => f.ean && sameEan(f.ean, ean));
  return all.find(f => f.src === 'own') || all[0];
};
export async function lookup(ean) {
  const saved = byEan(ean);
  if (saved) return saved;
  // Online gibt es mehr Werte (Vitamine). Ohne Netz oder ohne Treffer hilft die Liste in der App.
  let d;
  try { d = await getJson(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(ean)}?fields=${FIELDS}`); }
  catch (e) { const f = await listed(ean); if (f) return f; throw e; }
  if (!d?.product) return listed(ean);
  return fromOff({ ...d.product, code: d.product.code || ean });
}

export async function searchOnline(q) {
  const query = words(q);
  const terms = q.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  if (!terms.length) return [];
  const ask = lucene => getJson(`https://search.openfoodfacts.org/search?langs=de&page_size=40&fields=${FIELDS}&q=${encodeURIComponent(lucene)}`);
  // Erst alle Wörter. Marken stehen nicht im Suchindex, deshalb bei wenigen Treffern auch einzelne Wörter zulassen.
  let hits = (await ask([...terms.slice(0, -1), terms.at(-1) + '*'].join(' ')))?.hits || [];
  if (hits.length < 5 && terms.length > 1) hits = hits.concat((await ask(terms.join(' OR ')))?.hits || []);
  const seen = new Set(), out = [];
  for (const h of hits) {
    const f = fromOff(h);
    if (!f.name || f.n.kcal === null || seen.has(f.id)) continue;
    seen.add(f.id);
    const text = ' ' + words(`${f.name} ${f.brand}`).join(' ');
    const match = query.filter(w => text.includes(w)).length;
    // Codes mit 40 bis 44 sind in Deutschland vergeben, kurze Codes sind oft Eigenmarken wie bei Lidl.
    const german = /^4[0-4]\d{11}$/.test(f.ean) || f.ean.length === 8;
    out.push([match * 10 + (german ? 3 : 0) + (['p', 'c', 'f'].every(k => f.n[k] !== null) ? 2 : 0), data.foods.get(f.id) || f]);
  }
  return out.sort((a, b) => b[0] - a[0]).filter(([r]) => r >= 10).slice(0, 25).map(([, f]) => f);
}

// ---------- Eigene Produkte und Verlauf ----------
export const ownFood = (values, old) => ({ ...old, id: old?.id || 'own:' + newId(), src: 'own', portions: [], ...values });
export const remember = (food, g) => put('foods', { ...food, used: (food.used || 0) + 1, lastG: g, lastT: Date.now() });
export const recent = () => [...data.foods.values()].filter(f => f.lastT).sort((a, b) => b.lastT - a.lastT).slice(0, 40);
export const favorites = () => [...data.foods.values()].filter(f => f.fav).sort((a, b) => a.name.localeCompare(b.name, 'de'));
export const own = () => [...data.foods.values()].filter(f => f.src === 'own').sort((a, b) => a.name.localeCompare(b.name, 'de'));
