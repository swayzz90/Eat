import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as N from '../js/nutri.js';
import { readBackup, data, goalOf, moveOf } from '../js/store.js';
import * as M from '../js/move.js';
import { fromOff, loadBls, searchLocal, bakery, everydayFoods, sameEan, loadProducts, searchProducts, lookup } from '../js/foods.js';
import * as R from '../js/recipes.js';
import { validEan } from '../js/scan.js';

const bls = JSON.parse(readFileSync(new URL('../data/bls.json', import.meta.url)));
globalThis.fetch = async () => ({ ok: true, json: async () => bls });
await loadBls();
const rest = N.DEFAULT_GOALS.rest;
const first = q => searchLocal(q)[0];

test('Die interne Bewertung ordnet bekannte Lebensmittel sinnvoll ein', () => {
  const list = { Brokkoli: [14, 15], Spinat: [14, 15], Magerquark: [13, 15], Linsen: [12, 15], Lachs: [10, 13], Haferflocken: [9, 12], Banane: [7, 10], Mandeln: [6, 10], Salami: [1, 4], Croissant: [1, 5], Vollmilchschokolade: [1, 3], Cola: [1, 1] };
  for (const [q, [lo, hi]] of Object.entries(list)) {
    const f = first(q), s = N.foodScore(f, rest);
    assert.ok(s && s.points >= lo && s.points <= hi, `${q} → ${f?.name}: ${s?.points}`);
  }
});
test('Keine Bewertung für Öl, Wasser und unvollständige Angaben', () => {
  assert.equal(N.foodScore(first('Olivenöl'), rest), null);
  assert.equal(N.score([{ n: { kcal: 0 }, g: 100 }], rest), null);
  assert.equal(N.foodScore({ n: { kcal: 200, p: null, c: 1, f: 1 } }, rest), null);
});
test('Fehlende Angaben werden gezählt und nicht als 0 behandelt', () => {
  const t = N.total([{ n: { kcal: 100, C: 10 }, g: 200 }, { n: { kcal: 50, C: null }, g: 100 }]);
  assert.equal(t.sum.kcal, 250); assert.equal(t.sum.C, 20); assert.equal(t.miss.C, 1); assert.equal(t.miss.Fe, 2);
});
test('Ziele: Formel und passende Makros', () => {
  const { rest: r, train } = N.suggest({ sex: 'm', age: 30, height: 180, weight: 80, activity: 1.6, aim: 'keep' });
  assert.equal(r.kcal, 2850);                    // (800 + 1125 - 150 + 5) * 1,6 = 2848
  assert.equal(train.kcal, 3150);
  assert.ok(Math.abs(4 * r.p + 4 * r.c + 9 * r.f - r.kcal) <= 4);
});
test('Aus Kalorien und Protein folgt der Rest', () => {
  assert.deepEqual(N.fromProtein(2600, 170, 'build'), { kcal: 2600, p: 170, f: 70, c: 323, fib: 36 });
  assert.equal(N.fromProtein(2600, 170, 'keep').f, 85);
  assert.equal(N.fromProtein(1600, 120, 'lose').fib, 30);
});
test('Mahlzeit nach Uhrzeit', () => {
  const at = (h, m) => N.mealFor(new Date(2026, 0, 1, h, m));
  assert.deepEqual([at(0, 0), at(11, 59), at(12, 0), at(17, 59), at(18, 0), at(23, 59)], [0, 0, 1, 1, 2, 2]);
  assert.equal(N.mealBudgets(2400).reduce((a, b) => a + b), 2400);
});
test('Tage über Zeitumstellung und Jahreswechsel', () => {
  assert.equal(N.addDays('2026-03-28', 2), '2026-03-30'); assert.equal(N.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(N.daysBetween('2026-10-24', '2026-10-26'), 2);
  assert.deepEqual([N.weekOf('2026-12-28')[0], N.weekOf('2027-01-03')[0]], ['2026-12-28', '2026-12-28']);
});
test('Gewichtstrend glättet und holt nach Pausen auf', () => {
  const t = N.trend([{ day: '2026-01-01', kg: 80 }, { day: '2026-01-02', kg: 82 }, { day: '2026-02-20', kg: 78 }]);
  assert.ok(Math.abs(t[1].trend - 80.2) < 1e-9); assert.ok(Math.abs(t[2].trend - 78) < .05);
});
test('Suche: Umlaute, Teilwörter, Alltagsnamen zuerst', () => {
  assert.match(first('brotchen').name, /Brötchen/i); assert.match(first('apf').name, /Apfel/); assert.match(first('hähnchenbrust').name, /Hähnchenbrust/);
  assert.equal(searchLocal('xyzxyz').length, 0); assert.ok(bakery().length >= 15);
});
test('Open Food Facts: Umrechnung und unmögliche Werte', () => {
  const f = fromOff({ code: '4056489216162', product_name: 'Quark', brands: ['xx:Milbona'], quantity: '500 g', product_quantity: 500, nutriments: { 'energy-kj_100g': 280, proteins_100g: 12, fat_100g: 200, calcium_100g: .12, 'vitamin-b12_100g': 7e-7 } });
  assert.equal(f.n.kcal, 67); assert.equal(f.n.f, null); assert.equal(f.n.Ca, 120); assert.equal(f.n.B12, .7); assert.equal(f.brand, 'Milbona'); assert.equal(f.n.Fe, null);
  assert.deepEqual(f.portions, [{ n: 'Ganze Packung', g: 500 }]);
  assert.equal(fromOff({ code: '1', quantity: '0,5 l', nutriments: {} }).unit, 'ml');
});
test('Strichcodes', () => {
  assert.ok(validEan('4056489216162')); assert.ok(!validEan('4056489216163')); assert.ok(!validEan('12345')); assert.ok(sameEan('012345678905', '0012345678905'));
});
test('Backup wird vollständig geprüft', () => {
  const ok = { app: 'eat', version: 1, date: '2026-12-28', foods: [], days: [{ id: '2026-12-28', water: 500 }], templates: [], settings: [{ id: 'main', goals: N.DEFAULT_GOALS }], entries: [{ id: 'a', day: '2026-12-28', meal: 0, g: 100, name: 'X', n: { kcal: 1, p: null } }] };
  assert.ok(readBackup(JSON.stringify(ok)));
  assert.throws(() => readBackup('kaputt'), /lesbares/); assert.throws(() => readBackup('{"app":"gym"}'), /dieser App/);
  for (const bad of [{ meal: 9 }, { g: '100' }, { day: 'heute' }, { n: { kcal: 'viel' } }]) assert.throws(() => readBackup(JSON.stringify({ ...ok, entries: [{ ...ok.entries[0], ...bad }] })), /beschädigt/);
});
test('Offline-Liste: alle Dateien da, Versionen gleich', () => {
  const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8'), sw = read('sw.js');
  for (const [, f] of sw.match(/FILES = \[([\s\S]*?)\]/)[1].matchAll(/'([^']+)'/g)) if (f !== './') assert.ok(read(f).length, f);
  assert.equal(sw.match(/VERSION = '(.+?)'/)[1], read('js/app.js').match(/VERSION = '(.+?)'/)[1]);
});

// Simulierte Person: verbraucht `burn`, isst `eat`, Waage schwankt
const sim = (burn, eat, n = 28) => {
  let kg = 82, seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - .5; };
  const days = [], weights = [];
  for (let i = 0; i < n; i++) { const day = N.addDays('2026-11-01', i), kcal = eat + rnd() * 400; days.push({ day, kcal, goal: 2400 }); weights.push({ day, kg: kg + rnd() * .8 }); kg += (kcal - burn) / 7700; }
  return [days, weights];
};
test('Verbrauch lernt aus Essen und Gewicht', () => {
  const r = N.expenditure(...sim(2700, 2300));
  assert.ok(Math.abs(r.kcal - 2700) < 150, `${r.kcal} ± ${r.plus}`); assert.ok(r.perWeek < 0 && r.plus < 150);
  // Kurzer Zeitraum: unsicherer, liegt deshalb näher an der Formel
  const kurz = N.expenditure(...sim(2700, 2300, 14), 2400), lang = N.expenditure(...sim(2700, 2300), 2400);
  assert.ok(Math.abs(lang.kcal - 2700) < 160); assert.ok(kurz.plus > lang.plus);
});
test('Verbrauch: zu wenig Daten und unvollständige Tage', () => {
  const [d, w] = sim(2700, 2300);
  assert.deepEqual(N.expenditure(d.slice(0, 4), w.slice(0, 3)).need, { days: 6, weights: 3, span: 11 });
  const holes = d.map((x, i) => (i % 5 ? x : { ...x, kcal: 300 }));
  assert.ok(Math.abs(N.expenditure(holes, w).kcal - 2700) < 170);
});
test('Zielanpassung: höchstens 250 kcal, nie unter den Grundumsatz', () => {
  const g = N.DEFAULT_GOALS, up = N.adjustGoals(g, 3400, 'keep', 0, 1800);
  assert.equal(up.rest.kcal, 2650); assert.equal(up.train.kcal, 2950); assert.equal(up.rest.p, g.rest.p);
  assert.ok(Math.abs(4 * up.rest.p + 4 * up.rest.c + 9 * up.rest.f - 2650) <= 4);
  assert.equal(N.adjustGoals(g, 1500, 'lose', 0, 2300).rest.kcal, 2300);
  assert.equal(N.adjustGoals(g, 2550, 'keep', 150, 1800).rest.kcal, 2400);
});
test('Nährstoff-Suche findet bekannte Quellen', () => {
  const foods = everydayFoods(), top = (k, per) => N.sources(foods, k, per).slice(0, 12).map(x => x.f.name).join(', ');
  assert.match(top('C', 'g'), /Paprika/); assert.match(top('B12', 'g'), /Lachs|Hering|Leber|Makrele/); assert.match(top('fib', 'g'), /Lein|Chia|Bohnen|Linsen/);
});
test('Wochenbericht', () => {
  const goal = rest, f = q => { const x = first(q); return { foodId: x.id, name: x.name, n: x.n }; };
  const items = [{ ...f('Magerquark'), g: 500 }, { ...f('Brokkoli'), g: 300 }, { ...f('Vollmilchschokolade'), g: 100 }, { quick: true, name: 'Döner', g: 100, n: { kcal: 900, p: 40, c: null } }];
  const r = N.weekReport([{ day: '2026-12-21', items, goal }, { day: '2026-12-22', items, goal }]);
  assert.equal(r.count, 2); assert.equal(r.best.length, 2); assert.equal(r.weak[0].name, first('Vollmilchschokolade').name); assert.equal(r.weak[0].days, 2); assert.equal(r.weak[0].g, 200);
  assert.equal(N.weekReport([]), null); assert.ok(r.gaps.every(x => x.share < .7));
});
test('Budgets je Mahlzeit', () => {
  assert.deepEqual(N.mealBudgets(2400), [600, 800, 800, 200]); assert.deepEqual(N.mealBudgets(2000, [20, 40, 30, 10]), [400, 800, 600, 200]);
});

