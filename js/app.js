import {
  EXTRAS, MICROS, MEALS, MEALS_SHORT, ACTIVITY, AIMS, KEYS, known, total, score, foodScore, carbsFor, fromProtein, suggest,
  NUTRIENTS, DEFAULT_SHARES, refOf, sources, weekReport, expenditure, adjustGoals, baseRate,
  mealFor, mealBudgets, trend, dayKey, dayDate, addDays, daysBetween, weekOf,
} from './nutri.js';
import { data, open, put, del, set, newId, dayInfo, setDay, entriesOf, goalOf, moveOf, movesOf, weightAt, stepBase, exportAll, readBackup, importAll } from './store.js';
import * as F from './foods.js';
import * as R from './recipes.js';
import { KINDS, kindOf, burn, parseSteps, parsePlan, guessMinutes } from './move.js';
import { startCamera, readPhoto, validEan } from './scan.js';
import { h, icon, nf, gf, kg, parse, ring, meter, toast, ask } from './ui.js';

export const VERSION = '1.14.0';
const $ = (s, el = document) => el.querySelector(s);
const app = $('#app');
const MEAL_ICONS = ['cup', 'fork', 'bowl', 'apple'];
const PER_FILTER = [['all', 'Alle'], ['fits', 'Passt heute'], ['protein', 'Viel Protein'], ['light', 'Unter 500 kcal'], ['quick', 'Bis 20 Min.'], ['veg', 'Vegetarisch'], ['fav', 'Favoriten']];
const SOURCES = [['own', 'Eigene Rezepte'], ['lib', 'Rezepte-Vorlagen']];
const TO_MEAL = ['Zum Frühstück', 'Zum Mittagessen', 'Zum Abendessen', 'Zu den Snacks'];
const LAST_IN = ['Zuletzt beim Frühstück', 'Zuletzt beim Mittagessen', 'Zuletzt beim Abendessen', 'Zuletzt bei den Snacks'];
const COLORS = ['Orange', 'Blau', 'Grün', 'Violett', 'Rot'];
const STYLES = [['A', 'Dunkel'], ['B', 'Glas dunkel'], ['C', 'Weiß'], ['D', 'Glas hell']];

// Ansichten: unten die Reiter, darüber ein Stapel aus Unterseiten
const today = () => dayKey(new Date());
const S = { tab: 'heute', day: today(), stack: [], range: 7, goalTab: 'rest', recTab: 'list', recQ: '', recF: 'all', recSrc: null, planWeek: null, lastToday: today() };
const top = () => S.stack.at(-1);
const nameOf = v => (v ? v.back : { heute: dayTitle(S.day), rezepte: 'Rezepte', verlauf: 'Verlauf', ziele: 'Ziele' }[S.tab]);

function push(view) {
  $('#toast').classList.remove('on');
  const now = top() || S;
  now.scroll = scrollY;
  S.stack.push(view);
  render();
  scrollTo(0, 0);
}
function pop(n = 1) {
  S.stack.splice(-n);
  render();
  scrollTo(0, (top() || S).scroll || 0);
}
function home(day) {
  S.stack = [];
  S.tab = 'heute';
  if (day) S.day = day;
  render();
  scrollTo(0, 0);
}

const dayTitle = day => {
  const d = daysBetween(today(), day);
  return d === 0 ? 'Heute' : d === -1 ? 'Gestern' : d === 1 ? 'Morgen' : dayDate(day).toLocaleDateString('de-DE', { weekday: 'long' });
};
const dayShort = day => dayDate(day).toLocaleDateString('de-DE', { day: 'numeric', month: 'long' });
const mealItems = (day, meal) => entriesOf(day).filter(e => e.meal === meal);

const gear = () => h`<button class="pill round" data-do="settings" aria-label="Einstellungen">${icon('gear')}</button>`;

// ---------- Heute ----------
// Das E aus dem App-Symbol, ohne Kachel, in der gewählten Farbe
const LOGO = h`<svg class="logo" viewBox="262 276 498 472" width="30" height="28" aria-hidden="true"><defs><linearGradient id="logo-light" x1="0" y1="0" x2="0" y2="1"><stop style="stop-color:var(--ac);stop-opacity:.82"/><stop offset="1" style="stop-color:var(--ac)"/></linearGradient></defs><g fill="url(#logo-light)" stroke="url(#logo-light)" stroke-width="14" stroke-linejoin="round"><path d="M322 412C330 341.6 382.5 284 456.4 284H752C734 348 684.8 412 617.6 412Z"/><path d="M296 576C304 505.6 356.5 448 430.4 448H626C608 512 558.8 576 491.6 576Z"/><path d="M270 740C278 669.6 330.5 612 404.4 612H700C682 676 632.8 740 565.6 740Z"/></g></svg>`;
// Der große Kalorienring. Das Leuchten sind weichgezeichnete Bögen darunter und ein heller Kern darauf, weil das iPhone CSS-Schatten an SVG-Formen nicht zeigt.
const bigRing = (share, inner) => {
  const r = 88, c = 2 * Math.PI * r, v = Math.max(0, Math.min(1, share)), dash = `${(c * v).toFixed(1)} ${c.toFixed(1)}`;
  const arc = (cls, width, filter) => h`<circle class="${cls}" cx="98" cy="98" r="${r}" stroke-width="${width}" stroke-dasharray="${dash}" ${filter && h`filter="url(#${filter})"`}/>`;
  const blur = (id, by) => h`<filter id="${id}" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="${by}"/></filter>`;
  return h`<span class="ring big-ring"><svg class="r" width="196" height="196" stroke-width="16" aria-hidden="true"><defs><linearGradient id="ring-light" x1="0" y1="0" x2="1" y2="1"><stop style="stop-color:var(--ac)"/><stop offset="1" style="stop-color:var(--lumen)"/></linearGradient>${blur('glow-wide', 12)}${blur('glow-near', 5)}${blur('glow-core', 1.5)}</defs><circle class="t" cx="98" cy="98" r="${r}"/>${v > 0 && [arc('glow', 24, 'glow-wide'), arc('glow', 18, 'glow-near'), h`<circle class="v" cx="98" cy="98" r="${r}" stroke-dasharray="${dash}" style="stroke:url(#ring-light)"/>`, arc('core', 4, 'glow-core')]}</svg>${inner}</span>`;
};
function heute() {
  const goal = goalOf(S.day), entries = entriesOf(S.day), t = total(entries).sum, info = dayInfo(S.day), set_ = data.settings;
  const left = goal.kcal - Math.round(t.kcal), budgets = mealBudgets(goal.kcal, set_.shares);
  const water = info.water || 0, mv = moveOf(S.day);
  const macro = (name, k, cls) => h`<div class="macro"><span>${name}</span><span><b>${nf(t[k])}</b> / ${nf(goal[k])} g</span>${meter(t[k] / goal[k], cls)}</div>`;
  // Zucker und Salz sind Obergrenzen (EU-Referenzmenge 90 g, DGE höchstens 6 g). Ohne jede Angabe steht ein Strich da.
  const miss = total(entries).miss;
  const extra = (name, k, max, digits = 0) => { const none = entries.length && miss[k] >= entries.length; return h`<div class="macro"><span>${name}</span><span><b>${none ? '–' : nf(t[k], digits)}</b> / ${nf(max)} g</span>${meter(t[k] / max, 'x')}</div>`; };
  return h`
  <header class="head"><div class="brand">${LOGO}<h1 class="${dayTitle(S.day).length > 7 && 'long'}">${dayTitle(S.day)}</h1></div><div class="tools"><label class="date">${dayDate(S.day).toLocaleDateString('de-DE', { day: 'numeric', month: 'short' })}${icon('cal')}<input type="date" value="${S.day}" data-in="day" aria-label="Tag wählen"></label>${gear()}</div></header>
  <div class="week" id="week" role="group" aria-label="Woche">${weekOf(S.day).map(d => {
    const g = goalOf(d), k = total(entriesOf(d)).sum.kcal, date = dayDate(d);
    return h`<button class="wd ${d === S.day && 'on'} ${d === today() && 'today'}" data-do="day" data-day="${d}" aria-pressed="${String(d === S.day)}" aria-label="${date.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })}"><span>${date.toLocaleDateString('de-DE', { weekday: 'short' }).slice(0, 2)}</span>${ring(k / g.kcal, 40, 3.5, h`<b>${date.getDate()}</b>`)}</button>`;
  })}</div>
  <div class="stack">
  ${!set_.goalsSet && h`<section class="card"><div class="stack"><h2>Willkommen bei Eat</h2><p class="muted s15">Mit Größe, Gewicht und Ziel rechne ich deine Tageswerte aus. Bis dahin gelten 2.400 kcal als Platzhalter.</p><button class="btn soft" data-do="profile">Ziele einrichten</button></div></section>`}
  <section class="card goal" aria-label="Tagesziel">
    <button class="hero" data-do="details" aria-label="Alle Nährwerte des Tages">${bigRing(t.kcal / goal.kcal, h`<span class="mid"><span class="big">${nf(Math.abs(left))}</span><span class="s15 muted">${left >= 0 ? 'kcal übrig' : 'kcal über dem Ziel'}</span><span class="s14 muted">${nf(t.kcal)} von ${nf(goal.kcal)}</span></span>`)}</button>
    <button class="chip ${(mv.credit > 0 || mv.flat > 0) && 'on'}" data-do="move" aria-label="Training und Bewegung">${mv.credit > 0 ? `+${nf(mv.credit + mv.flat)} kcal` : mv.flat ? 'Trainingstag' : 'Ruhetag'}</button>
    <button class="open macros" data-do="details" aria-label="Alle Nährwerte des Tages">${macro('Protein', 'p')}${macro('Kohlenh.', 'c', 'c')}${macro('Fett', 'f', 'f')}${extra('Ballaststoffe', 'fib', goal.fib)}${extra('Zucker', 'sug', 90)}${extra('Salz', 'salt', 6, 1)}</button>
  </section>
  <section class="card flat" aria-label="Mahlzeiten">${MEALS.map((name, m) => {
    const items = entries.filter(e => e.meal === m), k = total(items).sum.kcal;
    return h`<div class="row tall"><button class="main" data-do="meal" data-meal="${m}">${ring(budgets[m] ? k / budgets[m] : 0, 46, 4, icon(MEAL_ICONS[m]))}<span class="txt"><span class="name">${name}</span><span class="s14 muted">${nf(k)} von ${nf(budgets[m])} kcal</span>${openPlans(S.day, m).map(p => h`<span class="s14 plan">Geplant: ${p.name}</span>`)}</span></button><button class="add" data-do="add" data-meal="${m}" aria-label="${name} eintragen">${icon('plus')}</button></div>`;
  })}</section>
  <section class="card flat" aria-label="Bewegung, Wasser und Gewicht">
    <div class="row"><button class="main" data-do="move">${ring(0, 46, 4, icon('move'))}<span class="txt"><span class="name">Bewegung</span><span class="s14 muted">${moveSummary(mv)}</span></span></button><button class="add" data-do="move" aria-label="Training oder Aktivität eintragen">${icon('plus')}</button></div>
    <div class="row">${ring(water / set_.water, 46, 4, icon('drop'))}<span class="txt"><span class="name">Wasser</span><span class="s14 muted">${nf(water / 1000, 2)} von ${nf(set_.water / 1000, 2)} l</span></span><button class="add" data-do="water" data-ml="-250" aria-label="250 ml weniger" ${!water && 'disabled'}>${icon('minus')}</button><button class="add" data-do="water" data-ml="250" aria-label="250 ml Wasser eintragen">${icon('plus')}</button></div>
    <div class="row"><button class="main" data-do="weight">${ring(0, 46, 4, icon('scale'))}<span class="txt"><span class="name">Gewicht</span><span class="s14 muted">${info.weight ? `${kg(info.weight)} kg` : 'noch nicht eingetragen'}</span></span></button><button class="add" data-do="weight" aria-label="Gewicht eintragen">${icon('plus')}</button></div>
  </section></div>`;
}

// Alle 7 Tage fragt ein Fenster nach dem Backup, gezählt ab dem letzten Backup oder der letzten Frage.
const backupDue = () => {
  if (!data.entries.size) return false;
  const { lastBackup, backupAsked, firstUse } = data.settings;
  const asked = [lastBackup, backupAsked].filter(Boolean).map(x => dayKey(new Date(x))).sort().at(-1);
  return daysBetween(asked || firstUse || today(), today()) >= 7;
};
async function remindBackup() {
  const free = () => !top() && S.tab === 'heute' && !$('#cam').innerHTML && !$('#ask').open;
  if (!backupDue() || !free()) return;
  const last = data.settings.lastBackup;
  await set({ backupAsked: new Date().toISOString() });
  if (!free()) return;
  ask({
    title: 'Backup speichern?',
    text: `${last ? `Dein letztes Backup ist ${daysBetween(dayKey(new Date(last)), today())} Tage alt.` : 'Du hast noch kein Backup.'} Deine Daten liegen nur auf diesem Gerät.`,
    ok: 'Jetzt sichern', cancel: 'Später', onOk: backup,
  });
}

// ---------- Nährwertlisten ----------
const amountOf = (v, unit) => (unit === 'g' ? gf(v) : nf(v, v < 1 ? 2 : v < 10 ? 1 : 0)) + ' ' + unit;
function nutrients(sum, miss, count) {
  // Fehlt die Angabe überall: "keine Angabe". Fehlt sie bei einem Teil: "mindestens".
  const cell = (k, unit) => (miss[k] >= count ? h`<dd class="none">keine Angabe</dd>` : h`<dd>${miss[k] > 0 && 'mind. '}${amountOf(sum[k], unit)}</dd>`);
  return h`<dl>
  <div class="nut"><dt>Kalorien</dt>${miss.kcal >= count ? h`<dd class="none">keine Angabe</dd>` : h`<dd>${nf(sum.kcal)} kcal</dd>`}</div>
  <div class="nut"><i></i><dt>Protein</dt>${cell('p', 'g')}</div>
  <div class="nut"><i class="c"></i><dt>Kohlenhydrate</dt>${cell('c', 'g')}</div>
  <div class="nut in"><dt>davon Zucker</dt>${cell('sug', 'g')}</div>
  <div class="nut"><i class="f"></i><dt>Fett</dt>${cell('f', 'g')}</div>
  <div class="nut in"><dt>davon gesättigt</dt>${cell('sat', 'g')}</div>
  <div class="nut"><dt>Ballaststoffe</dt>${cell('fib', 'g')}</div>
  <div class="nut"><dt>Salz</dt>${cell('salt', 'g')}</div></dl>`;
}
const micros = (sum, miss, count, link = false) => h`<div>${MICROS.map(([k, name, unit, ref]) => {
  const none = miss[k] >= count;
  const row = h`<span>${name}</span><span class="muted">${none ? 'keine Angabe' : h`${miss[k] > 0 && 'mind. '}${amountOf(sum[k], unit)} · ${nf(sum[k] / ref * 100)} %`}${link && icon('right')}</span>${!none && meter(sum[k] / ref)}`;
  return link ? h`<button class="mic" data-do="nutrient" data-k="${k}">${row}</button>` : h`<div class="mic">${row}</div>`;
})}</div>`;

const backBar = (right = '') => h`<div class="top"><button class="pill" data-do="back">${icon('back')}${nameOf(S.stack.at(-2))}</button>${right}</div>`;

function details() {
  const items = entriesOf(S.day), t = total(items), goal = goalOf(S.day);
  return h`${backBar()}<div class="title"><h1>Nährwerte</h1><span class="sub-t">${dayTitle(S.day)}, ${dayShort(S.day)}</span></div>
  ${!items.length ? h`<p class="empty">Für diesen Tag ist noch nichts eingetragen.</p>` : h`<div class="stack">
  <section class="card">${nutrients(t.sum, t.miss, t.count)}<div class="nut"><dt class="muted s14">Ballaststoffe, Tagesziel</dt><dd class="s14 muted">${nf(goal.fib)} g</dd></div></section>
  <section class="card"><h2>Vitamine und Mineralstoffe</h2><p class="s14 muted" style="margin:4px 0 10px">Anteil an der EU-Referenzmenge für Erwachsene. „Mind.“ heißt: Bei einem Teil der Lebensmittel fehlt die Angabe. Tippe auf einen Nährstoff, um gute Quellen zu sehen.</p>${micros(t.sum, t.miss, t.count, true)}</section></div>`}`;
}

// ---------- Mahlzeit ----------
function restHint(goal) {
  const t = total(entriesOf(S.day)).sum, p = Math.round(goal.p - t.p), f = Math.round(goal.fib - t.fib);
  const open_ = [p > 5 && `${nf(p)} g Protein`, f > 3 && `${nf(f)} g Ballaststoffe`].filter(Boolean);
  return h`<p class="note">${open_.length ? `Für den Tag fehlen noch ${open_.join(' und ')}.` : 'Protein und Ballaststoffe sind für diesen Tag geschafft.'}</p>`;
}
// Die letzten 5 verschiedenen Produkte dieser Mahlzeit, über alle Tage
function lastIn(meal_) {
  const seen = new Map();
  for (const e of [...data.entries.values()].filter(e => e.meal === meal_).sort((a, b) => b.t - a.t)) {
    const key = e.foodId || e.name;
    if (!seen.has(key)) seen.set(key, e);
    if (seen.size === 5) break;
  }
  return [...seen.values()];
}
const lastCard = meal_ => {
  const list = lastIn(meal_);
  return list.length > 0 && h`<p class="lab">${LAST_IN[meal_]}</p><section class="card flat last" aria-label="${LAST_IN[meal_]}">${list.map(e => {
    const amount = e.quick ? 'Schnelleintrag' : `${nf(e.g, 1)} ${e.unit || 'g'}`;
    return h`<div class="row"><button class="main" data-do="last" data-id="${e.id}"><span class="txt"><span class="name">${e.name}</span><span class="s14 muted">${amount} · ${nf(e.n.kcal * e.g / 100)} kcal</span></span></button><button class="add" data-do="again" data-id="${e.id}" aria-label="${e.name} wieder eintragen">${icon('plus')}</button></div>`;
  })}</section>`;
};
// „Zuletzt“ sitzt am unteren Rand des ersten Bildschirms, direkt über „Hinzufügen“. Nährwerte und Knöpfe folgen darunter.
function meal(v) {
  const items = mealItems(S.day, v.meal), t = total(items), goal = goalOf(S.day);
  return h`<div class="fill">${backBar()}<div class="title"><h1>${MEALS[v.meal]}</h1><span class="sub-t">${dayTitle(S.day)}${items.length > 0 && `, ${nf(t.sum.kcal)} kcal`}</span></div>
  <div class="stack">${openPlans(S.day, v.meal).map(p => h`<section class="card between"><button class="txt" data-do="recipe" data-id="${p.recipe}"><span class="s14 muted">Geplant</span><br><b>${p.name}</b></button><button class="chip" data-do="eat-plan" data-id="${p.id}">Eintragen</button></section>`)}
  ${items.length ? h`${restHint(goal)}
    <section class="card flat">${items.map(e => h`<div class="row swipe" data-swipe="${e.id}"><button class="main" data-do="edit" data-id="${e.id}"><span class="txt"><span class="name">${e.name}</span><span class="s14 muted">${e.quick ? 'Schnelleintrag' : `${nf(e.g, 1)} ${e.unit || 'g'}`}${known(e.n.p) && ` · ${gf(e.n.p * e.g / 100)} g Protein`}</span></span><span class="val">${nf(e.n.kcal * e.g / 100)} kcal</span></button><button class="del" data-do="del-entry" data-id="${e.id}" aria-label="${e.name} löschen">Löschen</button></div>`)}</section>`
    : h`<p class="empty">Noch nichts eingetragen.</p>`}</div>
  <div class="dock">${lastCard(v.meal)}</div></div>
  ${items.length > 0 && h`<div class="stack more">
    <section class="card">${nutrients(t.sum, t.miss, t.count)}</section>
    <button class="btn soft" data-do="save-template">Als Vorlage speichern</button>
    <label class="btn soft" style="position:relative">Auf anderen Tag kopieren<input type="date" class="cover" data-in="copy-meal" data-meal="${v.meal}" aria-label="Zieltag wählen" style="position:absolute;inset:0;opacity:0;width:100%;height:100%"></label></div>`}
  <div class="cta"><button class="btn" data-do="add" data-meal="${v.meal}">${icon('plus')}Hinzufügen</button></div>`;
}

