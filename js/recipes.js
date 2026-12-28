// Rezepte: mitgelieferte Bibliothek, eigene Rezepte, Zutaten aus Text, Einkaufsliste.
// Ein Rezept wird zum Eintragen wie ein Lebensmittel behandelt (Werte pro 100 g, eine Portion als Menge).
import { data, put, del, newId } from './store.js';
import { KEYS, MACROS, known, total, coverage } from './nutri.js';
import * as F from './foods.js';

let library = [], loading;
export function loadLibrary() {
  loading ??= Promise.all([F.loadBls(), fetch('data/rezepte.json').then(r => { if (!r.ok) throw new Error('Rezepte fehlen'); return r.json(); })])
    .then(([, d]) => { library = d.rezepte.map(r => fromFile(r, 'lib:' + r.id)); }).catch(e => { loading = null; throw e; });
  return loading;
}

export const itemOf = (f, g) => ({ foodId: f.id, name: f.name, g, n: { ...f.n }, ...(f.unit === 'ml' ? { unit: 'ml' } : {}) });

// Dateiformat: Zutaten sind [Code im Bundeslebensmittelschlüssel, Gramm] oder { name, g, n }
function fromFile(r, id) {
  const items = r.items.map(i => {
    if (!Array.isArray(i)) return i;
    const f = F.byCode(i[0]);
    if (!f) throw new Error(`„${r.name}“: Zutat ${i[0]} ist unbekannt.`);
    return itemOf(f, i[1]);
  });
  return { id, name: r.name, portions: r.portions, minutes: r.minutes || null, meals: r.meals || [], veg: !!r.veg, items, steps: r.steps || [], source: r.source || '', ...(r.weight ? { weight: r.weight } : {}) };
}

export const isOwn = r => r.id.startsWith('rec:');
export const all = () => [...data.recipes.values(), ...library];
export const byId = id => data.recipes.get(id) || library.find(r => r.id === id);
export const isFav = id => (data.settings.favRecipes || []).includes(id);

// Fehlt ein Nährwert bei mehr als einem Fünftel der Kalorien, gilt er fürs ganze Rezept als unbekannt.
// Bei Kalorien und Makros reicht dafür schon eine einzige Zutat ohne Angabe.
export function asFood(r) {
  const t = total(r.items), weight = r.weight || t.g || 1, saved = data.foods.get(r.id);
  const n = Object.fromEntries(KEYS.map(k => [k, (MACROS.includes(k) ? t.miss[k] > 0 : coverage(r.items, k) < .8) ? null : Math.round(t.sum[k] / weight * 1e4) / 100]));
  return {
    id: r.id, src: 'rec', name: r.name, n, portions: [{ n: '1 Portion', g: Math.round(weight / r.portions) }, { n: '½ Portion', g: Math.round(weight / r.portions / 2) }],
    ...(saved ? { used: saved.used, lastG: saved.lastG, lastT: saved.lastT, fav: saved.fav } : {}),
  };
}
export const perPortion = r => { const t = total(r.items); return Object.fromEntries(KEYS.map(k => [k, t.sum[k] / r.portions])); };

export async function save(draft) {
  const r = { ...draft, id: draft.id && isOwn(draft) ? draft.id : 'rec:' + newId() };
  await put('recipes', r);
  // Zuletzt benutzte Rezepte stehen auch bei den Lebensmitteln. Eine geänderte Portion darf nicht die alte Menge behalten.
  const used = data.foods.get(r.id);
  if (used) { const f = asFood(r); await put('foods', { ...f, lastG: f.portions[0].g }); }
  return r;
}
export async function remove(id) {
  await del('recipes', id);
  await del('foods', id);
  await del('plan', ...[...data.plan.values()].filter(p => p.recipe === id).map(p => p.id));
}

