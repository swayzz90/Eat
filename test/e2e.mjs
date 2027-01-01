// Bedient die App in einem echten Browser in Handygröße (braucht Playwright).
// Aufruf: node test/e2e.mjs [Ordner für Bilder], mit WIDTH=320 für ein schmales Handy
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, existsSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, extname } from 'node:path';
import assert from 'node:assert/strict';
import { writeCamera } from './barcode.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const root = new URL('..', import.meta.url).pathname, shots = process.argv[2], EAN = '4056489216162';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.wasm': 'application/wasm' };
const server = createServer((q, r) => {
  const f = join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/^\/eat\//, '/').replace(/\/$/, '/index.html'));
  if (!existsSync(f) || !statSync(f).isFile()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': TYPES[extname(f)] || 'text/plain' }); r.end(readFileSync(f));
}).listen(0);
const url = `http://localhost:${server.address().port}/eat/`;
const tmp = mkdtempSync(join(tmpdir(), 'eat-')), cam = join(tmp, 'cam.y4m');
writeCamera(cam, EAN);

const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${cam}`] });
const ctx = await browser.newContext({ viewport: { width: Number(process.env.WIDTH) || 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, locale: 'de-DE', timezoneId: 'Europe/Berlin', acceptDownloads: true });
const page = await ctx.newPage(), errors = [];
page.on('pageerror', e => errors.push(String(e)));
page.on('console', m => { if (m.type() === 'error' && !/404|ERR_FAILED|INTERNET/.test(m.text())) errors.push(m.text()); });
page.setDefaultTimeout(6000);
const quark = { code: EAN, product_name: 'Magerquark', brands: 'Milbona', quantity: '500 g', product_quantity: 500, nutriments: { 'energy-kcal_100g': 67, proteins_100g: 12, carbohydrates_100g: 4.1, sugars_100g: 4.1, fat_100g: .2, 'saturated-fat_100g': .1, salt_100g: .1 } };
let offline = false;
await ctx.route(/openfoodfacts\.org/, r => {
  if (offline) return r.abort();
  const u = r.request().url(), headers = { 'access-control-allow-origin': '*' };
  if (u.includes('/search?')) return r.fulfill({ headers, json: { hits: [{ ...quark, code: '4000000099999' }, { ...quark, code: '99999999', product_name: '<img src=x onerror=alert(1)>' }] } });
  return u.includes(EAN) ? r.fulfill({ headers, json: { product: quark } }) : r.fulfill({ status: 404, headers, json: { status: 0 } });
});

const go = (name, exact = false) => page.getByRole('button', { name, exact }).first().click();
const text = () => page.locator('#app').innerText();
const has = async s => { try { await page.waitForFunction(x => document.body.innerText.includes(x), s, { timeout: 5000 }); } catch { throw new Error(`"${s}" fehlt in:\n${await text()}`); } };
const shot = async (n, full = true) => {
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert.ok(wide <= 0, `${n}: ${wide}px zu breit`);
  assert.ok(!/von 15\b|Punkten|\d Punkte?\b/.test(await page.evaluate(() => document.body.innerText)) && !(await page.locator('.pts, .score').count()), `${n}: Punkte sichtbar`);
  if (shots) { await page.waitForTimeout(450); await page.screenshot({ path: join(shots, n + '.png'), fullPage: full }); }
};
const step = async (name, f) => { try { await f(); console.log('ok  ', name); } catch (e) { console.log('FEHLER', name, '\n', e.message.slice(0, 900)); process.exitCode = 1; if (shots) await page.screenshot({ path: join(shots, 'fehler.png') }); throw e; } };

try {
  await page.goto(url);
  await step('Erster Start', async () => { await has('Willkommen bei Eat'); await shot('01-start'); });
  await step('Ziele aus Körperdaten', async () => {
    await go('Ziele einrichten'); await go('Mann', true); await go('Abnehmen');
    await page.fill('[name=age]', '30'); await page.fill('[name=height]', '180'); await page.fill('[name=weight]', '82,5');
    await has('Vorschlag'); await shot('02-koerperdaten'); await go('Übernehmen'); await has('Heute');
    assert.ok(!(await text()).includes('Willkommen'));
    await has('82,5 kg');
  });
  await step('Suchen und eintragen', async () => {
    await go('Frühstück eintragen'); await shot('03-eintragen');
    await page.fill('input[type=search]', 'haferfl'); await has('Haferflocken'); await shot('04-suche');
    await page.locator('.row .main').first().click(); await has('kcal pro 100');
    await page.fill('#amount', '65,5'); await page.locator('#amount').blur(); await go('Mehr'); assert.equal(await page.inputValue('#amount'), '75,5');
    await page.fill('#amount', '80'); await shot('05-produkt'); await go('Zum Frühstück hinzufügen'); await has('eingetragen');
    assert.match(await text(), /27\d von/);
  });
  await step('Schnell eintragen und rückgängig', async () => {
    await go('Frühstück eintragen'); await go('Backwaren'); await page.locator('.row .add').first().click(); await has('Rückgängig');
    await go('Rückgängig'); await page.waitForTimeout(150); await go('Heute');
    assert.match(await text(), /27\d von/);
  });
  await step('Markenprodukte beim Tippen', async () => {
    await go('Mittagessen eintragen'); await page.fill('input[type=search]', 'ehrmann high protein pudding'); await page.locator('#results .row', { hasText: /ehrmann/i }).first().waitFor(); await shot('07-marken');
    await page.locator('#results .row .main', { hasText: /ehrmann/i }).first().click(); await has('kcal pro 100'); await go('Suche'); await go('Heute');
  });
  await step('Online-Suche, fremder Text bleibt Text', async () => {
    await go('Mittagessen eintragen'); await page.fill('input[type=search]', 'magerquark milbona'); await page.keyboard.press('Enter');
    await has('Aus Open Food Facts'.slice(4)); await has('<img src=x'); await shot('06-online');
    await page.locator('#results .lab:text("Online bei Open Food Facts") + section .row', { hasText: 'Milbona' }).first().locator('.main').click(); await has('Open Food Facts, von Nutzern');
    await go('Ganze Packung'); await go('Favorit'); assert.equal(await page.inputValue('#amount'), '500');
    await go('Abend', true); await go('Zum Abendessen hinzufügen'); await has('335 von');
  });
  await step('Kamera liest den Strichcode', async () => {
    await page.locator('.nav .scan').click(); await page.waitForTimeout(100);
    // Das Kamerabild bleibt verdeckt, bis die Linse gewechselt hat
    assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.cam video')).opacity), '0');
    if (shots) await page.screenshot({ path: join(shots, '07-kamera.png') });
    await page.waitForFunction(() => !document.querySelector('.cam') && document.body.innerText.includes('Magerquark'), null, { timeout: 15000 });
    await has('Milbona'); await go('Heute');
  });
  await step('Ohne Kamera: Nummer eintippen, unbekanntes Produkt', async () => {
    await page.evaluate(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(Object.assign(new Error('x'), { name: 'NotAllowedError' })); });
    await page.locator('.nav .scan').click(); await has('nicht freigegeben'); await shot('08-keine-kamera', false);
    await page.fill('[name=ean]', '4006381333932'); await page.locator('.cam form button').click(); await has('stimmt nicht');
    await page.fill('[name=ean]', '4006381333931'); await page.locator('.cam form button').click(); await has('Eigenes Produkt');
  });
  await step('Eigenes Produkt speichern', async () => {
    await page.locator('[data-form=own] button[type=submit]').click(); await has('Namen ein');
    await page.fill('[name=name]', 'Proteinriegel "Test" & Co'); await page.fill('[name=kcal]', '1500'); await page.locator('[data-form=own] button[type=submit]').click(); await has('900 kcal');
    for (const [k, v] of [['kcal', '360'], ['p', '33'], ['c', '35,5'], ['f', '9'], ['pn', '1 Riegel'], ['pg', '55']]) await page.fill(`[name=${k}]`, v);
    await shot('09-eigenes'); await page.locator('[data-form=own] button[type=submit]').click(); await has('360 kcal pro 100');
    assert.equal(await page.inputValue('#amount'), '55'); await go('Snack', true); await go('Zu den Snacks hinzufügen'); await has('198 von');
  });
  await step('Schnelleintrag', async () => {
    await go('Mittagessen eintragen'); await go('Schnelleintrag'); await page.fill('[name=name]', 'Döner'); await page.fill('[name=kcal]', '650'); await page.fill('[name=p]', '30'); await shot('10-schnell');
    await page.locator('form button[type=submit]').click(); await has('650 von');
  });
  await step('Eintrag ändern und löschen', async () => {
    await page.locator('.row .main', { hasText: 'Mittagessen' }).click(); await has('Döner'); await page.locator('.row .main').first().click();
    await page.fill('[name=kcal]', '700'); await page.locator('form button[type=submit]').click(); await has('700 kcal');
    await page.locator('.row .main').first().click(); await go('Eintrag löschen'); await has('Noch nichts'); await go('Rückgängig'); await has('700 kcal'); await go('Heute');
    await page.locator('.row .main', { hasText: 'Frühstück' }).click(); await page.locator('.row .main').first().click(); await page.fill('#amount', '100'); await go('Speichern', true); await has('100 g'); await shot('11-mahlzeit');
  });
  await step('Vorlage speichern und nutzen', async () => {
    await go('Als Vorlage speichern'); await page.fill('dialog input', 'Mein Müsli'); await page.locator('dialog button', { hasText: 'Speichern' }).click(); await has('Vorlage gespeichert');
    await go('Heute'); await go('Rezepte'); await go('Vorlagen'); await has('Mein Müsli'); await shot('12-vorlagen'); await page.locator('.row .main').first().click(); await go('Snack', true); await shot('13-vorlage');
    await go('Zu den Snacks hinzufügen'); await has('zu den Snacks hinzugefügt'); await go('Rückgängig'); await has('198 von');
  });
  await step('Eigene Vorlage anlegen und ändern', async () => {
    await page.locator('.nav button').nth(1).click(); await go('Vorlagen'); await go('Neue Vorlage'); await go('Speichern', true); await has('Namen ein');
    await page.fill('[name=name]', 'Feierabend'); await go('Speichern', true); await has('mindestens ein Lebensmittel');
    await go('Lebensmittel hinzufügen'); await has('Lebensmittel wählen'); await page.fill('input[type=search]', 'banane'); await page.locator('.row .main').first().click(); await page.fill('#amount', '150'); await go('Zur Vorlage hinzufügen');
    assert.equal(await page.inputValue('[name=name]'), 'Feierabend'); assert.equal(await page.inputValue('.ing input'), '150'); await has('zusammen'); await shot('72-vorlage-neu'); await go('Speichern', true); await has('Vorlage gespeichert'); await has('Feierabend');
    await page.locator('.row .main', { hasText: 'Feierabend' }).click(); await go('Bearbeiten'); await page.fill('.ing input', '200'); await page.fill('[name=name]', 'Abends'); await go('Speichern', true); await has('200 g'); await has('Abends');
    await go('Löschen'); await has('Abends gelöscht'); await page.locator('.nav button').first().click();
  });
  await step('Wasser, Trainingstag, Gewicht', async () => {
    await go('Training und Bewegung'); await page.getByRole('checkbox', { name: 'Trainingstag ohne Angaben' }).click(); await has('pauschal für den Trainingstag'); await go('Heute');
    await go('250 ml Wasser eintragen'); await go('250 ml Wasser eintragen'); await go('250 ml weniger'); await has('0,25 von 2,5 l');
    await has('Trainingstag'); await go('Gewicht eintragen'); await page.fill('dialog input', '82,1'); await page.locator('dialog button', { hasText: 'Speichern' }).click(); await has('82,1 kg'); await shot('14-heute');
  });
  await step('Nährwerte des Tages', async () => { await page.locator('.goal .open').click(); await has('Vitamine und Mineralstoffe'); await has('mind.'); await shot('15-naehrwerte'); await go('Heute'); });
  await step('Morgen: Zuletzt-Kasten statt Vortag', async () => {
    const day = await page.evaluate(() => { const d = new Date(); d.setDate(d.getDate() + 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, 0)}-${String(d.getDate()).padStart(2, 0)}`; });
    await page.locator('.date input').fill(day); await has('Morgen'); await page.locator('.row .main', { hasText: 'Frühstück' }).click(); await has('Haferflocken'); assert.equal(await page.getByText('übernehmen').count(), 0); await page.locator('[data-do=again]').first().click(); await go('Rückgängig'); await has('Noch nichts');
    // „Zuletzt“ sitzt kurz über „Hinzufügen“, die leere Seite lässt sich nicht verschieben
    const pos = await page.evaluate(() => ({ gap: document.querySelector('.cta').getBoundingClientRect().top - document.querySelector('.card.last').getBoundingClientRect().bottom, scroll: document.documentElement.scrollHeight - innerHeight }));
    assert.ok(pos.gap >= 8 && pos.gap <= 20 && pos.scroll <= 0, JSON.stringify(pos)); await shot('48-zuletzt-unten', false);
    await go('Morgen');
  });
  await step('Verlauf mit 60 Tagen', async () => {
    await page.evaluate(async () => {
      const { data, put } = await import('./js/store.js'), { addDays, dayKey } = await import('./js/nutri.js'), t = dayKey(new Date());
      const list = [], days = [];
      for (let i = 1; i <= 60; i++) { const day = addDays(t, -i); if (i % 9 !== 4) list.push({ id: 'x' + i, day, meal: 1, name: 'Test', g: 100, t: i, n: { kcal: 2100 + 400 * Math.sin(i), p: 140 + 20 * Math.cos(i), c: 200, f: 70 } }); if (i % 2) days.push({ id: day, weight: Math.round((82.3 + i * .05 + Math.sin(i * 2) * .5) * 10) / 10 }); }
      await put('entries', ...list); await put('days', ...days);
    });
    await go('Verlauf'); await has('kcal im Schnitt'); await page.locator('[data-do=bar]').nth(3).click(); await has('g Protein'); await shot('16-verlauf-7'); await go('30 Tage'); await shot('17-verlauf-30'); await go('90 Tage'); await shot('18-verlauf-90');
  });
  await step('Wochenbericht', async () => {
    await go('Wochenbericht'); await has('Kalorien im Schnitt'); await go('Woche davor'); await shot('40-woche-davor'); await go('Woche danach');
    while (await page.getByRole('button', { name: 'Woche danach' }).isEnabled()) await go('Woche danach');
    await has('Die Woche läuft noch'); await has('besten Lebensmittel'); await shot('41-woche'); await go('Verlauf');
  });
  await step('Gelernter Verbrauch passt die Ziele an', async () => {
    await has('kcal am Tag'); await shot('42-verbrauch'); assert.match(await text(), /Gelernt aus 2\d Tagen/);
    if (await page.getByRole('button', { name: 'Ziele anpassen' }).count()) { await go('Ziele anpassen'); await has('Den nächsten Vorschlag'); await go('Rückgängig'); await has('Vorschlag für'); } else await has('passt dazu');
  });
  await step('Nährstoffe suchen', async () => {
    await page.locator('.nav button').first().click(); await go('Frühstück eintragen'); await go('Nährstoffe'); await go('Eisen'); await has('Referenzmenge pro Tag: 14 mg'); await shot('43-eisen'); await go('pro 100 kcal');
    await page.locator('.row').first().click(); await has('kcal pro 100'); await go('Eisen'); await go('Suche'); await go('Heute');
    await page.locator('.goal .open').click(); await go('Magnesium'); await has('Referenzmenge'); await go('Nährwerte'); await go('Heute');
  });
  await step('Kalorien verteilen', async () => {
    await go('Ziele', true); await go('Kalorien auf Mahlzeiten'); await page.fill('[name=s0]', '30'); await has('es müssen 100 % sein'); await go('Speichern', true); await has('zusammen 100 ergeben');
    await page.fill('[name=s2]', '28'); await has('Am Ruhetag'); await shot('44-verteilen'); await go('Speichern', true); await has('Gespeichert');
  });
  await step('Ziele aus Kalorien und Protein', async () => {
    await go('Anpassen'); await page.fill('[name=kcal]', '2600'); await page.fill('[name=p]', '170'); await go('Aufbauen'); await has('323 g'); await has('Am Trainingstag'); await shot('18-ziele-rechnen');
    await go('Speichern', true); await has('2.600'); await has('170 g'); await has('323 g');
    const g = await page.evaluate(async () => (await import('./js/store.js')).data.settings.goals);
    assert.deepEqual([g.rest.f, g.rest.c, g.train.p, g.train.f, g.train.kcal - g.rest.kcal], [70, 323, 170, 70, 300]);
  });
  await step('Ziele von Hand', async () => {
    await go('Trainingstag'); await go('Anpassen'); await go('Alle Werte selbst festlegen'); await page.fill('[name=kcal]', '3000'); await has('weniger als dein Ziel'); await go('Rest mit Kohlenhydraten'); await has('passen zum Ziel'); await shot('19-ziele-form'); await go('Speichern', true); await has('3.000'); await shot('20-ziele');
  });
  await step('Stückzahl bei Eiern', async () => {
    await page.locator('.nav button').first().click(); await go('Frühstück eintragen'); await page.fill('input[type=search]', 'ei roh'); await page.locator('.row .main', { hasText: 'Ei, roh' }).first().click();
    const both = async () => [await page.inputValue('#amount'), await page.inputValue('#count')];
    assert.deepEqual(await both(), ['53', '1']);
    await go('Ein Stück mehr'); await go('Ein Stück mehr'); assert.deepEqual(await both(), ['159', '3']);
    await go('1 Ei (L)'); assert.deepEqual(await both(), ['180', '3']);
    await go('Ein Stück weniger'); assert.deepEqual(await both(), ['120', '2']);
    await page.fill('#count', '4'); assert.equal(await page.inputValue('#amount'), '240');
    await page.fill('#amount', '90'); assert.equal(await page.inputValue('#count'), '1,5');
    await go('Ein Stück mehr'); assert.deepEqual(await both(), ['120', '2']);
    await page.fill('#count', ''); await page.locator('#count').blur(); assert.deepEqual(await both(), ['60', '1']);
    await page.fill('#count', '3'); await go('1 Ei (M)'); await page.locator('#count').blur(); await shot('46-stueck'); await go('Zum Frühstück hinzufügen'); await has('eingetragen');
    await page.locator('.row .main', { hasText: 'Frühstück' }).click(); await page.locator('[data-do=edit]', { hasText: 'Ei, roh' }).click(); assert.deepEqual(await both(), ['159', '3']);
    await page.locator('[data-do=remove]').click(); await go('Heute'); await go('Ziele', true);
  });
  await step('Zuletzt je Mahlzeit', async () => {
    const before = await page.evaluate(async () => {
      const { data, put } = await import('./js/store.js'), n = kcal => ({ kcal, p: 5, c: 5, f: 5 });
      const before = [...data.entries.keys()], now = Date.now();
      for (let i = 1; i <= 7; i++) await put('entries', { id: 'last' + i, day: '2026-01-0' + i, meal: 3, foodId: 'x:' + i, name: 'Snack ' + i, g: 10 * i, n: n(100), t: now + i });
      await put('entries', { id: 'last8', day: '2026-01-08', meal: 3, foodId: 'x:7', name: 'Snack 7', g: 75, n: n(100), t: now + 8 });
      return before;
    });
    await page.locator('.nav button').first().click(); await page.locator('.row .main', { hasText: 'Snacks' }).click();
    const box = page.locator('.card.last'), names = () => box.locator('.name').allInnerTexts();
    assert.deepEqual(await names(), ['Snack 7', 'Snack 6', 'Snack 5', 'Snack 4', 'Snack 3']);
    assert.ok(await box.evaluate(e => e.scrollHeight > e.clientHeight)); await shot('47-zuletzt');
    await box.getByRole('button', { name: 'Snack 5 wieder eintragen' }).click(); await has('Snack 5 eingetragen'); assert.equal((await names())[0], 'Snack 5'); await has('Rückgängig');
    await box.locator('.row .main', { hasText: 'Snack 7' }).click(); assert.equal(await page.inputValue('#amount'), '75'); await go('Zu den Snacks hinzufügen'); await has('Snack 7 eingetragen');
    await page.evaluate(async keep => { const { data, del } = await import('./js/store.js'); await del('entries', ...[...data.entries.keys()].filter(k => !keep.includes(k))); }, before);
    await go('Ziele', true);
  });
  await step('Rezepte: Bibliothek, Filter, eintragen', async () => {
    await page.locator('.nav button').nth(1).click(); await go('Rezepte', true).catch(() => {}); await page.locator('.seg button').first().click(); await has('Wähle oben'); assert.equal(await page.locator('#app .tabs').count(), 0); await shot('49-rezepte-zu');
    await go('Eigene Rezepte', true); await has('Noch keine eigenen Rezepte'); await go('Rezepte-Vorlagen', true); await has('Chili con Carne'); await shot('50-rezepte');
    // Die Filterleiste lässt sich nur seitlich bewegen
    assert.deepEqual(await page.locator('#app .tabs').evaluate(e => [e.scrollHeight - e.clientHeight, e.scrollWidth > e.clientWidth, getComputedStyle(e).overflowY]), [0, true, 'hidden']);
    await go('Vegetarisch'); assert.ok(!(await text()).includes('Chili con Carne')); await go('Alle', true); await page.fill('input[type=search]', 'linsen'); await has('Linsensuppe'); await page.locator('#recipes .row').first().click();
    await has('Zubereitung'); await shot('51-rezept'); await go('Eine Portion mehr'); await go('Favorit'); await go('Essen eintragen'); await has('Berechnet aus den Zutaten'); await go('½ Portion'); await go('Abend', true); await go('Zum Abendessen hinzufügen'); await has('eingetragen'); await has('Heute');
  });
  await step('Eigenes Rezept mit eingefügter Liste', async () => {
    await page.locator('.nav button').nth(1).click(); await page.fill('input[type=search]', ''); await go('Neues Rezept'); await page.fill('[name=name]', 'Omas Eintopf'); await page.fill('[name=portions]', '4'); await go('Speichern', true); await has('mindestens eine Zutat');
    await go('Liste einfügen'); await page.fill('textarea', '1 kg Kartoffeln\n3 Karotten\n2 EL Olivenöl\nSalz und Pfeffer\n400 g Rinderhack'); await has('wird übersprungen'); await shot('52-liste'); await go('Übernehmen'); await has('4 Zutaten übernommen');
    await go('Zutat suchen'); await page.fill('input[type=search]', 'petersilie'); await page.locator('.row .main').first().click(); assert.ok(!(await text()).includes('Zu welcher Mahlzeit')); await page.fill('#amount', '30'); await go('Zum Rezept hinzufügen');
    assert.equal(await page.inputValue('[name=name]'), 'Omas Eintopf'); await page.locator('.ing input').first().fill('800'); await page.fill('[name=steps]', 'Alles schneiden.\n\nKochen.'); await shot('53-formular'); await go('Speichern', true); await has('Rezept gespeichert'); await has('Alles schneiden.'); await has('800 g');
    await go('Bearbeiten'); await page.locator('.ing .add').last().click(); await go('Speichern', true); await has('Rezept gespeichert'); assert.ok(!(await text()).includes('Petersilie'));
  });
  await step('Wochenplan und Einkaufsliste', async () => {
    await go('Einplanen'); await go('Mehr'); await shot('54-einplanen'); await go('Abend', true); await go('Einplanen', true); await has('eingeplant'); await has('Abendessen, 1,5 Portionen');
    await page.locator('[data-do=plan-add]').last().click(); await has('Rezept wählen'); await has('Omas Eintopf'); await go('Rezepte-Vorlagen', true); await page.locator('#recipes .row', { hasText: 'Shakshuka' }).click(); await go('Mittag', true); await go('Einplanen', true); await has('Shakshuka'); await shot('55-woche');
    await go('Einkaufsliste'); await has('Kartoffeln'); await page.locator('[role=checkbox]').first().click(); await page.waitForSelector('.done'); await shot('56-einkauf'); await go('Rezepte');
    await page.locator('.nav button').first().click(); await has('Geplant: Omas Eintopf'); await page.locator('.row .main', { hasText: 'Abendessen' }).click(); await page.locator('[data-do=eat-plan]').click(); await has('Omas Eintopf eingetragen'); await page.waitForTimeout(100); assert.equal(await page.locator('[data-do=eat-plan]').count(), 0); await shot('57-geplant'); await go('Heute');
  });
  await step('Rezept-Datei einspielen und Rezept löschen', async () => {
    await page.locator('.nav button').nth(1).click(); await page.locator('.seg button').first().click(); await has('Omas Eintopf'); assert.ok(!(await page.locator('#recipes').innerText()).includes('Chili'), 'nach dem Speichern offen: eigene'); const file = { mimeType: 'application/json', name: 'r.json' };
    await page.setInputFiles('[data-in=recipe-file]', { ...file, buffer: Buffer.from('{"app":"eat"}') }); await has('keine Rezept-Datei'); await page.locator('dialog button', { hasText: 'Okay' }).click();
    await page.setInputFiles('[data-in=recipe-file]', { ...file, buffer: Buffer.from(JSON.stringify({ app: 'eat-rezepte', version: 1, rezepte: [{ name: 'Aus dem Buch', portions: 2, items: [['M713100', 500], ['F503100', 120]], steps: ['Rühren.'] }] })) }); await has('Aus dem Buch');
    await page.locator('#recipes .row', { hasText: 'Aus dem Buch' }).click(); await go('Löschen'); await page.locator('dialog button', { hasText: 'Löschen' }).click(); await has('Rezept gelöscht'); await page.waitForTimeout(100); assert.ok(!(await page.locator('#recipes').innerText()).includes('Aus dem Buch')); await shot('50-eigene'); await go('Eigene Rezepte', true); await has('Wähle oben'); await go('Ziele', true);
  });
  await step('Training: Plan einfügen, eintragen, Tagesziel', async () => {
    await page.locator('.nav button').first().click(); const goal = async () => Number((await page.locator('.goal').innerText()).match(/von ([\d.]+)/)[1].replace('.', ''));
    const rest = await page.evaluate(async () => (await import('./js/store.js')).data.settings.goals.rest.kcal);
    await go('Training und Bewegung'); await has('Dein Trainingsplan'); await shot('60-bewegung-leer'); await go('Plan einfügen');
    await page.fill('textarea', 'irgendwas'); await has('keine Trainingstage');
    await page.fill('textarea', '## Plan: PPL\n### Tag: Pull\n| # | Übung | Typ | Plan |\n| --- | --- | --- | --- |\n| 1 | Klimmzug | Körpergewicht | 4 × 6–10 |\n| 2 | Rudern | Gewicht | 4 × 8–12 |\n### Tag: Push\n| # | Übung | Typ | Plan |\n| --- | --- | --- | --- |\n| 1 | Bankdrücken | Gewicht | 5 × 5 |');
    await has('2 Übungen'); await page.locator('#found input').first().fill('75'); await shot('61-plan'); await go('Übernehmen'); await has('2 Trainingstage übernommen');
    await go('Pull eintragen'); await has('Pull eingetragen'); await has('auf dein Tagesziel');
    await go('Fußball', true); await has('Intensität'); await go('Bewegung'); await go('Inliner', true); await has('Tempo'); await page.fill('[name=min]', '45'); await go('Zügig'); await page.fill('[name=time]', '18:30'); await has('geschätzt'); await shot('62-inliner'); await go('Eintragen', true); await has('18:30 Uhr');
    await go('Pull bearbeiten'); await has('Klimmzug'); await go('Intensiv', true); await shot('63-training'); await go('Speichern', true); await has('Training gespeichert');
    await page.locator('.row .main', { hasText: 'Noch nicht eingetragen' }).click(); await page.fill('[name=steps]', '12.000'); await page.locator('summary').click(); await shot('64-schritte'); await go('Speichern', true); await has('über deinem Alltag');
    await page.evaluate(() => { navigator.clipboard.readText = async () => '13.500 Schritte'; }); await go('Einfügen', true); await has('13.500 Schritte eingetragen'); await go('Rückgängig'); await has('12.000 Schritte');
    await shot('65-bewegung'); await go('Heute'); const after = await goal(); assert.ok(after > rest + 300, `${rest} -> ${after}`); /* ersetzt den pauschalen Trainingstag */ await has('Inliner um 18:30, Pull, 12.000 Schritte'); await shot('66-heute');
    await go('Training und Bewegung'); await go('Inliner entfernen'); await has('Inliner entfernt'); await go('Heute'); assert.ok(await goal() < after); await go('Ziele', true);
  });
  await step('Eintrag nach links wischen löscht', async () => {
    const cdp = await ctx.newCDPSession(page), touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    await page.locator('.nav button').first().click(); await page.locator('.row .main', { hasText: 'Frühstück' }).click();
    const rows = page.locator('.row.swipe'), n = await rows.count(), name = await rows.first().locator('.name').innerText();
    const swipe = async part => {
      const b = await rows.first().boundingBox(), y = b.y + b.height / 2, from = b.x + b.width - 10;
      await touch('touchStart', from, y); for (let i = 1; i <= 6; i++) { await touch('touchMove', from - b.width * part * i / 6, y); await page.waitForTimeout(30); } await touch('touchEnd'); await page.waitForTimeout(350);
    };
    const button = rows.first().locator('.del');
    await swipe(.08); assert.equal(await button.isVisible(), false, 'zu kurz'); assert.equal(await page.locator('#app h1').innerText(), 'Frühstück');
    await swipe(.3); assert.ok(await button.isVisible()); await shot('73-wischen', false);
    await rows.first().locator('.main').click(); await page.waitForTimeout(300); assert.equal(await button.isVisible(), false, 'Tipp schließt'); assert.equal(await page.locator('#app h1').innerText(), 'Frühstück');
    await swipe(.3); await button.click(); await has(`${name} gelöscht`); assert.equal(await rows.count(), n - 1);
    await go('Rückgängig'); await page.waitForTimeout(200); assert.equal(await rows.count(), n);
    await swipe(.8); await has(`${name} gelöscht`); assert.equal(await rows.count(), n - 1); await go('Rückgängig'); await page.waitForTimeout(200); assert.equal(await rows.count(), n);
    await page.locator('[data-do=back]').click();
  });
  await step('Vom linken Rand wischen geht zurück', async () => {
    const cdp = await ctx.newCDPSession(page), touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' || type === 'touchCancel' ? [] : [{ x, y }] });
    const swipe = async (from, to, y = 400) => { await touch('touchStart', from, y); for (let i = 1; i <= 6; i++) { await touch('touchMove', from + (to - from) * i / 6, y); await page.waitForTimeout(40); } await touch('touchEnd'); await page.waitForTimeout(350); };
    const title = () => page.locator('#app h1').first().innerText();
    await page.locator('.nav button').first().click(); await go('Training und Bewegung'); await go('Joggen', true); assert.equal(await title(), 'Joggen');
    await swipe(150, 370); assert.equal(await title(), 'Joggen', 'Wischen mitten auf der Seite');
    await swipe(8, 60); assert.equal(await title(), 'Joggen', 'zu kurz');
    await swipe(8, 300); assert.equal(await title(), 'Bewegung');
    await swipe(8, 300); assert.equal(await title(), 'Heute');
    await swipe(8, 300); assert.equal(await title(), 'Heute');
    assert.equal(await page.evaluate(() => document.querySelector('#app').style.left), '');
    // Bricht das System die Geste ab, nachdem weit genug gezogen wurde, geht es trotzdem zurück
    await go('Einstellungen'); assert.equal(await title(), 'Einstellungen'); await shot('70-einstellungen');
    await touch('touchStart', 8, 400); for (const x of [40, 80, 130, 180]) await touch('touchMove', x, 400); await touch('touchCancel'); await page.waitForTimeout(350);
    assert.equal(await title(), 'Heute');
    await go('Ziele', true); assert.ok(!(await text()).includes('Backup')); await shot('71-ziele'); await go('Einstellungen');
  });
  await step('Backup-Erinnerung nach 7 Tagen', async () => {
    await page.locator('[data-do=back]').click(); await page.locator('.nav button').first().click(); assert.ok(!(await text()).includes('Backup'));
    const old = () => page.evaluate(async () => { const { set } = await import('./js/store.js'); await set({ firstUse: '2026-01-01', lastBackup: null, backupAsked: null }); });
    await old(); await page.reload(); await has('Backup speichern?'); await shot('72-backup-fenster', false);
    await page.locator('dialog button', { hasText: 'Später' }).click(); await page.reload(); await page.waitForTimeout(500);
    assert.equal(await page.locator('#ask[open]').count(), 0, 'nach Später erst in 7 Tagen wieder');
    await old(); await page.reload(); await has('Backup speichern?'); await page.evaluate(() => { navigator.canShare = undefined; });
    await Promise.all([page.waitForEvent('download'), page.locator('dialog button', { hasText: 'Jetzt sichern' }).click()]); await has('Backup erstellt');
    await go('Einstellungen');
  });
  await step('Backup sichern und einspielen', async () => {
    await page.evaluate(() => { navigator.canShare = undefined; });
    const [d] = await Promise.all([page.waitForEvent('download'), go('Sichern')]); const file = join(tmp, 'b.json'); await d.saveAs(file); await has('Backup erstellt');
    const n = JSON.parse(readFileSync(file)).entries.length; assert.equal(JSON.parse(readFileSync(file)).recipes.length, 1); assert.equal(JSON.parse(readFileSync(file)).workouts.length, 2);
    await page.evaluate(async () => { const { data, del } = await import('./js/store.js'); await del('entries', ...data.entries.keys()); });
    await page.setInputFiles('[data-in=restore]', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"app":"gym"}') }); await has('kein Backup dieser App'); await page.locator('dialog button', { hasText: 'Okay' }).click();
    await page.setInputFiles('[data-in=restore]', file); await has(`${n} Einträge`); await page.locator('dialog button', { hasText: 'Ersetzen' }).click(); await has('Backup eingespielt');
    assert.equal(await page.evaluate(async () => (await import('./js/store.js')).data.entries.size), n);
  });
  await step('Alle Stile und Farben', async () => {
    for (const s of ['A', 'B', 'C', 'D']) for (const c of [1, 2, 3, 4, 5]) {
      await page.locator(`[data-do=style][data-k=${s}]`).click(); await page.locator(`[data-do=color][data-k="${c}"]`).click();
      if (c === 1 || (shots && s !== 'A')) { await page.locator('[data-do=back]').click(); await page.locator('.nav button').first().click(); await shot(`30-${s}${c}`, false); if (c === 1) { await page.locator('.row .main', { hasText: 'Frühstück' }).click(); await page.locator('.row .main').first().click(); await shot(`31-${s}${c}-produkt`, false); await go('Frühstück'); await go('Heute'); } await go('Einstellungen'); }
    }
    await page.locator('[data-do=style][data-k=D]').click(); await page.locator('[data-do=color][data-k="3"]').click(); await page.waitForTimeout(100);
  });
  await step('Einmalig auf Glas hell in Blau', async () => {
    const look = () => page.evaluate(() => [document.documentElement.dataset.style, document.documentElement.dataset.color]);
    await page.evaluate(async () => { const { set } = await import('./js/store.js'); await set({ style: 'B', color: 4, look9: false }); }); await page.reload(); await has('Einstellungen').catch(() => has('Heute'));
    assert.deepEqual(await look(), ['D', '2']);
    await page.evaluate(async () => { const { set } = await import('./js/store.js'); await set({ style: 'D', color: 3 }); }); await page.reload(); await has('Heute'); assert.deepEqual(await look(), ['D', '3'], 'nur einmal');
    await page.locator('.head [data-do=settings]').click();
  });
  await step('Neustart ohne Internet', async () => {
    await page.evaluate(() => navigator.serviceWorker.ready); await page.reload(); await page.waitForTimeout(300); offline = true; server.closeAllConnections(); server.close();
    await page.reload(); await has('Heute'); assert.deepEqual(await page.evaluate(() => [document.documentElement.dataset.style, document.documentElement.dataset.color]), ['D', '3']); await has('82,1 kg');
    await go('Frühstück eintragen'); await page.fill('input[type=search]', 'banane'); await has('Banane');
    await page.fill('input[type=search]', 'milbona skyr'); await page.locator('#results .row', { hasText: /milbona/i }).first().waitFor(); /* Produktliste aus dem Speicher */
    await go('Online suchen'); await has('nicht erreichbar');
  });
  assert.deepEqual(errors, []);
  console.log('Alles in Ordnung');
} catch (e) { console.log(String(e.message).slice(0, 600), errors); process.exitCode = 1; } finally { await browser.close(); server.close(); }