// ---------- Eintragen ----------
const LISTS = [['recent', 'Zuletzt'], ['fav', 'Favoriten'], ['back', 'Backwaren'], ['templates', 'Vorlagen'], ['own', 'Eigene'], ['nutrients', 'Nährstoffe']];
// Die Produktliste wird erst geholt, wenn man sucht. Danach zeigt sich das Ergebnis von selbst.
const withProducts = () => { if (!F.productsReady()) F.loadProducts().then(() => { if (top()?.type === 'add') redraw(top()); }).catch(() => toast('Die Produktliste konnte nicht geladen werden.')); };
function add(v) {
  withProducts();
  return h`${backBar()}<div class="title"><h1>${v.pick ? (v.pick.template ? 'Lebensmittel wählen' : 'Zutat wählen') : MEALS[v.meal]}</h1></div>
  <form class="search" data-form="online"><label>${icon('search')}<input type="search" value="${v.q}" data-in="q" placeholder="Lebensmittel suchen" aria-label="Lebensmittel suchen" autocomplete="off" autocorrect="off" enterkeyhint="search"></label><button class="add" type="button" data-do="scan" aria-label="Strichcode scannen">${icon('scan')}</button></form>
  <div id="results">${results(v)}</div>`;
}
const foodRow = f => {
  return h`<div class="row"><button class="main" data-do="food" data-id="${f.id}"><span class="txt"><span class="name">${f.name}</span><span class="s14 muted">${f.brand && `${f.brand} · `}${!known(f.n.kcal) ? 'Kalorien fehlen' : f.src === 'rec' ? `Rezept · ${nf(f.n.kcal * f.portions[0].g / 100)} kcal pro Portion` : `${nf(f.n.kcal)} kcal pro 100 ${f.unit || 'g'}`}</span></span></button><button class="add" data-do="quick-add" data-id="${f.id}" aria-label="${f.name}, ${nf(startAmount(f), 1)} ${f.unit || 'g'} eintragen">${icon('plus')}</button></div>`;
};
// Treffer merken, damit ein Tipp auf die Zeile das passende Lebensmittel findet
const shown = new Map();
const rows = list => { list.forEach(f => shown.set(f.id, f)); return h`<section class="card flat">${list.map(foodRow)}</section>`; };
const findFood = id => data.foods.get(id) || shown.get(id);

function results(v) {
  if (v.q.trim()) {
    // Gibt es Markenprodukte, stehen nur die besten Grundlebensmittel darüber
    const found = F.searchProducts(v.q), local = F.searchLocal(v.q, found.length ? 6 : 12), rec = v.pick ? [] : R.all().filter(r => F.matches(v.q, r.name)).slice(0, 4).map(R.asFood);
    const brands = found.filter(f => !local.some(l => l.id === f.id)), shownFirst = [...local, ...brands];
    const online = v.online?.filter(f => !shownFirst.some(l => l.id === f.id));
    return h`<div class="stack">${local.length > 0 ? rows(local) : !rec.length && !brands.length && F.productsReady() && h`<p class="empty">Nichts in der App gefunden.</p>`}
    ${rec.length > 0 && h`<p class="lab">Rezepte</p>${rows(rec)}`}
    ${brands.length > 0 ? h`<p class="lab">Markenprodukte</p>${rows(brands)}` : !F.productsReady() && h`<p class="note">Die Produktliste lädt noch …</p>`}
    ${online ? h`<p class="lab">Online bei Open Food Facts</p>${online.length ? rows(online) : h`<p class="empty">Dort auch nichts Neues gefunden.</p>`}`
      : h`<button class="btn soft" data-do="online" ${v.busy && 'disabled'}>${v.busy ? 'Suche läuft …' : 'Nicht dabei? Online suchen'}</button>`}
    ${v.error && h`<p class="note" role="alert">${v.error}</p>`}
    <button class="btn soft" data-do="own">„${v.q.trim()}“ selbst anlegen</button></div>`;
  }
  const plain = list => (v.pick ? list().filter(f => f.src !== 'rec') : list());
  const lists = { recent: () => plain(F.recent), fav: () => plain(F.favorites), back: F.bakery, own: F.own };
  const empty = { recent: 'Hier erscheint, was du zuletzt gegessen hast.', fav: 'Tippe bei einem Lebensmittel auf den Stern, dann steht es hier.', own: 'Noch keine eigenen Produkte.', back: 'Die Liste lädt noch.' };
  const list = lists[v.list]?.();
  return h`<div class="tabs" role="group" aria-label="Listen">${LISTS.filter(([k]) => !v.pick || (k !== 'templates' && k !== 'nutrients')).map(([k, n]) => h`<button class="chip ${v.list === k && 'on'}" data-do="list" data-list="${k}" aria-pressed="${String(v.list === k)}">${n}</button>`)}</div>
  <div class="stack">${list ? (list.length ? rows(list) : h`<p class="empty">${empty[v.list]}</p>`) : v.list === 'templates' ? templateRows() : nutrientRows()}
  <div class="grid2">${!v.pick && h`<button class="btn soft" data-do="quick">Schnelleintrag</button>`}<button class="btn soft" data-do="own">Eigenes Produkt</button></div></div>`;
}
const nutrientRows = () => h`<p class="note">Wovon brauchst du mehr? Tippe auf einen Nährstoff.</p><section class="card flat">${NUTRIENTS.map(([k, n]) => h`<button class="row link" data-do="nutrient" data-k="${k}"><span class="txt name">${n}</span>${icon('right')}</button>`)}</section>`;
const redraw = v => { const el = $('#results'); if (el) el.innerHTML = results(v); };

const startAmount = f => f.lastG || f.portions?.[0]?.g || 100;

// ---------- Lebensmittel ----------
function openFood(food, meal_, extra = {}) {
  const g = extra.entry ? extra.entry.g : startAmount(food);
  push({ type: 'food', back: 'Zurück', pick: top()?.pick, food, meal: meal_, g, per: perFor(food, g), ...extra });
}
// Plus und Minus zählen in Portionen, wenn die Menge ein Vielfaches davon ist, sonst in 10er-Schritten
// Gezählt wird in einer Portion (Ei, Scheibe, Becher): die erste, deren Vielfaches die Menge ist, sonst die erste
const whole = n => n >= 1 && Math.abs(n - Math.round(n)) < 1e-6;
const perFor = (f, g) => { const list = (f.portions || []).filter(p => p.g); return (list.find(p => whole(g / p.g) && g / p.g <= 20) || list[0])?.g || null; };
const perName = v => (v.food.portions || []).find(p => p.g === v.per)?.n.replace(/^1 /, '');
const countText = v => (v.g ? nf(v.g / v.per, 1).replace('.', '') : '');
const counter = v => h`<div class="count"><span class="txt"><span class="name">Anzahl</span><span class="s14 muted" id="count-name">${perName(v)}</span></span><button class="add" data-do="count-less" aria-label="Ein Stück weniger">${icon('minus')}</button><input id="count" inputmode="decimal" value="${countText(v)}" data-in="count" aria-label="Anzahl" maxlength="4" autocomplete="off"><button class="add" data-do="count-more" aria-label="Ein Stück mehr">${icon('plus')}</button></div>`;
function food(v) {
  const f = v.food, unit = f.unit || 'g', ready = known(f.n.kcal);
  return h`${backBar(h`<button class="pill round ${data.foods.get(f.id)?.fav && 'on'}" data-do="fav" aria-pressed="${String(!!data.foods.get(f.id)?.fav)}" aria-label="Favorit">${icon('star')}</button>`)}
  <div class="title"><h1>${f.name}</h1><span class="sub-t">${f.brand && `${f.brand} · `}${ready ? `${nf(f.n.kcal)} kcal pro 100 ${unit}` : 'Kalorien fehlen'}</span></div>
  <div class="stack">
  ${!ready && h`<p class="note">Trag die Werte unter „${f.src === 'own' ? 'Bearbeiten' : 'Werte korrigieren'}“ nach, dann kannst du speichern.</p>`}
  <section class="card">
    <div class="amount"><button class="add" data-do="less" aria-label="Weniger">${icon('minus')}</button><label><input id="amount" inputmode="decimal" value="${nf(v.g, 1).replace('.', '')}" data-in="amount" aria-label="Menge in ${unit === 'g' ? 'Gramm' : 'Milliliter'}" maxlength="6" autocomplete="off" style="width:${digits(v.g)}">${unit}</label><button class="add" data-do="more" aria-label="Mehr">${icon('plus')}</button></div>
    <div class="portions" id="portions">${portionChips(v)}</div>
    ${v.per && counter(v)}
    <div id="nut">${foodNut(v)}</div>
  </section>
  <section class="card" style="padding-top:8px;padding-bottom:8px"><details><summary>Vitamine und Mineralstoffe${icon('right')}</summary><div id="mic">${foodMic(v)}</div></details></section>
  ${!v.pick && h`<p class="lab">Zu welcher Mahlzeit?</p>${mealSeg(v.meal)}`}
  <p class="note">${{ rec: 'Berechnet aus den Zutaten des Rezepts', bls: h`Quelle: Bundeslebensmittelschlüssel 4.0${f.full !== f.name && ` („${f.full}“)`}`, off: 'Quelle: Open Food Facts, von Nutzern gepflegt', own: 'Von dir angelegt' }[f.src]}${f.portions?.length > 0 && f.src === 'bls' && '. Portionen sind Richtwerte.'}</p>
  ${f.src === 'rec' ? R.byId(f.id) && h`<button class="btn soft" data-do="recipe" data-id="${f.id}">Rezept ansehen</button>` : h`<button class="btn soft" data-do="fix">${f.src === 'own' ? 'Bearbeiten' : 'Werte korrigieren'}</button>`}
  </div><div class="cta">${v.entry && h`<button class="btn danger" data-do="remove" aria-label="Eintrag löschen">${icon('trash')}</button>`}<button class="btn" id="save" data-do="save" ${!ready && 'disabled'}>${saveLabel(v)}</button></div>`;
}
const saveLabel = v => (!known(v.food.n.kcal) ? 'Erst Kalorien ergänzen' : v.pick ? (v.pick.template ? 'Zur Vorlage hinzufügen' : 'Zum Rezept hinzufügen') : v.entry ? 'Speichern' : `${TO_MEAL[v.meal]} hinzufügen`);
const mealSeg = m => h`<div class="seg" role="group" aria-label="Mahlzeit">${MEALS_SHORT.map((n, i) => h`<button class="${i === m && 'on'}" data-do="set-meal" data-meal="${i}" aria-pressed="${String(i === m)}">${n}</button>`)}</div>`;
const portionChips = v => {
  const chosen = p => v.per === p.g && whole(v.g / p.g);
  return h`${(v.food.portions || []).map(p => h`<button class="chip ${chosen(p) && 'on'}" data-do="portion" data-per="1" data-g="${p.g}">${p.n} (${nf(p.g, 1)} ${v.food.unit || 'g'})</button>`)}<button class="chip ${v.g === 100 && !(v.food.portions || []).some(chosen) && 'on'}" data-do="portion" data-g="100">100 ${v.food.unit || 'g'}</button>`;
};
const foodNut = v => { const t = total([{ n: v.food.n, g: v.g || 0 }]); return nutrients(t.sum, t.miss, 1); };
const foodMic = v => { const t = total([{ n: v.food.n, g: v.g || 0 }]); return micros(t.sum, t.miss, 1); };
// Das Feld ist so breit wie die Zahl, damit die Einheit direkt dahinter steht
const digits = text => `${Math.max(2, String(text).length) + .3}ch`;
// typing: das Feld, in dem gerade getippt wird, bleibt wie es ist
function amountChanged(v, typing) {
  const input = $('#amount');
  if (typing !== 'amount') input.value = v.g ? nf(v.g, 1).replace('.', '') : '';
  input.style.width = digits(input.value);
  if (v.per) {
    if (typing !== 'count') $('#count').value = countText(v);
    $('#count-name').textContent = perName(v);
  }
  $('#portions').innerHTML = portionChips(v);
  $('#nut').innerHTML = foodNut(v);
  $('#mic').innerHTML = foodMic(v);
}

async function addEntry(f, g, meal_, day = S.day) {
  const e = { id: newId(), day, meal: meal_, foodId: f.id, name: f.name, ...(f.unit === 'ml' ? { unit: 'ml' } : {}), g, n: { ...f.n }, t: Date.now() };
  await put('entries', e);
  await F.remember(f.src === 'rec' ? f : data.foods.get(f.id) || f, g);
  return e;
}

// ---------- Eigenes Produkt ----------
function own(v) {
  const f = v.food || {}, n = f.n || {}, val = x => (known(x) ? nf(x, 2).replace('.', '') : ''), p = f.portions?.[0];
  const field = (k, label) => h`<label class="field">${label}<input name="${k}" inputmode="decimal" value="${val(n[k])}" autocomplete="off" maxlength="7"></label>`;
  return h`${backBar()}<div class="title"><h1>${v.food?.src ? 'Werte ändern' : 'Eigenes Produkt'}</h1>${f.ean && h`<span class="sub-t">Strichcode ${f.ean}</span>`}</div>
  <form class="form" data-form="own" novalidate>
  <section class="card form"><label class="field">Name<input name="name" value="${f.name || v.name || ''}" maxlength="80" autocomplete="off" required></label><label class="field">Marke (freiwillig)<input name="brand" value="${f.brand || ''}" maxlength="60" autocomplete="off"></label></section>
  <section class="card form"><div class="between"><h2>Nährwerte pro 100</h2><select name="unit" class="chip" aria-label="Einheit"><option value="g">g</option><option value="ml" ${f.unit === 'ml' && 'selected'}>ml</option></select></div>
  <div class="grid2">${field('kcal', 'Kalorien (kcal)')}${field('p', 'Protein (g)')}${field('c', 'Kohlenhydrate (g)')}${field('sug', 'davon Zucker (g)')}${field('f', 'Fett (g)')}${field('sat', 'davon gesättigt (g)')}${field('fib', 'Ballaststoffe (g)')}${field('salt', 'Salz (g)')}</div><p class="note" style="padding:0">Leere Felder zeigt die App als „keine Angabe“.</p></section>
  <section class="card form"><h2>Portion (freiwillig)</h2><div class="grid2"><label class="field">Name<input name="pn" value="${p?.n || ''}" placeholder="1 Becher" maxlength="30" autocomplete="off"></label><label class="field">Menge<input name="pg" inputmode="decimal" value="${val(p?.g)}" placeholder="150" maxlength="6" autocomplete="off"></label></div></section>
  <p class="note" id="form-error" role="alert"></p>
  ${f.src === 'own' && h`<button class="btn danger" type="button" data-do="delete-own">Produkt löschen</button>`}
  <div class="cta"><button class="btn" type="submit">Speichern</button></div></form>`;
}

async function saveOwn(form, v) {
  const d = Object.fromEntries(new FormData(form)), n = Object.fromEntries(KEYS.map(k => [k, v.food?.n?.[k] ?? null]));
  const fail = text => { $('#form-error').textContent = text; $('#form-error').scrollIntoView({ block: 'center' }); };
  if (!d.name.trim()) return fail('Bitte gib einen Namen ein.');
  for (const k of ['kcal', 'p', 'c', 'sug', 'f', 'sat', 'fib', 'salt']) {
    n[k] = d[k].trim() ? parse(d[k]) : null;
    if (d[k].trim() && n[k] === null) return fail(`„${d[k]}“ ist keine Zahl.`);
    if (n[k] > (k === 'kcal' ? 900 : 100)) return fail(k === 'kcal' ? 'Mehr als 900 kcal pro 100 g gibt es nicht. Hast du kJ eingetragen?' : 'Pro 100 g können es höchstens 100 g sein.');
  }
  if (n.kcal === null) return fail('Bitte gib mindestens die Kalorien ein.');
  if ((n.p || 0) + (n.c || 0) + (n.f || 0) > 101) return fail('Protein, Kohlenhydrate und Fett ergeben zusammen mehr als 100 g.');
  if (known(n.p) && known(n.c) && known(n.f)) {
    const sum = 4 * n.p + 4 * n.c + 9 * n.f + 2 * (n.fib || 0);
    if (Math.abs(sum - n.kcal) > Math.max(40, n.kcal * .3) && v.warned !== n.kcal) {
      v.warned = n.kcal;
      return fail(`Aus den Makros ergeben sich etwa ${nf(sum)} kcal, eingetragen sind ${nf(n.kcal)}. Stimmt das trotzdem, tippe noch einmal auf Speichern.`);
    }
  }
  const pg = parse(d.pg);
  if (d.pg.trim() && !pg) return fail('Die Portionsmenge ist keine Zahl.');
  // Korrigierte Produkte aus dem Netz werden zu eigenen, der Strichcode bleibt
  const old = v.food?.src === 'own' ? v.food : null, rest = (v.food?.portions || []).slice(1);
  const f = F.ownFood({ name: d.name.trim(), brand: d.brand.trim(), unit: d.unit, n, portions: [...(pg ? [{ n: d.pn.trim() || '1 Portion', g: pg }] : []), ...rest], ...(v.food?.ean ? { ean: v.food.ean } : {}) }, old);
  await put('foods', f);
  const below = S.stack.at(-2);
  S.stack.pop();
  if (below?.type === 'food') { below.food = f; render(); scrollTo(0, 0); } else openFood(f, v.meal, { pick: v.pick });
  toast('Gespeichert');
}