// ---------- Zutaten aus Text ----------
const UNITS = [
  [/^(kg|kilo|kilogramm)$/, 1000], [/^(g|gr|gramm)$/, 1], [/^(l|liter)$/, 1000], [/^(ml|milliliter)$/, 1], [/^cl$/, 10], [/^dl$/, 100],
  [/^(el|esslöffel|essl)$/, 12, 'esslöffel'], [/^(tl|teelöffel|teel)$/, 4, 'teelöffel'], [/^(prisen?|msp|messerspitzen?)$/, .5, 'prise'],
  [/^bund$/, 30, 'bund'], [/^(dosen?)$/, 240, 'dose'], [/^(becher)$/, 200, 'becher'], [/^(tassen?)$/, 200, 'tasse'], [/^(gläser|glas)$/, 200, 'glas'],
  [/^(packung|packungen|pck|pkg|päckchen|pk)$/, 200, 'p'], [/^(scheiben?)$/, 30, 'scheibe'], [/^(zehen?|knoblauchzehen?)$/, 3, 'zehe'],
  [/^(handvoll)$/, 30, 'handvoll'], [/^(stangen?)$/, 100, 'stange'], [/^(kugeln?)$/, 125, 'kugel'], [/^(stücke?|stk|st)$/, null, 'stück'],
];
const HALF = { '½': .5, '¼': .25, '¾': .75, '⅓': 1 / 3, '⅔': 2 / 3 };
const SKIP = /^(frische?[rsn]?|kleine?[rsn]?|gro(ß|ss)e?[rsn]?|mittelgro(ß|ss)e?[rsn]?|mittlere?[rsn]?|gehackte?[rsn]?|gewürfelte?[rsn]?|geriebene?[rsn]?|gemahlene?[rsn]?|getrocknete?[rsn]?|reife?[rsn]?|etwas|ca|circa|evtl|bio|tk|gehäuft(e[rn]?)?|gestrichen(e[rn]?)?|fein|grob|zum|zur|für|die|das|den|der|nach|geschmack|garnieren|anbraten|und|oder|je|von|vom)$/;

export function parseLine(line) {
  let s = ' ' + line.replace(/^[\s•\-–*·]+/, '').replace(/\([^)]*\)/g, ' ').replace(/\b(ca|etwa|circa)\.?\s/gi, ' ').trim();
  s = s.replace(/(\d+)\s+(\d)\s*\/\s*(\d)/g, (_, n, a, b) => String(Number(n) + a / b));
  s = s.replace(/(\d)\s*([½¼¾⅓⅔])/g, (_, a, b) => String(Number(a) + HALF[b])).replace(/[½¼¾⅓⅔]/g, c => String(HALF[c]))
    .replace(/(\d+)\s*\/\s*(\d+)/g, (_, a, b) => String(a / b));
  // Zahl, bei einem Bereich wie 2-3 die Mitte
  const m = s.match(/^\s*(\d+(?:[.,]\d+)?)(?:\s*(?:-|–|bis)\s*(\d+(?:[.,]\d+)?))?\s*(.*)$/), num = x => Number(x.replace(',', '.'));
  const amount = m ? (m[2] ? (num(m[1]) + num(m[2])) / 2 : num(m[1])) : null;
  const list = (m ? m[3] : s).split(',')[0].trim().split(/\s+/).filter(Boolean);
  let unit = null;
  if (amount !== null && list.length > 1) { const w = list[0].toLowerCase().replace(/\.$/, ''); unit = UNITS.find(u => u[0].test(w)) || null; if (unit) list.shift(); }
  const name = list.filter(w => !SKIP.test(w.toLowerCase().replace(/\.$/, ''))).join(' ');
  return { amount, unit, name };
}

