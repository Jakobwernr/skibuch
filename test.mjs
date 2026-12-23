// Aufruf: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as M from './model.js';

const eq = assert.deepEqual;
const d = '2026-12-20';
const piste = M.newSki({ id: 'p', name: 'Piste', startDays: 10 }), tour = M.newSki({ id: 't', name: 'Tour' });
const base = { ...M.EMPTY, skis: [piste, tour] };
const entry = f => M.newEntry({ date: d, ...f });
const carry = { startYear: 2026, blocks: [3, 3, 3, 1, 2, 3, 3], until: '2026-12-21', note: '' };

test('Piste und Tour am selben Tag: ein Skitag, je ein Materialtag', () => {
  let b = M.putEntry(base, entry({ skiId: 'p' }));
  b = M.putEntry(b, entry({ kind: 'TOUR', skiId: 't', ascent: 1200 }));
  b = M.putEntry(b, entry({ date: '2026-12-21', skiId: 'p' }));
  const s = M.season(b, 2026);
  eq([s.days, s.tourDays, s.alpineDays, s.ascent], [2, 1, 1, 1200]);
  eq([M.skiDays(b, piste), M.skiDays(b, tour)], [12, 1]);
});

test('Mehrere Tage am Stück ohne Doppelte', () => {
  const b = M.putDays(M.putEntry(base, entry({ date: '2026-12-21', skiId: 'p' })), entry({ skiId: 'p' }), 4);
  eq([b.entries.length, M.season(b, 2026).days], [4, 4]);
});

test('Tage seit Service zählen erst nach dem Servicetag', () => {
  const b = M.addService(M.putDays(base, entry({ skiId: 'p' }), 5), 'p', '2026-12-21', 'wax');
  eq([M.daysSince(b, 'p', M.lastService(b, 'p', 'wax')), M.lastService(b, 'p', 'edges')], [3, null]);
  const c = M.addService(b, 'p', '2026-12-21', 'edges');
  eq([c.services.length, c.services[0].edges, c.services[0].wax], [1, true, true]);
});

test('Saison wechselt im September', () => {
  eq([M.seasonOf('2026-08-31'), M.seasonOf('2026-09-01'), M.seasonLabel(2099)], [2025, 2026, '2099/00']);
  // Zeitumstellung darf keinen Tag verschlucken.
  eq([M.addDays('2027-03-27', 2), M.addDays('2026-10-24', 2), M.addDays('2026-12-31', 1)], ['2027-03-29', '2026-10-26', '2027-01-01']);
});

test('Backup hin und zurück, kaputte Dateien abgelehnt', () => {
  const b = M.putEntry(base, entry({ kind: 'TOUR', skiId: 't', place: 'Großer Rettenstein', km: 12.5, garminId: 20123456789 }));
  eq(M.parse(M.toJson(b)), b);
  const bad = [
    'kein json', 'null', '[]', '{}', '{"version":99}', M.toJson({ ...b, skis: [] }), M.toJson({ ...b, tourSkiId: 'x' }),
    M.toJson({ ...b, entries: [b.entries[0], b.entries[0]] }), M.toJson({ ...b, entries: [{ ...b.entries[0], date: '2026-02-30' }] }),
    M.toJson({ ...b, entries: [{ ...b.entries[0], place: { a: 1 } }] }), M.toJson({ ...b, entries: [{ ...b.entries[0], ascent: '12' }] }),
  ];
  for (const text of bad) assert.throws(() => M.parse(text), undefined, text.slice(0, 60));
});

test('Übernommene Tage zählen nicht doppelt', () => {
  const b = { ...base, carries: [carry, { startYear: 2017, blocks: [35, 2], until: '2018-05-01', note: '' }] };
  eq([M.season(b, 2026).days, M.season(b, 2026).split], [18, false]);
  const c = M.putEntry(M.putEntry(b, entry({ kind: 'TOUR' })), entry({ date: '2026-12-22' }));
  const s = M.season(c, 2026);
  eq([s.days, s.tourDays, s.alpineDays], [19, 1, 18]);
  eq([M.seasons(c).map(x => x.startYear), M.longestRun(c)], [[2026, 2017], 35]);
  const ski = M.newSki({ id: 'x', name: 'X', startDays: 5, startUntil: d });
  const e = M.putDays({ ...M.EMPTY, skis: [ski] }, entry({ skiId: 'x' }), 3);
  eq([M.skiDays(e, ski), M.longestRun(e)], [7, 3]);
});