// ---------- Schnelleintrag ----------
function quick(v) {
  const e = v.entry, val = k => (known(e?.n[k]) ? nf(e.n[k], 1).replace('.', '') : '');
  return h`${backBar()}<div class="title"><h1>Schnelleintrag</h1><span class="sub-t">Zum Beispiel im Restaurant</span></div>
  <form class="form" data-form="quick" novalidate><section class="card form"><label class="field">Name (freiwillig)<input name="name" value="${e && e.name !== 'Schnelleintrag' ? e.name : ''}" maxlength="80" autocomplete="off"></label>
  <label class="field">Kalorien (kcal)<input name="kcal" inputmode="decimal" value="${val('kcal')}" maxlength="6" autocomplete="off"></label>
  <div class="grid2" style="grid-template-columns:repeat(3,minmax(0,1fr))"><label class="field">Protein (g)<input name="p" inputmode="decimal" value="${val('p')}" maxlength="5" autocomplete="off"></label><label class="field">Kohlenh. (g)<input name="c" inputmode="decimal" value="${val('c')}" maxlength="5" autocomplete="off"></label><label class="field">Fett (g)<input name="f" inputmode="decimal" value="${val('f')}" maxlength="5" autocomplete="off"></label></div></section>
  ${mealSeg(v.meal)}<p class="note" id="form-error" role="alert"></p>
  <div class="cta">${e && h`<button class="btn danger" type="button" data-do="remove" aria-label="Eintrag löschen">${icon('trash')}</button>`}<button class="btn" type="submit">${e ? 'Speichern' : 'Hinzufügen'}</button></div></form>`;
}
async function saveQuick(form, v) {
  const d = Object.fromEntries(new FormData(form)), n = Object.fromEntries(KEYS.map(k => [k, null]));
  for (const k of ['kcal', 'p', 'c', 'f']) {
    n[k] = parse(d[k]);
    if (d[k].trim() && n[k] === null) { $('#form-error').textContent = `„${d[k]}“ ist keine Zahl.`; return; }
  }
  if (n.kcal === null || n.kcal > 10000) { $('#form-error').textContent = 'Bitte gib die Kalorien ein.'; return; }
  // Die Werte gelten für die ganze Portion, gespeichert als 100 g
  await put('entries', { id: v.entry?.id || newId(), day: v.entry?.day || S.day, meal: v.meal, name: d.name.trim() || 'Schnelleintrag', g: 100, n, quick: true, t: v.entry?.t || Date.now() });
  if (v.entry) { pop(); toast('Gespeichert'); } else { home(S.day); toast(`${nf(n.kcal)} kcal eingetragen`); }
}

// ---------- Vorlagen ----------
function templateRows() {
  const list = [...data.templates.values()].sort((a, b) => a.name.localeCompare(b.name, 'de'));
  if (!list.length) return h`<p class="empty">Noch keine Vorlagen. Leg unter „Rezepte, Vorlagen“ mit „Neu“ eine an oder speichere eine Mahlzeit als Vorlage.</p>`;
  return h`<section class="card flat">${list.map(t => { const s = total(t.items).sum; return h`<div class="row"><button class="main" data-do="template" data-id="${t.id}"><span class="txt"><span class="name">${t.name}</span><span class="s14 muted">${nf(s.kcal)} kcal · ${nf(s.p)} g Protein</span></span></button><button class="add" data-do="use-template" data-id="${t.id}" aria-label="${t.name} eintragen">${icon('plus')}</button></div>`; })}</section>`;
}
const vorlagen = () => h`<div class="stack"><p class="note">Mahlzeiten, die du öfter isst, mit einem Tipp eintragen.</p>${templateRows()}</div>`;
function template(v) {
  const t = data.templates.get(v.id), s = total(t.items);
  return h`${backBar()}<div class="title"><h1>${t.name}</h1><span class="sub-t">${nf(s.sum.kcal)} kcal</span></div><div class="stack">
  <section class="card flat">${t.items.map(i => h`<div class="row"><span class="txt"><span class="name">${i.name}</span><span class="s14 muted">${i.quick ? 'Schnelleintrag' : `${nf(i.g, 1)} ${i.unit || 'g'}`}</span></span><span class="val">${nf(i.n.kcal * i.g / 100)} kcal</span></div>`)}</section>
  <section class="card">${nutrients(s.sum, s.miss, s.count)}</section>
  <p class="lab">Zu welcher Mahlzeit?</p>${mealSeg(v.meal)}
  <div class="grid2"><button class="btn soft" data-do="template-edit">Bearbeiten</button><button class="btn danger" data-do="delete-template">Löschen</button></div></div>
  <div class="cta"><button class="btn" data-do="use-template" data-id="${t.id}" data-meal="${v.meal}">${TO_MEAL[v.meal]} hinzufügen</button></div>`;
}
// Vorlage anlegen oder ändern. Lebensmittel kommen über dieselbe Suche wie Rezeptzutaten dazu.
function templateForm(v) {
  const r = v.r;
  return h`${backBar()}<div class="title"><h1>${r.id ? 'Vorlage ändern' : 'Neue Vorlage'}</h1></div><form class="form" data-form="template" novalidate>
  <section class="card form"><label class="field">Name<input data-in="draft" name="name" value="${r.name}" placeholder="Mein Frühstück" maxlength="60" autocomplete="off"></label></section>
  <section class="card form"><h2>Lebensmittel</h2>${r.items.length ? h`<div>${r.items.map((i, k) => h`<div class="row ing"><span class="txt name">${i.name}</span>${i.quick ? h`<span class="val">${nf(i.n.kcal * i.g / 100)} kcal</span>` : h`<label><input data-in="draft-g" data-i="${k}" inputmode="decimal" value="${nf(i.g, 1).replace('.', '')}" maxlength="6" aria-label="Menge ${i.name}" autocomplete="off">${i.unit || 'g'}</label>`}<button class="add" type="button" data-do="draft-del" data-i="${k}" aria-label="${i.name} entfernen">${icon('close')}</button></div>`)}</div>` : h`<p class="muted s15">Such alles zusammen, was du zu dieser Mahlzeit isst.</p>`}
  <button class="btn soft" type="button" data-do="draft-add">Lebensmittel hinzufügen</button></section>
  <div id="draft-sum">${draftSum(r)}</div>
  <p class="note" id="form-error" role="alert"></p><div class="cta"><button class="btn" type="submit">Speichern</button></div></form>`;
}

const copies = (items, day, meal_) => items.map((i, k) => { const { id, ...rest } = i; return { ...rest, id: newId(), day, meal: meal_, t: Date.now() + k }; });
async function addCopies(items, day, meal_, text) {
  const list = copies(items, day, meal_);
  await put('entries', ...list);
  render();
  toast(text, 'Rückgängig', async () => { await del('entries', ...list.map(e => e.id)); render(); });
}

// ---------- Rezepte ----------
const openPlans = (day, meal_) => [...data.plan.values()].filter(p => p.day === day && p.meal === meal_ && !entriesOf(day).some(e => e.foodId === p.recipe));
function rezepte() {
  return h`<header class="head"><h1>Rezepte</h1><div class="tools">${S.recTab !== 'plan' && h`<button class="chip" data-do="${S.recTab === 'list' ? 'recipe-new' : 'template-new'}" aria-label="${S.recTab === 'list' ? 'Neues Rezept' : 'Neue Vorlage'}">${icon('plus')}Neu</button>`}${gear()}</div></header>
  <div class="seg" role="group" aria-label="Bereich" style="margin-bottom:12px">${[['list', 'Rezepte'], ['plan', 'Woche'], ['templates', 'Vorlagen']].map(([k, n]) => h`<button class="${S.recTab === k && 'on'}" data-do="rec-tab" data-k="${k}" aria-pressed="${String(S.recTab === k)}">${n}</button>`)}</div>
  ${S.recTab === 'list' ? recipeSearch(S) : S.recTab === 'plan' ? planWeek() : vorlagen()}`;
}
const recipeSearch = v => h`<div class="search"><label>${icon('search')}<input type="search" value="${v.recQ}" data-in="rec-q" placeholder="Rezept oder Zutat suchen" aria-label="Rezept oder Zutat suchen" autocomplete="off" autocorrect="off" enterkeyhint="search"></label></div>
  <div class="seg" role="group" aria-label="Welche Rezepte" style="margin-bottom:12px">${SOURCES.map(([k, n]) => h`<button class="${v.recSrc === k && 'on'}" data-do="rec-src" data-k="${k}" aria-pressed="${String(v.recSrc === k)}">${n}</button>`)}</div>
  ${v.recSrc && h`<div class="tabs" role="group" aria-label="Filter">${PER_FILTER.map(([k, n]) => h`<button class="chip ${v.recF === k && 'on'}" data-do="rec-filter" data-k="${k}" aria-pressed="${String(v.recF === k)}">${n}</button>`)}</div>`}<div id="recipes">${recipeRows(v)}</div>`;
function recipeRows(v) {
  // Ohne Auswahl bleibt die Liste zu. Wer trotzdem sucht, sucht in allen Rezepten.
  if (!v.recSrc && !v.recQ.trim()) return h`<p class="empty">Wähle oben, welche Rezepte du sehen willst.</p>`;
  const from = R.all().filter(r => !v.recSrc || R.isOwn(r) === (v.recSrc === 'own'));
  const goal = goalOf(today()), eaten = total(entriesOf(today())).sum.kcal, left = goal.kcal - eaten;
  const test = {
    all: () => true, fits: (r, p) => p.kcal <= left, protein: (r, p) => p.p >= 30, light: (r, p) => p.kcal < 500, quick: r => r.minutes && r.minutes <= 20,
    veg: r => r.veg, fav: r => R.isFav(r.id),
  }[v.recF];
  const list = from.map(r => ({ r, p: R.perPortion(r), s: score(r.items, goal) })).filter(x => test(x.r, x.p) && (!v.recQ.trim() || F.matches(v.recQ, `${x.r.name} ${x.r.items.map(i => i.name).join(' ')}`)))
    .sort((a, b) => (b.s?.points || 0) - (a.s?.points || 0) || a.r.name.localeCompare(b.r.name, 'de'));
  const none = v.recSrc === 'own' && !from.length && 'Noch keine eigenen Rezepte. Tippe oben auf „Neu“.';
  const empty = { fav: 'Tippe bei einem Rezept auf den Stern, dann steht es hier.', fits: `Heute sind noch ${nf(Math.max(0, left))} kcal übrig. Dafür habe ich kein Rezept gefunden.` };
  return h`<div class="stack">${v.recF === 'fits' && list.length > 0 && h`<p class="note">Heute sind noch ${nf(left)} kcal übrig.</p>`}
  ${list.length ? h`<section class="card flat">${list.map(({ r, p }) => h`<button class="row link" data-do="recipe" data-id="${r.id}"><span class="txt"><span class="name">${r.name}</span><span class="s14 muted">${nf(p.kcal)} kcal · ${nf(p.p)} g Protein${r.minutes && ` · ${r.minutes} Min.`}</span></span></button>`)}</section>`
    : h`<p class="empty">${none || (!v.recQ.trim() && empty[v.recF]) || (R.all().length ? 'Kein Rezept gefunden.' : 'Die Rezepte laden noch.')}</p>`}
  ${v.recSrc === 'own' && h`<label class="btn soft" style="position:relative">Rezept-Datei einspielen<input type="file" accept="application/json,.json" data-in="recipe-file" style="position:absolute;inset:0;opacity:0;width:100%;height:100%" aria-label="Rezept-Datei wählen"></label>`}</div>`;
}

const servings = x => `${nf(x, 1)} ${x === 1 ? 'Portion' : 'Portionen'}`;
function recipe(v) {
  const r = R.byId(v.id), goal = goalOf(S.day), p = R.perPortion(r), t = total(r.items), one = r.portions, k = v.cook / r.portions, fav = R.isFav(r.id);
  return h`${backBar(h`<button class="pill round ${fav && 'on'}" data-do="rec-fav" aria-pressed="${String(fav)}" aria-label="Favorit">${icon('star')}</button>`)}
  <div class="title"><h1>${r.name}</h1><span class="sub-t">${nf(p.kcal)} kcal pro Portion${r.minutes && ` · ${r.minutes} Minuten`}${r.veg && ' · vegetarisch'}</span></div><div class="stack">
  <section class="card"><div class="between"><h2>Zutaten</h2><div class="stepper"><button class="add" data-do="cook" data-n="-1" aria-label="Eine Portion weniger" ${v.cook <= 1 && 'disabled'}>${icon('minus')}</button><b>${servings(v.cook)}</b><button class="add" data-do="cook" data-n="1" aria-label="Eine Portion mehr">${icon('plus')}</button></div></div>
  <dl style="margin-top:10px">${r.items.map(i => h`<div class="nut"><dt>${i.name}</dt><dd>${amountText(i.g * k, i.unit)}</dd></div>`)}</dl></section>
  ${r.steps.length > 0 && h`<section class="card"><h2>Zubereitung</h2><ol class="steps">${r.steps.map(x => h`<li>${x}</li>`)}</ol></section>`}
  <section class="card"><h2 style="margin-bottom:6px">Pro Portion</h2>${nutrients(Object.fromEntries(KEYS.map(x => [x, t.sum[x] / one])), t.miss, t.count)}</section>
  <section class="card" style="padding-top:8px;padding-bottom:8px"><details><summary>Vitamine und Mineralstoffe${icon('right')}</summary>${micros(Object.fromEntries(KEYS.map(x => [x, t.sum[x] / one])), t.miss, t.count)}</details></section>
  <p class="note">Salz und Gewürze sind nur mitgerechnet, wenn sie in der Zutatenliste stehen.${r.source && ` Quelle: ${r.source}`}</p>
  <div class="grid2"><button class="btn soft" data-do="plan-recipe">Einplanen</button><button class="btn soft" data-do="recipe-edit">${R.isOwn(r) ? 'Bearbeiten' : 'Anpassen'}</button></div>
  ${R.isOwn(r) && h`<div class="grid2"><button class="btn soft" data-do="recipe-share">Als Datei teilen</button><button class="btn danger" data-do="recipe-delete">Löschen</button></div>`}</div>
  <div class="cta"><button class="btn" data-do="eat-recipe">Essen eintragen</button></div>`;
}
const amountText = (g, unit = 'g') => (g >= 1000 ? `${nf(g / 1000, 2)} ${unit === 'ml' ? 'l' : 'kg'}` : `${nf(g, g < 10 ? 1 : 0)} ${unit}`);

// Rezept bearbeiten. Alle Eingaben landen sofort im Entwurf v.r, damit beim Zutaten-Suchen nichts verloren geht.
function recipeForm(v) {
  const r = v.r, val = x => (known(x) ? nf(x, 1).replace('.', '') : '');
  return h`${backBar()}<div class="title"><h1>${r.id ? 'Rezept ändern' : 'Neues Rezept'}</h1></div><form class="form" data-form="recipe" novalidate>
  <section class="card form"><label class="field">Name<input data-in="draft" name="name" value="${r.name}" maxlength="80" autocomplete="off"></label><div class="grid2"><label class="field">Portionen<input data-in="draft" name="portions" inputmode="decimal" value="${val(r.portions)}" maxlength="4" autocomplete="off"></label><label class="field">Minuten (freiwillig)<input data-in="draft" name="minutes" inputmode="numeric" value="${val(r.minutes)}" maxlength="4" autocomplete="off"></label></div></section>
  <section class="card form"><h2>Zutaten</h2>${r.items.length ? h`<div>${r.items.map((i, k) => h`<div class="row ing"><span class="txt name">${i.name}</span><label><input data-in="draft-g" data-i="${k}" inputmode="decimal" value="${val(i.g)}" maxlength="6" aria-label="Menge ${i.name}" autocomplete="off">${i.unit || 'g'}</label><button class="add" type="button" data-do="draft-del" data-i="${k}" aria-label="${i.name} entfernen">${icon('close')}</button></div>`)}</div>` : h`<p class="muted s15">Such Zutaten einzeln oder füge eine ganze Liste ein, zum Beispiel von einer Webseite.</p>`}
  <div class="grid2"><button class="btn soft" type="button" data-do="draft-add">Zutat suchen</button><button class="btn soft" type="button" data-do="draft-paste">Liste einfügen</button></div></section>
  <div id="draft-sum">${draftSum(r)}</div>
  <section class="card form"><label class="field">Zubereitung, ein Schritt pro Zeile<textarea data-in="draft" name="steps" rows="6">${v.steps}</textarea></label><label class="field">Quelle (freiwillig)<input data-in="draft" name="source" value="${r.source}" maxlength="120" autocomplete="off" placeholder="Buch oder Webseite"></label><label class="field">Gewicht fertig gekocht in g (freiwillig)<input data-in="draft" name="weight" inputmode="decimal" value="${val(r.weight)}" maxlength="6" autocomplete="off"></label></section>
  <p class="note" id="form-error" role="alert"></p><div class="cta"><button class="btn" type="submit">Speichern</button></div></form>`;
}
function draftSum(r) {
  if (r.template) {
    if (!r.items.length) return '';
    const t = total(r.items).sum;
    return h`<section class="card between"><span><b>${nf(t.kcal)} kcal</b><br><span class="s14 muted">zusammen, ${nf(t.p)} g Protein, ${nf(t.c)} g Kohlenh., ${nf(t.f)} g Fett</span></span></section>`;
  }
  if (!r.items.length || !(r.portions > 0)) return '';
  const p = R.perPortion(r);
  return h`<section class="card between"><span><b>${nf(p.kcal)} kcal</b><br><span class="s14 muted">pro Portion, ${nf(p.p)} g Protein, ${nf(p.c)} g Kohlenh., ${nf(p.f)} g Fett</span></span></section>`;
}
const draftOf = r => (r ? { id: R.isOwn(r) ? r.id : undefined, name: r.name, portions: r.portions, minutes: r.minutes, meals: r.meals, items: r.items.map(i => ({ ...i })), source: r.source, weight: r.weight }
  : { name: '', portions: 2, minutes: null, meals: [], items: [], source: '' });
const editRecipe = r => push({ type: 'recipeForm', back: 'Rezept', r: draftOf(r), steps: (r?.steps || []).join('\n') });
async function saveRecipe(v) {
  const r = v.r, fail = t => { $('#form-error').textContent = t; };
  if (!r.name.trim()) return fail('Bitte gib einen Namen ein.');
  if (!(r.portions > 0 && r.portions <= 100)) return fail('Bitte gib an, für wie viele Portionen das Rezept ist.');
  if (!r.items.length) return fail('Bitte füge mindestens eine Zutat hinzu.');
  if (r.items.some(i => !(i.g > 0))) return fail('Bei einer Zutat fehlt die Menge.');
  const veg = r.items.every(i => /^bls:/.test(i.foodId || '') && !/^bls:[TUVWXY]/.test(i.foodId));
  const saved = await R.save({ ...r, name: r.name.trim(), veg, minutes: r.minutes || null, weight: r.weight || undefined, source: (r.source || '').trim(), steps: v.steps.split('\n').map(x => x.trim()).filter(Boolean) });
  S.recSrc = 'own';
  S.stack.pop();
  if (top()?.type === 'recipe') Object.assign(top(), { id: saved.id, cook: saved.portions, back: 'Rezept' }); else S.stack.push({ type: 'recipe', back: 'Rezept', id: saved.id, cook: saved.portions });
  render();
  scrollTo(0, 0);
  toast('Rezept gespeichert');
}