// ---------- Rezepte ----------
const library = JSON.parse(readFileSync(new URL('../data/rezepte.json', import.meta.url)));
globalThis.fetch = async () => ({ ok: true, json: async () => library });
await R.loadLibrary();
test('Bibliothek: alle Zutaten bekannt, Portionen plausibel', () => {
  assert.equal(new Set(library.rezepte.map(r => r.id)).size, library.rezepte.length);
  for (const r of R.all()) {
    const p = R.perPortion(r), f = R.asFood(r);
    assert.ok(p.kcal >= 100 && p.kcal <= 900, `${r.name}: ${p.kcal} kcal`);
    assert.ok(r.steps.length && r.minutes > 0 && r.meals.length, r.name); assert.ok(N.known(f.n.kcal) && N.known(f.n.p), r.name);
    assert.ok(Math.abs(f.n.kcal * f.portions[0].g / 100 - p.kcal) < 5, r.name);
    assert.ok(N.score(r.items, rest).points >= 7, `${r.name}: ${N.score(r.items, rest).points}`);
  }
});
test('Vegetarisch stimmt mit den Zutaten überein', () => {
  for (const r of R.all()) assert.equal(r.veg, !r.items.some(i => /^bls:[TUVW]/.test(i.foodId)), r.name);
});
test('Zutaten aus Text', () => {
  const g = (line, name, grams) => { const [x] = R.parseText(line); assert.match(x.food?.name || '', name, line); assert.equal(x.g, grams, line); };
  g('500 g Magerquark', /Magerquark/, 500); g('1,5 kg Kartoffeln', /Kartoffeln, roh/, 1500); g('2 EL Olivenöl', /Olivenöl/, 20); g('3 Eier', /^Ei, roh/, 159);
  g('2 Zwiebeln, gewürfelt', /Zwiebel/, 160); g('½ Gurke', /Gurke/, 100); g('1 Dose Kidneybohnen (abgetropft)', /Kidneybohnen, Dose/, 250); g('2-3 Karotten', /Karotte/, 200);
  g('250ml Milch', /Milch/, 250); g('1 1/2 TL Honig', /Honig/, 12); g('- 200 g frischer Spinat', /Spinat/, 200); g('300 g Hähnchenbrust', /Hähnchenbrust, roh/, 300); g('2 Dosen gehackte Tomaten', /Dosentomaten/, 800); g('2 Tomaten', /^Tomate$/, 160); g('2 Knoblauchzehen', /Knoblauch/, 6);
  assert.equal(R.parseText('Salz und Pfeffer')[0].why, 'ohne Menge'); assert.equal(R.parseText('3 Xyzzy')[0].why, 'nicht gefunden'); assert.equal(R.parseText('\n\n').length, 0);
});
test('Unbekannte Werte im Rezept bleiben unbekannt', () => {
  const f = R.asFood({ id: 'rec:x', name: 'X', portions: 2, items: [{ name: 'a', g: 100, n: { kcal: 100, p: 5, C: 10 } }, { name: 'b', g: 100, n: { kcal: 100, p: null, C: null } }] });
  assert.equal(f.n.kcal, 100); assert.equal(f.n.p, null); assert.equal(f.n.C, null); assert.equal(f.portions[0].g, 100);
});
test('Einkaufsliste zählt zusammen', () => {
  const list = R.shopping([{ recipe: 'lib:chili-con-carne', portions: 2 }, { recipe: 'lib:shakshuka', portions: 2 }]), tomato = list.find(x => x.name === 'Dosentomaten');
  assert.equal(tomato.g, 800); assert.equal(tomato.pieces, '2 Dosen'); assert.equal(tomato.recipes.length, 2);
});
test('Rezept-Datei: Export, Import, Fehler', () => {
  const out = R.readFile(JSON.stringify(R.exportFile(R.all().slice(0, 2))));
  assert.equal(out.length, 2); assert.ok(out[0].id.startsWith('rec:')); assert.equal(Math.round(R.perPortion(out[0]).kcal), Math.round(R.perPortion(R.all()[0]).kcal));
  assert.throws(() => R.readFile('{"app":"eat"}'), /keine Rezept-Datei/); assert.throws(() => R.readFile('{"app":"eat-rezepte","rezepte":[{"name":"X","portions":0,"items":[]}]}'), /unvollständig: X/);
  assert.throws(() => R.readFile('{"app":"eat-rezepte","rezepte":[{"name":"X","portions":1,"items":[["Z999",5]]}]}'), /unbekannt/);
});

