// Rechnen mit Nährwerten: Summen, Ziele, Punkte von 1 bis 15, Gewichtstrend.
// Alle Nährwerte eines Lebensmittels gelten pro 100 g. null heißt "keine Angabe" und ist nicht dasselbe wie 0.

export const MACROS = ['kcal', 'p', 'c', 'f'];
export const EXTRAS = [
  ['fib', 'Ballaststoffe', 'g'], ['sug', 'Zucker', 'g'], ['sat', 'Gesättigte Fettsäuren', 'g'], ['salt', 'Salz', 'g'],
];
// Name, Einheit und Referenzmenge pro Tag nach der EU-Lebensmittelinformationsverordnung (LMIV, Anhang XIII)
export const MICROS = [
  ['A', 'Vitamin A', 'µg', 800], ['B1', 'Vitamin B1', 'mg', 1.1], ['B2', 'Vitamin B2', 'mg', 1.4], ['B3', 'Niacin', 'mg', 16],
  ['B6', 'Vitamin B6', 'mg', 1.4], ['Fol', 'Folat', 'µg', 200], ['B12', 'Vitamin B12', 'µg', 2.5], ['C', 'Vitamin C', 'mg', 80],
  ['D', 'Vitamin D', 'µg', 5], ['E', 'Vitamin E', 'mg', 12], ['Kv', 'Vitamin K', 'µg', 75],
  ['Kal', 'Kalium', 'mg', 2000], ['Ca', 'Calcium', 'mg', 800], ['Mg', 'Magnesium', 'mg', 375], ['Ph', 'Phosphor', 'mg', 700],
  ['Fe', 'Eisen', 'mg', 14], ['Zn', 'Zink', 'mg', 10], ['Jod', 'Jod', 'µg', 150],
];
const NRV = Object.fromEntries(MICROS.map(m => [m[0], m[3]]));
// Nur diese Stoffe zählen für die Punkte. Mit allen 18 käme fast jedes Lebensmittel leicht auf hohe Werte.
const SCORED = ['A', 'C', 'Kv', 'Fol', 'B12', 'D', 'Ca', 'Fe', 'Mg', 'Kal', 'Zn'];
export const KEYS = [...MACROS, ...EXTRAS.map(e => e[0]), 'alc', ...MICROS.map(m => m[0])];

export const clamp = (x, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x));
export const known = v => typeof v === 'number' && Number.isFinite(v);

// items: [{ n: Nährwerte pro 100 g, g: Menge in Gramm }]
// Ergebnis: sum = Summe der bekannten Werte, miss = bei wie vielen Einträgen die Angabe fehlt
export function total(items) {
  const sum = {}, miss = {};
  let g = 0;
  for (const k of KEYS) { sum[k] = 0; miss[k] = 0; }
  for (const it of items) {
    g += it.g;
    for (const k of KEYS) {
      if (known(it.n[k])) sum[k] += it.n[k] * it.g / 100;
      else miss[k]++;
    }
  }
  return { sum, miss, g, count: items.length };
}

const hasMicros = n => SCORED.some(k => known(n[k]));

// Punkte für ein Lebensmittel oder eine Mahlzeit. goal: { kcal, p, c, f, fib }. null = keine Note.
export function score(items, goal) {
  const t = total(items);
  if (!t.g || !t.sum.kcal) return null;
  const per = k => t.sum[k] / t.g * 100;
  const kcal = per('kcal');
  if (kcal < 5) return null;                     // Wasser, Kaffee, Tee
  const e = t.sum.kcal / goal.kcal;              // Anteil am Tagesbudget
  const P = clamp(t.sum.p / goal.p / e / 2);
  const B = clamp(t.sum.fib / goal.fib / e / 2);

  // Vitamine und Mineralstoffe nur aus Einträgen, die Angaben dazu haben
  let V = null;
  const withM = items.filter(i => hasMicros(i.n));
  const tm = total(withM);
  if (tm.sum.kcal >= t.sum.kcal / 2) {
    const em = tm.sum.kcal / goal.kcal;
    const best = SCORED.map(k => clamp(tm.sum[k] / NRV[k] / em / 3)).sort((a, b) => b - a).slice(0, 6);
    V = best.reduce((a, b) => a + b, 0) / 6;
  }

  // Ausgewogenheit: Energieanteile von Fett und Kohlenhydraten über dem Ziel, Alkohol zählt voll dagegen
  const share = (g, factor, whole) => factor * g / whole;
  const ft = share(goal.f, 9, goal.kcal), ct = share(goal.c, 4, goal.kcal);
  const over = Math.max(0, share(t.sum.f, 9, t.sum.kcal) - ft) / (1 - ft)
    + Math.max(0, share(t.sum.c, 4, t.sum.kcal) - ct) / (1 - ct)
    + share(t.sum.alc, 7, t.sum.kcal);
  const M = 1 - clamp(over);

  let q = .6 * Math.max(P, V ?? 0) + .15 * B + .25 * M + (V === null ? 0 : .1 * Math.min(P, V));
  if (V !== null && V >= .6 && kcal <= 60) q = Math.max(q, .6 * V + .4);   // Gemüse-Regel
  const minus = 2 * clamp((per('sug') - 10) / 30) + 2 * clamp((per('sat') - 5) / 10) + 2 * clamp((per('salt') - 1.2) / 1.8);
  return { points: Math.round(clamp(1 + 14 * clamp(q) - minus, 1, 15)), P, V, B, M, per };
}

