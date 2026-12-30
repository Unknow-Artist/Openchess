// Bedient die echte App. Aufruf: node tests/e2e/run.mjs <szenario> <ausgabeordner> [pfad-zur-exe]
import { _electron } from 'playwright-core';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, mkdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import assert from 'node:assert/strict';

const [scenario, out, exe] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const data = mkdtempSync(join(tmpdir(), 'openchess-'));
const errors = [];
let app, page;
async function launch() {
  app = await _electron.launch({ executablePath: exe ?? resolve('node_modules/electron/dist/electron.exe'), args: exe ? [] : ['.'], env: { ...process.env, OPENCHESS_DATA: data } });
  page = await app.firstWindow();
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.getByRole('heading', { name: 'Openchess' }).waitFor();
}
const shot = n => page.screenshot({ path: join(out, `${scenario}-${n}.png`) });
const btn = (name, exact = true) => page.getByRole('button', { name, exact });
const light = async () => { await btn('Einstellungen').click(); await page.getByRole('switch', { name: 'Dunkles Design' }).click(); await btn('Fertig').click(); };
const back1 = () => page.locator('.top .b').first().click();
let black = false;
// Zwei Bilder abwarten: Das Brett zeichnet erst im nächsten Bild
const painted = () => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
async function click(sq) {
  const board = page.locator('.split cg-board'); await board.waitFor();
  // Beim Einblenden wird das Brett kurz neu aufgebaut
  let b = null; for (let i = 0; !b && i < 40; i++) { b = await board.boundingBox(); if (!b) await page.waitForTimeout(50); }
  const c = b.width / 8;
  let x = 'abcdefgh'.indexOf(sq[0]), y = 8 - sq[1];
  if (black) { x = 7 - x; y = 7 - y; }
  await page.mouse.click(b.x + (x + .5) * c, b.y + (y + .5) * c);
  await painted();
}
const move = async m => { await click(m.slice(0, 2)); await click(m.slice(2, 4)); };
const plies = () => page.locator('.moves > span:not(.n)').count();
const myTurn = (ms = 15000) => page.getByText('Du bist am Zug').waitFor({ timeout: ms });
const query = sql => { const d = new DatabaseSync(join(data, 'openchess.db')); try { return d.prepare(sql).all(); } finally { d.close(); } };