test('Hinzufügen ergänzt nur Fehlendes', () => {
  const mine = M.putEntry(base, entry({ id: '1', kind: 'TOUR', skiId: 't', place: 'Serles', notes: 'meins' }));
  const file = {
    ...M.EMPTY, skis: [M.newSki({ id: 'neu', name: 'tour ' }), M.newSki({ id: 'z', name: 'ZeroG' })], carries: [carry], tourSkiId: 'neu',
    entries: [entry({ id: '2', kind: 'TOUR', place: 'serles' }), entry({ id: '3', date: '2026-12-11', kind: 'TOUR', skiId: 'neu', place: 'Serles' })],
  };
  const m = M.merge(mine, file);
  eq([m.skis.map(s => s.id), m.entries.map(e => e.id)], [['p', 't', 'z'], ['1', '3']]);
  eq([m.entries[1].skiId, m.entries[0].notes, m.tourSkiId], ['t', 'meins', 't']);
  eq(M.merge(m, file), m); eq(M.parse(M.toJson(m)), m);
});

test('Rangliste und Personen', () => {
  eq(M.top([...M.people('Anna, Ben'), ...M.people('anna')]), [['Anna', 2], ['Ben', 1]]);
  eq(M.people('Anna, Ben und Clara').length, 3); eq(M.people('Anna (Ben)'), ['Anna', 'Ben']); eq([...M.people('7'), ...M.people('Solo')], []);
});

test('Reihenfolge der Ski', () => {
  const b = { ...M.EMPTY, skis: ['a', 'b', 'c'].map(id => M.newSki({ id, name: id, archived: id === 'b' })) };
  eq(M.reorder(b, ['c', 'a']).skis.map(s => s.id), ['c', 'a', 'b']);
});

test('Saisonsumme ohne Datum', () => {
  const now = '2026-12-23', t = entry({ id: 't', date: '2024-03-02', kind: 'TOUR', place: 'Serles' });
  const b = M.putTotal(M.putTotal({ ...M.EMPTY, entries: [t] }, 2023, 40, now), 2026, 5, now);
  eq(M.season(b, 2023).days, 40);
  eq(M.season(M.putEntry(b, { ...t, id: 'u', date: '2024-03-03' }), 2023).days, 40);
  const more = M.putDays(b, entry({ date: now }), 2);
  eq([M.season(more, 2026).days, M.daysUntil(more, 2026, now), M.daysUntil(more, 2026, now, true)], [6, 5, 1]);
  eq(M.longestRun(b), 1);
  eq(M.putTotal(b, 2023, 40, now), b); eq(M.season(M.putTotal(b, 2023, null, now), 2023).days, 1);
  const old = { ...base, carries: [carry] };
  eq(M.putTotal(old, 2026, M.daysUntil(old, 2026, now), now), old);
});

const activity = (activityId, day, typeKey, more) => ({ activityId, activityName: 'Ötztal', startTimeLocal: `${day} 08:15:00`, activityType: { typeId: 1, typeKey }, distance: 10504, duration: 16230, elevationGain: 1060.4, locationName: 'Kleinwalsertal', neu: {}, ...more });
const XC = 'cross_country_skiing_ws', SKI = 'resort_skiing_snowboarding_ws';
const fromGarmin = list => M.parseGarmin('skibuch-garmin:' + JSON.stringify(list));