// Öle, Fette, Gewürze und Soßen zählen nur im Gericht und bekommen einzeln keine Note.
export function foodScore(food, goal) {
  if (food.noScore || (known(food.n.f) && food.n.f >= 70)) return null;
  if (!MACROS.every(k => known(food.n[k]))) return null;
  return score([{ n: food.n, g: 100 }], goal);
}

export function reasons(s) {
  if (!s) return '';
  const out = [];
  if (s.P >= .75) out.push('viel Protein'); else if (s.P < .3) out.push('wenig Protein');
  if (s.V !== null && s.V >= .6) out.push('viele Vitamine und Mineralstoffe');
  if (s.per('f') <= 3) out.push('kaum Fett'); else if (s.per('f') > 20) out.push('viel Fett');
  if (s.per('sug') > 15) out.push('viel Zucker');
  if (s.per('salt') > 1.8) out.push('viel Salz');
  if (s.B >= .75) out.push('viele Ballaststoffe');
  const text = out.slice(0, 2).join(', ');
  return text ? text[0].toUpperCase() + text.slice(1) : 'Ausgewogen';
}

// ---------- Ziele ----------
export const ACTIVITY = [
  [1.4, 'Wenig', 'überwiegend sitzend'], [1.6, 'Normal', 'öfter auf den Beinen'],
  [1.75, 'Aktiv', 'meist auf den Beinen'], [1.9, 'Sehr aktiv', 'schwere körperliche Arbeit'],
];
export const AIMS = { build: ['Aufbauen', 1.1], keep: ['Halten', 1], lose: ['Abnehmen', .85] };

// Kohlenhydrate füllen auf, was nach Protein und Fett übrig bleibt.
export const carbsFor = (kcal, p, f) => Math.max(0, Math.round((kcal - 4 * p - 9 * f) / 4));

// Aus Kalorien und Protein folgt der Rest: Fett 25 % der Energie beim Auf- und Abnehmen und 30 % beim Halten,
// Ballaststoffe 14 g je 1.000 kcal (mindestens 30 g), Kohlenhydrate füllen auf.
export function fromProtein(kcal, p, aim) {
  const f = Math.round(kcal * (aim === 'keep' ? .3 : .25) / 9 / 5) * 5;
  return { kcal, p, f, c: carbsFor(kcal, p, f), fib: Math.max(30, Math.round(kcal * .014)) };
}

// Grundumsatz nach Mifflin-St Jeor, mal Aktivität, mal Ziel. Protein 1,8 g pro kg.
export function suggest({ sex, age, height, weight, activity, aim }) {
  const base = baseRate({ sex, age, height, weight });
  const kcal = Math.round(base * activity * AIMS[aim][1] / 50) * 50;
  const rest = fromProtein(kcal, Math.round(1.8 * weight / 5) * 5, aim);
  return { rest, train: { ...rest, kcal: kcal + 300, c: carbsFor(kcal + 300, rest.p, rest.f) } };
}
export const DEFAULT_GOALS = {
  rest: { kcal: 2400, p: 145, f: 75, c: 286, fib: 30 },
  train: { kcal: 2700, p: 145, f: 75, c: 361, fib: 30 },
};

