// Alle Daten liegen in IndexedDB auf dem Gerät. Beim Start kommt alles in den Speicher, jede Änderung wird sofort geschrieben.
import { DEFAULT_GOALS } from './nutri.js';

const NAME = 'eat-tracker', STORES = ['foods', 'entries', 'days', 'templates', 'settings', 'recipes', 'plan'];
const FIRST = { id: 'main', goals: DEFAULT_GOALS, goalsSet: false, profile: null, water: 2500, shares: null, learned: null, favRecipes: [], shop: null, style: 'B', color: 1, lastBackup: null, firstUse: null };

let db;
export const data = { foods: new Map(), entries: new Map(), days: new Map(), templates: new Map(), recipes: new Map(), plan: new Map(), settings: { ...FIRST } };

const done = tx => new Promise((ok, no) => { tx.oncomplete = ok; tx.onerror = tx.onabort = () => no(tx.error); });
const result = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });

export async function open() {
  const req = indexedDB.open(NAME, 2);
  req.onupgradeneeded = () => STORES.forEach(s => req.result.objectStoreNames.contains(s) || req.result.createObjectStore(s, { keyPath: 'id' }));
  db = await result(req);
  db.onversionchange = () => db.close();
  const tx = db.transaction(STORES);
  const all = await Promise.all(STORES.map(s => result(tx.objectStore(s).getAll())));
  STORES.forEach((s, i) => {
    if (s === 'settings') data.settings = { ...FIRST, ...all[i][0] };
    else data[s] = new Map(all[i].map(x => [x.id, x]));
  });
}

export async function put(store, ...items) {
  if (!items.length) return;
  const tx = db.transaction(store, 'readwrite');
  for (const x of items) tx.objectStore(store).put(x);
  await done(tx);
  for (const x of items) data[store].set(x.id, x);
}
export async function del(store, ...ids) {
  const tx = db.transaction(store, 'readwrite');
  for (const id of ids) tx.objectStore(store).delete(id);
  await done(tx);
  for (const id of ids) data[store].delete(id);
}
export async function set(changes) {
  const next = { ...data.settings, ...changes };
  const tx = db.transaction('settings', 'readwrite');
  tx.objectStore('settings').put(next);
  await done(tx);
  data.settings = next;
}

export const newId = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
export const dayInfo = day => data.days.get(day) || { id: day };
export const setDay = (day, changes) => put('days', { ...dayInfo(day), ...changes });
export const entriesOf = day => [...data.entries.values()].filter(e => e.day === day).sort((a, b) => a.t - b.t);
export const goalOf = day => data.settings.goals[dayInfo(day).train ? 'train' : 'rest'];

// ---------- Backup ----------
export const exportAll = () => ({
  app: 'eat', version: 1, date: new Date().toISOString(),
  ...Object.fromEntries(STORES.map(s => [s, s === 'settings' ? [data.settings] : [...data[s].values()]])),
});

const num = v => typeof v === 'number' && Number.isFinite(v);
const okN = n => n && typeof n === 'object' && Object.values(n).every(v => v === null || num(v));
const okDay = d => /^\d{4}-\d\d-\d\d$/.test(d);
const okGoal = g => g && ['kcal', 'p', 'c', 'f', 'fib'].every(k => num(g[k]) && g[k] >= 0) && g.kcal > 0;
const okItems = a => Array.isArray(a) && a.every(i => i && num(i.g) && typeof i.name === 'string' && okN(i.n));
const CHECK = {
  foods: x => typeof x.name === 'string' && okN(x.n),
  entries: x => okDay(x.day) && [0, 1, 2, 3].includes(x.meal) && num(x.g) && typeof x.name === 'string' && okN(x.n),
  days: x => okDay(x.id),
  templates: x => typeof x.name === 'string' && okItems(x.items),
  recipes: x => typeof x.name === 'string' && x.portions > 0 && Array.isArray(x.steps) && okItems(x.items),
  plan: x => okDay(x.day) && [0, 1, 2, 3].includes(x.meal) && typeof x.recipe === 'string' && x.portions > 0,
  settings: x => okGoal(x.goals?.rest) && okGoal(x.goals?.train) && (!x.shares || (Array.isArray(x.shares) && x.shares.length === 4 && x.shares.every(num))),
};
// Prüft eine Backup-Datei vollständig, bevor irgendetwas ersetzt wird.
export function readBackup(text) {
  let b;
  try { b = JSON.parse(text); } catch { throw new Error('Die Datei ist kein lesbares Backup.'); }
  if (b?.app !== 'eat' || b.version !== 1) throw new Error('Das ist kein Backup dieser App.');
  // Rezepte und Wochenplan gibt es erst seit Version 1.2, ältere Backups enthalten sie nicht
  b.recipes ??= [];
  b.plan ??= [];
  for (const s of STORES) {
    if (!Array.isArray(b[s]) || !b[s].every(x => x && typeof x.id === 'string' && CHECK[s](x))) throw new Error('Das Backup ist beschädigt. Es wurde nichts geändert.');
  }
  return b;
}
export async function importAll(b) {
  const tx = db.transaction(STORES, 'readwrite');
  for (const s of STORES) {
    tx.objectStore(s).clear();
    for (const x of b[s]) tx.objectStore(s).put(x);
  }
  await done(tx);
  for (const s of STORES) {
    if (s === 'settings') data.settings = { ...FIRST, ...b[s][0] };
    else data[s] = new Map(b[s].map(x => [x.id, x]));
  }
}
