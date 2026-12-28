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
  [1.4, 'Wenig', 'überwiegend sitzend'], [1.6, 'Normal', 'viel zu Fuß oder 2 bis 3 Mal Sport'],
  [1.75, 'Aktiv', '4 bis 5 Mal Sport pro Woche'], [1.9, 'Sehr aktiv', 'körperliche Arbeit oder täglich Sport'],
];
export const AIMS = { build: ['Aufbauen', 1.1], keep: ['Halten', 1], lose: ['Abnehmen', .85] };

// Kohlenhydrate füllen auf, was nach Protein und Fett übrig bleibt.
export const carbsFor = (kcal, p, f) => Math.max(0, Math.round((kcal - 4 * p - 9 * f) / 4));

// Grundumsatz nach Mifflin-St Jeor, mal Aktivität, mal Ziel. Protein 1,8 g pro kg, Fett rund 28 % der Energie.
export function suggest({ sex, age, height, weight, activity, aim }) {
  const base = 10 * weight + 6.25 * height - 5 * age + (sex === 'm' ? 5 : sex === 'w' ? -161 : -78);
  const kcal = Math.round(base * activity * AIMS[aim][1] / 50) * 50;
  const make = k => {
    const p = Math.round(1.8 * weight / 5) * 5, f = Math.round(kcal * .28 / 9 / 5) * 5;
    return { kcal: k, p, f, c: carbsFor(k, p, f), fib: 30 };
  };
  return { rest: make(kcal), train: make(kcal + 300) };
}
export const DEFAULT_GOALS = {
  rest: { kcal: 2400, p: 145, f: 75, c: 286, fib: 30 },
  train: { kcal: 2700, p: 145, f: 75, c: 361, fib: 30 },
};

export const MEALS = ['Frühstück', 'Mittagessen', 'Abendessen', 'Snacks'];
export const MEALS_SHORT = ['Frühstück', 'Mittag', 'Abend', 'Snack'];
export const mealFor = date => (date.getHours() < 12 ? 0 : date.getHours() < 18 ? 1 : 2);
export function mealBudgets(kcal) {
  const r = x => Math.round(kcal * x / 10) * 10;
  const b = [r(.25), r(1 / 3), r(1 / 3)];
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

// ---------- Tage als 'JJJJ-MM-TT' in Ortszeit ----------
export const dayKey = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const dayDate = key => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d, 12); };
export const addDays = (key, n) => { const d = dayDate(key); d.setDate(d.getDate() + n); return dayKey(d); };
export const daysBetween = (a, b) => Math.round((dayDate(b) - dayDate(a)) / 864e5);
export const weekOf = key => { const back = (dayDate(key).getDay() + 6) % 7; return Array.from({ length: 7 }, (_, i) => addDays(key, i - back)); };