export const MEALS = ['Frühstück', 'Mittagessen', 'Abendessen', 'Snacks'];
export const MEALS_SHORT = ['Frühstück', 'Mittag', 'Abend', 'Snack'];
export const mealFor = date => (date.getHours() < 12 ? 0 : date.getHours() < 18 ? 1 : 2);
export const DEFAULT_SHARES = [25, 33, 33, 9];
// shares: Prozent je Mahlzeit, zusammen 100. Rundungsreste landen bei den Snacks.
export function mealBudgets(kcal, shares) {
  const r = x => Math.round(kcal * x / 10) * 10, [a, b_, c] = shares ? shares.map(x => x / 100) : [.25, 1 / 3, 1 / 3];
  const b = [r(a), r(b_), r(c)];
  return [...b, Math.max(0, kcal - b[0] - b[1] - b[2])];
}

// ---------- Gewicht ----------
// Geglätteter Trend. Fehlende Tage lassen den alten Wert schneller verblassen, statt den Verlauf zu verzerren.
export function trend(points, perDay = .1) {
  let t = null, last = null;
  return points.map(({ day, kg }) => {
    if (t === null) t = kg;
    else t += (kg - t) * (1 - Math.pow(1 - perDay, Math.max(1, daysBetween(last, day))));
    last = day;
    return { day, kg, trend: t };
  });
}

// ---------- Verbrauch, der mitlernt ----------
const KCAL_PER_KG = 7700;                        // übliche Näherung für 1 kg Körpergewicht
export const baseRate = ({ sex, age, height, weight }) => 10 * weight + 6.25 * height - 5 * age + (sex === 'm' ? 5 : sex === 'w' ? -161 : -78);

// Rechnet aus Essen und Gewichtsverlauf zurück: Verbrauch = gegessen minus das, was sich im Gewicht zeigt.
// days: [{ day, kcal, goal }], weights: [{ day, kg }], beide nur aus dem betrachteten Zeitraum. formula: Schätzung aus Körperdaten oder null.
// Ergebnis: { kcal, plus (Unsicherheit), perWeek (kg), days, weights } oder { need: { days, weights, span } }
export function expenditure(days, weights, formula = null) {
  // Tage mit weniger als 40 % des Ziels sind fast immer unvollständig eingetragen
  const full = days.filter(d => d.kcal >= d.goal * .4), n = full.length, m = weights.length;
  const span = m > 1 ? daysBetween(weights[0].day, weights[m - 1].day) : 0;
  const need = { days: Math.max(0, 10 - n), weights: Math.max(0, 6 - m), span: Math.max(0, 13 - span) };
  if (need.days || need.weights || need.span) return { need };
  const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
  const x = weights.map(w => daysBetween(weights[0].day, w.day)), y = weights.map(w => w.kg), mx = mean(x), my = mean(y);
  const sxx = x.reduce((a, v) => a + (v - mx) ** 2, 0), slope = x.reduce((a, v, i) => a + (v - mx) * (y[i] - my), 0) / sxx;
  // Tagesschwankungen von mindestens 0,4 kg annehmen, damit wenige glatte Werte nicht zu sicher wirken
  const rest = Math.max(.4 ** 2, x.reduce((a, v, i) => a + (y[i] - my - slope * (v - mx)) ** 2, 0) / (m - 2));
  const eat = full.map(d => d.kcal), me = mean(eat), vEat = eat.reduce((a, v) => a + (v - me) ** 2, 0) / (n - 1) / n;
  let kcal = me - slope * KCAL_PER_KG, v = rest / sxx * KCAL_PER_KG ** 2 + vEat;
  // Je unsicherer die eigene Messung, desto mehr zählt die Formel (typischer Fehler rund 250 kcal)
  if (formula) { const w = 250 ** 2 / (250 ** 2 + v); kcal = w * kcal + (1 - w) * formula; v = w * v; }
  return { kcal: Math.round(kcal / 10) * 10, plus: Math.round(Math.sqrt(v) / 10) * 10, perWeek: slope * 7, days: n, weights: m };
}

// Neue Ziele aus dem gelernten Verbrauch. Der Abstand zwischen Ruhe- und Trainingstag bleibt, höchstens 250 kcal pro Schritt.
// extra: was Training und Bewegung im Schnitt pro Tag schon auf das Ziel am Ruhetag draufgelegt haben
export function adjustGoals(goals, burn, aim, extra, floor) {
  const gap = goals.train.kcal - goals.rest.kcal, wish = burn * AIMS[aim][1] - extra;
  const step = Math.max(-250, Math.min(250, wish - goals.rest.kcal));
  const rest = Math.max(Math.round(floor / 50) * 50, Math.round((goals.rest.kcal + step) / 50) * 50);
  const make = (g, kcal) => ({ ...g, kcal, c: carbsFor(kcal, g.p, g.f) });
  return { rest: make(goals.rest, rest), train: make(goals.train, rest + gap) };
}