test('Verbrauch zählt nur über dem Ruheverbrauch', () => {
  assert.equal(M.burn(3.5, 80, 60), 200);
  assert.equal(M.burn(7.5, 80, 30), 260);
  assert.equal(M.burn(1, 80, 60), 0);
  for (const k of [...M.KINDS, M.LIFT]) assert.ok(k.name && k.levels.length > 1 && k.levels.every(([n, met]) => n && met > 1 && met < 16), k.id);
});

test('Schritte: nur über dem Alltag und nicht doppelt mit Läufen', () => {
  const s = M.stepBurn({ steps: 12000, base: 7500, kg: 80, height: 180 });
  assert.equal(s.extra, 4500);
  assert.ok(s.kcal > 130 && s.kcal < 160, s.kcal);                       // 3,3 km gehen
  assert.equal(M.stepBurn({ steps: 12000, base: 7500, kg: 80, height: 180, moves: [{ kind: 'run', min: 30 }] }).extra, 0);
  assert.equal(M.stepBurn({ steps: 3000, base: 7500, kg: 80, height: 180 }).kcal, 0);
});

test('Schrittzahl aus der Zwischenablage', () => {
  for (const [text, n] of [['8432', 8432], ['8.432 Schritte', 8432], ['12 345', 12345], ['8432,7', 8432], ['8,432.0', 8432], ['Heute: 950 Schritte', 950], ['keine', null], ['', null], ['123456789', null]]) assert.equal(M.parseSteps(text), n, text);
});