test('Garmin: nur Skiarten automatisch', () => {
  const list = fromGarmin([activity(5, '2026-12-28', 'skate_skiing_ws'), activity(4, '2026-12-28', 'running'), activity(3, '2026-12-27', SKI), activity(2, '2026-12-27', SKI), activity(1, '2026-12-26', XC)]);
  const b = M.importGarmin({ ...base, tourSkiId: 't' }, list), [t, a] = b.entries;
  eq(b.entries.map(e => e.kind), ['TOUR', 'ALPIN']);
  eq([t.skiId, t.place, t.region, t.ascent, t.minutes, t.km], ['t', 'Ötztal', 'Kleinwalsertal', 1060, 271, 10.5]);
  eq(a, M.newEntry({ id: a.id, date: '2026-12-27', garminId: a.garminId }));
  const bare = M.garminEntry(base, fromGarmin([activity(9, '2026-12-01', XC, { activityName: null, distance: null, duration: null, elevationGain: null, locationName: null })])[0], 'TOUR');
  eq([bare.place, bare.region, bare.ascent, bare.minutes, bare.km], ['Skitour', '', null, null, null]);
});

test('Garmin: Sportarten für Skitouren', () => {
  const tours = ['backcountry_skiing_snowboarding_ws', 'backcountry_skiing', 'backcountry_snowboarding', 'splitboarding', 'ski_touring_ws'].map((t, i) => activity(i + 1, `2026-12-0${i + 1}`, t));
  const list = fromGarmin([...tours, activity(8, '2026-12-08', XC), activity(9, '2026-12-09', 'skate_skiing_ws'), activity(10, '2026-12-10', 'hiking')]);
  const days = (book, types) => M.importGarmin(book, list, types).entries.filter(e => e.kind === 'TOUR').length;
  eq([days(M.EMPTY), days(M.EMPTY, ['backcountry_skiing']), days(M.EMPTY, ['skate_skiing']), days(M.EMPTY, [])], [6, 5, 1, 0]);
  eq(M.garminLabel(list[0]), 'Skitour');
  // Später dazugewählt: Nur das Fehlende kommt nach.
  const first = M.importGarmin(M.EMPTY, list, ['cross_country_skiing']);
  eq([first.entries.length, days(first)], [1, 6]);
});

test('Garmin: nichts doppelt', () => {
  const list = fromGarmin([activity(1, '2026-12-21', XC), activity(2, '2026-12-26', XC), activity(3, '2026-12-26', XC)]);
  const mine = entry({ id: 'm', date: '2026-12-21', kind: 'TOUR', place: 'Hammerspitze' });
  const b = M.importGarmin({ ...M.EMPTY, entries: [mine] }, list);
  eq([b.entries.length, b.entries[0], M.season(b, 2026).days], [3, mine, 2]);
  eq(M.importGarmin(b, list), b); eq(M.parse(M.toJson(b)), b);
  const deleted = { ...b, entries: [mine] };
  eq(M.importGarmin(deleted, list), deleted); eq(M.entryFor(deleted, list[1]), undefined);
});

test('Garmin: Zwischenablage lesen', () => {
  const two = [activity(1, '2026-12-21', XC), activity(2, '2026-12-22', SKI)];
  eq(fromGarmin(two).length, 2); assert.throws(() => M.parseGarmin('skibuch-garmin:'), /nichts geliefert/); eq(fromGarmin([]), []);
  eq(M.parseGarmin('skibuch-garmin:' + two.map(a => JSON.stringify(a)).join('\n')).length, 2);
  eq(M.parseGarmin('skibuch-garmin:' + JSON.stringify(two[0], null, 2)).length, 1);
  assert.throws(() => M.parseGarmin('Einkaufsliste'), /keine Garmin-Daten/);
  for (const bad of ['{"error":"unauthorized"}', '<html>403</html>', '[{"foo":1}]', '[null]', '"x"']) assert.throws(() => M.parseGarmin('skibuch-garmin:' + bad), /abgelehnt/, bad);
});

test('Echte Startdaten vom Mac, falls vorhanden', { skip: !fs.existsSync('../Skibuch-Startdaten.json') }, () => {
  const b = M.parse(fs.readFileSync('../Skibuch-Startdaten.json', 'utf8'));
  eq(M.merge(M.EMPTY, b).entries.length, b.entries.length);
  for (const c of b.carries) eq(M.season(b, c.startYear).days, M.carryDays(c));
});