const scenarios = {
  async hilfen() {
    await shot('menue');
    await btn('Gegen Bots').click();
    await page.locator('.foe', { hasText: 'Emil' }).click();
    await page.getByText('Hilfen', { exact: false }).first().click();
    await btn('Alles an').click();
    await shot('auswahl');
    await btn('Emil herausfordern').click();
    await move('e2e5'); assert.equal(await plies(), 0, 'ungültiger Zug angenommen');
    await move('e2e4'); await page.waitForFunction(() => document.querySelectorAll('.moves > span:not(.n)').length === 2);
    await myTurn(); await page.waitForTimeout(900);
    await btn('Hinweis geben').click(); await page.locator('square.hint').waitFor();
    await btn('Zug zeigen').click(); await painted(); assert.ok(await page.locator('.cg-shapes g, .cg-shapes line').count() > 0, 'kein Pfeil');
    await shot('partie');
    await btn('Zug zurück').click(); assert.equal(await plies(), 0);
    // Zurücknehmen, während der Gegner denkt
    await move('d2d4'); await btn('Zug zurück').click(); await page.waitForTimeout(1500); assert.equal(await plies(), 0, 'alter Zug kam noch an');
    await move('d2d4'); await myTurn(); await page.waitForTimeout(1000);
    await page.waitForFunction(() => document.querySelectorAll('.moves > span:not(.n)').length === 2);
    // App schließen und fortsetzen
    await app.close(); await launch();
    await btn('Zuletzt gespielt', false).click(); await btn('Fortsetzen').click();
    assert.equal(await plies(), 2);
    await btn('Aufgeben').click(); await page.locator('.modal').getByRole('button', { name: 'Aufgeben' }).click();
    await page.getByText('Emil hat gewonnen').waitFor(); await shot('ende');
    assert.deepEqual(query('select result, end_reason r from games').map(x => ({ ...x })), [{ result: '0-1', r: 'Aufgabe' }]);
  },
  async stockfish() {
    await btn('3 + 2').click();
    await page.locator('.foe', { hasText: 'Stockfish' }).click();
    await btn('Stockfish herausfordern').click();
    const done = () => page.getByText(/hat gewonnen|^Remis$|Du hast gewonnen/).count();
    for (let i = 0; i < 80 && !(await done()); i++) {
      await Promise.race([myTurn(20000), page.getByText(/hat gewonnen|^Remis$/).waitFor({ timeout: 20000 })]);
      if (await done()) break;
      const n = await plies();
      // Irgendeinen erlaubten Zug finden
      outer: for (const f of 'edcfbgah') for (const r of '23456718') {
        await click(f + r);
        const to = await page.evaluate(() => { const d = [...document.querySelectorAll('.split square.move-dest')].find(s => s.checkVisibility({ visibilityProperty: true }) && s.getBoundingClientRect().width); return d && { x: d.getBoundingClientRect().x + d.getBoundingClientRect().width / 2, y: d.getBoundingClientRect().y + d.getBoundingClientRect().height / 2 }; });
        if (!to) continue;
        await page.mouse.click(to.x, to.y);
        if (await page.locator('.promo').count()) await btn('Dame').click();
        break outer;
      }
      await page.waitForFunction(k => document.querySelectorAll('.moves > span:not(.n)').length > k, n);
    }
    await page.getByText('Stockfish hat gewonnen').waitFor(); await shot('matt');
    console.log('Züge:', await plies(), query('select result, end_reason from games').map(x => ({ ...x })));
    await btn('Partie analysieren').click(); await btn('Anfang').click(); await page.keyboard.press('ArrowRight');
    assert.equal(await page.locator('.moves .cur').count(), 1); await shot('nachspielen');
    await back1(); await page.getByText('Niederlage').first().waitFor(); await shot('verlauf');
  },
  async coach() {
    await btn('Mit dem Coach', false).click(); await shot('auswahl');
    await btn('Leicht').click(); await btn('Coach-Partie starten').click();
    const show = btn('Zug zeigen'), n = k => page.waitForFunction(k => document.querySelectorAll('.moves > span:not(.n)').length === k, k);
    await page.waitForFunction(() => { const b = [...document.querySelectorAll('button')].find(b => b.textContent === 'Zug zeigen'); return b && !b.disabled; });
    await shot('tipp'); await show.click(); await painted(); assert.ok(await page.locator('.cg-shapes g').count() > 0);
    await move('e2e4'); await n(2); await page.getByText('Dein Zug e4').waitFor();
    await myTurn(); await move('g1f3');
    // Je nach Antwort des Coachs kann Sf3 einen Bauern einstellen. Dann warnt er zu Recht.
    await Promise.race([n(4), btn('Trotzdem spielen').waitFor()]);
    if (await btn('Trotzdem spielen').count()) await btn('Trotzdem spielen').click();
    await n(4); await myTurn();
    // Bis zum Anfang zurück
    await btn('Zug zurück').click(); await btn('Zug zurück').click(); assert.equal(await plies(), 0); assert.ok(await btn('Zug zurück').isDisabled());
    // Vorbereitete Stellungen: Damenverlust und Patt
    await btn('Hauptmenü').click();
    const d = new DatabaseSync(join(data, 'openchess.db'));
    const add = moves => { const id = d.prepare("insert into games (started_at,player_color,opponent_id,helps) values ('2026-12-30T10:00:00Z','white','coach:leicht:400','[\"hints\",\"undo\",\"feedback\"]')").run().lastInsertRowid; moves.split(' ').forEach((m, i) => d.prepare('insert into moves values (?,?,?)').run(id, i + 1, m)); return id; };
    add('e2e3 a7a5 d1h5 a8a6 h5a5 h7h5 h2h4 a6h6 a5c7 f7f6 c7d7 e8f7 d7b7 d8d3 b7b8 d3h7 b8c8 f7g6'); add('e2e4 e7e5 d1h5 b8c6'); d.close();
    const open = async i => { await btn('Zuletzt gespielt', false).click(); await btn('Fortsetzen').nth(i).click(); await page.waitForTimeout(500); };
    await open(0); await move('h5f7'); await page.getByText('Moment, das rechne ich genauer nach').waitFor(); assert.equal(await page.getByText('Besser war').count(), 0, 'Urteil zu früh'); assert.equal(await page.locator('.mark').count(), 0); await shot('nachrechnen'); await page.getByText('Warte, Dxf7+ ist ein großer Fehler').waitFor(); await page.waitForTimeout(400); await shot('chance');
    assert.equal(await plies(), 5, 'Coach hat zu früh geantwortet');
    await btn('Zweite Chance nutzen').click(); assert.equal(await plies(), 4);
    await move('h5f7'); await btn('Trotzdem spielen').click(); await n(6); await myTurn();
    // Während der Warnung verlassen und zurückkehren
    await btn('Zug zurück').click(); await move('h5f7'); await btn('Trotzdem spielen').waitFor(); await btn('Hauptmenü').click();
    await open(0); await btn('Zweite Chance nutzen').click(); assert.equal(await plies(), 4);
    await btn('Hauptmenü').click(); await open(1);
    await move('c8e6'); await page.getByText('ist es patt').waitFor(); await shot('patt');
    await btn('Trotzdem spielen').click(); await page.getByText('Remis', { exact: true }).waitFor(); await shot('remis');
  },
  async analyse() {
    const d = new DatabaseSync(join(data, 'openchess.db'));
    const add = (moves, result, reason, color = 'white') => { const id = d.prepare("insert into games (started_at,player_color,opponent_id,result,end_reason,mined) values ('2026-12-30T10:00:00Z',?,'jonas',?,?,1)").run(color, result, reason).lastInsertRowid; moves.split(' ').forEach((m, i) => d.prepare('insert into moves values (?,?,?)').run(id, i + 1, m)); };
    const long = 'e2e4 e7e5 g1f3 b8c6 f1c4 c6d4 f3e5 d8g5 e5f7 g5g2 h1f1 g2e4 c4e2 d4f3';
    add('e2e4 e7e5', '0-1', 'Aufgabe'); add(long, '0-1', 'Matt', 'black'); add(long, '0-1', 'Matt'); d.close();
    const open = async i => { await btn('Zuletzt gespielt', false).click(); await btn('Analysieren').nth(i).click(); };
    await open(0); await page.getByText('Ich werte deine Partie aus').waitFor(); await shot('laeuft');
    // Mittendrin weggehen und weitermachen
    await page.waitForTimeout(900); await btn('Hauptmenü').click(); await open(0);
    await page.getByText('Ich werte deine Partie aus').waitFor({ state: 'detached', timeout: 30000 });
    assert.equal(query('select count(*) n from evals')[0].n, 15);
    await btn('Zum ersten wichtigen Moment').click();
    while (!(await page.getByRole('heading', { name: /4\. Sxe5/ }).count())) await btn('Nächster wichtiger Moment').click();
    await page.waitForTimeout(300); await shot('moment');
    await btn('Besseren Zug zeigen').click(); await page.waitForTimeout(300); await shot('besser');
    await btn('Gespielten Zug zeigen').click(); await page.keyboard.press('ArrowRight'); await page.getByRole('heading', { name: /4… Dg5|4…\s*Dg5/ }).waitFor();
    await page.waitForTimeout(400); assert.equal(await page.locator('.cg-shapes g[cgHash], .cg-shapes g > g').count(), 0, 'alter Pfeil bleibt stehen');
    const b = await page.locator('.curve').boundingBox();
    await page.mouse.move(b.x + b.width * 10 / 14, b.y + 40); await page.locator('.curve .tip').waitFor(); await shot('kurve');
    await page.mouse.click(b.x + b.width * 10 / 14, b.y + 40); assert.equal(await page.locator('.moves .cur').innerText().then(t => t.startsWith('Dxg2')), true);
    // Zweites Öffnen ist sofort fertig
    await back1(); await btn('Analysieren').nth(0).click(); await page.locator('.stats td strong').first().waitFor(); await page.waitForTimeout(150);
    assert.equal(await page.getByText('Ich werte deine Partie aus').count(), 0);
    // Als Schwarz und eine Partie ohne Fehler
    await btn('Hauptmenü').click(); await open(1); await page.getByText('Ich werte deine Partie aus').waitFor({ state: 'detached', timeout: 30000 }); await btn('Zum ersten wichtigen Moment').click(); await page.waitForTimeout(300); await shot('schwarz');
    await btn('Hauptmenü').click(); await open(2); await page.getByText('Keine großen Fehler').waitFor({ timeout: 15000 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  },
  async raetsel() {
    const { trail, daily } = JSON.parse(readFileSync('src/shared/puzzles.json', 'utf8'));
    const turn = () => page.getByText('Du bist am Zug').waitFor();
    const solve = async ([, fen, moves]) => {
      black = fen.split(' ')[1] === 'w'; const m = moves.split(' ');
      for (let i = 1; i < m.length; i += 2) { await turn(); await page.waitForTimeout(250); await move(m[i]); if (m[i][4]) await btn({ q: 'Dame', r: 'Turm', b: 'Läufer', n: 'Springer' }[m[i][4]]).click(); }
      await page.getByRole('heading', { name: 'Gelöst!' }).waitFor(); black = false;
    };
    await btn('Rätsel', false).first().click(); await page.waitForTimeout(400); await shot('weg');
    await btn('Rätsel lösen').click(); await turn(); await page.waitForTimeout(300); await shot('raetsel');
    // Falscher Zug geht zurück, dann Hinweis und Zug zeigen
    black = trail[0][1].split(' ')[1] === 'w';
    const legal = trail[0][2].split(' ')[1]; await click(legal.slice(0, 2));
    const other = await page.evaluate(() => { const d = [...document.querySelectorAll('.split square.move-dest')].filter(s => s.checkVisibility({ visibilityProperty: true })).map(s => s.cgKey); return d; });
    await click(other.find(k => k !== legal.slice(2, 4))); await page.getByText('Das ist es noch nicht').waitFor(); await shot('falsch'); await page.waitForTimeout(900);
    await btn('Hinweis geben').click(); await page.locator('square.hint').waitFor(); await btn('Zug zeigen').click();
    await solve(trail[0]); await page.waitForTimeout(300); await shot('geloest');
    await btn('Nächstes Rätsel').click(); await solve(trail[1]);
    // Neustart mitten in der Stufe
    await page.waitForTimeout(200); await app.close(); await launch();
    await page.getByText('Stufe 1 von 32').waitFor(); await btn('Rätsel', false).first().click(); assert.equal(await page.locator('.pips .on').count(), 2);
    await btn('Rätsel lösen').click(); await page.getByText('Rätsel 3 von 5').waitFor();
    for (const k of [2, 3, 4]) { await solve(trail[k]); if (k < 4) await btn('Nächstes Rätsel').click(); }
    await page.getByText('Stufe 1 geschafft').waitFor(); await btn('Weiter auf dem Weg').click(); await page.getByText('1 von 32 geschafft').waitFor();
    assert.deepEqual(query('select clean from solved_puzzles order by solved_at').map(r => r.clean), [0, 1, 1, 1, 1]);
    // Vorspringen, Wiederholen, Liste
    await page.locator('.step').filter({ hasText: /^10$/ }).click(); await btn('Hierher springen').click(); await page.getByText('Stufe 10, Rätsel 1 von 5').waitFor(); await solve(trail[45]);
    await back1(); await btn('Liste').click(); await shot('liste'); await page.locator('.path button').first().click(); await btn('Wiederholen').click(); await solve(trail[0]); await page.getByText('Rätsel 1 von 5').waitFor(); await btn('Nächstes Rätsel').click(); await page.getByText('Rätsel 2 von 5').waitFor();
    // Tägliche Rätsel, auch das schwere
    await back1(); const t = new Date(), day = Math.floor(Date.UTC(t.getFullYear(), t.getMonth(), t.getDate()) / 864e5) % 1000;
    await page.locator('.today button').nth(2).click(); await solve(daily[2][day]); await shot('taeglich'); await btn('Nächstes Rätsel').click(); await page.getByText('Tägliches Rätsel, Leicht').waitFor();
    await back1(); assert.equal(await page.locator('.today .good', { hasText: '✓' }).count(), 1);
    await btn('Einen Tag zurück').click(); await page.getByText('Gestern').waitFor(); assert.equal(await page.locator('.today .good', { hasText: '✓' }).count(), 0);
    // Umwandlung: Stufen 1 bis 8 bis auf ein Rätsel lösen
    await btn('Hauptmenü', false).click(); await page.waitForTimeout(200); await app.close();
    const d = new DatabaseSync(join(data, 'openchess.db')); trail.slice(0, 39).forEach(r => d.prepare("insert or ignore into solved_puzzles values (?,'x',1)").run(r[0])); d.close();
    await launch(); await btn('Rätsel', false).first().click(); await btn('Rätsel lösen').click(); await solve(trail[39]); await page.getByText('Umwandlung!').waitFor(); await page.waitForTimeout(300); await shot('umwandlung');
    await btn('Weiter auf dem Weg').click(); await page.waitForTimeout(400); await shot('weg2');
    await btn('Hauptmenü', false).click(); await light(); await btn('Rätsel', false).first().click(); await page.waitForTimeout(400); await shot('hell');
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1024, 700)); await page.waitForTimeout(400); await shot('klein');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'seitlich abgeschnitten');
    assert.ok(await page.evaluate(() => { const m = document.querySelector('.map'), r = m.getBoundingClientRect().left + m.clientWidth; return [...document.querySelectorAll('.sign')].every(x => x.getBoundingClientRect().right <= r); }), 'Kapitelname abgeschnitten');
  },
  async wiederholen() {
    const { trail } = JSON.parse(readFileSync('src/shared/puzzles.json', 'utf8'));
    const turn = () => page.getByText('Du bist am Zug').waitFor(), cards = () => query('select puzzle_id id, stage, due_on due from reviews order by puzzle_id').map(r => ({ ...r }));
    const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
    const solve = async ([, fen, moves], help) => {
      black = fen.split(' ')[1] === 'w'; const m = moves.split(' ');
      for (let i = 1; i < m.length; i += 2) { await turn(); await page.waitForTimeout(400); if (help) { await btn('Hinweis geben').click(); help = false; } await move(m[i]); if (m[i][4]) await btn({ q: 'Dame', r: 'Turm', b: 'Läufer', n: 'Springer' }[m[i][4]]).click(); }
      await page.getByRole('heading', { name: 'Gelöst!' }).waitFor(); black = false;
    };
    const dueNow = async sql => { await page.waitForTimeout(300); await app.close(); const d = new DatabaseSync(join(data, 'openchess.db')); d.exec(sql); d.close(); await launch(); };
    assert.equal(await page.locator('.duebar').count(), 0);
    await btn('Rätsel', false).first().click(); await page.getByText('kommt es hier nach zwei Tagen wieder').waitFor();
    // Eins mit Hilfe, eins sauber, eins angefangen und abgebrochen
    await btn('Rätsel lösen').click(); await solve(trail[0], true); await page.getByText('Dieses Rätsel kommt in 2 Tagen zur Wiederholung').waitFor(); await shot('gemerkt');
    await btn('Nächstes Rätsel').click(); await solve(trail[1]); assert.equal(await page.locator('.again').count(), 0);
    await btn('Nächstes Rätsel').click(); await turn(); await page.waitForTimeout(300); await btn('Hinweis geben').click(); await btn('← Rätselweg').click();
    await page.getByText('2 gemerkt. Das nächste kommt in 2 Tagen.').waitFor(); await shot('weg');
    assert.deepEqual(cards(), [trail[0][0], trail[2][0]].sort().map(id => ({ id, stage: 0, due: day(2) })));
    // Zwei Tage später
    await dueNow(`update reviews set due_on = '${day(-1)}' where puzzle_id = '${trail[0][0]}'; update reviews set due_on = '${day(0)}' where puzzle_id = '${trail[2][0]}'`);
    await page.getByText('2 Aufgaben warten auf die Wiederholung').waitFor(); await page.waitForTimeout(400); await shot('menue');
    await page.locator('.duebar').click(); await page.getByText('Wiederholung, Aufgabe 1 von 2').waitFor();
    await solve(trail[0]); await page.getByText('kommt es in 5 Tagen noch einmal').waitFor(); await btn('Nächstes Rätsel').click();
    await solve(trail[2], true); await page.getByText('kommt in 2 Tagen zur Wiederholung').waitFor(); await page.getByText('1 von 2 auf Anhieb gelöst').waitFor(); await shot('runde');
    await btn('Zum Rätselweg').click(); await page.getByText('2 gemerkt. Das nächste kommt in 2 Tagen.').waitFor();
    assert.deepEqual(cards(), [{ id: trail[0][0], stage: 1, due: day(5) }, { id: trail[2][0], stage: 0, due: day(2) }].sort((a, b) => (a.id < b.id ? -1 : 1)));
    // Letzte Stufe: danach kommt es nicht mehr. Dazu mehr als eine Runde fällig
    await dueNow(`update reviews set stage = 3, due_on = '${day(-9)}' where puzzle_id = '${trail[0][0]}'; ` + trail.slice(20, 32).map(r => `insert into reviews values ('${r[0]}', 0, '${day(-1)}')`).join(';'));
    await page.getByText('13 Aufgaben warten').waitFor(); await btn('Rätsel').first().click(); await page.getByText('Eine Runde hat höchstens 10').waitFor(); await page.waitForTimeout(400); await shot('faellig');
    await btn('Jetzt üben').click(); await page.getByText('Aufgabe 1 von 10').waitFor(); await solve(trail[0]); await page.getByText('Das sitzt.').waitFor(); assert.equal(cards().some(c => c.id === trail[0][0]), false);
    await btn('Hauptmenü').click(); await page.getByText('12 Aufgaben warten').waitFor(); await light();
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1024, 700)); await page.waitForTimeout(500); await shot('klein');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'seitlich abgeschnitten');
  },
  async partiefehler() {
    const edit = async f => { await page.waitForTimeout(300); await app.close(); const d = new DatabaseSync(join(data, 'openchess.db')); f(d); d.close(); await launch(); };
    const add = (d, at, moves, color, result) => { const id = d.prepare("insert into games (started_at,player_color,opponent_id,result,end_reason) values (?,?,'nora',?,?)").run(at, color, result, result && 'Aufgabe').lastInsertRowid; moves.split(' ').forEach((m, i) => d.prepare('insert into moves values (?,?,?)').run(id, i + 1, m)); };
    const until = async (sql, n) => { for (let i = 0; i < 200; i++) { if (query(sql)[0].n >= n) return; await page.waitForTimeout(300); } assert.fail('wartet vergeblich: ' + sql); };
    const mined = 'select count(*) n from games where mined = 1', day = n => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
    // Eine offene Partie: weiterspielen, Dame einstellen, aufgeben
    await edit(d => add(d, '2026-12-28T10:00:00Z', 'e2e4 e7e5 d1h5 b8c6', 'white', null));
    await btn('Zuletzt gespielt', false).click(); await btn('Fortsetzen').click(); await page.waitForTimeout(400); await myTurn(); await move('h5f7'); await myTurn(); await page.waitForTimeout(1800);
    assert.equal(query('select count(*) n from evals')[0].n, 0, 'rechnet während der Partie');
    await btn('Aufgeben').click(); await page.locator('.modal').getByRole('button', { name: 'Aufgeben' }).click();
    // In der Analyse steht danach, was gemerkt wurde
    await btn('Partie analysieren').click(); await page.getByText('Ein großer Fehler aus dieser Partie kommt zur Wiederholung').waitFor({ timeout: 40000 }); await shot('analyse');
    await btn('Hauptmenü').click(); assert.equal(await page.locator('.duebar').count(), 0);
    // Ältere Partie als Schwarz wird im Hauptmenü von selbst durchsucht
    await edit(d => add(d, '2026-12-27T10:00:00Z', 'e2e4 e7e5 g1f3 d8g5 f3g5 a7a6', 'black', '1-0')); await until(mined, 2);
    const rows = () => query('select m.data, r.stage, r.due_on due from mistakes m join reviews r on r.puzzle_id = m.id').map(r => ({ ...r, ...JSON.parse(r.data) }));
    const white = rows().find(r => r.played === 'h5f7'), dark = rows().find(r => r.played === 'd8g5'); assert.ok(white && dark); assert.ok(rows().every(r => r.stage === 0 && r.due === day(2)));
    await btn('Rätsel', false).first().click(); await page.getByText(/davon \d aus deinen Partien/).waitFor(); await page.waitForTimeout(400); await page.getByText('Wiederholen', { exact: true }).scrollIntoViewIfNeeded(); await shot('weg');
    // Zwei Tage später: nur diese beiden sind fällig, die weiße zuerst
    await edit(d => { d.prepare('delete from reviews where puzzle_id not in (?,?)').run(white.id, dark.id); d.prepare('update reviews set due_on = ? where puzzle_id = ?').run(day(-1), white.id); d.prepare('update reviews set due_on = ? where puzzle_id = ?').run(day(0), dark.id); });
    await page.getByText('2 Aufgaben warten').waitFor(); await page.locator('.duebar').click(); await page.getByText('Aufgabe 1 von 2').waitFor(); await page.waitForTimeout(400); await shot('frage');
    // Erst der beste Zug, später ein anderer guter
    await move(white.best); await page.getByRole('heading', { name: 'Gelöst!' }).waitFor({ timeout: 10000 }); await page.getByText('kommt sie in 5 Tagen noch einmal').waitFor(); await shot('geloest');
    await btn('Nächste Stellung').click(); await page.waitForTimeout(400); black = true;
    await move('d8g5'); await page.getByText('Das ist es noch nicht').waitFor(); await page.waitForTimeout(900);
    await btn('Hinweis geben').click(); await shot('hinweis'); await btn('Zug zeigen').click(); await move(dark.best); await page.getByText('Diese Stellung kommt in 2 Tagen').waitFor(); await page.getByText('1 von 2 auf Anhieb gelöst').waitFor(); await page.waitForTimeout(300); await shot('runde'); black = false;
    assert.deepEqual(rows().filter(r => [white.id, dark.id].includes(r.id)).map(r => [r.played, r.stage, r.due]).sort(), [['d8g5', 0, day(2)], ['h5f7', 1, day(5)]]);
    assert.equal(query('select count(*) n from solved_puzzles')[0].n, 0);
    // Letzte Stufe, dann verschwindet der Fehler ganz. Ein anderer guter Zug zählt auch
    await edit(d => d.prepare('update reviews set stage = 3, due_on = ? where puzzle_id = ?').run(day(0), dark.id));
    await page.locator('.duebar').click(); await page.waitForTimeout(400); black = true; await move(dark.best === 'b8c6' ? 'g8f6' : 'b8c6'); await page.getByText('Das sitzt.').waitFor({ timeout: 10000 }); black = false;
    await page.getByText('Dein Zug ist gut.').waitFor(); assert.equal(rows().some(r => r.id === dark.id), false);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  },
  async fortschritt() {
    const open = () => btn('Fortschritt', false).click(), big = i => page.locator('.big').nth(i).innerText();
    await page.waitForTimeout(300); await shot('menue'); await open(); await page.getByText('Noch nichts zu zeigen').waitFor(); await shot('leer'); await page.waitForTimeout(300); await app.close();
    const d = new DatabaseSync(join(data, 'openchess.db')); let n = 0;
    const add = (moves, bot, color, result) => { const id = d.prepare("insert into games (started_at,player_color,opponent_id,result,end_reason,mined) values (?,?,?,?,'Aufgabe',1)").run(`2026-12-${10 + n++}T10:00:00Z`, color, bot, result).lastInsertRowid; moves.split(' ').forEach((m, i) => d.prepare('insert into moves values (?,?,?)').run(id, i + 1, m)); };
    const queen = 'e2e4 e7e5 g1f3 b8c6 d2d4 e5d4 f3d4 d8f6 d4c6 b7c6 d1f3 f6b2', calm = 'e2e4 e7e5 g1f3 b8c6 f1b5 a7a6 b5a4 g8f6 e1g1 f8e7', drop = 'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 d2d3 g8f6 f3g5 e8g8 d1h5 f6h5';
    add(drop, 'nora', 'white', '0-1'); add(calm, 'nora', 'white', '1-0'); add(drop, 'jonas', 'white', '0-1'); add(calm, 'jonas', 'black', '0-1'); add(queen, 'emil', 'white', '1-0'); add('e2e4 e7e5', 'emil', 'white', '0-1'); add(drop, 'coach:passend:700', 'white', '0-1'); add(calm, 'mila', 'white', '1/2-1/2'); d.close();
    await launch(); await open(); await page.getByText(/Ich werte noch \d Partien aus/).waitFor(); await shot('rechnet');
    for (let i = 0; i < 100 && query('select count(*) n from evals')[0].n < 5; i++) await page.waitForTimeout(100);
    // Weggehen und wiederkommen kostet nichts
    await btn('← Hauptmenü').click(); await page.waitForTimeout(400); const had = query('select count(*) n from evals')[0].n; assert.ok(had > 0); await open();
    await page.locator('progress').waitFor({ state: 'detached', timeout: 90000 });
    await page.getByText('aus 6 Partien gegen Bots: 3 Siege, 1 Remis, 2 Niederlagen').waitFor(); await page.getByText('aus deinen letzten 7 Partien, auch mit dem Coach').waitFor();
    assert.match(await page.locator('.bars li').first().innerText(), /Figuren ungedeckt gelassen\s+[3-9]/); await shot('seite');
    const b = await page.locator('.trend').first().boundingBox(); await page.mouse.move(b.x + b.width * .6, b.y + 30); await page.getByText('gegen Jonas, 13. Dezember').waitFor(); await shot('kurve');
    await page.getByText('Alle Zahlen als Tabelle').click(); assert.equal(await page.locator('.numbers tbody tr').count(), 6); assert.equal(await page.locator('.numbers tbody tr').first().locator('td').nth(1).innerText(), (await big(0)).replace(/\D/g, ''));
    await page.evaluate(() => scrollTo(0, 1e5)); await page.waitForTimeout(200); await shot('unten');
    const elo = (await big(0)).replace(/\D/g, '');
    await btn('Jetzt üben').click(); await page.getByText('Finde die hängende Figur').waitFor(); await btn('Hauptmenü').click(); await page.waitForTimeout(400);
    // Dieselbe Zahl wie bei der Gegnerwahl, und beim zweiten Öffnen sofort fertig
    await open(); await page.locator('.bars').waitFor(); await page.waitForTimeout(200); assert.equal(await page.locator('progress').count(), 0); assert.equal((await big(0)).replace(/\D/g, ''), elo);
    await btn('← Hauptmenü').click(); await page.waitForTimeout(300); await light(); await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1024, 700)); await page.waitForTimeout(500); await shot('menue-klein');
    await open(); await page.locator('.bars').waitFor(); await page.waitForTimeout(400); await shot('klein'); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'seitlich abgeschnitten');
  },
  async aussortieren() {
    const { trail } = JSON.parse(readFileSync('src/shared/puzzles.json', 'utf8')), away = () => btn('Nicht mehr üben'), at = t => page.getByText(`Aufgabe ${t}`).waitFor();
    await page.waitForTimeout(300); await app.close();
    const d = new DatabaseSync(join(data, 'openchess.db')), own = { id: 'p:test', startedAt: '2026-12-28T10:00:00Z', opponentId: 'nora', color: 'white', prior: ['e2e4', 'e7e5', 'd1h5', 'b8c6'], played: 'h5f7', san: 'Dxf7+', text: 'Deine Dame auf f7 ist nicht gedeckt.', cp: 28, best: 'f1c4', bestSan: 'Lc4', line: ['Lc4'] };
    const game = d.prepare("insert into games (started_at,player_color,opponent_id,result,end_reason,mined) values ('2026-12-28T10:00:00Z','white','nora','0-1','Aufgabe',1)").run().lastInsertRowid;
    d.prepare('insert into mistakes values (?,?,?)').run(own.id, game, JSON.stringify(own));
    for (const [id, due] of [[own.id, '2026-12-01'], [trail[0][0], '2026-12-02'], [trail[1][0], '2026-12-03']]) d.prepare('insert into reviews values (?,0,?)').run(id, due); d.close();
    await launch(); await page.getByText('3 Aufgaben warten').waitFor(); await page.locator('.duebar').click(); await at('1 von 3'); await page.waitForTimeout(400); await shot('knopf');
    // Eigene Stellung raus, zurückholen, wieder raus
    await away().click(); await at('2 von 3'); await page.getByText('Aussortiert.').waitFor(); await page.waitForTimeout(200); await shot('raus');
    await btn('Rückgängig').click(); await at('1 von 3'); await page.getByText('Finde einen besseren Zug').waitFor(); assert.equal(await btn('Rückgängig').count(), 0); await away().click(); await at('2 von 3');
    // Rätsel lösen: Der Hinweis zum Zurückholen verschwindet, dann das letzte aussortieren
    const [, fen, moves] = trail[0]; black = fen.split(' ')[1] === 'w'; await page.getByText('Du bist am Zug').waitFor(); await page.waitForTimeout(400); await move(moves.split(' ')[1]); black = false;
    await page.getByRole('heading', { name: 'Gelöst!' }).waitFor(); assert.equal(await btn('Rückgängig').count(), 0); await btn('Nächstes Rätsel').click(); await at('3 von 3');
    await away().click(); await page.getByText('1 von 1 auf Anhieb gelöst').waitFor(); await page.waitForTimeout(200); await shot('ende');
    await btn('Zum Rätselweg').click(); await page.getByText('1 gemerkt. Das nächste kommt in 5 Tagen').waitFor(); await page.getByText('2 aussortiert.').scrollIntoViewIfNeeded(); await page.waitForTimeout(400); await shot('weg');
    const box = t => page.getByText(t).first().boundingBox(), ranks = await box('Springer'), rest = await box('bis dein Bauer umgewandelt wird'); assert.ok(rest.y >= ranks.y + ranks.height - 1, 'Fortschrittskasten überlappt');
    assert.equal(query('select count(*) n from reviews')[0].n, 3, 'Termine sollen erhalten bleiben');
    // Bleibt nach dem Neustart weg und lässt sich zurückholen
    await page.waitForTimeout(300); await app.close(); await launch(); assert.equal(await page.locator('.duebar').count(), 0);
    await btn('Rätsel', false).first().click(); await btn('Alle zurückholen').click(); await page.getByText('2 Aufgaben sind heute fällig').waitFor(); await btn('← Hauptmenü').click(); await page.getByText('2 Aufgaben warten').waitFor();
    // Alles aussortieren. In normalen Rätseln gibt es den Knopf nicht.
    await page.locator('.duebar').click(); await at('1 von 2'); await away().click(); await at('2 von 2'); await away().click(); await page.getByText('Du hast alles aussortiert.').waitFor();
    await btn('Rückgängig').click(); await at('2 von 2'); await btn('← Rätselweg').click(); await btn('Rätsel lösen').click(); await page.getByText('Du bist am Zug').waitFor(); assert.equal(await away().count(), 0);
  },
  async toene() {
    // Mitschreiben, was wirklich abgespielt wird. Die Länge verrät den Ton.
    const listen = () => page.evaluate(() => { window.heard = []; const start = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (...a) { const d = this.buffer.getChannelData(0); if (this.buffer.duration < 5) window.heard.push({ at: performance.now(), kind: { 12: 'move', 20: 'capture', 45: 'check', 50: 'right', 35: 'wrong', 100: 'win', 90: 'lose', 70: 'draw' }[Math.round(this.buffer.duration * 100)], loud: Math.max(...d) > .1, ctx: this.context }); return start.apply(this, a); }; });
    const heard = () => page.evaluate(() => window.heard.map(h => h.kind)), until = n => page.waitForFunction(k => window.heard.length >= k, n);
    // Drei Rätsel: Der Gegner schlägt, zieht ruhig, gibt Schach
    const [{ Chess }, { parseFen }, { parseUci }] = await Promise.all([import('chessops/chess'), import('chessops/fen'), import('chessops/util')]);
    const kindOf = (fen, m) => { const p = Chess.fromSetup(parseFen(fen).unwrap()).unwrap(), n = p.board.occupied.size(); p.play(parseUci(m)); return p.isCheck() ? 'check' : p.board.occupied.size() < n ? 'capture' : 'move'; };
    const { trail } = JSON.parse(readFileSync('src/shared/puzzles.json', 'utf8')), kinds = ['capture', 'move', 'check'], picks = kinds.map(k => trail.find(([, fen, m]) => kindOf(fen, m.split(' ')[0]) === k)); assert.ok(picks.every(Boolean));
    await page.waitForTimeout(300); await app.close();
    const d = new DatabaseSync(join(data, 'openchess.db')); picks.forEach((p, i) => d.prepare('insert into reviews values (?,0,?)').run(p[0], `2026-12-0${i + 1}`)); d.close();
    { const q = new DatabaseSync(join(data, 'openchess.db')); q.prepare("insert or replace into settings values ('music','false')").run(); q.close(); }
    await launch(); await listen(); await page.waitForTimeout(300); await shot('menue');
    await page.locator('.duebar').click();
    for (let i = 0; i < 3; i++) {
      await page.getByText(`Aufgabe ${i + 1} von 3`).waitFor(); await until(i + 1); await page.waitForTimeout(300); assert.deepEqual(await heard(), kinds.slice(0, i + 1)); if (i === 0) await shot('schalter');
      await btn('Nicht mehr üben').click();
    }
    await page.waitForFunction(() => window.heard.every(h => h.loud && h.ctx.state === 'running'));
    // Partie: dein Zug und die Antwort klingen, Zurücknehmen nicht. Dein Ton kommt sofort, auch wenn die Seite beschäftigt ist.
    await page.evaluate(() => { for (const k of ['mousedown', 'mouseup']) addEventListener(k, () => { if (!window.heard.length) window.up = performance.now(); }, true); });
    await btn('Hauptmenü').click(); await btn('Gegen Bots').click(); await page.locator('.foe', { hasText: 'Emil' }).click(); await page.getByText('Hilfen', { exact: false }).first().click(); await btn('Alles an').click(); await btn('Emil herausfordern').click();
    await page.evaluate(() => { window.heard = []; }); await move('e2e4'); await until(1); assert.equal((await heard())[0], 'move'); { const ms = await page.evaluate(() => window.heard[0].at - window.up); console.log(`Ton nach ${ms.toFixed(1)} ms`); assert.ok(ms < 15, `Ton erst nach ${ms} ms`); } await myTurn(); await until(2); await page.waitForTimeout(300); assert.equal((await heard()).length, 2, 'Zug klingt doppelt');
    await btn('Zug zurück').click(); await page.waitForTimeout(500); assert.equal(await plies(), 0); assert.equal((await heard()).length, 2, 'Zurücknehmen klingt');
    // Einstellungen öffnen sich über der Partie, ohne sie zu verlassen
    const sw = n => page.getByRole('switch', { name: n }), slider = () => page.getByRole('slider', { name: 'Lautstärke gesamt' }), open = () => btn('Einstellungen').click(), done = () => btn('Fertig').click();
    const db = k => query(`select value from settings where key='${k}'`)[0].value, on = async (n, v) => assert.equal(await sw(n).getAttribute('aria-checked'), String(v), n);
    await open(); await shot('partie'); await sw('Töne').click(); await on('Töne', false); await on('Soundeffekte', true); await page.keyboard.press('f'); await page.keyboard.press('Escape'); await page.locator('dialog').waitFor({ state: 'detached' });
    await page.getByText('Du bist am Zug').waitFor(); await move('d2d4'); await page.waitForFunction(() => document.querySelectorAll('.moves > span:not(.n)').length >= 2); await page.waitForTimeout(300); assert.equal((await heard()).length, 2, 'Ton trotz Schalter'); assert.equal(db('sound'), 'false');
    // Soundeffekte laufen getrennt: Aufgeben klingt, ohne Effekte nicht
    await btn('Aufgeben').click(); await page.locator('.modal').getByRole('button', { name: 'Aufgeben' }).click(); await until(3); assert.equal((await heard())[2], 'lose');
    await page.waitForTimeout(300); await app.close(); await launch(); await listen(); await open(); await on('Töne', false); await on('Soundeffekte', true); await sw('Töne').click(); await until(1); assert.deepEqual(await heard(), ['move']);
    await sw('Soundeffekte').click(); await on('Soundeffekte', false); await page.waitForTimeout(200); assert.equal((await heard()).length, 1); await sw('Soundeffekte').click(); await until(2); assert.equal((await heard())[1], 'right');
    await sw('Dunkles Design').click(); await page.waitForTimeout(250); await shot('hell'); assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'light'); await sw('Dunkles Design').click(); await done();
    // Rätsel: falscher und richtiger Zug
    const [, fen, ms] = trail[0], m = ms.split(' '); black = fen.split(' ')[1] === 'w';
    await btn('Rätsel').first().click(); await btn('Rätsel lösen').click(); await page.getByText('Du bist am Zug').waitFor(); await page.waitForTimeout(300);
    const p0 = Chess.fromSetup(parseFen(fen).unwrap()).unwrap(); p0.play(parseUci(m[0])); const { makeSquare } = await import('chessops/util');
    let bad; for (const [a, to] of p0.allDests()) for (const b of to) { const u = makeSquare(a) + makeSquare(b), q = p0.clone(); q.play(parseUci(u)); if (!bad && u !== m[1].slice(0, 4) && !q.isEnd() && p0.board.get(a).role !== 'pawn' && p0.board.get(a).role !== 'king') bad = u; }
    await page.evaluate(() => { window.heard = []; }); await move(bad); await page.waitForFunction(() => window.heard.some(h => h.kind === 'wrong')); await page.getByText('Du bist am Zug').waitFor(); await page.waitForTimeout(300);
    for (let i = 1; i < m.length; i += 2) { await page.getByText('Du bist am Zug').waitFor(); await page.waitForTimeout(250); await move(m[i]); } await page.waitForFunction(() => window.heard.some(h => h.kind === 'right')); black = false;
    // Regler: leiser, Probe beim Loslassen, 0 ist stumm, Einschalten holt ihn hoch
    const gain = () => page.evaluate(() => window.gains[0].gain.value), spy = async () => { await page.context().addInitScript(() => { window.gains = []; const c = AudioContext.prototype.createGain; AudioContext.prototype.createGain = function () { const g = c.call(this); window.gains.push(g); return g; }; }); await page.reload(); await page.getByRole('heading', { name: 'Openchess' }).waitFor(); await listen(); };
    await page.waitForTimeout(300); await app.close(); await launch(); await listen(); await spy(); await open(); assert.equal(await slider().inputValue(), '100');
    const b = await slider().boundingBox(); await page.mouse.move(b.x + b.width - 12, b.y + b.height / 2); await page.mouse.down(); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 5 }); assert.equal((await heard()).length, 0); await page.mouse.up();
    await until(1); assert.equal(await slider().inputValue(), '50'); assert.equal(await gain(), .25); await shot('regler');
    await slider().press('ArrowLeft'); await until(2); assert.equal(await slider().inputValue(), '45');
    await slider().press('Home'); await page.waitForTimeout(200); assert.equal((await heard()).length, 2, 'Ton bei 0'); assert.equal(db('volume'), '0'); await shot('stumm');
    await sw('Töne').click(); await sw('Töne').click(); await until(3); assert.equal(await slider().inputValue(), '50'); await slider().press('ArrowRight'); await until(4); await done();
    // Bleibt nach dem Neustart und gilt auf jeder Seite
    await page.waitForTimeout(300); await app.close(); await launch(); await listen(); await spy(); await btn('Gegen Bots').click(); await open(); assert.equal(await slider().inputValue(), '55'); await slider().press('ArrowRight'); await until(1); assert.ok(Math.abs(await gain() - .36) < 1e-6);
    await page.mouse.click(5, 5); await page.locator('dialog').waitFor({ state: 'detached' });
  },
  async musik() {
    // Mitschreiben, welches Stück läuft, und den Klang nachmessen
    await page.context().addInitScript(() => {
      window.gains = []; const mk = AudioContext.prototype.createGain; AudioContext.prototype.createGain = function () { const g = mk.call(this); window.gains.push(g); return g; }; window.music = []; window.long = 0; new PerformanceObserver(l => { for (const e of l.getEntries()) window.long = Math.max(window.long, e.duration); }).observe({ type: 'longtask' }); const P = AudioBufferSourceNode.prototype, start = P.start, stop = P.stop;
      P.start = function (...a) { if (this.buffer.duration > 5 && this.context instanceof AudioContext) { const e = { at: performance.now() - (window.asked ?? 0), stopped: false, node: this }; window.music.push(e); } return start.apply(this, a); };
      P.stop = function (...a) { const e = window.music.find(x => x.node === this); if (e) e.stopped = true; return stop.apply(this, a); };
    });
    await page.reload(); await page.waitForFunction(() => window.music.length === 1, null, { timeout: 60000 });
    const seen = new Set(), measure = () => page.evaluate(() => {
      const { node, at } = window.music.at(-1), b = node.buffer, d = b.getChannelData(0), n = b.sampleRate; let top = 0, bad = 0, sum = 0; for (const x of d) { if (!Number.isFinite(x)) bad++; top = Math.max(top, Math.abs(x)); sum += x * x; }
      // Längste Stille und Stärke einzelner Tonhöhen in den ersten Sekunden
      let quiet = 0, worst = 0; for (let i = 0; i < d.length - 8 * n; i += n / 4) { let m = 0; for (let k = 0; k < n / 4; k++) m = Math.max(m, Math.abs(d[i + k])); quiet = m < .01 ? quiet + .25 : 0; worst = Math.max(worst, quiet); }
      const tone = f => { let a = 0, c = 0; for (let i = 0; i < 2 * n; i++) { a += d[i] * Math.sin(2 * Math.PI * f * i / n); c += d[i] * Math.cos(2 * Math.PI * f * i / n); } return Math.hypot(a, c) / n; };
      return { rechenzeitMs: Math.round(at), stockt: Math.round(window.long), sekunden: Math.round(b.duration), top, bad, rms: Math.sqrt(sum / d.length), ende: Math.max(...d.slice(-2000).map(Math.abs)), worst, C4: tone(261.63), Cis4: tone(277.18), A2: tone(110), Gis2: tone(103.83), ctx: node.context.state };
    });
    const check = m => { console.log(JSON.stringify(m)); assert.equal(m.bad, 0); assert.ok(m.top > .15 && m.top <= .401, 'Pegel'); assert.ok(m.rms > .01, 'zu leise'); assert.ok(m.ende < .01, 'Ende abgeschnitten'); assert.ok(m.worst < 1.5, 'Lücke'); assert.equal(m.ctx, 'running'); seen.add(m.sekunden); };
    const one = await measure(); check(one);
    // Am Ende folgt das andere Stück
    assert.ok(one.rechenzeitMs < 6000, 'Musik kommt zu spät');
for (let k = 2; k <= 5; k++) { await page.evaluate(() => { window.asked = performance.now(); window.long = 0; window.music.at(-1).node.onended(); }); await page.waitForFunction(n => window.music.length === n, k, { timeout: 60000 }); check(await measure()); }
    assert.equal(seen.size, 5, 'Stück doppelt');
    // Esc öffnet und schließt die Einstellungen, der Schalter hält die Musik an und bleibt nach dem Neustart so
    const sw = page.getByRole('switch', { name: 'Musik' }), dialog = n => page.waitForFunction(k => document.querySelectorAll('dialog[open]').length === k, n), esc = async n => { await page.keyboard.press('Escape'); await dialog(n); await page.waitForTimeout(150); await dialog(n); };
    await esc(1); await shot('einstellungen'); { const m = page.getByRole('slider', { name: 'Musik-Lautstärke' }); await m.press('Home'); await page.waitForTimeout(200); assert.equal(query("select value from settings where key='musicVolume'")[0].value, '0'); assert.equal(await page.getByRole('slider', { name: 'gesamt' }).inputValue(), '100'); assert.equal(await page.evaluate(() => window.gains[1].gain.value), 0); await sw.click(); assert.ok(await m.isDisabled()); await sw.click(); assert.equal(await m.inputValue(), '50'); assert.equal(await page.evaluate(() => [window.gains[0].gain.value, window.gains[1].gain.value].join()), '1,0.25'); } assert.equal(await sw.getAttribute('aria-checked'), 'true'); await sw.click(); assert.ok(await page.evaluate(() => window.music.at(-1).stopped)); await esc(0); await esc(1); await esc(0);
    await page.reload(); await page.waitForTimeout(2500); assert.equal(await page.evaluate(() => window.music.length), 0, 'Musik trotz Schalter'); await esc(1); assert.equal(await sw.getAttribute('aria-checked'), 'false'); await sw.click(); await page.waitForFunction(() => window.music.length === 1, null, { timeout: 60000 }); await esc(0);
    // In der Partie: Esc schließt zuerst die offene Frage, erst danach öffnet es die Einstellungen. Die Partie bleibt.
    await btn('Gegen Bots').click(); await esc(1); await esc(0); await page.locator('.foe', { hasText: 'Emil' }).click(); await btn('Emil herausfordern').click(); await myTurn();
    await btn('Aufgeben').click(); await page.locator('.modal').waitFor(); await page.keyboard.press('Escape'); await page.locator('.modal').waitFor({ state: 'detached' }); await dialog(0); await esc(1); await esc(0); await myTurn(); await page.waitForTimeout(400); await move('e2e4'); await page.waitForFunction(() => document.querySelectorAll('.moves > span:not(.n)').length >= 2); assert.equal(await page.evaluate(() => window.music[0].stopped), false);
  },
  async galerie() {
    // Alle Hauptseiten in beiden Farben und zwei Fenstergrößen, ohne seitliches Abschneiden
    const { trail } = JSON.parse(readFileSync('src/shared/puzzles.json', 'utf8')); await page.waitForTimeout(300); await app.close();
    const d = new DatabaseSync(join(data, 'openchess.db'));
    const add = (color, foe, result, reason, moves) => { const id = d.prepare("insert into games (started_at,player_color,opponent_id,result,end_reason,mined) values ('2026-12-29T10:00:00Z',?,?,?,?,1)").run(color, foe, result, reason).lastInsertRowid; moves.split(' ').forEach((m, i) => d.prepare('insert into moves values (?,?,?)').run(id, i + 1, m)); };
    add('white', 'nora', '1-0', 'Matt', 'e2e4 e7e5 f1c4 b8c6 d1h5 g8f6 h5f7'); add('white', 'jonas', '0-1', 'Aufgabe', 'e2e4 e7e5 g1f3 b8c6 f1c4 c6d4 f3e5 d8g5 e5f7 g5g2 h1f1 g2e4'); add('black', 'emil', null, null, 'e2e4 e7e5 g1f3');
    for (let i = 0; i < 3; i++) d.prepare('insert into reviews values (?,0,?)').run(trail[i][0], '2026-12-01'); d.close();
    await launch();
    const fits = async n => { await page.waitForTimeout(350); await shot(n); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${n} seitlich abgeschnitten`); };
    for (const [mode, w, h] of [['dunkel', 1360, 860], ['hell', 1360, 860], ['klein', 1024, 700]]) {
      await app.evaluate(({ BrowserWindow }, [a, b]) => BrowserWindow.getAllWindows()[0].setSize(a, b), [w, h]); if (mode !== 'dunkel') { await btn('Einstellungen').click(); await page.getByRole('switch', { name: 'Dunkles Design' }).click(); await fits(`${mode}-einstellungen`); assert.ok(await page.evaluate(() => { const d = document.querySelector('dialog'); return d.scrollHeight <= d.clientHeight + 1; }), 'Einstellungen scrollen'); await btn('Fertig').click(); }
      await page.mouse.move(2, 2); await fits(`${mode}-menue`); assert.ok(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight), `Hauptmenü scrollt: ${mode}`);
      for (const [n, name] of [['gegner', 'Gegen Bots'], ['raetsel', 'Rätsel'], ['taktik', 'Taktik'], ['lernen', 'Lernen'], ['verlauf', 'Zuletzt gespielt'], ['fortschritt', 'Fortschritt']]) {
        await btn(name, n === 'gegner').first().click(); if (n === 'fortschritt') await page.locator('.bars').waitFor({ timeout: 60000 }); await fits(`${mode}-${n}`);
        if (n === 'verlauf') { await btn('Analysieren').first().click(); await page.locator('.stats').waitFor(); await page.getByRole('button', { name: /wichtige[rn] Moment/ }).waitFor({ timeout: 60000 }); await page.locator('progress').waitFor({ state: 'detached', timeout: 60000 }); await page.getByRole('button', { name: /wichtige[rn] Moment/ }).click(); await fits(`${mode}-analyse`); }
        await btn('Hauptmenü', false).last().click();
      }
      await btn('Mit dem Coach', false).first().click(); await btn('Coach-Partie starten').click(); await page.waitForTimeout(1500); await fits(`${mode}-coach`); await btn('Hauptmenü').click();
    }
  },
  async taktik() {
    const { tactics } = JSON.parse(readFileSync('src/shared/puzzles.json', 'utf8'));
    const solve = async ([, fen, moves]) => {
      black = fen.split(' ')[1] === 'w'; const m = moves.split(' ');
      for (let i = 1; i < m.length; i += 2) { await page.getByText('Du bist am Zug').waitFor(); await page.waitForTimeout(250); await move(m[i]); if (m[i][4]) await btn({ q: 'Dame', r: 'Turm', b: 'Läufer', n: 'Springer' }[m[i][4]]).click(); }
      await page.getByRole('heading', { name: 'Gelöst!' }).waitFor(); black = false;
    };
    await btn('Taktik', false).first().click(); await page.waitForTimeout(400); await shot('gabel');
    const fits = () => page.evaluate(() => document.querySelector('.lesson cg-board').getBoundingClientRect().bottom <= innerHeight);
    assert.ok(await fits(), 'Brett abgeschnitten');
    // Alle Erklärungen durchklicken
    for (const [name, n] of [['Gabel', 4], ['Fesselung', 4], ['Spieß', 4], ['Abzug', 4], ['Verteidiger beseitigen', 4], ['Grundreihenmatt', 2]]) {
      await btn(name).click(); await btn('Zeig mir den Zug').click(); await page.getByText(`Schritt 2 von ${n}`).waitFor(); await page.waitForTimeout(350); await shot(name.split(' ')[0]);
      for (let i = 3; i <= n; i++) { await btn('Weiter').click(); await page.getByText(`Schritt ${i} von ${n}`).waitFor(); }
      await btn('Nochmal ansehen').click(); await page.getByText(`Schritt 1 von ${n}`).waitFor();
    }
    // Eine ganze Reihe Spieß lösen, danach zurück beim selben Motiv
    await btn('Spieß').click(); await btn('Leicht üben').click(); await page.getByText('Leicht, Rätsel 1 von 10').waitFor();
    for (let k = 0; k < 10; k++) { await solve(tactics[60 + k]); assert.ok(await page.getByText('Spieß: Die wertvollere').isVisible()); if (k < 9) await btn('Nächstes Rätsel').click(); }
    await page.getByText('Spieß, Leicht: geschafft').waitFor(); await shot('geschafft'); await btn('Zurück zur Taktik').click();
    await page.getByText('10 von 10 gelöst').waitFor(); assert.equal(await btn('Spieß').getAttribute('aria-pressed'), 'true');
    // Gemischt verrät das Motiv nicht, Esc führt zurück
    await btn('Gemischt').click(); await page.waitForTimeout(200); await shot('gemischt'); await btn('Schwer üben').click(); await page.getByText('das Motiv verrate ich nicht').waitFor(); await solve(tactics[200]);
    await back1(); await page.getByText('Welches Motiv ist es?').waitFor(); await btn('Hauptmenü', false).click();
    await page.getByText('11 von 210 gelöst').waitFor(); await light(); await btn('Taktik', false).first().click(); await btn('Fesselung').click();
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1024, 700)); await page.waitForTimeout(400); await shot('klein');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'seitlich abgeschnitten');
    assert.ok(await fits(), 'Brett im kleinen Fenster abgeschnitten');
    await page.waitForTimeout(200); await app.close(); await launch(); await page.getByText('11 von 210 gelöst').waitFor();
  },
  async lernen() {
    const { build } = await import('esbuild');
    const file = join(data, 'learn.mjs'); await build({ entryPoints: ['src/core/learn.ts'], bundle: true, format: 'esm', outfile: file, loader: { '.json': 'json' }, logLevel: 'error' });
    const { LEARN_STEPS, learnPuzzles, TAPS } = await import('file:///' + file.replaceAll('\\', '/'));
    const mine = () => page.getByText('Du bist am Zug').waitFor();
    const promo = async m => { if (m[4]) await btn({ q: 'Dame', r: 'Turm', b: 'Läufer', n: 'Springer' }[m[4]]).click(); };
    const back = () => btn('Weiter auf dem Weg').click(), start = () => btn('Starten').click();
    const at = i => page.getByText(`${i} von 48 geschafft`).waitFor();
    const lesson = async s => {
      for (const [i, p] of s.pages.entries()) {
        await page.getByText(`Seite ${i + 1} von ${s.pages.length}`).waitFor();
        if (p.move) {
          await mine(); await page.waitForTimeout(220); black = / b /.test(p.fen ?? '');
          if (p.wrong) { const w = Object.keys(p.wrong)[0]; await move(w); await promo(w); await page.getByText('Noch nicht').waitFor(); await page.waitForTimeout(1000); }
          await move(p.move[0]); await promo(p.move[0]); await page.getByRole('heading', { name: 'Richtig!' }).waitFor(); black = false;
          if (p.reply) await page.waitForTimeout(850);
        }
        if (i === 1) await shot(s.id);
        await btn(i === s.pages.length - 1 ? 'Fertig' : 'Weiter').click();
      }
    };
    const quiz = async s => { for (const [i, q] of s.questions.entries()) { if (!i) { await page.locator('.answers button').nth((q.right + 1) % q.options.length).click(); await page.getByText('Leider nein').waitFor(); await btn('Weiter').click(); continue; } await page.locator('.answers button').nth(q.right).click(); if (i === 1) await shot(s.id); await btn('Weiter').click(); } await page.locator('.answers button').nth(s.questions[0].right).click(); await btn('Fertig').click(); };
    const solve = async p => { black = p.fen.split(' ')[1] === 'w'; for (let i = 1; i < p.moves.length; i += 2) { await mine(); await page.waitForTimeout(250); await move(p.moves[i]); await promo(p.moves[i]); } await page.getByRole('heading', { name: 'Gelöst!' }).waitFor(); black = false; };
    const run = {
      lesson, quiz,
      async puzzles(s) { for (let k = 0; k < 5; k++) { await solve(learnPuzzles(s.set)[k]); if (k < 4) await btn('Nächstes Rätsel').click(); } },
      async fields() { await page.waitForTimeout(400); await click('a8'); for (let k = 0; k < 10; k++) await click(await page.locator('.target').innerText()); await shot('felder'); },
      async taps() { for (const [i, [fen, sq]] of TAPS.entries()) { black = / b /.test(fen); await click(sq); await page.getByText('Gefunden!').waitFor(); if (!i) await shot('haengend'); await btn(i === 5 ? 'Fertig' : 'Weiter').click(); } black = false; },
    };
    // Nur Schritte, die ohne echte Partie gehen. Partien werden unten einzeln geprüft.
    await btn('Lernen', false).first().click(); await page.waitForTimeout(400); await shot('weg');
    for (let i = 0; i < 7; i++) { await start(); await run[LEARN_STEPS[i].type](LEARN_STEPS[i]); await page.getByText(`Geschafft: ${LEARN_STEPS[i].title}`).waitFor(); if (!i) await shot('fertig'); await back(); await at(i + 1); }
    // Partie mit Ziel: fortsetzen, Sieg in der Datenbank vorbereiten
    await start(); await page.getByText('Dein Ziel').waitFor(); await page.waitForTimeout(400); await myTurn(); await move('e2e4'); await page.waitForFunction(() => document.querySelectorAll('.moves > span:not(.n)').length === 2); await myTurn(); await shot('ziel');
    await page.waitForTimeout(300); await app.close();
    const d = new DatabaseSync(join(data, 'openchess.db')), gid = d.prepare('select max(id) id from games').get().id;
    d.prepare('delete from moves where game_id=?').run(gid); 'e2e4 e7e5 f1c4 b8c6 d1h5 g8f6'.split(' ').forEach((m, i) => d.prepare('insert into moves values (?,?,?)').run(gid, i + 1, m)); d.close();
    await launch(); await page.getByText('Schritt 8 von 48').waitFor(); await btn('Zuletzt gespielt', false).click(); await btn('Fortsetzen').click(); await page.waitForTimeout(400); await myTurn(); await move('h5f7');
    await page.getByText('Umwandlung!').waitFor(); await shot('umwandlung'); await back(); await at(8); await page.waitForTimeout(300); await shot('weg2');
    // Kapitel 2 bis zum Rückblick
    for (const i of [8, 9, 10, 11, 12, 13]) { await start(); await run[LEARN_STEPS[i].type](LEARN_STEPS[i]); await back(); await at(i + 1); }
    await start(); await page.getByText('Noch keine beendete Partie').waitFor(); await btn('← Lernweg').click();
    // Eine Partie mit klarem Fehler: Dame eingestellt
    const d2 = new DatabaseSync(join(data, 'openchess.db')), id2 = d2.prepare("insert into games (started_at,player_color,opponent_id,helps,result,end_reason) values ('2026-12-29T10:00:00Z','white','nora','[]','0-1','Aufgabe')").run().lastInsertRowid;
    'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 d2d3 g8f6 f3g5 e8g8 d1h5 f6h5'.split(' ').forEach((m, i) => d2.prepare('insert into moves values (?,?,?)').run(id2, i + 1, m)); d2.close();
    await start(); await page.getByText(/Du hast hier .* gespielt/).waitFor({ timeout: 30000 }); await shot('rueckblick'); await move('a2a3'); await page.getByText('Noch nicht gut genug').or(page.getByText('Viel besser!')).waitFor(); await page.waitForTimeout(900);
    while (!(await page.getByText('Geschafft:').count())) { if (await btn('Zug zeigen').count()) await btn('Zug zeigen').click(); await page.getByRole('button', { name: /^(Fertig|Nächster Fehler)$/ }).click(); await painted(); }
    await back(); await at(15);
    // Liste und Rochade-Ziel
    const jump = async i => { await btn('Liste').click(); await page.locator('.path button').nth(i).click(); await shot('liste'); await page.locator('.picked button').click(); };
    await jump(23); await page.getByText('Dein Ziel').waitFor(); await page.waitForTimeout(400); await myTurn(); await move('e2e4'); await page.waitForTimeout(300); await btn('Aufgeben').click(); await page.locator('.modal').getByRole('button', { name: 'Aufgeben' }).click(); await page.getByText('Diesmal hat es nicht geklappt').waitFor(); await btn('Nochmal versuchen').click(); await myTurn(); assert.equal(await plies(), 0); await btn('← Lernweg').click(); await at(15);
    for (const i of [16, 17, 18, 19, 20, 21, 24, 25, 27, 28, 29]) { await jump(i); await run[LEARN_STEPS[i].type](LEARN_STEPS[i]); await back(); }
    await at(26);
    // Zweite Runde: alles außer den beiden Partien, dann beide Partieziele starten
    for (const i of [32, 33, 34, 35, 36, 37, 40, 41, 42, 43, 44, 45, 46]) { await jump(i); await run[LEARN_STEPS[i].type](LEARN_STEPS[i]); await back(); }
    await at(39);
    await jump(38); await page.getByText('Keine groben Fehler gefunden').or(page.getByText(/Du hast hier .* gespielt/)).first().waitFor({ timeout: 60000 }); await shot('taktik-rueckblick'); await btn('← Lernweg').click();
    for (const [i, name] of [[39, 'Jonas'], [47, 'Mila']]) { await jump(i); await page.getByText('Dein Ziel').waitFor(); await page.getByText(name, { exact: true }).first().waitFor(); await page.waitForTimeout(400); await myTurn(); await move('e2e4'); await myTurn(); await shot('ziel' + i); await btn('← Lernweg').click(); }
    // Kapitel 5 mit einem Sieg abschließen: neue Figur für den zweiten Bauern
    await page.waitForTimeout(300); await btn('Hauptmenü', false).click(); await page.waitForTimeout(300); await app.close();
    const d3 = new DatabaseSync(join(data, 'openchess.db')); d3.prepare("insert or ignore into learned_steps values ('eigene-taktik', '2026-12-30T10:00:00Z')").run(); d3.close(); await launch();
    await btn('Lernen', false).first().click(); await jump(39); await page.waitForTimeout(400); await myTurn(); await move('e2e4'); await myTurn(); await page.waitForTimeout(300); await app.close();
    const d4 = new DatabaseSync(join(data, 'openchess.db')), id4 = d4.prepare('select max(id) id from games').get().id; d4.prepare('delete from moves where game_id=?').run(id4);
    'e2e4 e7e5 g1f3 d8h4'.split(' ').forEach((m, i) => d4.prepare('insert into moves values (?,?,?)').run(id4, i + 1, m)); d4.close(); await launch();
    await btn('Zuletzt gespielt', false).click(); await btn('Fortsetzen').first().click(); await page.waitForTimeout(400); await myTurn(); await move('f3h4'); await page.getByText('Dein zweiter Bauer ist jetzt ein Springer').waitFor(); await shot('umwandlung2'); await back(); await at(41); await page.waitForTimeout(300); await shot('weg3');
    // Ausspielen gegen Stockfish: verfehlen, von vorn
    await jump(30); await page.waitForTimeout(400); await mine(); await move('e2e3'); await page.waitForTimeout(300); await mine(); await shot('ausspielen'); await btn('Von vorn').click(); await mine(); await btn('← Lernweg').click();
    await btn('Hauptmenü', false).click(); await page.getByText('Schritt 16 von 48').waitFor(); await light(); await btn('Lernen', false).first().click(); await page.waitForTimeout(300); await shot('hell');
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1024, 700)); await start(); await page.waitForTimeout(500); await shot('klein');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'seitlich abgeschnitten');
  },
  async ausspielen() {
    // Stockfish spielt für dich: so wird jede Aufgabe wirklich zu Ende gebracht
    const { build } = await import('esbuild');
    const file = join(data, 'e.mjs'); await build({ stdin: { contents: "export { Engine } from './src/main/engine'; export { LEARN_STEPS, playoutGoal } from './src/core/learn'; export { replay } from './src/core/rules';", resolveDir: '.', loader: 'ts' }, bundle: true, platform: 'node', format: 'esm', outfile: file, logLevel: 'error' });
    const { Engine, LEARN_STEPS, replay } = await import('file:///' + file.replaceAll('\\', '/')), e = new Engine('resources/engine/stockfish.exe', { Threads: 1, Hash: 64 });
    const board = () => page.evaluate(() => [...document.querySelectorAll('cg-board piece:not(.ghost):not(.fading)')].map(p => p.cgKey + p.classList[0][0] + p.classList[1]).sort().join());
    try {
      await btn('Lernen', false).first().click(); await btn('Liste').click();
      for (const i of [26, 30, 31]) {
        const s = LEARN_STEPS[i]; await page.locator('.path button').nth(i).click(); await page.locator('.picked button').click();
        let moves = [];
        for (let k = 0; k < 70; k++) {
          await page.getByText('Du bist am Zug').or(page.getByText('Geschafft:')).first().waitFor(); if (await page.getByText('Geschafft:').count()) break;
          await page.waitForTimeout(200);
          // Antwort des Gegners am Brett ablesen
          const now = await board();
          if (moves.length) { const snap = replay(moves, s.fen); const files = f => [...f.split(' ')[0].split('/')].flatMap((r, y) => { let x = 0; return [...r].flatMap(c => (/\d/.test(c) ? ((x += +c), []) : ['abcdefgh'[x++] + (8 - y) + (c === c.toUpperCase() ? 'w' : 'b') + { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' }[c.toLowerCase()]])); }).sort().join();
            const all = [...snap.dests].flatMap(([a, bs]) => bs.flatMap(b => [a + b, a + b + 'q'])).filter(m => { try { return files(replay([...moves, m], s.fen).fen) === now; } catch { return false; } });
            assert.equal(all.length, 1, 'Gegnerzug nicht erkannt'); moves.push(all[0]); }
          const { best } = await e.search({ position: `fen ${s.fen}${moves.length ? ' moves ' + moves.join(' ') : ''}`, go: 'movetime 150' });
          await move(best); if (best[4]) await btn('Dame').click(); moves.push(best);
        }
        await page.getByText(`Geschafft: ${s.title}`).waitFor(); await shot(s.id); console.log(s.id, moves.length, 'Halbzüge'); await btn('Weiter auf dem Weg').click(); await btn('Liste').click();
      }
      await page.getByText('3 von 48 geschafft').waitFor();
    } finally { e.kill(); }
  },
  async sonderfaelle() {
    // Partien direkt in die Testdatenbank legen
    const d = new DatabaseSync(join(data, 'openchess.db'));
    const add = (color, moves, ms) => { const id = d.prepare("insert into games (started_at,player_color,opponent_id,helps,clock_seconds,white_ms,black_ms) values ('2026-12-29T10:00:00Z',?,'nora','[\"undo\"]',?,?,?)").run(color, ms && 60, ms, ms).lastInsertRowid; moves.split(' ').forEach((m, i) => d.prepare('insert into moves values (?,?,?)').run(id, i + 1, m)); };
    add('white', 'a2a4 b7b5 a4b5 a7a6 b5a6 c8b7 a6b7 b8c6', null);
    add('white', 'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5', null);
    add('black', 'e2e4 e7e5', null);
    add('white', 'e2e4 e7e5', 2500);
    d.close();
    const open = async i => { await btn('Hauptmenü').count() && await btn('Hauptmenü').click(); await btn('Zuletzt gespielt', false).click(); await btn('Fortsetzen').nth(i).click(); await page.waitForTimeout(400); };
    await open(0); await page.getByText('Durch Zeit.').waitFor({ timeout: 6000 }); await shot('zeit');
    await btn('Hauptmenü').click(); await btn('Zuletzt gespielt', false).click();
    await btn('Fortsetzen').nth(0).click(); black = true; await page.waitForFunction(() => document.querySelectorAll('.moves > span:not(.n)').length === 3); await myTurn(); await move('a7a6'); assert.ok(await plies() >= 4); await shot('schwarz'); black = false;
    await open(1); await myTurn(); await move('e1g1'); await page.getByText('0-0', { exact: true }).waitFor();
    await open(2); await myTurn(); await move('b7a8'); await page.locator('.promo').waitFor(); await shot('umwandlung');
    await btn('Springer').click(); await page.getByText('bxa8=S', { exact: true }).waitFor();
    await btn('Hauptmenü').click(); await light(); await shot('hell');
    await page.waitForTimeout(300); assert.equal(query("select value from settings where key='theme'")[0].value, '"light"');
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1024, 700)); await page.waitForTimeout(400); await shot('klein');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'seitlich abgeschnitten');
  },
};
try { await launch(); await scenarios[scenario](); assert.deepEqual(errors, []); console.log(`OK ${scenario}`); }
catch (e) { await shot('fehler').catch(() => {}); console.log(`FEHLER ${scenario}:`, e.message, errors); process.exitCode = 1; }
finally { await app?.close().catch(() => {}); }