test('Plan-Export der Gym-App wird gelesen', () => {
  const text = `# Trainingsplan-Export: PPL

## Lesehilfe

- Text

## Plan: PPL

- Tage: Pull, Push

### Tag: Pull

Einheiten an diesem Tag: 3

| # | Übung | Typ | Plan | Ziel | Haupt | Neben |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Klimmzug | Körpergewicht | 4 × 6–10 | – | Rücken | Bizeps |
| 2 | Rudern | Gewicht | 3 Sätze | – | Rücken | – |

#### Klimmzug

| Datum | Sätze |
| --- | --- |
| 1.12. | 8 8 |

### Tag: Push

Noch keine Übungen.

### Auswertung des Plans

| Muskelgruppe | Geplant direkt |
| --- | --- |
| Rücken | 7 |
`;
  const days = M.parsePlan(text);
  assert.deepEqual(days.map(d => [d.name, d.plan, d.exercises.length]), [['Pull', 'PPL', 2], ['Push', 'PPL', 0]]);
  assert.deepEqual(days[0].exercises[0], { name: 'Klimmzug', sets: 4, text: '4 × 6–10' });
  assert.equal(days[0].exercises[1].sets, 3);
  assert.equal(M.guessMinutes(days[0].exercises), 30);
  assert.equal(M.guessMinutes(days[1].exercises), 60);
  assert.deepEqual(M.parsePlan('nur Text'), []);
});