function paste(v) {
  return h`${backBar()}<div class="title"><h1>Liste einfügen</h1><span class="sub-t">Eine Zutat pro Zeile, mit Menge</span></div><div class="stack">
  <section class="card form"><label class="field">Zutaten<textarea data-in="paste" rows="8" placeholder="500 g Magerquark&#10;2 EL Olivenöl&#10;1 rote Paprika">${v.text}</textarea></label></section><div id="found">${pasted(v)}</div></div>
  <div class="cta"><button class="btn" id="take" data-do="paste-take" ${!v.found.some(x => x.food) && 'disabled'}>Übernehmen</button></div>`;
}
const pasted = v => (v.found.length ? h`<section class="card flat">${v.found.map(x => h`<div class="row"><span class="txt"><span class="name">${x.food ? x.food.name : x.line}</span><span class="s14 muted">${x.food ? x.line : `wird übersprungen, ${x.why}`}</span></span>${x.food && h`<span class="val">${amountText(x.g, x.food.unit)}</span>`}</div>`)}</section><p class="note">Bitte prüfe die Zuordnung. Mengen wie „1 Stück“ sind Richtwerte, du kannst sie danach ändern.</p>` : '');

// ---------- Wochenplan ----------
const weekStart = () => S.planWeek || weekOf(today())[0];
const plansOf = day => [...data.plan.values()].filter(p => p.day === day).sort((a, b) => a.meal - b.meal);
const shopPlans = () => weekOf(weekStart()).filter(d => d >= today()).flatMap(plansOf).filter(p => !entriesOf(p.day).some(e => e.foodId === p.recipe));
function planWeek() {
  const days = weekOf(weekStart()), first = weekOf(today())[0];
  return h`<div class="between" style="margin-bottom:12px"><button class="add" data-do="plan-move" data-n="-7" aria-label="Woche davor" ${days[0] <= first && 'disabled'}>${icon('back')}</button><b>${xLabel(days[0])} bis ${xLabel(days[6])}</b><button class="add" data-do="plan-move" data-n="7" aria-label="Woche danach">${icon('right')}</button></div>
  <div class="stack"><button class="btn soft" data-do="shop" ${!shopPlans().length && 'disabled'}>Einkaufsliste</button>
  ${days.filter(d => d >= today()).map(d => {
    const list = plansOf(d), kcal = list.reduce((a, p) => a + (R.byId(p.recipe) ? R.perPortion(R.byId(p.recipe)).kcal * p.portions : 0), 0);
    return h`<section class="card flat"><div class="row"><span class="txt"><span class="name">${dayDate(d).toLocaleDateString('de-DE', { weekday: 'long' })}</span><span class="s14 muted">${dayShort(d)}${kcal > 0 && ` · ${nf(kcal)} von ${nf(goalOf(d).kcal)} kcal geplant`}</span></span><button class="add" data-do="plan-add" data-day="${d}" aria-label="${dayDate(d).toLocaleDateString('de-DE', { weekday: 'long' })}: Rezept einplanen">${icon('plus')}</button></div>
    ${list.map(p => h`<div class="row"><button class="main" data-do="recipe" data-id="${p.recipe}"><span class="txt"><span class="s14 muted">${MEALS[p.meal]}, ${servings(p.portions)}</span><span class="name">${p.name}</span></span></button><button class="add" data-do="plan-del" data-id="${p.id}" aria-label="${p.name} aus dem Plan nehmen">${icon('close')}</button></div>`)}</section>`;
  })}</div>`;
}
const planPick = v => h`${backBar()}<div class="title"><h1>Rezept wählen</h1><span class="sub-t">Für ${dayDate(v.day).toLocaleDateString('de-DE', { weekday: 'long' })}, ${dayShort(v.day)}</span></div>${recipeSearch(v)}`;
function schedule(v) {
  const r = R.byId(v.id), days = Array.from({ length: 14 }, (_, i) => addDays(today(), i));
  return h`${backBar()}<div class="title"><h1>Einplanen</h1><span class="sub-t">${r.name}</span></div><div class="stack">
  <p class="lab">Tag</p><div class="tabs" role="group" aria-label="Tag" style="margin-bottom:0">${days.map((d, i) => h`<button class="chip ${v.day === d && 'on'}" data-do="sched" data-k="day" data-v="${d}" aria-pressed="${String(v.day === d)}">${i === 0 ? 'Heute' : i === 1 ? 'Morgen' : dayDate(d).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'numeric' })}</button>`)}</div>
  <p class="lab">Mahlzeit</p>${mealSeg(v.meal)}
  <section class="card between"><span>Für dich</span><div class="stepper"><button class="add" data-do="sched" data-k="portions" data-v="-0.5" aria-label="Weniger" ${v.portions <= .5 && 'disabled'}>${icon('minus')}</button><b>${servings(v.portions)}</b><button class="add" data-do="sched" data-k="portions" data-v="0.5" aria-label="Mehr">${icon('plus')}</button></div></section>
  <p class="note">Das sind ${nf(R.perPortion(r).kcal * v.portions)} kcal. Die Menge zählt auch für die Einkaufsliste.</p></div><div class="cta"><button class="btn" data-do="plan-save">Einplanen</button></div>`;
}
function shop() {
  const list = R.shopping(shopPlans()), done = shopDone();
  return h`${backBar()}<div class="title"><h1>Einkaufsliste</h1><span class="sub-t">Für ${xLabel(weekOf(weekStart()).find(d => d >= today()))} bis ${xLabel(weekOf(weekStart())[6])}</span></div>
  ${!list.length ? h`<p class="empty">Für diese Woche ist nichts mehr geplant.</p>` : h`<div class="stack"><section class="card flat">${[...list].sort((a, b) => done.includes(a.key) - done.includes(b.key)).map(i => { const on = done.includes(i.key); return h`<button class="row link ${on && 'done'}" data-do="shop-check" data-k="${i.key}" role="checkbox" aria-checked="${String(on)}"><span class="box">${on && icon('check')}</span><span class="txt"><span class="name">${i.name}</span><span class="s14 muted">${i.recipes.join(', ')}</span></span><span class="val">${amountText(i.g, i.unit)}${i.pieces && h`<br><span class="s14">etwa ${i.pieces}</span>`}</span></button>`; })}</section>
  <button class="btn soft" data-do="shop-share">Liste teilen</button><p class="note">Schau vorher nach, was du noch zu Hause hast. Teilen geht zum Beispiel an Erinnerungen oder Notizen.</p></div>`}`;
}
const shopDone = () => (data.settings.shop?.week === weekStart() ? data.settings.shop.done : []);

// ---------- Training und Bewegung ----------
const tens = x => Math.round(x / 10) * 10;
const workouts = () => [...data.workouts.values()].sort((a, b) => a.t - b.t);
const metOf = m => { const l = kindOf(m.kind).levels; return (l[m.level] || l[0])[1]; };
const estimate = m => tens(burn(metOf(m), weightAt(S.day), m.min || 0));
const stepText = s => `${nf(s.count)} Schritte`;
function moveSummary({ moves, steps, flat }) {
  const parts = [...moves.map(m => (m.time ? `${m.name} um ${m.time}` : m.name)), steps && stepText(steps)].filter(Boolean);
  return parts.length ? parts.join(', ') : flat ? 'Trainingstag, pauschal' : 'nichts eingetragen';
}
function move() {
  const mv = moveOf(S.day), { moves, steps, burned, credit, flat } = mv, share = data.settings.moveShare, list = workouts(), plus = credit + flat, gap = data.settings.goals.train.kcal - data.settings.goals.rest.kcal;
  return h`${backBar()}<div class="title"><h1>Bewegung</h1><span class="sub-t">${dayTitle(S.day)}, ${dayShort(S.day)}</span></div><div class="stack">
  ${(moves.length > 0 || steps || flat > 0) && h`<section class="card stack"><div><span class="big" style="font-size:40px">+${nf(plus)}</span> <span class="muted">kcal auf dein Tagesziel</span></div>
    <p class="s15 muted">${burned > 0 ? `Geschätzt verbraucht: ${nf(tens(burned))} kcal, davon zählen ${share} %.` : ''}${flat > 0 ? `${burned > 0 ? ' Dazu ' : ''}${nf(flat)} kcal pauschal für den Trainingstag.` : ''}${!burned && !flat ? 'Die Schritte liegen in deinem normalen Alltag.' : ''}</p></section>`}
  ${moves.length > 0 && h`<section class="card flat">${moves.map(m => h`<div class="row"><button class="main" data-do="move-edit" data-id="${m.id}"><span class="txt"><span class="name">${m.name}</span><span class="s14 muted">${m.time && `${m.time} Uhr · `}${nf(m.min)} Minuten · ${nf(m.kcal)} kcal</span></span></button><button class="add" data-do="move-del" data-id="${m.id}" aria-label="${m.name} entfernen">${icon('close')}</button></div>`)}</section>`}
  <p class="lab">Dein Trainingsplan</p>
  ${list.length ? h`<section class="card flat">${list.map(w => h`<div class="row"><button class="main" data-do="move-new" data-workout="${w.id}"><span class="txt"><span class="name">${w.name}</span><span class="s14 muted">${w.min} Minuten · etwa ${nf(estimate({ kind: 'lift', level: w.level, min: w.min }))} kcal</span></span></button><button class="add" data-do="workout" data-id="${w.id}" aria-label="${w.name} bearbeiten">${icon('list')}</button><button class="add" data-do="move-quick" data-id="${w.id}" aria-label="${w.name} eintragen">${icon('plus')}</button></div>`)}</section>` : h`<p class="note">Übernimm die Trainingstage aus deiner Gym-App oder leg sie selbst an. Danach reicht ein Tipp auf das Plus.</p>`}
  <div class="grid2"><button class="btn soft" data-do="plan-paste">Plan einfügen</button><button class="btn soft" data-do="workout">Selbst anlegen</button></div>
  <p class="lab">Andere Aktivitäten</p><div class="wrap">${KINDS.map(k => h`<button class="chip" data-do="move-new" data-kind="${k.id}">${k.name}</button>`)}</div>
  <p class="lab">Schritte</p>
  <section class="card flat"><div class="row"><button class="main" data-do="steps">${ring(0, 46, 4, icon('steps'))}<span class="txt"><span class="name">${steps ? stepText(steps) : 'Noch nicht eingetragen'}</span><span class="s14 muted">${steps ? (steps.extra ? `${nf(steps.extra)} über deinem Alltag, ${nf(steps.kcal)} kcal` : 'im Rahmen deines Alltags') : `Ab ${nf(stepBase())} zählen sie dazu`}</span></span></button><button class="chip" data-do="steps-paste">Einfügen</button></div></section>
  ${!moves.length && gap > 0 && h`<section class="card flat"><button class="row link" data-do="train" role="checkbox" aria-checked="${String(flat > 0)}"><span class="box">${flat > 0 && icon('check')}</span><span class="txt"><span class="name">Trainingstag ohne Angaben</span><span class="s14 muted">pauschal ${nf(gap)} kcal mehr</span></span></button></section>`}
  <p class="lab">Wie viel vom Verbrauch zählt</p>
  <div class="seg" role="group" aria-label="Anteil">${[50, 75, 100].map(n => h`<button class="${share === n && 'on'}" data-do="move-share" data-n="${n}" aria-pressed="${String(share === n)}">${n} %</button>`)}</div>
  <p class="note">Der Verbrauch ist nur geschätzt und fällt oft zu hoch aus, deshalb zählen am Anfang 75 %. Die Körperdaten fragen nur nach deinem Alltag. Hast du dort Sport mitgerechnet, rechne deine Ziele neu aus, sonst zählt er doppelt.</p></div>`;
}
const newMove = d => {
  const w = data.workouts.get(d.workout);
  return w ? { kind: 'lift', name: w.name, workout: w.id, level: w.level, min: w.min } : { kind: d.kind, name: kindOf(d.kind).name, level: 0, min: 30 };
};
function moveForm(v) {
  const m = v.m, k = kindOf(m.kind);
  return h`${backBar()}<div class="title"><h1>${m.name}</h1><span class="sub-t">${dayTitle(S.day)}, ${dayShort(S.day)}</span></div><form class="form" data-form="move" novalidate>
  <p class="lab">${['run', 'skate', 'bike', 'walk', 'swim'].includes(m.kind) ? 'Tempo' : 'Intensität'}</p><div class="wrap" role="group" aria-label="Intensität">${k.levels.map(([n], i) => h`<button class="chip ${m.level === i && 'on'}" type="button" data-do="move-level" data-i="${i}" aria-pressed="${String(m.level === i)}">${n}</button>`)}</div>
  <section class="card form"><div class="grid2"><label class="field">Minuten<input name="min" data-in="move" inputmode="numeric" value="${m.min || ''}" maxlength="3" autocomplete="off"></label><label class="field">Uhrzeit (freiwillig)<input name="time" data-in="move" type="time" value="${m.time || ''}"></label></div>
  <div id="move-kcal">${moveKcal(m)}</div>
  <label class="field">Eigener Wert in kcal (freiwillig)<input name="own" data-in="move" inputmode="numeric" value="${m.own || ''}" placeholder="zum Beispiel von deiner Uhr" maxlength="4" autocomplete="off"></label></section>
  <p class="note">Gerechnet mit ${kg(weightAt(S.day))} kg. Dein Ruheverbrauch ist schon abgezogen, der steckt im Tagesziel.</p>
  <p class="note" id="form-error" role="alert"></p><div class="cta">${m.id && h`<button class="btn danger" type="button" data-do="move-del" data-id="${m.id}" aria-label="Löschen">${icon('trash')}</button>`}<button class="btn" type="submit">${m.id ? 'Speichern' : 'Eintragen'}</button></div></form>`;
}
const moveKcal = m => h`<span class="big" style="font-size:40px">${nf(m.own || estimate(m))}</span> <span class="muted">kcal ${m.own ? 'laut deinem Wert' : 'geschätzt'}</span>`;
async function addMove(m) {
  const { own: o, ...rest } = m, saved = { ...rest, id: m.id || newId(), day: m.day || S.day, kcal: o || estimate(m), ...(o ? { own: o } : {}), t: m.t || Date.now() };
  await put('moves', saved);
  return saved;
}
function workoutForm(v) {
  const w = v.w;
  return h`${backBar()}<div class="title"><h1>${w.id ? 'Training ändern' : 'Neues Training'}</h1>${w.plan && h`<span class="sub-t">${w.plan}</span>`}</div><form class="form" data-form="workout" novalidate>
  <section class="card form"><label class="field">Name<input name="name" value="${w.name}" placeholder="Pull" maxlength="60" autocomplete="off"></label><label class="field">Übliche Dauer in Minuten<input name="min" inputmode="numeric" value="${w.min || ''}" maxlength="3" autocomplete="off"></label></section>
  <p class="lab">Intensität</p><div class="seg" role="group" aria-label="Intensität">${kindOf('lift').levels.map(([n], i) => h`<button type="button" class="${w.level === i && 'on'}" data-do="workout-level" data-i="${i}" aria-pressed="${String(w.level === i)}">${n}</button>`)}</div>
  <p class="note">Normal heißt: Sätze mit üblichen Pausen. Intensiv heißt: kurze Pausen, du bist durchgehend außer Atem.</p>
  ${w.exercises.length > 0 && h`<section class="card"><h2 style="margin-bottom:6px">Übungen</h2><dl>${w.exercises.map(e => h`<div class="nut"><dt>${e.name}</dt><dd>${e.text}</dd></div>`)}</dl></section>`}
  <p class="note" id="form-error" role="alert"></p><div class="cta">${w.id && h`<button class="btn danger" type="button" data-do="workout-del" aria-label="Training löschen">${icon('trash')}</button>`}<button class="btn" type="submit">Speichern</button></div></form>`;
}
function planPaste(v) {
  return h`${backBar()}<div class="title"><h1>Plan einfügen</h1><span class="sub-t">Aus deiner Gym-App</span></div><div class="stack">
  <section class="card"><ol class="steps"><li>In der Gym-App „Plan exportieren“ öffnen und den Text kopieren.</li><li>Hier einfügen.</li><li>Die übliche Dauer je Tag prüfen. Sie steht nicht im Plan.</li></ol></section>
  <section class="card form"><label class="field">Text aus der Gym-App<textarea data-in="plan-text" rows="5">${v.text}</textarea></label></section><div id="found">${planFound(v)}</div></div>
  <div class="cta"><button class="btn" id="take" data-do="plan-take" ${!v.days.length && 'disabled'}>Übernehmen</button></div>`;
}
const planFound = v => (v.days.length ? h`<section class="card flat">${v.days.map((d, i) => h`<div class="row ing"><span class="txt"><span class="name">${d.name}</span><span class="s14 muted">${d.exercises.length} ${d.exercises.length === 1 ? 'Übung' : 'Übungen'}${d.old && ' · wird aktualisiert'}</span></span><label><input data-in="plan-min" data-i="${i}" inputmode="numeric" value="${d.min || ''}" maxlength="3" aria-label="Dauer ${d.name}" autocomplete="off">Min.</label></div>`)}</section><p class="note">Die Dauer ist aus der Zahl der Sätze geschätzt, etwa 3 Minuten je Satz mit Pause.</p>`
  : v.text.trim() ? h`<p class="note" role="alert">In diesem Text finde ich keine Trainingstage. Nimm in der Gym-App „Plan exportieren“ und kopiere den ganzen Text.</p>` : '');
const sameWorkout = d => workouts().find(w => w.name === d.name && (w.plan || '') === d.plan);