// ---------- Nährstoffe suchen ----------
export const NUTRIENTS = [['p', 'Protein', 'g', 'p'], ['fib', 'Ballaststoffe', 'g', 'fib'], ...MICROS];
export const refOf = (key, goal) => (key === 'p' || key === 'fib' ? goal[key] : NRV[key]);
// Beste Quellen. per: 'portion' (erste Portion), 'g' (100 g) oder 'kcal' (100 kcal). Liefert [{ f, g, v }]
// Von Varianten wie "Paprika, rot" und "Paprika, grün" bleibt nur die beste.
export function sources(foods, key, per = 'portion') {
  const seen = new Set(), once = ({ f }) => { const base = f.name.split(',')[0]; return !seen.has(base) && seen.add(base); };
  return foods.filter(f => known(f.n[key]) && f.n[key] > 0 && known(f.n.kcal)).map(f => {
    const g = per === 'kcal' ? 1e4 / Math.max(f.n.kcal, 10) : per === 'g' ? 100 : f.portions?.[0]?.g || 100;
    return { f, g, v: f.n[key] * g / 100 };
  }).sort((a, b) => b.v - a.v).filter(once);
}
// Anteil der Kalorien, für die es zu diesem Nährstoff eine Angabe gibt. Darunter sagt eine Lücke nichts aus.
export function coverage(items, key) {
  let all = 0, has = 0;
  for (const i of items) { const k = (i.n.kcal || 0) * i.g / 100; all += k; if (known(i.n[key])) has += k; }
  return all ? has / all : 0;
}

// ---------- Woche ----------
// days: [{ day, items, goal }] mit nur den Tagen, an denen etwas eingetragen ist
export function weekReport(days) {
  if (!days.length) return null;
  const rows = days.map(d => { const s = total(d.items).sum; return { ...d, sum: s, score: score(d.items, d.goal)?.points ?? null }; });
  const avg = f => rows.reduce((a, r) => a + f(r), 0) / rows.length, all = days.flatMap(d => d.items), scored = rows.filter(r => r.score !== null);
  const foods = new Map();
  for (const d of days) for (const i of d.items) {
    if (i.quick) continue;
    const key = i.foodId || i.name, o = foods.get(key) || { name: i.name, foodId: i.foodId, n: i.n, g: 0, kcal: 0, days: new Set(), goal: d.goal };
    o.g += i.g; o.kcal += (i.n.kcal || 0) * i.g / 100; o.days.add(d.day);
    foods.set(key, o);
  }
  const rated = [...foods.values()].map(o => ({ ...o, days: o.days.size, s: foodScore(o, o.goal) })).filter(o => o.s && o.kcal > 0);
  // Lücken: im Schnitt unter 70 % der Referenz, nur wenn genug Angaben da sind
  const share = ([k]) => avg(r => r.sum[k] / refOf(k, r.goal));
  const checked = NUTRIENTS.filter(x => coverage(all, x[0]) >= .6);
  return {
    count: rows.length, kcal: avg(r => r.sum.kcal), goal: avg(r => r.goal.kcal), p: avg(r => r.sum.p), pGoal: avg(r => r.goal.p),
    near: rows.filter(r => Math.abs(r.sum.kcal - r.goal.kcal) <= r.goal.kcal * .1).length,
    protein: rows.filter(r => r.sum.p >= r.goal.p * .9).length,
    score: scored.length ? scored.reduce((a, r) => a + r.score, 0) / scored.length : null,
    best: rated.filter(o => o.s.points >= 11).sort((a, b) => b.s.points - a.s.points || b.kcal - a.kcal).slice(0, 3),
    weak: rated.filter(o => o.s.points <= 6).sort((a, b) => b.kcal - a.kcal).slice(0, 3),
    gaps: checked.map(x => ({ key: x[0], name: x[1], share: share(x) })).filter(x => x.share < .7).sort((a, b) => a.share - b.share).slice(0, 4),
    checked: checked.length,
  };
}

// ---------- Tage als 'JJJJ-MM-TT' in Ortszeit ----------
export const dayKey = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const dayDate = key => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d, 12); };
export const addDays = (key, n) => { const d = dayDate(key); d.setDate(d.getDate() + n); return dayKey(d); };
export const daysBetween = (a, b) => Math.round((dayDate(b) - dayDate(a)) / 864e5);
export const weekOf = key => { const back = (dayDate(key).getDay() + 6) % 7; return Array.from({ length: 7 }, (_, i) => addDays(key, i - back)); };