test('Tagesziel wächst mit Training, sonst gilt der pauschale Trainingstag', () => {
  const day = '2026-03-02', s = data.settings;
  s.profile = { weight: 80, height: 180, activity: 1.6 };
  assert.equal(goalOf(day).kcal, 2400);
  data.days.set(day, { id: day, train: true });
  assert.equal(goalOf(day).kcal, 2700);
  data.moves.set('a', { id: 'a', day, kind: 'lift', name: 'Pull', min: 60, kcal: 200, t: 1 });
  assert.equal(goalOf(day).kcal, 2550);                                    // 75 % von 200, ohne Pauschale
  assert.equal(goalOf(day).c, s.goals.rest.c + 38);
  assert.equal(goalOf(day).p, s.goals.rest.p);
  s.moveShare = 100;
  data.days.set(day, { id: day, steps: 12000 });
  assert.equal(moveOf(day).steps.extra, 4500);
  assert.ok(goalOf(day).kcal > 2700 && goalOf(day).kcal < 2760);
  s.moveShare = 75; s.profile = null; data.moves.clear(); data.days.clear();
});

test('Markenprodukte liegen in der App: Suche mit Marke, Strichcode ohne Netz', async () => {
  const real = globalThis.fetch;
  globalThis.fetch = async url => {
    if (String(url) === 'data/produkte.txt') return new Response(readFileSync(new URL('../data/produkte.txt', import.meta.url)));
    throw new TypeError('kein Netz');
  };
  try {
    await loadProducts();
    for (const [q, brand] of [['ehrmann high protein pudding', /ehrmann/i], ['milbona skyr', /milbona/i], ['rewe gouda', /rewe|ja/i], ['ja magerquark', /ja/i]]) {
      const hits = searchProducts(q);
      assert.ok(hits.length, q);
      assert.match(hits[0].brand + ' ' + hits[0].name, brand, q);
      assert.ok(hits.every(f => f.src === 'off' && f.id === 'off:' + f.ean && Number.isFinite(f.n.kcal) && Number.isFinite(f.n.p)), q);
    }
    assert.deepEqual(searchProducts(''), []);
    assert.deepEqual(searchProducts('xqzzyv'), []);
    const first = searchProducts('milbona skyr')[0];
    assert.equal((await lookup(first.ean)).name, first.name);
    await assert.rejects(lookup('0000000000017'), /erreichbar|Internet/);
  } finally { globalThis.fetch = real; }
});
