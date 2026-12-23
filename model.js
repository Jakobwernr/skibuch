// Datenmodell und Zählweise, gleich wie in der Android-App (Model.kt, Stats.kt).
// Ein "Buch" ist ein unveränderliches Objekt; Daten sind Texte wie "2026-12-23" und lassen sich direkt vergleichen.

export const VERSION = 2;
export const EMPTY = Object.freeze({ version: VERSION, entries: [], skis: [], services: [], carries: [], tourSkiId: null, garminSeen: [] });

export const newId = () => crypto.randomUUID();

// ---- Datum ----

export function today() {
  const d = new Date();
  return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())).toISOString().slice(0, 10);
}
export function addDays(date, n) {
  const d = new Date(date + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export function isDate(v) {
  if (typeof v !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(v)) return false;
  const d = new Date(v + 'T00:00:00Z');
  return !isNaN(d) && d.toISOString().slice(0, 10) === v;
}

/** Beginn der Skisaison: 1. September. */
export const seasonOf = date => Number(date.slice(0, 4)) - (Number(date.slice(5, 7)) >= 9 ? 0 : 1);
export const seasonEnd = year => `${String(year + 1).padStart(4, '0')}-08-31`;
export const seasonLabel = year => `${year}/${String((year + 1) % 100).padStart(2, '0')}`;

// ---- Zählen ----

const sum = list => list.reduce((a, b) => a + b, 0);
const distinct = list => [...new Set(list)];
const same = (a, b) => a.toLowerCase() === b.toLowerCase();

/** `carried` Tage bis `until` plus die datierten Tage danach. */
function total(carried, until, dates) {
  if (until == null) return carried + dates.length;
  return Math.max(carried, dates.filter(d => d <= until).length) + dates.filter(d => d > until).length;
}

export const carryOf = (book, year) => book.carries.find(c => c.startYear === year);
export const carryDays = carry => sum(carry.blocks);
export const tourSki = book => book.skis.find(s => s.id === book.tourSkiId && !s.archived);

/** Mehrere Einsätze an einem Datum zählen als ein Skitag; ist eine Tour dabei, als Tourentag. */
export function season(book, year) {
  const list = book.entries.filter(e => seasonOf(e.date) === year);
  const tours = list.filter(e => e.kind === 'TOUR');
  const carry = carryOf(book, year);
  const days = total(carry ? carryDays(carry) : 0, carry?.until, distinct(list.map(e => e.date)));
  const tourDays = distinct(tours.map(e => e.date)).length;
  return {
    startYear: year, days, tourDays, alpineDays: days - tourDays, tours: tours.length, ascent: sum(tours.map(t => t.ascent ?? 0)),
    // falsch, solange für übernommene Tage keine einzige Tour bekannt ist
    split: !carry || tours.length > 0,
  };
}
export const seasons = book =>
  distinct([...book.entries.map(e => seasonOf(e.date)), ...book.carries.map(c => c.startYear)]).sort((a, b) => b - a).map(y => season(book, y));

/** Jeder benutzte Ski bekommt pro Datum genau einen Tag. */
const skiDates = (book, id) => distinct(book.entries.filter(e => e.skiId === id).map(e => e.date));
export const skiDays = (book, ski) => total(ski.startDays, ski.startUntil, skiDates(book, ski.id));
export const lastService = (book, skiId, what) =>
  book.services.filter(s => s.skiId === skiId && s[what]).map(s => s.date).sort().at(-1) ?? null;
/** Skitage nach dem Servicedatum; ein Service am Skitag selbst gilt als danach gemacht. */
export const daysSince = (book, skiId, date) => skiDates(book, skiId).filter(d => d > date).length;

/** Skitage der Saison bis einschließlich `now`; mit `datedOnly` nur die einzeln eingetragenen. */
export const daysUntil = (book, year, now, datedOnly = false) =>
  season({ ...book, entries: book.entries.filter(e => e.date <= now), carries: datedOnly ? [] : book.carries }, year).days;

// ---- Ändern ----

export const newEntry = fields => ({
  id: newId(), date: today(), kind: 'ALPIN', skiId: null, place: '', notes: '', mountain: '', summit: null, region: '',
  ascent: null, minutes: null, km: null, partners: '', garminId: null, ...fields,
});
export const newSki = fields => ({ id: newId(), name: '', startDays: 0, startUntil: null, archived: false, color: null, ...fields });

export const putEntry = (book, entry) => ({ ...book, entries: [...book.entries.filter(e => e.id !== entry.id), entry] });
export const putSki = (book, ski) => ({
  ...book, skis: book.skis.some(s => s.id === ski.id) ? book.skis.map(s => s.id === ski.id ? ski : s) : [...book.skis, ski],
});

/** Legt `count` aufeinanderfolgende Tage an und überspringt identische, die es schon gibt. */
export function putDays(book, first, count) {
  const fresh = Array.from({ length: count }, (_, i) => ({ ...first, id: newId(), date: addDays(first.date, i) }))
    .filter(n => !(n.kind === 'ALPIN' && book.entries.some(e => e.kind === n.kind && e.date === n.date && e.skiId === n.skiId)));
  return { ...book, entries: [...book.entries, ...fresh] };
}

/**
 * Setzt die Gesamtzahl einer Saison bis `now`; null entfernt sie. Bis dahin datierte Tage sind darin enthalten.
 * Welche Tage zusammenhingen, ist nicht bekannt, deshalb lauter einzelne Blöcke.
 */
export function putTotal(book, year, days, now) {
  if (days != null && carryOf(book, year) && days === daysUntil(book, year, now)) return book;
  const rest = book.carries.filter(c => c.startYear !== year);
  if (days == null) return rest.length === book.carries.length ? book : { ...book, carries: rest };
  const end = seasonEnd(year);
  return { ...book, carries: [...rest, { startYear: year, blocks: Array(days).fill(1), until: now < end ? now : end, note: '' }] };
}

/** Bringt die Ski aus `ids` in diese Reihenfolge; alle anderen folgen unverändert dahinter. */
export const reorder = (book, ids) => ({
  ...book, skis: [...ids.map(id => book.skis.find(s => s.id === id)).filter(Boolean), ...book.skis.filter(s => !ids.includes(s.id))],
});

/** Kanten und Wachs am selben Tag landen in einem Eintrag. */
export function addService(book, skiId, date, what) {
  const old = book.services.find(s => s.skiId === skiId && s.date === date) ?? { id: newId(), skiId, date, edges: false, wax: false };
  return { ...book, services: [...book.services.filter(s => s.id !== old.id), { ...old, [what]: true }] };
}

/** Ergänzt nur, was fehlt; Vorhandenes gewinnt. Gleichnamige Ski werden zusammengeführt. */
export function merge(book, other) {
  const ids = new Map(other.skis.map(s =>
    [s.id, (book.skis.find(x => x.id === s.id) ?? book.skis.find(x => same(x.name.trim(), s.name.trim())) ?? s).id]));
  const known = e => book.entries.some(x => x.id === e.id || e.garminId != null && x.garminId === e.garminId
    || e.kind === 'TOUR' && x.kind === e.kind && x.date === e.date && same(x.place, e.place));
  return {
    ...book,
    skis: [...book.skis, ...other.skis.filter(s => ids.get(s.id) === s.id && !book.skis.some(x => x.id === s.id))],
    entries: [...book.entries, ...other.entries.filter(e => !known(e)).map(e => ({ ...e, skiId: ids.get(e.skiId) ?? null }))],
    services: [...book.services, ...other.services.filter(s => !book.services.some(x => x.id === s.id)).map(s => ({ ...s, skiId: ids.get(s.skiId) }))],
    carries: [...book.carries, ...other.carries.filter(c => !carryOf(book, c.startYear))],
    tourSkiId: book.tourSkiId ?? ids.get(other.tourSkiId) ?? null,
    garminSeen: distinct([...book.garminSeen, ...other.garminSeen]),
  };
}

// ---- Statistik ----

/** Längste Zeit am Stück, aus übernommenen Blöcken und aufeinanderfolgenden datierten Tagen. */
export function longestRun(book) {
  let best = Math.max(0, ...book.carries.flatMap(c => c.blocks)), run = 0, previous = null;
  for (const d of distinct(book.entries.map(e => e.date)).sort()) {
    run = previous && addDays(previous, 1) === d ? run + 1 : 1;
    best = Math.max(best, run);
    previous = d;
  }
  return best;
}

/** Häufigste Namen als [Name, Anzahl], Groß-/Kleinschreibung egal. */
export function top(names, limit = 5) {
  const groups = new Map();
  for (const name of names.map(n => n.trim()).filter(Boolean)) {
    const key = name.toLowerCase();
    groups.set(key, [groups.get(key)?.[0] ?? name, (groups.get(key)?.[1] ?? 0) + 1]);
  }
  return [...groups.values()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'de')).slice(0, limit);
}

/** "Anna, Ben und Chris" sind drei Personen; reine Anzahlen wie "6" und "Solo" zählen nicht. */
export const people = text => text.split(/[,;/&+()]|\s+und\s+/).map(n => n.trim()).filter(n => /\p{L}/u.test(n) && !same(n, 'solo'));

// ---- Backup ----

/** Dasselbe Format wie die Android-App, Dateien passen in beide Richtungen. */
export const toJson = book => JSON.stringify(book, (_, v) => v === null ? undefined : v, 2);

/** Prüft jedes Feld und wirft einen Fehler, wenn der Text kein gültiges Skibuch-Backup ist. */
export function parse(text) {
  const fail = why => { throw new Error(why); };
  const read = (test, what) => (v, fallback) => v == null && fallback !== undefined ? fallback : test(v) ? v : fail(`${what} erwartet`);
  const str = read(v => typeof v === 'string', 'Text');
  const int = read(v => Number.isInteger(v) && Math.abs(v) < 2 ** 31, 'Ganze Zahl');
  const long = read(Number.isSafeInteger, 'Nummer');
  const num = read(Number.isFinite, 'Zahl');
  const bool = read(v => typeof v === 'boolean', 'Ja/Nein');
  const date = read(isDate, 'Datum');
  const list = (v, map) => v == null ? [] : Array.isArray(v) ? v.map(map) : fail('Liste erwartet');
  const each = map => v => v && typeof v === 'object' && !Array.isArray(v) ? map(v) : fail('Objekt erwartet');

  const raw = JSON.parse(text);
  if (!raw || typeof raw !== 'object' || int(raw.version) > VERSION) fail('Backup stammt aus einer neueren App-Version');
  const book = {
    version: VERSION,
    entries: list(raw.entries, each(e => ({
      id: str(e.id), date: date(e.date), kind: ['ALPIN', 'TOUR'].includes(e.kind) ? e.kind : fail('Unbekannte Art'), skiId: str(e.skiId, null),
      place: str(e.place, ''), notes: str(e.notes, ''), mountain: str(e.mountain, ''), summit: int(e.summit, null), region: str(e.region, ''),
      ascent: int(e.ascent, null), minutes: int(e.minutes, null), km: num(e.km, null), partners: str(e.partners, ''), garminId: long(e.garminId, null),
    }))),
    skis: list(raw.skis, each(s => ({
      id: str(s.id), name: str(s.name), startDays: int(s.startDays, 0), startUntil: date(s.startUntil, null), archived: bool(s.archived, false), color: int(s.color, null),
    }))),
    services: list(raw.services, each(s => ({ id: str(s.id), skiId: str(s.skiId), date: date(s.date), edges: bool(s.edges, false), wax: bool(s.wax, false) }))),
    carries: list(raw.carries, each(c => ({ startYear: int(c.startYear), blocks: list(c.blocks, v => int(v)), until: date(c.until), note: str(c.note, '') }))),
    tourSkiId: str(raw.tourSkiId, null),
    garminSeen: list(raw.garminSeen, v => long(v)),
  };
  const ids = new Set(book.skis.map(s => s.id));
  const unique = (items, key) => new Set(items.map(i => i[key])).size === items.length;
  if (!unique(book.skis, 'id') || !unique(book.entries, 'id')) fail('Doppelte IDs');
  if (![...book.entries, ...book.services].every(e => e.skiId === null || ids.has(e.skiId)) || book.tourSkiId !== null && !ids.has(book.tourSkiId)) fail('Unbekannter Ski');
  if (!unique(book.carries, 'startYear')) fail('Doppelte Saison');
  return book;
}

// ---- Garmin ----
// Die Daten holt ein Kurzbefehl auf dem iPhone, weil Garmin keine Abfragen von Webseiten zulässt.

export const GARMIN_PAGE = 45; // mehr liefert Garmin nicht auf einmal
const GARMIN_MARK = 'skibuch-garmin:';

/** Sportarten, die je nach Uhr und Gewohnheit eine Skitour sein können; welche zählen, wählt der Nutzer. */
export const TOUR_TYPES = { backcountry_skiing: 'Skitour', cross_country_skiing: 'Skilanglauf klassisch', skate_skiing: 'Skilanglauf Skating' };
export const TOUR_DEFAULT = ['backcountry_skiing', 'cross_country_skiing'];

/** Garmin nennt Ski- und Splitboardtouren je nach Uhr verschieden, hier heißen sie alle gleich. */
const garminType = a => (a.type ?? '').replace(/_ws$/, '').replace(/^(backcountry_(ski|snowboard)|ski_tour|splitboard).*/, 'backcountry_skiing');
/** Von selbst kommen nur die gewählten Sportarten als Tour und Ski als Alpintag ins Skibuch. */
export const autoKind = (a, tours = TOUR_DEFAULT) => tours.includes(garminType(a)) ? 'TOUR' : /^resort_(ski|snowboard)/.test(garminType(a)) ? 'ALPIN' : null;
export function garminLabel(a) {
  const type = garminType(a);
  return { ...TOUR_TYPES, resort_skiing_snowboarding: 'Ski', resort_skiing: 'Ski', running: 'Laufen', cycling: 'Radfahren', hiking: 'Wandern', walking: 'Gehen' }[type]
    ?? (type.charAt(0).toUpperCase() + type.slice(1).replaceAll('_', ' '));
}

/** Liest, was der Kurzbefehl in die Zwischenablage gelegt hat; der Fehlertext ist für den Nutzer. */
export function parseGarmin(text) {
  const at = text.indexOf(GARMIN_MARK);
  if (at < 0) throw new Error('In der Zwischenablage liegen keine Garmin-Daten. Tippe zuerst auf „Von Garmin holen“.');
  const body = text.slice(at + GARMIN_MARK.length).trim();
  // Leer kann beides heißen: keine Aktivität oder abgelehnt. Der Kurzbefehl erfährt den Grund nicht.
  if (!body) throw new Error('Garmin hat nichts geliefert. Entweder gibt es im Zeitraum keine Aktivität, oder der Schlüssel ist abgelaufen.');
  let raw;
  for (const attempt of [body, `[${body.replace(/\}\s*\n\s*\{/g, '},{')}]`]) { // Kurzbefehle geben Listen auch zeilenweise aus
    try { raw = JSON.parse(attempt); break; } catch { /* nächster Versuch */ }
  }
  const list = Array.isArray(raw) ? raw : raw?.activityId ? [raw] : null;
  if (!list || list.some(a => !Number.isSafeInteger(a?.activityId))) throw new Error('Garmin hat die Abfrage abgelehnt. Meist ist der Schlüssel falsch oder abgelaufen.');
  const text0 = v => typeof v === 'string' ? v.trim() : '', num = v => Number.isFinite(v) && v > 0 ? v : null;
  return list.map(a => ({
    id: a.activityId, name: text0(a.activityName), place: text0(a.locationName), start: text0(a.startTimeLocal), type: text0(a.activityType?.typeKey),
    date: isDate(text0(a.startTimeLocal).slice(0, 10)) ? a.startTimeLocal.trim().slice(0, 10) : null, distance: num(a.distance), duration: num(a.duration), ascent: num(a.elevationGain),
  })).filter(a => a.date);
}

/** Touren mit Messdaten und Standard-Tourenski, Alpintage nur mit Datum. */
export function garminEntry(book, a, kind) {
  if (kind === 'ALPIN') return newEntry({ date: a.date, kind, garminId: a.id });
  return newEntry({
    date: a.date, kind, garminId: a.id, skiId: tourSki(book)?.id ?? null, place: a.name || 'Skitour', region: a.place,
    ascent: Math.round(a.ascent) || null, minutes: Math.round(a.duration / 60) || null, km: Math.round(a.distance / 10) / 100 || null,
  });
}

/** Der Eintrag zu dieser Aktivität; von Hand eingetragene zählen, wenn Art und Datum passen. */
export const entryFor = (book, a, tours) => book.entries.find(e => e.garminId === a.id)
  ?? book.entries.find(e => e.date === a.date && e.kind === autoKind(a, tours) && (e.garminId === null || e.kind === 'ALPIN'));

/**
 * Übernimmt neue Aktivitäten der automatischen Arten. Jede wird nur einmal angesehen, damit
 * gelöschte Einträge beim nächsten Abgleich nicht wiederkommen. Vorhandene Einträge bleiben unverändert.
 */
export const importGarmin = (book, list, tours) => [...list].sort((a, b) => a.start < b.start ? -1 : 1).reduce((b, a) => {
  const kind = autoKind(a, tours);
  if (!kind || b.garminSeen.includes(a.id)) return b;
  return { ...b, entries: entryFor(b, a, tours) ? b.entries : [...b.entries, garminEntry(b, a, kind)], garminSeen: [...b.garminSeen, a.id] };
}, book);