function stepsForm() {
  const n = dayInfo(S.day).steps;
  return h`${backBar()}<div class="title"><h1>Schritte</h1><span class="sub-t">${dayTitle(S.day)}, ${dayShort(S.day)}</span></div><form class="form" data-form="steps" novalidate>
  <section class="card form"><label class="field">Schritte an diesem Tag<input name="steps" inputmode="numeric" value="${n || ''}" maxlength="7" autocomplete="off"></label><button class="btn soft" type="button" data-do="steps-fill">Aus der Zwischenablage</button></section>
  <section class="card form"><label class="field">So viele stecken schon in deinem Tagesziel<input name="base" inputmode="numeric" value="${stepBase()}" maxlength="6" autocomplete="off"></label><p class="note" style="padding:0">Dein Ziel rechnet mit einem normalen Alltag. Nur Schritte darüber kommen dazu. Schritte aus eingetragenem Joggen oder Spazieren ziehe ich ab.</p></section>
  <p class="note">Nutzt du Schrittzähler++, kannst du die Zahl von dort einfach abtippen. Der Kurzbefehl unten holt die Schritte aus Apple Health.</p>
  <section class="card" style="padding-top:8px;padding-bottom:8px"><details><summary>Schneller mit einem Kurzbefehl${icon('right')}</summary><ol class="steps"><li>Öffne auf dem iPhone die App „Kurzbefehle“ und lege einen neuen Kurzbefehl an.</li><li>Füge die Aktion hinzu, die Health-Messungen sucht. Typ: Schritte, Startdatum: heute.</li><li>Trägst du eine Uhr, filtere zusätzlich nach einer Quelle. Sonst zählen Uhr und iPhone doppelt.</li><li>Füge „Statistik berechnen“ mit „Summe“ hinzu, danach „In die Zwischenablage kopieren“.</li><li>Führe ihn aus und tippe hier unter „Bewegung“ auf „Einfügen“.</li></ol><p class="note" style="padding:0 0 10px">Die Aktionen können je nach iOS-Version etwas anders heißen. Vergleiche die Zahl beim ersten Mal mit der Health-App.</p></details></section>
  <p class="note" id="form-error" role="alert"></p><div class="cta"><button class="btn" type="submit">Speichern</button></div></form>`;
}
async function clipSteps() {
  let text;
  try { text = await navigator.clipboard.readText(); } catch { toast('Kein Zugriff auf die Zwischenablage. Tippe die Zahl ein.'); return null; }
  const n = parseSteps(text);
  if (n === null) toast('In der Zwischenablage steht keine Schrittzahl.');
  return n;
}

// ---------- Nährstoff ----------
const PER = [['portion', 'pro Portion'], ['kcal', 'pro 100 kcal'], ['g', 'pro 100 g']];
function nutrient(v) {
  const [key, name, unit] = NUTRIENTS.find(x => x[0] === v.k), goal = goalOf(S.day), ref = refOf(key, goal), items = entriesOf(S.day), t = total(items);
  // Nur Lebensmittel, die nach der internen Bewertung gut abschneiden. Öle und Gewürze werden nicht bewertet und bleiben drin.
  // Fertige Gerichte (X und Y im Schlüssel) sind keine gezielte Quelle: Pizza läge nur wegen der großen Portion vorn.
  const good = F.everydayFoods().filter(f => { if (/^bls:[XY]/.test(f.id)) return false; const s = foodScore(f, goal); return !s || s.points >= 8; });
  const list = sources(good, key, v.per).slice(0, 20);
  return h`${backBar()}<div class="title"><h1>${name}</h1><span class="sub-t">${key === 'p' || key === 'fib' ? 'Dein Tagesziel' : 'Referenzmenge pro Tag'}: ${amountOf(ref, unit)}</span></div><div class="stack">
  ${items.length > 0 && t.miss[key] < items.length && h`<section class="card stack"><div class="between"><span>${dayTitle(S.day)}</span><span class="muted">${t.miss[key] > 0 && 'mind. '}${amountOf(t.sum[key], unit)} · ${nf(t.sum[key] / ref * 100)} %</span></div>${meter(t.sum[key] / ref)}</section>`}
  <div class="seg" role="group" aria-label="Bezug">${PER.map(([k, n]) => h`<button class="${v.per === k && 'on'}" data-do="per" data-k="${k}" aria-pressed="${String(v.per === k)}">${n}</button>`)}</div>
  ${list.length ? h`<section class="card flat">${list.map(({ f, g, v: x }) => { shown.set(f.id, f); return h`<button class="row link" data-do="food" data-id="${f.id}" ${v.per === 'portion' && h`data-g="${g}"`}><span class="txt"><span class="name">${f.name}</span><span class="s14 muted">${v.per === 'portion' ? `${f.portions?.[0]?.n || '100 g'}${f.portions?.[0] ? `, ${nf(g)} g` : ''}` : v.per === 'g' ? '100 g' : `${nf(g)} g`} · ${nf(f.n.kcal * g / 100)} kcal</span></span><span class="val">${amountOf(x, unit)}<br><span class="s14">${nf(x / ref * 100)} %</span></span></button>`; })}</section>
  <p class="note">Aus den Grundlebensmitteln in der App ohne Fertiggerichte und ohne sehr ungünstige Lebensmittel.</p>` : h`<p class="empty">Die Liste lädt noch.</p>`}</div>`;
}

// ---------- Wochenbericht ----------
const weekDays = start => weekOf(start).filter(d => d <= today()).map(day => ({ day, items: entriesOf(day), goal: goalOf(day) })).filter(d => d.items.length);
function week(v) {
  const days = weekOf(v.start), r = weekReport(weekDays(v.start)), last = weekReport(weekDays(addDays(v.start, -7))), now = v.start === weekOf(today())[0];
  const sport = days.filter(d => d <= today()).flatMap(movesOf), weights = allWeights(), tr = trend(weights), at = d => tr.filter(p => p.day <= d).at(-1), a = at(addDays(v.start, -1)), b = at(days[6]);
  const change = a && b && b.day >= days[0] ? b.trend - a.trend : null;
  const versus = (y, unit) => (last ? h`<span class="s14 muted">Vorwoche ${nf(y)}${unit}</span>` : null);
  const foods = list => h`<section class="card flat">${list.map(o => h`<div class="row"><span class="txt"><span class="name">${o.name}</span><span class="s14 muted">an ${o.days} ${o.days === 1 ? 'Tag' : 'Tagen'}, zusammen ${nf(o.g)} g und ${nf(o.kcal)} kcal</span></span></div>`)}</section>`;
  return h`${backBar()}<div class="title"><h1>Wochenbericht</h1></div>
  <div class="between" style="margin-bottom:12px"><button class="add" data-do="week-move" data-n="-7" aria-label="Woche davor">${icon('back')}</button><b>${xLabel(days[0])} bis ${xLabel(days[6])}</b><button class="add" data-do="week-move" data-n="7" aria-label="Woche danach" ${now && 'disabled'}>${icon('right')}</button></div>
  ${!r ? h`<p class="empty">In dieser Woche ist nichts eingetragen.</p>` : h`<div class="stack">
  ${now && h`<p class="note">Die Woche läuft noch. Der heutige Tag zählt schon mit.</p>`}
  <section class="card facts">
    <div><span>Kalorien im Schnitt</span><b>${nf(r.kcal)}</b><span class="s14 muted">Ziel ${nf(r.goal)}</span>${versus(last?.kcal)}</div>
    <div><span>Protein im Schnitt</span><b>${nf(r.p)} g</b><span class="s14 muted">Ziel ${nf(r.pGoal)} g</span>${versus(last?.p, ' g')}</div>
    <div><span>Gewichtstrend</span><b>${change === null ? '–' : `${change > .05 ? '+' : change < -.05 ? '−' : '±'}${kg(Math.abs(change))} kg`}</b><span class="s14 muted">${change === null ? 'zu wenig Werte' : `jetzt ${kg(b.trend)} kg`}</span></div>
  </section>
  <section class="card"><dl><div class="nut"><dt>Tage eingetragen</dt><dd>${r.count} von 7</dd></div><div class="nut"><dt>Kalorien nah am Ziel (10 %)</dt><dd>${r.near} von ${r.count}</dd></div><div class="nut"><dt>Proteinziel erreicht (ab 90 %)</dt><dd>${r.protein} von ${r.count}</dd></div>${sport.length > 0 && h`<div class="nut"><dt>Training und Aktivitäten</dt><dd>${sport.length} Mal, etwa ${nf(tens(sport.reduce((a, m) => a + m.kcal, 0)))} kcal</dd></div>`}</dl></section>
  ${r.best.length > 0 && h`<p class="lab">Deine besten Lebensmittel</p>${foods(r.best)}`}
  ${r.weak.length > 0 && h`<p class="lab">Schwache Lebensmittel mit den meisten Kalorien</p>${foods(r.weak)}`}
  <p class="lab">Davon war es zu wenig</p>
  ${r.gaps.length ? h`<section class="card flat">${r.gaps.map(g => h`<button class="row link" data-do="nutrient" data-k="${g.key}"><span class="txt"><span class="name">${g.name}</span><span class="s14 muted">im Schnitt ${nf(g.share * 100)} % der Tagesmenge</span></span>${icon('right')}</button>`)}</section><p class="note">Tippe auf einen Nährstoff, um gute Quellen zu sehen.</p>`
    : h`<p class="note">${r.checked > 5 ? 'Keine deutliche Lücke gefunden.' : 'Für Vitamine und Mineralstoffe fehlen zu viele Angaben. Markenprodukte nennen sie selten.'}</p>`}</div>`}`;
}

// ---------- Mitlernender Verbrauch ----------
const allWeights = () => [...data.days.values()].filter(d => d.weight).sort((a, b) => (a.id < b.id ? -1 : 1)).map(d => ({ day: d.id, kg: d.weight }));
function learned() {
  const from = addDays(today(), -28), p = data.settings.profile;
  const days = Array.from({ length: 28 }, (_, i) => addDays(from, i)).map(day => ({ day, kcal: total(entriesOf(day)).sum.kcal, goal: goalOf(day).kcal })).filter(d => d.kcal > 0);
  const weights = allWeights().filter(w => w.day >= from && w.day <= today());
  const r = expenditure(days, weights, p ? baseRate({ ...p, weight: weights.at(-1)?.kg || p.weight }) * p.activity : null);
  if (r.need) return r;
  const { goals, learned: old } = data.settings, extra = days.reduce((a, d) => a + d.goal - goals.rest.kcal, 0) / days.length;
  const next = adjustGoals(goals, r.kcal, aimNow(), extra, p ? baseRate(p) : 1500);
  return { ...r, next, wait: old ? Math.max(0, 7 - daysBetween(old, today())) : 0, differs: Math.abs(next.rest.kcal - goals.rest.kcal) >= 100 };
}
function learnedCard() {
  const r = learned();
  if (r.need) {
    const { days, weights, span } = r.need, list = [days > 0 && `${days} vollständige ${days === 1 ? 'Tag' : 'Tage'} mit Einträgen`, weights > 0 && `${weights} ${weights === 1 ? 'Gewichtswert' : 'Gewichtswerte'}`, !weights && span > 0 && `noch ${span} ${span === 1 ? 'Tag' : 'Tage'} Abstand zwischen erstem und letztem Gewicht`].filter(Boolean);
    return h`<section class="card stack"><h2>Dein echter Verbrauch</h2><p class="s15 muted">Aus Essen und Gewicht rechne ich aus, wie viel du wirklich verbrauchst. Es fehlen: ${list.join(' und ')}.</p></section>`;
  }
  const g = data.settings.goals.rest.kcal;
  return h`<section class="card stack"><h2>Dein echter Verbrauch</h2><div><span class="big" style="font-size:40px">${nf(r.kcal)}</span> <span class="muted">kcal am Tag, ± ${nf(r.plus)}</span></div>
  <p class="s15 muted">Gelernt aus ${r.days} Tagen mit Einträgen und ${r.weights} Gewichtswerten der letzten 4 Wochen. Dein Gewicht ${Math.abs(r.perWeek) < .05 ? 'bleibt gleich' : `${r.perWeek > 0 ? 'steigt' : 'sinkt'} um etwa ${nf(Math.abs(r.perWeek), 1)} kg pro Woche`}.</p>
  ${r.wait ? h`<p class="s15">Ziel vor ${7 - r.wait} ${7 - r.wait === 1 ? 'Tag' : 'Tagen'} angepasst. Den nächsten Vorschlag gibt es in ${r.wait} ${r.wait === 1 ? 'Tag' : 'Tagen'}.</p>`
    : !r.differs ? h`<p class="s15">Dein Ziel von ${nf(g)} kcal passt dazu.</p>`
    : h`<p class="s15">Vorschlag für „${AIMS[aimNow()][0]}“: Ruhetag <b>${nf(r.next.rest.kcal)}</b> statt ${nf(g)} kcal, Trainingstag <b>${nf(r.next.train.kcal)}</b> kcal. Protein und Fett bleiben gleich.</p><button class="btn soft" data-do="use-learned">Ziele anpassen</button>`}</section>`;
}

// ---------- Budgets je Mahlzeit ----------
function shares() {
  const s = data.settings.shares || DEFAULT_SHARES;
  return h`${backBar()}<div class="title"><h1>Mahlzeiten</h1><span class="sub-t">Wie du deine Kalorien verteilst</span></div><form class="form" data-form="shares" novalidate><section class="card form"><div class="grid2">${MEALS.map((n, i) => h`<label class="field">${n} (%)<input name="s${i}" inputmode="numeric" value="${s[i]}" data-in="share-sum" maxlength="3" autocomplete="off"></label>`)}</div><p class="s14 muted" id="share-sum"></p></section><p class="note" id="form-error" role="alert"></p><div class="cta"><button class="btn" type="submit">Speichern</button></div></form>`;
}
const readShares = () => [0, 1, 2, 3].map(i => parse($(`[name=s${i}]`).value) ?? 0);
function shareSum() {
  $('#form-error').textContent = '';
  const s = readShares(), sum = s.reduce((a, b) => a + b, 0), b = mealBudgets(data.settings.goals.rest.kcal, s);
  $('#share-sum').textContent = sum === 100 ? `Am Ruhetag: ${b.map(x => nf(x)).join(', ')} kcal` : `Zusammen ${nf(sum)} %, es müssen 100 % sein.`;
}