// Sucht erst alle Wörter, dann die einzelnen, jeweils auch ohne Mehrzahl-Endung. Rohes geht vor Gekochtem.
function findFood(name) {
  const stems = w => [w, ...['en', 'n', 'e', 's', 'er'].filter(x => w.length > x.length + 1 && w.endsWith(x)).map(x => w.slice(0, -x.length))];
  const list = name.toLowerCase().split(/\s+/).filter(w => w.length > 1), base = f => F.fold(f.name.split(',')[0]);
  const search = q => F.searchLocal(q, 12).filter(f => f.src !== 'rec' && known(f.n.kcal));
  const pick = (hits, first) => hits.find(f => base(f) === base(first) && /, (roh|getrocknet)/.test(f.name)) || first;
  for (const t of list.length > 1 ? [name.toLowerCase(), ...[...list].sort((a, b) => b.length - a.length)] : list) {
    const tries = (t.includes(' ') ? [t] : stems(t)).map(q => [q, search(q)]);
    // Heißt ein Lebensmittel genau so, gilt das: „Eier“ ist „Ei“ und nicht „Eierteigwaren“
    for (const [q, hits] of tries) { const exact = hits.find(f => base(f) === F.fold(q)); if (exact) return pick(hits, exact); }
    const any = tries.find(([, hits]) => hits.length);
    if (any) return pick(any[1], any[1][0]);
  }
  return null;
}
export function parseText(text) {
  return text.split(/\n+/).map(x => x.trim()).filter(Boolean).map(line => {
    const { amount, unit, name } = parseLine(line);
    if (amount === null || !name) return { line, food: null, why: 'ohne Menge' };
    const food = (unit?.[2] === 'dose' && F.searchLocal(`${name.split(' ').at(-1)} dose`, 1).find(f => f.src !== 'rec')) || findFood(name);
    if (!food) return { line, food: null, why: 'nicht gefunden' };
    const own = unit?.[2] ? food.portions?.find(p => p.n.toLowerCase().includes(unit[2])) : null;
    const one = own?.g ?? unit?.[1] ?? food.portions?.[0]?.g ?? 100;
    return { line, food, g: Math.round(amount * one * 10) / 10 };
  });
}

// ---------- Rezept-Dateien ----------
export const exportFile = list => ({ app: 'eat-rezepte', version: 1, rezepte: list.map(({ id, ...r }) => r) });
export function readFile(text) {
  let d;
  try { d = JSON.parse(text); } catch { throw new Error('Die Datei ist nicht lesbar.'); }
  if (d?.app !== 'eat-rezepte' || !Array.isArray(d.rezepte)) throw new Error('Das ist keine Rezept-Datei dieser App.');
  const pos = x => typeof x === 'number' && x > 0 && x < 1e5;
  return d.rezepte.map(r => {
    const good = r && typeof r.name === 'string' && r.name.trim() && pos(r.portions) && Array.isArray(r.items) && r.items.length
      && r.items.every(i => (Array.isArray(i) ? typeof i[0] === 'string' && pos(i[1]) : i && typeof i.name === 'string' && pos(i.g) && i.n && known(i.n.kcal) && Object.values(i.n).every(v => v === null || known(v))))
      && (!r.steps || (Array.isArray(r.steps) && r.steps.every(s => typeof s === 'string')));
    if (!good) throw new Error(`Ein Rezept in der Datei ist unvollständig${typeof r?.name === 'string' ? `: ${r.name}` : ''}. Es wurde nichts übernommen.`);
    return fromFile(r, 'rec:' + newId());
  });
}

// ---------- Einkaufsliste ----------
// plans: [{ recipe, portions }]. Gleiche Zutaten werden zusammengezählt.
export function shopping(plans) {
  const out = new Map();
  for (const p of plans) {
    const r = byId(p.recipe);
    if (!r) continue;
    for (const i of r.items) {
      const key = i.foodId || i.name, o = out.get(key) || { key, name: i.name, unit: i.unit || 'g', g: 0, recipes: new Set() };
      o.g += i.g * p.portions / r.portions;
      o.recipes.add(r.name);
      out.set(key, o);
    }
  }
  return [...out.values()].map(o => ({ ...o, recipes: [...o.recipes], pieces: pieces(o) })).sort((a, b) => a.name.localeCompare(b.name, 'de'));
}
function pieces(o) {
  const p = (data.foods.get(o.key) || F.byCode(String(o.key).replace(/^bls:/, '')))?.portions?.find(x => /^1 (Stück|Dose|Becher|Packung|Kugel|Zehe|Ei|Bund|Stange|Filet|Brötchen|Steak|kleine Dose|mittelgroße)/.test(x.n));
  if (!p) return '';
  // Beim Einkaufen zählen ganze Stücke. Ein kleiner Rest (unter 15 %) rundet nicht auf.
  const n = Math.max(1, Math.ceil(o.g / p.g - .15)), unit = p.n.slice(2).replace(/ \(M\)/, '');
  return `${n} ${n > 1 ? ({ Dose: 'Dosen', Packung: 'Packungen', Kugel: 'Kugeln', Zehe: 'Zehen', Ei: 'Eier', Stange: 'Stangen', Filet: 'Filets', Steak: 'Steaks', 'kleine Dose': 'kleine Dosen', mittelgroße: 'mittelgroße' }[unit] || unit) : unit}`;
}
