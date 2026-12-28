// Bewegung: Verbrauch von Training und Aktivitäten, Schritte, Trainingsplan aus der Gym-App einlesen. Rechnet nur, speichert nichts.

// MET-Werte aus dem Compendium of Physical Activities 2024 (pacompendium.com).
// steps: Schritte pro Minute, die der Schrittzähler dabei etwa mitzählt. Sie werden abgezogen, damit nichts doppelt zählt.
export const KINDS = [
  { id: 'run', name: 'Joggen', steps: 160, levels: [['Eigenes Tempo', 7.5], ['8 km/h', 8.5], ['10 km/h', 9.3], ['12 km/h', 11.8]] },
  { id: 'skate', name: 'Inliner', levels: [['Gemütlich, 14 km/h', 7.5], ['Zügig, 18 km/h', 9.8], ['Schnell, 21 km/h', 12.3]] },
  { id: 'bike', name: 'Radfahren', levels: [['Gemütlich, bis 19 km/h', 6.8], ['Zügig, bis 22 km/h', 8], ['Schnell, bis 26 km/h', 10]] },
  { id: 'walk', name: 'Spazieren', steps: 100, levels: [['Langsam, 4 km/h', 3], ['Normal, 5 km/h', 3.8], ['Schnell, 6 km/h', 4.8]] },
  { id: 'hike', name: 'Wandern', steps: 95, levels: [['Langsam', 3.8], ['Normal', 5.3], ['Querfeldein', 6]] },
  { id: 'swim', name: 'Schwimmen', levels: [['Locker', 5.8], ['Zügig', 8], ['Schnell', 9.8]] },
  { id: 'ball', name: 'Fußball', steps: 90, levels: [['Zum Spaß', 7], ['Wettkampf', 9.5]] },
  { id: 'basket', name: 'Basketball', steps: 80, levels: [['Körbe werfen', 5], ['Normal', 7.5], ['Spiel', 8]] },
  { id: 'racket', name: 'Tennis', steps: 70, levels: [['Doppel', 6], ['Normal', 6.8], ['Einzel', 8]] },
  { id: 'cross', name: 'Crosstrainer', levels: [['Mittel', 5], ['Anstrengend', 9]] },
  { id: 'spin', name: 'Heimtrainer', levels: [['Leicht, 50 Watt', 4], ['Mittel, 100 Watt', 6], ['Anstrengend, 150 Watt', 8]] },
  { id: 'row', name: 'Rudergerät', levels: [['Mittel', 5], ['Anstrengend', 7.5]] },
  { id: 'hiit', name: 'Zirkel und HIIT', levels: [['Mittel', 5], ['Anstrengend', 7], ['Maximal', 11]] },
  { id: 'yoga', name: 'Yoga', levels: [['Ruhig', 2.3], ['Power', 4]] },
  { id: 'climb', name: 'Klettern', levels: [['Leicht bis mittel', 5.8], ['Schwer', 7.3], ['Bouldern', 8.8]] },
];
export const LIFT = { id: 'lift', name: 'Krafttraining', levels: [['Normal', 3.5], ['Intensiv', 6]] };
export const kindOf = id => (id === 'lift' ? LIFT : KINDS.find(k => k.id === id));

// Ein MET ist der Ruheverbrauch, der steckt schon im Tagesziel. Deshalb zählt nur, was darüber liegt.
export const burn = (met, kg, minutes) => Math.max(0, (met - 1) * kg * minutes / 60);

// Schritte über dem, was der Alltag im Tagesziel schon enthält. Schrittlänge rund 41 % der Körpergröße.
// Gehen kostet auf ebener Strecke etwa 0,55 kcal je kg und km zusätzlich (3,8 MET bei 5 km/h).
export function stepBurn({ steps, base, moves = [], kg, height }) {
  const inMoves = moves.reduce((a, m) => a + (kindOf(m.kind)?.steps || 0) * m.min, 0);
  const extra = Math.max(0, steps - inMoves - base);
  return { extra, inMoves: Math.min(steps, inMoves), kcal: extra * height * .41 / 1e5 * kg * .55 };
}
// Wie viele Schritte das Ziel schon enthält, je nach Aktivität aus den Körperdaten
export const baseSteps = activity => (activity >= 1.75 ? 10000 : activity >= 1.6 ? 7500 : 5000);

// Liest die Schrittzahl aus eingefügtem Text: "8432", "8.432 Schritte", "8432,7"
export function parseSteps(text) {
  const t = String(text ?? '').replace(/[\u00a0\u202f]/g, ' ');
  const grouped = t.match(/(?<![\d.,])\d{1,3}(?:[., '’]\d{3})+(?!\d)/)?.[0], plain = t.match(/\d+/)?.[0];
  const n = grouped ? Number(grouped.replace(/\D/g, '')) : NaN;
  if (n <= 100000) return n;
  return plain && Number(plain) <= 100000 ? Number(plain) : null;
}

// ---------- Plan aus der Gym-App ----------
// Liest den Text von "Plan exportieren": "## Plan: …", "### Tag: …" und die Übungstabelle darunter.
export function parsePlan(text) {
  const days = [];
  let plan = '', day = null, cols = null;
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const line = raw.trim(), head = line.match(/^#{1,6}\s*(.*)$/);
    if (head) {
      const p = head[1].match(/^Plan:\s*(.+)$/), d = head[1].match(/^Tag:\s*(.+)$/);
      if (p) plan = p[1].trim();
      if (d) days.push(day = { name: d[1].trim().slice(0, 60), plan, exercises: [] }); else day = null;
      cols = null;
      continue;
    }
    if (!day || !line.startsWith('|')) { cols = null; continue; }
    const cells = line.replace(/^\||\|$/g, '').split('|').map(c => c.trim());
    if (!cols) { cols = { name: cells.indexOf('Übung'), plan: cells.indexOf('Plan') }; continue; }
    if (cols.name < 0 || !/^\d+$/.test(cells[0])) continue;
    const amount = cells[cols.plan] || '', sets = Number(amount.match(/^(\d+)\s*(?:×|x|Satz|Sätze)/)?.[1]) || null;
    day.exercises.push({ name: cells[cols.name].slice(0, 80), sets, text: amount === '–' ? '' : amount });
  }
  return days;
}
// Übliche Dauer als Startwert: 3 Minuten je Satz mit Pause, dazu 10 Minuten Aufwärmen. Ohne Satzangabe 3 Sätze.
export const guessMinutes = exercises => (exercises.length ? Math.min(180, Math.round((exercises.reduce((a, e) => a + (e.sets || 3), 0) * 3 + 10) / 5) * 5) : 60);