// ---------- Verlauf ----------
function verlauf() {
  const days = Array.from({ length: S.range }, (_, i) => addDays(today(), i - S.range + 1));
  const rows_ = days.map(d => { const items = entriesOf(d); return { d, count: items.length, t: total(items).sum, goal: goalOf(d) }; });
  const full = rows_.filter(r => r.count && r.d !== today()), used = full.length ? full : rows_.filter(r => r.count);
  const avg = k => used.reduce((a, r) => a + r.t[k], 0) / used.length;
  const near = used.filter(r => Math.abs(r.t.kcal - r.goal.kcal) <= r.goal.kcal * .1).length;
  const tr = trend(allWeights()), visible = tr.filter(p => p.day >= days[0] && p.day <= today());
  return h`<header class="head"><h1>Verlauf</h1>${gear()}</header><div class="stack">
  <section class="card flat"><button class="row link" data-do="week"><span class="txt"><span class="name">Wochenbericht</span><span class="s14 muted">Schnitt, beste Lebensmittel und Lücken</span></span>${icon('right')}</button></section>
  <div class="seg" role="group" aria-label="Zeitraum">${[7, 30, 90].map(n => h`<button class="${S.range === n && 'on'}" data-do="range" data-n="${n}" aria-pressed="${String(S.range === n)}">${n} Tage</button>`)}</div>
  <section class="card stack"><div class="between"><h2>Kalorien</h2><span class="s14 muted" id="bar-info">${used.length ? 'Tippe auf einen Balken' : ''}</span></div>
  ${used.length ? h`${bars(rows_)}<div class="stats"><div><b>${nf(avg('kcal'))}</b><span>kcal im Schnitt</span></div><div><b>${nf(avg('p'))} g</b><span>Protein im Schnitt</span></div><div><b>${near} von ${used.length}</b><span>Tage nah am Ziel</span></div></div><p class="s14 muted">Gezählt sind Tage mit Einträgen${full.length > 0 && ', ohne heute'}. Nah am Ziel heißt höchstens 10 % Abweichung.</p>` : h`<p class="empty">Sobald du etwas einträgst, siehst du hier deine Tage.</p>`}</section>
  <section class="card stack"><div class="between"><h2>Gewicht</h2><button class="chip" data-do="weight">Eintragen</button></div>
  ${visible.length > 1 ? h`${weightChart(visible, days)}${weightText(visible)}` : visible.length ? h`<p class="muted s15">${kg(visible[0].kg)} kg am ${dayShort(visible[0].day)}. Ab dem zweiten Wert zeichne ich eine Trendlinie.</p>` : h`<p class="empty">Trage dein Gewicht am besten morgens ein. Der Trend glättet die täglichen Schwankungen.</p>`}</section>
  ${learnedCard()}</div>`;
}
function weightText(v) {
  const a = v[0], b = v.at(-1), diff = b.trend - a.trend, n = daysBetween(a.day, b.day);
  return h`<div class="stats"><div><b>${kg(b.trend)} kg</b><span>Trend</span></div><div><b>${kg(b.kg)} kg</b><span>zuletzt gewogen</span></div><div><b>${diff > .05 ? '+' : diff < -.05 ? '−' : '±'}${kg(Math.abs(diff))} kg</b><span>Trend in ${n} ${n === 1 ? 'Tag' : 'Tagen'}</span></div></div>`;
}
const niceStep = span => [.5, 1, 2, 5, 10, 20, 100, 200, 500, 1000, 2000].find(s => span / s <= 4) || 5000;
const xLabel = d => dayDate(d).toLocaleDateString('de-DE', { day: 'numeric', month: 'numeric' });
function bars(list) {
  const W = 320, H = 150, L = 34, B = 18, max = Math.max(...list.map(r => Math.max(r.t.kcal, r.goal.kcal))) * 1.05, step = niceStep(max), y = v => H - B - v / max * (H - B - 6);
  const slot = (W - L) / list.length, w = Math.min(24, slot - (list.length > 40 ? 1 : 2)), goal = data.settings.goals.rest.kcal;
  const every = Math.ceil(list.length / 6);
  return h`<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Kalorien pro Tag">
  ${Array.from({ length: Math.floor(max / step) + 1 }, (_, i) => i * step).map(v => h`<line class="grid" x1="${L}" x2="${W}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${nf(v)}</text>`)}
  ${list.map((r, i) => { const x = L + i * slot + (slot - w) / 2, top_ = y(r.t.kcal), hh = H - B - top_, rr = Math.min(4, w / 2, hh); return h`${hh > 0 && h`<path class="bar ${r.d === today() && 'dim'}" d="M${x} ${H - B}V${top_ + rr}q0 ${-rr} ${rr} ${-rr}h${w - 2 * rr}q${rr} 0 ${rr} ${rr}V${H - B}z"/>`}${(list.length - 1 - i) % every === 0 && h`<text x="${x + w / 2}" y="${H - 3}" text-anchor="middle">${list.length === 7 ? dayDate(r.d).toLocaleDateString('de-DE', { weekday: 'short' }).slice(0, 2) : xLabel(r.d)}</text>`}<rect x="${L + i * slot}" y="0" width="${slot}" height="${H}" fill="transparent" data-do="bar" data-day="${r.d}"/>`; })}
  <line class="target" x1="${L}" x2="${W}" y1="${y(goal)}" y2="${y(goal)}"/></svg><p class="s14 muted" style="margin-top:-6px">Gestrichelt: dein Ziel am Ruhetag, ${nf(goal)} kcal</p>`;
}
function weightChart(v, days) {
  const W = 320, H = 150, L = 34, B = 18, all = v.flatMap(p => [p.kg, p.trend]), lo0 = Math.min(...all), hi0 = Math.max(...all), step = niceStep(Math.max(1, hi0 - lo0) * 1.2);
  const lo = Math.floor((lo0 - .2) / step) * step, hi = Math.ceil((hi0 + .2) / step) * step, n = days.length - 1;
  const x = d => L + 6 + daysBetween(days[0], d) / n * (W - L - 12), y = k => 6 + (hi - k) / (hi - lo) * (H - B - 12);
  const every = Math.ceil(days.length / 6);
  return h`<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Gewicht mit Trendlinie">
  ${Array.from({ length: Math.round((hi - lo) / step) + 1 }, (_, i) => lo + i * step).map(k => h`<line class="grid" x1="${L}" x2="${W}" y1="${y(k)}" y2="${y(k)}"/><text x="${L - 6}" y="${y(k) + 4}" text-anchor="end">${nf(k, 1)}</text>`)}
  ${v.map(p => h`<circle class="dot" cx="${x(p.day)}" cy="${y(p.kg)}" r="${days.length > 40 ? 2 : 3.5}"/>`)}
  <path class="trend" d="${v.map((p, i) => `${i ? 'L' : 'M'}${x(p.day).toFixed(1)} ${y(p.trend).toFixed(1)}`).join('')}"/>
  ${days.map((d, i) => (n - i) % every === 0 && h`<text x="${x(d)}" y="${H - 3}" text-anchor="middle">${xLabel(d)}</text>`)}</svg><p class="s14 muted" style="margin-top:-6px">Punkte: gewogen. Linie: Trend.</p>`;
}

// ---------- Ziele und Einstellungen ----------
function ziele() {
  const s = data.settings, g = s.goals[S.goalTab], line = (n, v, cls) => h`<div class="nut">${cls !== undefined && h`<i class="${cls}"></i>`}<dt>${n}</dt><dd>${v}</dd></div>`;
  return h`<header class="head"><h1>Ziele</h1>${gear()}</header><div class="stack">
  <div class="seg" role="group" aria-label="Tagesart"><button class="${S.goalTab === 'rest' && 'on'}" data-do="goal-tab" data-k="rest" aria-pressed="${String(S.goalTab === 'rest')}">Ruhetag</button><button class="${S.goalTab === 'train' && 'on'}" data-do="goal-tab" data-k="train" aria-pressed="${String(S.goalTab === 'train')}">Trainingstag</button></div>
  <section class="card"><div class="between" style="margin-bottom:12px"><span><span class="big" style="font-size:40px">${nf(g.kcal)}</span> <span class="muted">kcal</span></span><button class="chip" data-do="goals">Anpassen</button></div>
  ${line('Protein', `${nf(g.p)} g`, '')}${line('Kohlenhydrate', `${nf(g.c)} g`, 'c')}${line('Fett', `${nf(g.f)} g`, 'f')}${line('Ballaststoffe', `${nf(g.fib)} g`)}${line('Wasser', `${nf(s.water / 1000, 2)} l`)}</section>
  <p class="note">${S.goalTab === 'train' ? 'Gilt für pauschale Trainingstage. Trägst du ein Training mit Dauer ein, zählt stattdessen der geschätzte Verbrauch.' : 'Trainings und Aktivitäten kommen an dem Tag oben drauf.'}</p>
  <button class="btn soft" data-do="profile">${s.profile ? 'Aus Körperdaten neu berechnen' : 'Aus Körperdaten berechnen'}</button>
  <button class="btn soft" data-do="shares">Kalorien auf Mahlzeiten verteilen</button>
  </div>`;
}
function settings() {
  const s = data.settings, out = (url, text) => h`<a href="${url}" target="_blank" rel="noopener">${text}</a>`;
  return h`${backBar()}<div class="title"><h1>Einstellungen</h1></div><div class="stack">
  <p class="lab">Design</p>
  <section class="card stack"><div class="styles">${STYLES.map(([k, n]) => h`<button class="${s.style === k && 'on'}" data-do="style" data-k="${k}" aria-pressed="${String(s.style === k)}"><i class="s${k}"></i>${n}</button>`)}</div>
  <div class="colors">${COLORS.map((n, i) => h`<button class="${s.color === i + 1 && 'on'}" data-do="color" data-k="${i + 1}" aria-label="${n}" aria-pressed="${String(s.color === i + 1)}"><i style="background:${['#ff8a3d', '#4aa3ff', '#3fdc7f', '#b18cff', '#ff6470'][i]}"></i></button>`)}</div></section>
  <p class="lab">Backup</p>
  <section class="card stack"><p class="s15 muted">Deine Daten liegen nur auf diesem Gerät. Wenn du die App löschst, sind sie weg. Speichere deshalb ab und zu eine Datei, zum Beispiel in iCloud Drive. Die App erinnert dich alle 7 Tage daran.</p><p class="s15">${s.lastBackup ? `Letztes Backup: ${new Date(s.lastBackup).toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' })}` : 'Noch kein Backup'}</p>
  <div class="grid2"><button class="btn soft" data-do="backup">Sichern</button><label class="btn soft" style="position:relative">Einspielen<input type="file" accept="application/json,.json" data-in="restore" style="position:absolute;inset:0;opacity:0;width:100%;height:100%" aria-label="Backup-Datei wählen"></label></div></section>
  <p class="lab">Kamera zum Scannen</p>
  <section class="card stack s14 muted"><p>Das iPhone fragt bei einer App vom Home-Bildschirm nach jedem neuen Öffnen wieder nach der Kamera. Die App selbst kann das nicht abstellen.</p><p>Du kannst es in den iPhone-Einstellungen versuchen: „Apps“, „Safari“, „Kamera“, „Erlauben“. Dann dürfen aber alle Websites in Safari die Kamera ohne Rückfrage nutzen.</p></section>
  <p class="lab">Über die App</p>
  <section class="card stack s14 muted"><p>Eat zählt Kalorien und Nährwerte, kostenlos und ohne Konto. Alles, was du einträgst, bleibt auf diesem Gerät. Die Suche läuft auf dem Gerät. Nur beim Scannen und bei „Online suchen“ fragt die App bei Open Food Facts nach.</p><p>Der Verbrauch beim Sport ist eine Schätzung, keine medizinische Bewertung.</p><p>Version ${VERSION} · ${out('https://github.com/swayzz90/Eat', 'Quelltext')}</p></section>
  <p class="lab">Quellen und Lizenzen</p>
  <section class="card stack s14 muted"><p>Grundlebensmittel: Max Rubner-Institut (2025), ${out('https://blsdb.de', 'Bundeslebensmittelschlüssel 4.0')}, Lizenz ${out('https://creativecommons.org/licenses/by/4.0/deed.de', 'CC BY 4.0')}. Auswahl gerundet, Alltagsnamen und Portionen ergänzt.</p><p>Markenprodukte: ${out('https://de.openfoodfacts.org', 'Open Food Facts')}, Lizenz ${out('https://opendatacommons.org/licenses/odbl/1-0/', 'ODbL')}. Die Suche enthält einen Auszug mit 80.000 Produkten aus Deutschland. Ohne Gewähr.</p><p>Verbrauch beim Sport: ${out('https://pacompendium.com', 'Compendium of Physical Activities')} 2024.</p><p>Strichcode-Leser: ${out('https://github.com/Sec-ant/zxing-wasm', 'zxing-wasm')}, Lizenz MIT.</p></section></div>`;
}
const aimNow = () => data.settings.aim || data.settings.profile?.aim || 'keep';
const trainGap = () => Math.max(0, data.settings.goals.train.kcal - data.settings.goals.rest.kcal);
function goals(v) {
  v.vals ||= { ...data.settings.goals[v.k], water: data.settings.water };
  v.aim ||= aimNow();
  const f = (k, n) => h`<label class="field">${n}<input name="${k}" inputmode="numeric" value="${v.vals[k]}" data-in="goal-sum" maxlength="5" autocomplete="off"></label>`;
  return h`${backBar()}<div class="title"><h1>${v.k === 'rest' ? 'Ruhetag' : 'Trainingstag'}</h1></div><form class="form" data-form="goals" novalidate><section class="card form"><div class="grid2">${f('kcal', 'Kalorien (kcal)')}${f('p', 'Protein (g)')}</div>
  ${v.manual
    ? h`<div class="grid2">${f('f', 'Fett (g)')}${f('c', 'Kohlenhydrate (g)')}${f('fib', 'Ballaststoffe (g)')}</div><p class="s14 muted" id="goal-sum"></p><button class="btn soft" type="button" data-do="fill-carbs">Rest mit Kohlenhydraten füllen</button>`
    : h`<p class="lab">Dein Ziel</p><div class="seg" role="group" aria-label="Dein Ziel">${Object.entries(AIMS).map(([k, x]) => h`<button type="button" class="${v.aim === k && 'on'}" data-do="goal-aim" data-k="${k}" aria-pressed="${String(v.aim === k)}">${x[0]}</button>`)}</div><div id="goal-rest" aria-live="polite"></div>`}
  <button class="btn soft" type="button" data-do="goal-mode">${v.manual ? 'Den Rest berechnen lassen' : 'Alle Werte selbst festlegen'}</button></section>
  <section class="card form"><label class="field">Wasser pro Tag (ml)<input name="water" inputmode="numeric" value="${v.vals.water}" data-in="goal-sum" maxlength="5" autocomplete="off"></label></section><p class="note" id="form-error" role="alert"></p><div class="cta"><button class="btn" type="submit">Speichern</button></div></form>`;
}
// Liest die Felder mit, damit beim Umschalten nichts Getipptes verloren geht
function goalSum() {
  const v = top();
  for (const i of document.querySelectorAll('[data-form=goals] input')) v.vals[i.name] = i.value;
  const d = Object.fromEntries(Object.entries(v.vals).map(([k, x]) => [k, parse(x) || 0]));
  if (v.manual) {
    const sum = 4 * d.p + 4 * d.c + 9 * d.f;
    $('#goal-sum').textContent = `Die Makros ergeben ${nf(sum)} kcal${Math.abs(sum - d.kcal) > 60 ? `, das sind ${nf(Math.abs(sum - d.kcal))} ${sum > d.kcal ? 'mehr' : 'weniger'} als dein Ziel.` : ' und passen zum Ziel.'}`;
    return;
  }
  const g = fromProtein(d.kcal, d.p, v.aim), line = (cls, n, x) => h`<div class="nut">${cls !== null && h`<i class="${cls}"></i>`}<dt>${n}</dt><dd>${nf(x)} g</dd></div>`;
  $('#goal-rest').innerHTML = !(d.kcal && d.p) ? h`<p class="s14 muted">Trag Kalorien und Protein ein.</p>`
    : 4 * g.p + 9 * g.f > g.kcal ? h`<p class="s14 muted">So viel Protein passt nicht in diese Kalorien.</p>`
    : h`<dl>${line('c', 'Kohlenhydrate', g.c)}${line('f', 'Fett', g.f)}${line(null, 'Ballaststoffe', g.fib)}</dl>${v.k === 'rest' && h`<p class="s14 muted">Am Trainingstag sind es ${nf(g.kcal + trainGap())} kcal, das Plus kommt als Kohlenhydrate dazu.</p>`}`;
}
function profile(v) {
  const p = v.p;
  const seg = (name, list) => h`<div class="seg" role="group">${list.map(([k, n]) => h`<button type="button" class="${p[name] === k && 'on'}" data-do="pick" data-name="${name}" data-k="${k}" aria-pressed="${String(p[name] === k)}">${n}</button>`)}</div>`;
  const s = ready(p) ? suggest(p) : null;
  return h`${backBar()}<div class="title"><h1>Körperdaten</h1><span class="sub-t">Bleiben nur auf deinem Handy</span></div><div class="stack">
  <p class="lab">Dein Ziel</p>${seg('aim', Object.entries(AIMS).map(([k, x]) => [k, x[0]]))}
  <p class="lab">Rechnen für</p>${seg('sex', [['m', 'Mann'], ['w', 'Frau'], ['x', 'Mittelwert']])}
  <section class="card grid2" style="grid-template-columns:repeat(3,minmax(0,1fr))">${[['age', 'Alter'], ['height', 'Größe (cm)'], ['weight', 'Gewicht (kg)']].map(([k, n]) => h`<label class="field">${n}<input data-in="body" name="${k}" inputmode="decimal" value="${p[k] ? nf(p[k], 1) : ''}" maxlength="5" autocomplete="off"></label>`)}</section>
  <p class="lab">Dein Alltag ohne Sport</p><p class="note">Training und Schritte trägst du unter „Bewegung“ ein.</p><section class="card flat">${ACTIVITY.map(([k, n, t]) => h`<button type="button" class="row" style="width:100%;text-align:left" data-do="pick" data-name="activity" data-k="${k}" aria-pressed="${String(p.activity === k)}"><span class="txt"><span class="name">${n}</span><span class="s14 muted">${t}</span></span>${p.activity === k && icon('check')}</button>`)}</section>
  <div id="suggestion">${suggestion(s)}</div></div><div class="cta"><button class="btn" id="apply" data-do="apply-profile" ${!s && 'disabled'}>Übernehmen</button></div>`;
}
const ready = p => p.age >= 14 && p.age <= 100 && p.height >= 120 && p.height <= 230 && p.weight >= 35 && p.weight <= 300;
const suggestion = s => (s ? h`<section class="card stack"><h2>Vorschlag</h2><p><b>${nf(s.rest.kcal)} kcal</b> am Ruhetag, <b>${nf(s.train.kcal)} kcal</b> am Trainingstag</p><p class="s15 muted">${nf(s.rest.p)} g Protein (1,8 g pro kg), ${nf(s.rest.f)} g Fett, ${nf(s.rest.c)} g Kohlenhydrate. Das ist eine Schätzung nach der Mifflin-St-Jeor-Formel. Du kannst danach jeden Wert ändern.</p></section>` : h`<p class="note">Trag Alter, Größe und Gewicht ein, dann erscheint hier dein Vorschlag.</p>`);

function applyDesign() {
  const { style, color } = data.settings, r = document.documentElement;
  r.dataset.style = style;
  r.dataset.color = color;
  r.classList.toggle('light', style === 'C' || style === 'D');
  $('meta[name=theme-color]').content = { A: '#0b0b0d', B: '#08080a', C: '#ffffff', D: '#f1f0f2' }[style];
  try { localStorage.setItem('eat-design', JSON.stringify({ style, color })); } catch { /* privater Modus */ }
}

// ---------- Kamera ----------
let stopCam = null;
function closeCam() { stopCam?.(); stopCam = null; $('#cam').innerHTML = ''; }
async function openCam(meal_) {
  closeCam();
  $('#cam').innerHTML = h`<div class="cam" role="dialog" aria-label="Strichcode scannen"><video playsinline muted autoplay></video><div class="top"><button class="pill" data-do="cam-close">${icon('close')}&nbsp;Schließen</button><label class="pill round" style="position:relative">${icon('image')}<input type="file" accept="image/*" data-in="photo" aria-label="Strichcode aus Foto lesen" style="position:absolute;inset:0;opacity:0;width:100%"></label></div><div class="frame"></div><form class="panel" data-form="ean"><p id="cam-text" role="status">Halte den Strichcode in den Rahmen.</p><div class="in"><input type="text" name="ean" inputmode="numeric" placeholder="Nummer eintippen" aria-label="Nummer unter dem Strichcode" maxlength="13" autocomplete="off"><button class="btn soft">Suchen</button></div></form></div>`;
  $('#cam').dataset.meal = meal_;
  const video = $('#cam video');
  try {
    const stop = await startCamera(video, foundEan);
    if (video.isConnected) stopCam = stop; else stop();
  } catch (e) { const t = $('#cam-text'); if (t) t.textContent = e.message; }
}
let looking = false;
async function foundEan(ean) {
  if (looking || !$('#cam-text')) return;
  looking = true;
  const meal_ = Number($('#cam').dataset.meal), text = $('#cam-text');
  text.textContent = 'Suche das Produkt …';
  navigator.vibrate?.(40);
  try {
    const f = await F.lookup(ean);
    if (!text.isConnected) return;               // inzwischen geschlossen
    closeCam();
    if (f?.name) openFood(f, meal_);
    else {
      push({ type: 'own', back: 'Produkt', meal: meal_, pick: top()?.pick, food: { ...(f || {}), src: undefined, ean, n: f?.n || {}, portions: f?.portions || [] } });
      toast(f ? 'Das Produkt ist unvollständig. Bitte ergänze es.' : 'Noch nicht in der Datenbank. Leg es einmal an, dann kennt die App es.');
    }
  } catch (e) {
    if (text.isConnected) {
      text.textContent = e.message;
      stopCam?.(); stopCam = null;
      $('#cam input[name=ean]').value = ean;
    }
  } finally { looking = false; }
}

// ---------- Zeichnen ----------
const TABS = { heute, rezepte, verlauf, ziele }, VIEWS = { details, meal, add, food, own, quick, template, goals, profile, nutrient, week, shares, recipe, recipeForm, paste, planPick, schedule, shop, move, moveForm, workoutForm, planPaste, steps: stepsForm, settings, templateForm };
function render() {
  const v = top();
  app.className = v ? `sub${['meal', 'food', 'own', 'quick', 'template', 'goals', 'profile', 'shares', 'recipe', 'recipeForm', 'paste', 'schedule', 'moveForm', 'workoutForm', 'planPaste', 'steps', 'templateForm'].includes(v.type) ? ' has-cta' : ''}${v.type === 'meal' ? ' meal-page' : ''}` : '';
  app.innerHTML = v ? VIEWS[v.type](v) : TABS[S.tab]();
  // Auf Unterseiten gehört waagerechtes Wischen der App, sonst bricht das iPhone die Geste ab
  document.documentElement.classList.toggle('subpage', !!v);
  $('#nav').innerHTML = v ? '' : h`<nav class="nav" aria-label="Hauptmenü">${[['heute', 'home', 'Heute'], ['rezepte', 'book', 'Rezepte'], null, ['verlauf', 'chart', 'Verlauf'], ['ziele', 'goal', 'Ziele']].map(t => (t ? h`<button class="${S.tab === t[0] && 'on'}" data-do="tab" data-tab="${t[0]}" ${S.tab === t[0] && h`aria-current="page"`}>${icon(t[1])}${t[2]}</button>` : h`<button class="scan" data-do="scan" aria-label="Strichcode scannen">${icon('scan')}</button>`))}</nav>`;
  if (v?.type === 'goals') goalSum();
  if (v?.type === 'shares') shareSum();
}
const nowMeal = () => mealFor(new Date());

// ---------- Aktionen ----------
const DO = {
  back: () => pop(),
  settings: () => push({ type: 'settings', back: 'Einstellungen' }),
  tab: d => { S.tab = d.tab; if (d.tab === 'heute') S.day = today(); render(); scrollTo(0, 0); },
  day: d => { S.day = d.day; render(); },
  details: () => push({ type: 'details', back: 'Nährwerte' }),
  // Training und Bewegung
  move: () => push({ type: 'move', back: 'Bewegung' }),
  train: async () => { const y = scrollY; await setDay(S.day, { train: !dayInfo(S.day).train }); render(); scrollTo(0, y); },
  'move-new': d => push({ type: 'moveForm', back: 'Eintrag', m: newMove(d) }),
  'move-edit': d => push({ type: 'moveForm', back: 'Eintrag', m: { ...data.moves.get(d.id) } }),
  'move-quick': async d => {
    const m = await addMove(newMove({ workout: d.id }));
    render(); scrollTo(0, 0);
    toast(`${m.name} eingetragen`, 'Rückgängig', async () => { await del('moves', m.id); render(); });
  },
  'move-del': async d => {
    const m = data.moves.get(d.id);
    await del('moves', m.id);
    if (top().type === 'moveForm') pop(); else render();
    toast(`${m.name} entfernt`, 'Rückgängig', async () => { await put('moves', m); render(); });
  },
  'move-level': (d, el) => { const v = top(); v.m.level = Number(d.i); choose(el); $('#move-kcal').innerHTML = moveKcal(v.m); },
  'move-share': async d => { const y = scrollY; await set({ moveShare: Number(d.n) }); render(); scrollTo(0, y); },
  workout: d => { const w = data.workouts.get(d.id); push({ type: 'workoutForm', back: 'Training', w: w ? { ...w } : { name: '', min: 60, level: 0, exercises: [] } }); },
  'workout-level': (d, el) => { top().w.level = Number(d.i); choose(el); },
  'workout-del': async () => { const w = data.workouts.get(top().w.id); await del('workouts', w.id); pop(); toast(`${w.name} gelöscht`, 'Rückgängig', async () => { await put('workouts', w); render(); }); },
  'plan-paste': () => push({ type: 'planPaste', back: 'Plan', text: '', days: [] }),
  'plan-take': async () => {
    const { days } = top();
    if (days.some(d => !(d.min > 0))) return toast('Bei einem Tag fehlt die Dauer.');
    await put('workouts', ...days.map(({ old, ...d }, i) => ({ level: 0, id: newId(), t: Date.now() + i, ...old, ...d })));
    pop();
    toast(`${days.length} ${days.length === 1 ? 'Trainingstag' : 'Trainingstage'} übernommen`);
  },
  steps: () => push({ type: 'steps', back: 'Schritte' }),
  'steps-fill': async () => { const n = await clipSteps(); if (n !== null) $('[name=steps]').value = n; },
  'steps-paste': async () => {
    const n = await clipSteps(), day = S.day, before = dayInfo(day).steps ?? null, y = scrollY;
    if (n === null) return;
    await setDay(day, { steps: n });
    render(); scrollTo(0, y);
    toast(`${nf(n)} Schritte eingetragen`, 'Rückgängig', async () => { await setDay(day, { steps: before }); render(); });
  },
  water: async d => { await setDay(S.day, { water: Math.max(0, (dayInfo(S.day).water || 0) + Number(d.ml)) }); render(); },
  weight: async () => {
    const last = [...data.days.values()].filter(x => x.weight && x.id <= S.day).sort((a, b) => (a.id < b.id ? 1 : -1))[0]?.weight || data.settings.profile?.weight;
    const day = S.tab === 'heute' ? S.day : today(), a = await ask({ title: 'Gewicht', text: `${dayTitle(day)}, ${dayShort(day)}`, ok: 'Speichern', input: { label: 'Kilogramm', value: dayInfo(day).weight || last ? kg(dayInfo(day).weight || last) : '', mode: 'decimal' } });
    if (a === null) return;
    if (a === '') { await setDay(day, { weight: null }); return render(); }
    const w = parse(a);
    if (!w || w < 30 || w > 350) return toast('Bitte gib ein Gewicht zwischen 30 und 350 kg ein.');
    await setDay(day, { weight: Math.round(w * 10) / 10 });
    render();
  },
  meal: d => push({ type: 'meal', back: MEALS[d.meal], meal: Number(d.meal) }),
  add: d => push({ type: 'add', back: 'Suche', meal: Number(d.meal), q: '', list: F.recent().length ? 'recent' : 'back' }),
  list: d => { top().list = d.list; redraw(top()); },
  online: () => online(top()),
  scan: () => {
    if (!top() && S.tab !== 'heute') S.day = today();   // sonst landet der Scan auf einem alten, gerade nicht sichtbaren Tag
    return openCam(top() ? top().meal ?? nowMeal() : nowMeal());
  },
  'cam-close': closeCam,
  food: d => { const f = findFood(d.id); openFood(d.g && !f.lastG ? { ...f, lastG: Number(d.g) } : f, top()?.meal ?? nowMeal()); },
  'quick-add': async d => {
    const f = findFood(d.id), v = top(), g = startAmount(f);
    if (!known(f.n.kcal)) return openFood(f, v.meal);
    if (v.pick) return addIngredient(v.pick, f, g);
    const e = await addEntry(f, g, v.meal);
    toast(`${f.name}, ${nf(g, 1)} ${f.unit || 'g'} eingetragen`, 'Rückgängig', async () => { await del('entries', e.id); render(); });
  },
  // Aus „Zuletzt …“: Plus trägt dieselbe Menge ein, die Zeile öffnet das Produkt zum Ändern
  again: async d => {
    const e = data.entries.get(d.id), f = data.foods.get(e.foodId), item = f ? { ...e, name: f.name, n: { ...f.n } } : e;
    await addCopies([item], S.day, top().meal, `${item.name} eingetragen`);
    if (f) await F.remember(f, e.g);
  },
  last: d => {
    const e = data.entries.get(d.id);
    if (e.quick) return DO.again(d);
    const f = data.foods.get(e.foodId) || { id: e.foodId, src: 'own', name: e.name, unit: e.unit, n: e.n, portions: [] };
    openFood({ ...f, lastG: e.g }, top().meal);
  },
  own: () => { const v = top(); push({ type: 'own', back: 'Produkt', meal: v.meal, pick: v.pick, name: v.q?.trim() }); },
  quick: () => push({ type: 'quick', back: 'Schnelleintrag', meal: top().meal }),
  fix: () => { const v = top(); push({ type: 'own', back: 'Produkt', meal: v.meal, pick: v.pick, food: v.food }); },
  fav: async () => { const v = top(), f = data.foods.get(v.food.id) || v.food; await put('foods', { ...f, fav: !f.fav }); toast(f.fav ? 'Aus den Favoriten entfernt' : 'Zu den Favoriten hinzugefügt'); const y = scrollY; keepAmount(v); render(); scrollTo(0, y); },
  less: () => { const v = top(); v.g = Math.max(1, tidy(v.g - 10)); amountChanged(v); },
  more: () => { const v = top(); v.g = Math.min(5000, tidy(v.g + 10)); amountChanged(v); },
  'count-less': () => { const v = top(), n = v.g / v.per; if (n > 1) v.g = tidy(v.per * Math.max(1, Math.ceil(n - 1e-6) - 1)); amountChanged(v); },
  'count-more': () => { const v = top(), n = v.g / v.per; v.g = Math.min(5000, tidy(v.per * (Math.floor(n + 1e-6) + 1))); amountChanged(v); },
  // Beim Wechsel der Größe (Ei M oder L) bleibt die Anzahl stehen
  portion: d => {
    const v = top(), g = Number(d.g);
    if (d.per) { const n = v.g / v.per; v.per = g; v.g = tidy(g * (whole(n) ? Math.round(n) : 1)); } else v.g = g;
    amountChanged(v);
  },
  'set-meal': (d, el) => {
    const v = top(); v.meal = Number(d.meal);
    choose(el);
    const save = $('#save') || $('[data-do=use-template]');
    if (v.type === 'food') save.textContent = saveLabel(v);
    if (v.type === 'template') { save.textContent = `${TO_MEAL[v.meal]} hinzufügen`; save.dataset.meal = v.meal; }
  },
  save: async () => {
    const v = top();
    if (!v.g) return toast('Bitte gib eine Menge ein.');
    if (v.pick) return addIngredient(v.pick, v.food, v.g);
    if (v.entry) {
      await put('entries', { ...v.entry, g: v.g, meal: v.meal, name: v.food.name, n: { ...v.food.n }, foodId: v.food.id });
      pop();
      return toast('Gespeichert');
    }
    await addEntry(v.food, v.g, v.meal);
    home(S.day);
    toast(`${v.food.name} eingetragen`);
  },
  edit: d => {
    const e = data.entries.get(d.id);
    if (e.quick) return push({ type: 'quick', back: 'Eintrag', meal: e.meal, entry: e });
    // Der Eintrag behält seine Nährwerte, auch wenn das Produkt später geändert wurde
    const f = data.foods.get(e.foodId) || { id: e.foodId, src: 'own', portions: [] };
    openFood({ ...f, name: e.name, unit: e.unit, n: e.n }, e.meal, { entry: e });
  },
  'del-entry': d => deleteEntry(d.id),
  remove: async () => {
    const e = top().entry;
    await del('entries', e.id);
    pop();
    toast(`${e.name} gelöscht`, 'Rückgängig', async () => { await put('entries', e); render(); });
  },
  'delete-own': async () => {
    const f = top().food;
    if (!await ask({ title: 'Produkt löschen?', text: 'Bisherige Einträge bleiben erhalten.', ok: 'Löschen' })) return;
    await del('foods', f.id);
    pop(S.stack.at(-2)?.type === 'food' ? 2 : 1);
  },
  'save-template': async () => {
    const v = top(), name = await ask({ title: 'Vorlage speichern', ok: 'Speichern', input: { label: 'Name', value: `Mein ${MEALS[v.meal]}`.replace('Mein Snacks', 'Mein Snack') } });
    if (!name) return;
    await put('templates', { id: newId(), name, items: mealItems(S.day, v.meal).map(({ foodId, name: n, unit, g, n: nn, quick: q }) => ({ foodId, name: n, ...(unit ? { unit } : {}), g, n: nn, ...(q ? { quick: q } : {}) })) });
    toast('Vorlage gespeichert');
  },
  template: d => push({ type: 'template', back: 'Vorlage', id: d.id, meal: top()?.meal ?? nowMeal() }),
  'use-template': async d => {
    const t = data.templates.get(d.id), m = d.meal !== undefined ? Number(d.meal) : top()?.meal ?? nowMeal();
    const day = S.stack[0]?.type === 'template' || !S.stack.length ? today() : S.day;
    home(day);
    await addCopies(t.items, day, m, `${t.name}: ${TO_MEAL[m].replace(/^Zu/, 'zu')} hinzugefügt`);
  },
  'template-new': () => push({ type: 'templateForm', back: 'Vorlage', r: { template: true, name: '', items: [] } }),
  'template-edit': () => { const t = data.templates.get(top().id); push({ type: 'templateForm', back: 'Vorlage', r: { template: true, id: t.id, name: t.name, items: t.items.map(i => ({ ...i })) } }); },
  'delete-template': async () => { const t = data.templates.get(top().id); S.stack.pop(); await del('templates', t.id); render(); toast(`${t.name} gelöscht`, 'Rückgängig', async () => { await put('templates', t); render(); }); },
  // Rezepte
  'rec-tab': d => { S.recTab = d.k; render(); },
  'rec-src': d => { const v = top() || S, y = scrollY; v.recSrc = v.recSrc === d.k ? null : d.k; v.recF = 'all'; render(); scrollTo(0, y); },
  'rec-filter': d => { const v = top() || S; v.recF = d.k; const x = $('.tabs').scrollLeft; render(); $('.tabs').scrollLeft = x; },
  recipe: d => {
    const v = top();
    if (v?.type === 'planPick') return push({ type: 'schedule', back: 'Einplanen', id: d.id, day: v.day, meal: R.byId(d.id).meals[0] ?? 1, portions: 1 });
    push({ type: 'recipe', back: 'Rezept', id: d.id, cook: R.byId(d.id).portions });
  },
  'recipe-new': () => editRecipe(null),
  'recipe-edit': () => editRecipe(R.byId(top().id)),
  'recipe-delete': async () => {
    const r = R.byId(top().id);
    if (!await ask({ title: 'Rezept löschen?', text: 'Bisherige Einträge bleiben erhalten. Aus dem Wochenplan verschwindet es.', ok: 'Löschen' })) return;
    S.stack.pop();
    await R.remove(r.id);
    while (top() && top().food?.id === r.id) S.stack.pop();
    render();
    toast('Rezept gelöscht');
  },
  'recipe-share': () => { const r = R.byId(top().id); return share(new File([JSON.stringify(R.exportFile([r]))], `${r.name.replace(/[^\p{L}\p{N} -]/gu, '').trim() || 'rezept'}.json`, { type: 'application/json' })); },
  'rec-fav': async () => { const { id } = top(), y = scrollY, list = data.settings.favRecipes || []; await set({ favRecipes: list.includes(id) ? list.filter(x => x !== id) : [...list, id] }); render(); scrollTo(0, y); },
  cook: d => { const v = top(), y = scrollY; v.cook = Math.max(1, Math.round(v.cook + Number(d.n))); render(); scrollTo(0, y); },
  'eat-recipe': () => { const r = R.byId(top().id), v = S.stack.find(x => x.type === 'add' || x.type === 'meal'); if (!v && S.tab !== 'heute') S.day = today(); openFood(R.asFood(r), v?.meal ?? nowMeal()); },
  'draft-add': () => push({ type: 'add', back: 'Suche', pick: top().r, meal: 0, q: '', list: 'recent' }),
  'draft-paste': () => push({ type: 'paste', back: 'Liste', text: '', found: [], r: top().r }),
  'draft-del': d => { top().r.items.splice(Number(d.i), 1); const y = scrollY; render(); scrollTo(0, y); },
  'paste-take': () => { const v = top(), list = v.found.filter(x => x.food); v.r.items.push(...list.map(x => R.itemOf(x.food, x.g))); pop(); toast(`${list.length} ${list.length === 1 ? 'Zutat' : 'Zutaten'} übernommen`); },
  // Wochenplan
  'plan-move': d => { S.planWeek = addDays(weekStart(), Number(d.n)); render(); },
  'plan-add': d => push({ type: 'planPick', back: 'Rezepte', day: d.day, recQ: '', recF: 'all', recSrc: R.all().some(R.isOwn) ? 'own' : 'lib' }),
  'plan-recipe': () => push({ type: 'schedule', back: 'Einplanen', id: top().id, day: today(), meal: R.byId(top().id).meals[0] ?? 1, portions: 1 }),
  sched: d => { const v = top(), x = $('.tabs').scrollLeft; if (d.k === 'day') v.day = d.v; else v.portions = Math.max(.5, v.portions + Number(d.v)); render(); $('.tabs').scrollLeft = x; },
  'plan-save': async () => {
    const v = top(), r = R.byId(v.id);
    await put('plan', { id: newId(), day: v.day, meal: v.meal, recipe: r.id, name: r.name, portions: v.portions });
    S.stack = []; S.tab = 'rezepte'; S.recTab = 'plan'; S.planWeek = weekOf(v.day)[0];
    render(); scrollTo(0, 0);
    toast(`${r.name} für ${dayTitle(v.day)} eingeplant`);
  },
  'plan-del': async d => { const p = data.plan.get(d.id), y = scrollY; await del('plan', p.id); render(); scrollTo(0, y); toast('Aus dem Plan genommen', 'Rückgängig', async () => { await put('plan', p); render(); }); },
  'eat-plan': async d => {
    const p = data.plan.get(d.id), r = R.byId(p.recipe);
    if (!r) { await del('plan', p.id); render(); return toast('Das Rezept gibt es nicht mehr.'); }
    const f = R.asFood(r);
    if (!known(f.n.kcal)) return toast('Bei einer Zutat fehlen die Kalorien.');
    const e = await addEntry(f, Math.round(f.portions[0].g * p.portions), p.meal, p.day);
    render();
    toast(`${r.name} eingetragen`, 'Rückgängig', async () => { await del('entries', e.id); render(); });
  },
  shop: () => push({ type: 'shop', back: 'Einkaufsliste' }),
  'shop-check': async d => { const done = shopDone(), y = scrollY; await set({ shop: { week: weekStart(), done: done.includes(d.k) ? done.filter(x => x !== d.k) : [...done, d.k] } }); render(); scrollTo(0, y); },
  'shop-share': async () => {
    const done = shopDone(), text = R.shopping(shopPlans()).filter(i => !done.includes(i.key)).map(i => `${i.name}, ${amountText(i.g, i.unit)}${i.pieces ? ` (etwa ${i.pieces})` : ''}`).join('\n');
    if (navigator.share) { try { await navigator.share({ text }); } catch (e) { if (e.name !== 'AbortError') toast('Teilen hat nicht geklappt.'); } return; }
    await navigator.clipboard.writeText(text);
    toast('Liste kopiert');
  },
  nutrient: d => push({ type: 'nutrient', back: NUTRIENTS.find(x => x[0] === d.k)[1], k: d.k, per: 'portion', meal: top()?.meal }),
  per: d => { top().per = d.k; const y = scrollY; render(); scrollTo(0, y); },
  week: () => {
    // Anfang der Woche ist die letzte interessanter als die laufende
    const now = weekOf(today())[0], before = addDays(now, -7);
    push({ type: 'week', back: 'Wochenbericht', start: weekDays(now).length < 3 && weekDays(before).length ? before : now });
  },
  'week-move': d => { const v = top(); v.start = addDays(v.start, Number(d.n)); render(); },
  shares: () => push({ type: 'shares', back: 'Mahlzeiten' }),
  'use-learned': async () => {
    const r = learned(), { goals: old, learned: when } = data.settings, y = scrollY;
    if (!r.next) return;
    await set({ goals: r.next, goalsSet: true, learned: today() });
    render(); scrollTo(0, y);
    toast('Ziele angepasst', 'Rückgängig', async () => { await set({ goals: old, learned: when }); render(); scrollTo(0, y); });
  },
  range: d => { S.range = Number(d.n); render(); },
  bar: d => { const t = total(entriesOf(d.day)).sum; $('#bar-info').textContent = `${xLabel(d.day)}: ${nf(t.kcal)} kcal, ${nf(t.p)} g Protein`; },
  'goal-tab': d => { S.goalTab = d.k; render(); },
  goals: () => push({ type: 'goals', back: 'Ziele', k: S.goalTab, manual: data.settings.manualGoals }),
  'goal-aim': d => { const y = scrollY; top().aim = d.k; render(); scrollTo(0, y); },
  'goal-mode': () => {
    const v = top(), y = scrollY;
    // Beim Wechsel zu "selbst festlegen" mit den berechneten Werten weitermachen
    if (!v.manual && parse(v.vals.kcal) && parse(v.vals.p)) { const { f, c, fib } = fromProtein(parse(v.vals.kcal), parse(v.vals.p), v.aim); Object.assign(v.vals, { f, c, fib }); }
    v.manual = !v.manual;
    render();
    scrollTo(0, y);
  },
  'fill-carbs': () => { const f = $('[data-form=goals]'); f.c.value = carbsFor(parse(f.kcal.value) || 0, parse(f.p.value) || 0, parse(f.f.value) || 0); goalSum(); },
  profile: () => push({ type: 'profile', back: 'Körperdaten', p: { sex: 'x', activity: 1.6, ...data.settings.profile, aim: aimNow() } }),
  pick: d => { const v = top(), y = scrollY; v.p[d.name] = d.name === 'activity' ? Number(d.k) : d.k; render(); scrollTo(0, y); },
  'apply-profile': async () => {
    const p = top().p;
    await set({ profile: p, aim: p.aim, goals: suggest(p), goalsSet: true, manualGoals: false });
    if (!dayInfo(today()).weight) await setDay(today(), { weight: p.weight });
    S.stack.pop();
    render();
    scrollTo(0, 0);
    toast('Ziele übernommen');
  },
  style: d => design({ style: d.k }),
  color: d => design({ color: Number(d.k) }),
  backup,
};
function addIngredient(r, f, g) {
  r.items.push(R.itemOf(f, g));
  while (!['recipeForm', 'templateForm'].includes(top().type)) S.stack.pop();
  render();
  scrollTo(0, top().scroll || 0);
  toast(`${f.name} hinzugefügt`);
}
const choose = el => el.parentElement.querySelectorAll('button').forEach(b => { b.classList.toggle('on', b === el); b.setAttribute('aria-pressed', b === el); });
const tidy = x => Math.round(x * 10) / 10;
const keepAmount = v => { const g = parse($('#amount')?.value); if (g) v.g = g; };
async function design(change) { const y = scrollY; await set(change); applyDesign(); render(); scrollTo(0, y); }

async function online(v) {
  if (v.busy || !v.q.trim()) return;
  const q = v.q;
  v.busy = true; v.error = null;
  redraw(v);
  let list = null, error = null;
  try { list = await F.searchOnline(q); } catch (e) { error = e.message; }
  v.busy = false;
  if (v.q === q) { v.online = list; v.error = error; }
  if (top() === v) redraw(v);
}

// Datei teilen, sonst herunterladen. Liefert false, wenn abgebrochen wurde.
async function share(file) {
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return true; } catch (e) { if (e.name !== 'AbortError') toast('Teilen hat nicht geklappt.'); return false; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file); a.download = file.name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  return true;
}
async function backup() {
  if (!await share(new File([JSON.stringify(exportAll())], `eat-backup-${today()}.json`, { type: 'application/json' }))) return;
  await set({ lastBackup: new Date().toISOString() });
  render();
  toast('Backup erstellt');
}

// Eingaben, die sofort wirken
const IN = {
  day: el => { if (el.value) { S.day = el.value; render(); } },
  q: el => { const v = top(); v.q = el.value; v.online = null; v.error = null; redraw(v); },
  amount: el => { const v = top(), g = parse(el.value); v.g = g && g <= 5000 ? g : 0; amountChanged(v, 'amount'); },
  count: el => { const v = top(), g = tidy((parse(el.value) || 0) * v.per); v.g = g <= 5000 ? g : 0; amountChanged(v, 'count'); },
  'copy-meal': async el => { if (!el.value) return; const day = el.value, m = Number(el.dataset.meal), items = mealItems(S.day, m); el.value = ''; await addCopies(items, day, m, `Kopiert auf ${dayShort(day)}`); },
  'rec-q': el => { const v = top() || S; v.recQ = el.value; $('#recipes').innerHTML = recipeRows(v); },
  draft: el => {
    const v = top();
    if (el.name === 'steps') v.steps = el.value;
    else v.r[el.name] = ['portions', 'minutes', 'weight'].includes(el.name) ? parse(el.value) : el.value;
    if (el.name === 'portions') $('#draft-sum').innerHTML = draftSum(v.r);
  },
  'draft-g': el => { const v = top(); v.r.items[el.dataset.i].g = parse(el.value) || 0; $('#draft-sum').innerHTML = draftSum(v.r); },
  paste: el => { const v = top(); v.text = el.value; v.found = R.parseText(v.text); $('#found').innerHTML = pasted(v); $('#take').disabled = !v.found.some(x => x.food); },
  move: el => {
    const { m } = top();
    m[el.name] = el.name === 'time' ? el.value : parse(el.value);
    $('#move-kcal').innerHTML = moveKcal(m);
  },
  'plan-text': el => {
    const v = top();
    v.text = el.value;
    v.days = parsePlan(v.text).map(d => { const old = sameWorkout(d); return { ...d, min: old?.min || guessMinutes(d.exercises), old }; });
    $('#found').innerHTML = planFound(v);
    $('#take').disabled = !v.days.length;
  },
  'plan-min': el => { top().days[el.dataset.i].min = parse(el.value); },
  'recipe-file': async el => {
    const file = el.files[0];
    el.value = '';
    if (!file) return;
    let list;
    try { list = R.readFile(await file.text()); } catch (e) { return ask({ title: 'Das hat nicht geklappt', text: e.message, ok: 'Okay', cancel: null }); }
    await put('recipes', ...list);
    render();
    toast(`${list.length} ${list.length === 1 ? 'Rezept' : 'Rezepte'} übernommen`);
  },
  'goal-sum': goalSum,
  'share-sum': shareSum,
  body: el => { const v = top(); v.p[el.name] = parse(el.value); const ok = ready(v.p); $('#suggestion').innerHTML = suggestion(ok && suggest(v.p)); $('#apply').disabled = !ok; },
  photo: async el => {
    const file = el.files[0], text = $('#cam-text');
    if (!file) return;
    text.textContent = 'Lese das Foto …';
    let code = null;
    try { code = await readPhoto(file); } catch { /* unlesbares Bild, gleiche Meldung */ }
    if (code) foundEan(code); else if (text.isConnected) text.textContent = 'Auf dem Foto ist kein Strichcode lesbar. Versuch es näher und gerade von vorn.';
    el.value = '';
  },
  restore: async el => {
    const file = el.files[0];
    el.value = '';
    if (!file) return;
    let b;
    try { b = readBackup(await file.text()); } catch (e) { return ask({ title: 'Das hat nicht geklappt', text: e.message, ok: 'Okay', cancel: null }); }
    if (!await ask({ title: 'Backup einspielen?', text: `Die Datei vom ${new Date(b.date).toLocaleDateString('de-DE')} enthält ${b.entries.length} Einträge. Sie ersetzt alles, was jetzt in der App steht (${data.entries.size} Einträge).`, ok: 'Ersetzen' })) return;
    await importAll(b);
    applyDesign();
    render();
    toast('Backup eingespielt');
  },
};
const CHANGE_ONLY = new Set(['day', 'copy-meal', 'photo', 'restore', 'recipe-file']);
const FORM = {
  online: () => { document.activeElement?.blur(); online(top()); },
  own: f => saveOwn(f, top()),
  quick: f => saveQuick(f, top()),
  recipe: () => saveRecipe(top()),
  template: async () => {
    const { r } = top(), fail = t => { $('#form-error').textContent = t; };
    if (!r.name.trim()) return fail('Bitte gib einen Namen ein.');
    if (!r.items.length) return fail('Bitte füge mindestens ein Lebensmittel hinzu.');
    if (r.items.some(i => !(i.g > 0))) return fail('Bei einem Lebensmittel fehlt die Menge.');
    await put('templates', { id: r.id || newId(), name: r.name.trim(), items: r.items });
    pop();
    toast('Vorlage gespeichert');
  },
  move: async () => {
    const { m } = top(), fail = t => { $('#form-error').textContent = t; };
    if (!(m.min > 0 && m.min <= 720)) return fail('Bitte gib eine Dauer zwischen 1 und 720 Minuten ein.');
    await addMove({ ...m, min: Math.round(m.min), own: m.own ? Math.round(m.own) : null });
    pop();
    scrollTo(0, 0);
    toast(m.id ? 'Gespeichert' : `${m.name} eingetragen`);
  },
  workout: async f => {
    const { w } = top(), name = f.name.value.trim(), min = parse(f.min.value), fail = t => { $('#form-error').textContent = t; };
    if (!name) return fail('Bitte gib einen Namen ein.');
    if (!(min > 0 && min <= 720)) return fail('Bitte gib eine Dauer zwischen 1 und 720 Minuten ein.');
    await put('workouts', { ...w, id: w.id || newId(), t: w.t || Date.now(), name, min: Math.round(min) });
    pop();
    toast('Training gespeichert');
  },
  steps: async f => {
    const text = f.steps.value.trim(), n = text ? parseSteps(text) : null, base = parseSteps(f.base.value);
    if ((text && n === null) || base === null) { $('#form-error').textContent = 'Bitte gib eine Zahl bis 100.000 ein.'; return; }
    await setDay(S.day, { steps: n });
    if (base !== stepBase()) await set({ baseSteps: base });
    pop();
    toast('Gespeichert');
  },
  goals: async f => {
    const v = top(), old = data.settings.goals, water = parse(f.water.value), kcal = parse(f.kcal.value), p = parse(f.p.value);
    const fail = text => { $('#form-error').textContent = text; };
    if (!(kcal >= 800 && kcal <= 8000)) return fail('Die Kalorien sollten zwischen 800 und 8.000 liegen.');
    const g = v.manual ? { kcal, p, c: parse(f.c.value), f: parse(f.f.value), fib: parse(f.fib.value) } : fromProtein(kcal, p || 0, v.aim);
    if (![g.p, g.c, g.f, g.fib, water].every(x => x > 0) || (!v.manual && 4 * g.p + 9 * g.f > kcal)) return fail(v.manual || !(p > 0) ? 'Bitte fülle alle Felder mit Werten über 0 aus.' : 'So viel Protein passt nicht in diese Kalorien.');
    const next = { ...old, [v.k]: g };
    // Berechnet gilt ein Ruhetag auch für den Trainingstag: gleiches Protein und Fett, das Plus als Kohlenhydrate
    if (!v.manual && v.k === 'rest') next.train = { ...g, kcal: kcal + trainGap(), c: carbsFor(kcal + trainGap(), g.p, g.f) };
    await set({ goals: next, water, goalsSet: true, manualGoals: v.manual, ...(v.manual ? {} : { aim: v.aim }) });
    pop();
    toast('Ziele gespeichert');
  },
  shares: async () => {
    const s = readShares();
    if (s.reduce((a, b) => a + b, 0) !== 100) { $('#form-error').textContent = 'Die vier Werte müssen zusammen 100 ergeben.'; return; }
    await set({ shares: s });
    pop();
    toast('Gespeichert');
  },
  ean: f => {
    const code = f.ean.value.replace(/\D/g, '');
    if (!validEan(code)) { $('#cam-text').textContent = 'Diese Nummer stimmt nicht. Es sind 8, 12 oder 13 Ziffern.'; return; }
    document.activeElement?.blur();
    stopCam?.(); stopCam = null;
    foundEan(code);
  },
};

async function deleteEntry(id) {
  const e = data.entries.get(id);
  if (!e) return;
  await del('entries', id);
  render();
  toast(`${e.name} gelöscht`, 'Rückgängig', async () => { await put('entries', e); render(); });
}

// Schreibfehler (zum Beispiel voller Speicher) nie still verschlucken
const guard = p => Promise.resolve(p).catch(e => { console.error(e); toast('Das konnte nicht gespeichert werden.'); });
document.addEventListener('click', e => { const el = e.target.closest('[data-do]'); if (el && !el.disabled) guard(DO[el.dataset.do](el.dataset, el)); });
document.addEventListener('input', e => { const k = e.target.dataset?.in; if (k && !CHANGE_ONLY.has(k)) IN[k](e.target); });
document.addEventListener('change', e => { const k = e.target.dataset?.in; if (CHANGE_ONLY.has(k)) guard(IN[k](e.target)); });
document.addEventListener('submit', e => { const k = e.target.dataset.form; if (k) { e.preventDefault(); guard(FORM[k](e.target)); } });
const AMOUNTS = ['amount', 'count'];
document.addEventListener('focusin', e => { if (AMOUNTS.includes(e.target.id)) e.target.select(); });
document.addEventListener('focusout', e => { if (AMOUNTS.includes(e.target.id) && top()?.type === 'food') { const v = top(); if (!v.g) { v.g = v.per || startAmount(v.food); amountChanged(v); } } });

// Woche wischen
let sx = null, sy;
document.addEventListener('touchstart', e => { sx = e.target.closest?.('#week') ? e.touches[0].clientX : null; sy = e.touches[0].clientY; }, { passive: true });
document.addEventListener('touchend', e => {
  if (sx === null) return;
  const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
  if (Math.abs(dx) > 50 && Math.abs(dx) > 2 * Math.abs(dy)) { S.day = addDays(S.day, dx < 0 ? 7 : -7); render(); }
});

// Vom linken Rand nach rechts wischen geht eine Seite zurück, wie auf dem iPhone. Die Seite folgt dem Finger.
// Eine Web-App auf dem Home-Bildschirm hat diese Geste nicht von selbst.
let swipe = null;
function slide(x, ease) {
  const cam = $('.cam'), cta = $('.cta');
  for (const [el, prop] of cam ? [[cam, 'translate']] : [[app, 'left'], [cta, 'translate']]) {
    if (!el) continue;
    el.style.transition = ease ? `${prop} .18s ease-out` : '';
    el.style[prop] = x ? `${x}px` : '';
  }
}
document.addEventListener('touchstart', e => {
  const t = e.touches[0];
  swipe = e.touches.length === 1 && t.clientX <= 30 && (S.stack.length || $('.cam')) && !$('#ask').open ? { x: t.clientX, y: t.clientY, dx: 0, speed: 0, time: e.timeStamp, on: false } : null;
}, { passive: true });
document.addEventListener('touchmove', e => {
  if (!swipe) return;
  const dx = e.touches[0].clientX - swipe.x, dy = Math.abs(e.touches[0].clientY - swipe.y);
  if (!swipe.on && dy > 10 && dy > dx) { swipe = null; return; }          // senkrecht, also normales Scrollen
  // Die Geste sofort beanspruchen. Wartet man damit, scrollt das iPhone selbst und meldet nur noch einen Abbruch.
  if (dx > 0 && dx >= dy && e.cancelable) e.preventDefault();
  if (dx > 10) swipe.on = true;
  if (!swipe.on) return;
  const now = Math.max(0, dx);
  swipe.speed = (now - swipe.dx) / Math.max(1, e.timeStamp - swipe.time);
  swipe.dx = now;
  swipe.time = e.timeStamp;
  slide(now);
}, { passive: false });
function swipeEnd() {
  const s = swipe;
  swipe = null;
  if (!s?.on) return;
  // Ein Viertel der Breite reicht, oder ein kurzer Schnipser. Auch ein Abbruch durch das System zählt.
  const go = s.dx > Math.min(90, innerWidth * .25) || (s.dx > 30 && s.speed > .3);
  slide(go ? innerWidth : 0, true);
  setTimeout(() => {
    const cam = $('.cam');
    slide(0);
    if (!go) return;
    if (cam) closeCam(); else if (S.stack.length) pop();
  }, 180);
}
document.addEventListener('touchend', swipeEnd);
document.addEventListener('touchcancel', swipeEnd);

// Eintrag einer Mahlzeit nach links wischen zeigt „Löschen“, weit gewischt löscht sofort, wie in iPhone-Listen
const OPEN = 96;
let openRow = null, drag = null, dragged = 0;
function setRow(el, x, ease) {
  el.classList.toggle('ease', !!ease);
  el.querySelector('.main').style.transform = x ? `translateX(${-x}px)` : '';
  const button = el.querySelector('.del');
  button.style.width = x ? `${Math.max(0, x - 8)}px` : '';
  button.style.visibility = x ? 'visible' : '';
}
document.addEventListener('pointerdown', () => { dragged = 0; });
document.addEventListener('touchstart', e => {
  const el = e.target.closest?.('.row.swipe'), t = e.touches[0];
  if (openRow && openRow !== el) { setRow(openRow, 0, true); openRow = null; }
  // Der linke Rand bleibt dem Zurückwischen
  drag = el && e.touches.length === 1 && t.clientX > 30 ? { el, x: t.clientX, y: t.clientY, from: el === openRow ? OPEN : 0, now: 0, on: false } : null;
}, { passive: true });
document.addEventListener('touchmove', e => {
  if (!drag) return;
  const left = drag.x - e.touches[0].clientX, dy = Math.abs(e.touches[0].clientY - drag.y);
  if (!drag.on) {
    if (dy > 10 && dy > Math.abs(left)) { drag = null; return; }          // senkrecht, also normales Scrollen
    if (!drag.from && left <= 0) return;
    if (Math.abs(left) >= dy && e.cancelable) e.preventDefault();
    if (Math.abs(left) <= 10) return;
    drag.on = true;
  }
  if (e.cancelable) e.preventDefault();
  drag.now = Math.max(0, Math.min(drag.el.clientWidth, drag.from + left));
  setRow(drag.el, drag.now);
}, { passive: false });
function dragEnd(e) {
  const d = drag;
  drag = null;
  if (!d?.on) return;
  dragged = e.timeStamp;
  const width = d.el.clientWidth;
  if (e.type === 'touchend' && d.now > width * .6) { openRow = null; setRow(d.el, width, true); return guard(deleteEntry(d.el.dataset.swipe)); }
  openRow = d.now > OPEN / 2 ? d.el : null;
  setRow(d.el, openRow ? OPEN : 0, true);
}
document.addEventListener('touchend', dragEnd);
document.addEventListener('touchcancel', dragEnd);
// Das Wischen selbst öffnet nichts, und ein Tipp auf die offene Zeile schließt sie nur
document.addEventListener('click', e => {
  const el = e.target.closest('.row.swipe');
  if (!el) return;
  const fromDrag = dragged && e.timeStamp - dragged < 400;
  if (!fromDrag && (el !== openRow || e.target.closest('.del'))) return;
  e.stopPropagation();
  e.preventDefault();
  if (!fromDrag) { setRow(el, 0, true); openRow = null; }
}, true);

// Über Mitternacht offen geblieben: beim Zurückkommen auf den neuen Tag springen
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return closeCam();
  if (S.lastToday !== today()) { if (S.day === S.lastToday && !S.stack.length) S.day = today(); S.lastToday = today(); if (!S.stack.length) render(); }
  remindBackup();
});

try {
  await open();
  if (!data.settings.firstUse) await set({ firstUse: today() });
  // Einmalig auf den gewählten Entwurf stellen (Glas hell, Blau). Danach gilt, was in den Einstellungen gewählt wird.
  if (!data.settings.look9) await set({ style: 'D', color: 2, look9: true });
  applyDesign();
  render();
  remindBackup();
  F.loadBls().then(() => { if (top()?.type === 'add') redraw(top()); }).catch(() => toast('Die Lebensmittelliste konnte nicht geladen werden.'));
  R.loadLibrary().then(() => { if (!top() && S.tab === 'rezepte' && S.recTab === 'list') $('#recipes').innerHTML = recipeRows(S); }).catch(() => toast('Die Rezepte konnten nicht geladen werden.'));
  navigator.storage?.persist?.().catch(() => {});
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
} catch (e) {
  console.error(e);
  app.innerHTML = h`<div class="stack"><h1>Eat startet nicht</h1><p>Der Browser gibt den Speicher auf diesem Gerät nicht frei. Im privaten Modus geht das nicht. Öffne die App sonst einmal neu.</p></div>`;
}
