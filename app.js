import * as M from './model.js';
import { scene, iconSvg } from './scene.js';

// ---- Bausteine ----

/** Baut ein Element. Texte landen immer als Text im Dokument, nie als HTML. */
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'vars') for (const [name, x] of Object.entries(v)) el.style.setProperty(name, x);
    else if (k === 'value' || k === 'checked') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(Infinity).filter(x => x != null && x !== false && x !== ''));
  return el;
}
/** Nur für die festen Zeichnungen aus scene.js. */
function svg(text) {
  const t = document.createElement('template');
  t.innerHTML = text;
  return t.content.firstChild;
}
const icon = name => svg(iconSvg(name));
const muted = (text, cls = '') => h('div', { class: 'm ' + cls }, text);
const card = (...kids) => h('div', { class: 'card' }, kids);
const round = (name, label, onclick, props = {}) => h('button', { type: 'button', 'aria-label': label, onclick, ...props, class: 'round ' + (props.class ?? '') }, icon(name));
const pill = (text, onclick) => h('button', { type: 'button', class: 'pill', onclick }, text);
const textButton = (text, onclick, cls = '') => h('button', { type: 'button', class: 'text ' + cls, onclick }, text);
const deleteRow = (text, onclick) => h('button', { type: 'button', class: 'card delete', onclick }, text);
const dot = kind => h('span', { class: 'dot ' + kind });
const empty = (title, hint) => h('div', { class: 'card empty' }, h('h2', {}, title), h('p', {}, hint));

/** Ersetzt den Inhalt und lässt den Fokus auf demselben Knopf. */
function fill(el, ...kids) {
  const key = el.contains(document.activeElement) && focusKey(document.activeElement);
  el.replaceChildren(...kids.flat(Infinity).filter(Boolean));
  if (key) [...el.querySelectorAll('button, input, textarea')].find(x => focusKey(x) === key)?.focus({ preventScroll: true });
}
const focusKey = el => el.tagName + (el.getAttribute('aria-label') ?? el.textContent);

// ---- Formate ----

const formatter = options => { const f = new Intl.DateTimeFormat('de-DE', { timeZone: 'UTC', ...options }); return date => f.format(new Date(date + 'T00:00:00Z')); };
const day = formatter({ weekday: 'short', day: 'numeric', month: 'short' });
const full = formatter({ day: 'numeric', month: 'short', year: 'numeric' });
const monthShort = formatter({ month: 'short' }), monthLong = formatter({ month: 'long' });
const grouped = n => n.toLocaleString('de-DE');
const comma = n => n.toLocaleString('de-DE', { maximumFractionDigits: 1 });
const days = n => n === 1 ? '1 Tag' : `${grouped(n)} Tage`;
const duration = min => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')} h`;
const label = kind => kind === 'TOUR' ? 'Skitour' : 'Alpin';
const digits = (text, max) => text.replace(/\D/g, '').slice(0, max);
const sum = list => list.reduce((a, b) => a + b, 0);
const by = (key, dir = -1) => (a, b) => a[key] < b[key] ? -dir : a[key] > b[key] ? dir : 0;

/** Gleiche Reihenfolge wie in der Android-App; gespeichert wird der Index. Dritter Wert: Schriftfarbe darauf. */
const colors = [
  ['Rot', '229 72 77', '#000'], ['Orange', '242 130 46', '#000'], ['Gelb', '240 190 34', '#000'], ['Grün', '61 170 92', '#000'],
  ['Türkis', '31 175 180', '#000'], ['Blau', '59 130 230', '#000'], ['Violett', '138 99 224', '#fff'], ['Pink', '224 86 158', '#000'],
];
const tone = index => colors[index] ? { class: 'tone', vars: { '--tone': colors[index][1], '--on': colors[index][2] } } : {};
const toned = (index, cls) => { const t = tone(index); return { ...t, class: `${cls} ${t.class ?? ''}` }; };

// ---- Speicher ----

const KEY = 'skibuch';
const store = {
  get: (key, fallback) => { try { return JSON.parse(localStorage.getItem(`${KEY}-${key}`)) ?? fallback; } catch { return fallback; } },
  set: (key, value) => { try { localStorage.setItem(`${KEY}-${key}`, JSON.stringify(value)); } catch { /* nur Einstellungen */ } },
};

let book = load();
let tab = 'season', year = M.seasonOf(M.today()), query = '';
const scrolls = {};

function load() {
  let text = null;
  try {
    text = localStorage.getItem(KEY);
    return text === null ? M.EMPTY : M.parse(text);
  } catch (e) {
    // Unlesbare Daten nie überschreiben, sondern beiseitelegen.
    try { if (text !== null) localStorage.setItem(`${KEY}-defekt-${Date.now()}`, text); } catch { /* voll oder gesperrt */ }
    setTimeout(() => toast(text === null ? 'Dieser Browser speichert keine Daten. Ist das ein privater Tab?' : 'Daten nicht lesbar. Bitte ein Backup importieren.'));
    return M.EMPTY;
  }
}

/** Speichert zuerst und zeigt erst dann den neuen Stand. */
function update(next, text, undo = book) {
  try {
    localStorage.setItem(KEY, M.toJson(next));
  } catch {
    toast('Speichern fehlgeschlagen. Der Speicher ist voll oder gesperrt.');
    return false;
  }
  book = next;
  store.set('changed', true);
  if (!store.get('since')) store.set('since', M.today());
  navigator.storage?.persist?.();
  render();
  toast(text, text && (() => update(undo)));
  return true;
}

// Ein zweites Fenster hat gespeichert: dessen Stand übernehmen statt ihn später zu überschreiben.
addEventListener('storage', e => { if (e.key === KEY || e.key === null) { book = load(); toast(); render(); } });

// ---- Meldung und Dialoge ----

const toastBox = h('div', { id: 'toast', role: 'status' });
let toastTimer;
function toast(text, undo) {
  clearTimeout(toastTimer);
  toastBox.replaceChildren();
  if (!text) return;
  toastBox.append(h('div', {}, text, undo && textButton('Rückgängig', undo)));
  toastTimer = setTimeout(() => toastBox.replaceChildren(), undo ? 10000 : 5000);
}

/** `build` bekommt eine Funktion zum Schließen; ein Tipp daneben schließt auch. */
function dialog(cls, name, build) {
  const el = h('dialog', { class: cls, 'aria-label': name, onclose: () => el.remove(), onclick: e => { if (e.target === el) el.close(); } });
  el.append(h('div', {}, build(() => el.close())));
  document.body.append(el);
  el.showModal();
}

function pickDate(title, confirm, onPick) {
  dialog('', title, close => {
    const input = h('input', { type: 'date', 'aria-label': 'Datum', min: '1950-01-01', max: '2100-12-31', required: true, value: M.today() });
    return [h('h2', {}, title), input, pill(confirm, () => { if (input.reportValidity()) { close(); onPick(input.value); } }), textButton('Abbrechen', close)];
  });
}

// ---- Seiten: jede offene Seite ist ein Schritt im Browserverlauf, damit "Zurück" überall geht ----

const app = document.getElementById('app');
const screen = h('main', { class: 'screen' });
const tabs = h('div', { class: 'tabs' });
const pages = h('div');
app.append(screen, tabs, pages, toastBox);
let mounted = []; // { page, el, back }

const stack = () => history.state?.pages ?? [];
const open = page => { history.pushState({ pages: [...stack(), page] }, ''); showPages(); };
const close = (steps = 1) => history.go(-steps);
addEventListener('popstate', () => { document.querySelectorAll('dialog').forEach(d => d.close()); showPages(); });

function showPages(animate = true) {
  const want = stack();
  while (mounted.length && (mounted.length > want.length || mounted.at(-1).page !== want[mounted.length - 1])) {
    const { el, back } = mounted.pop();
    el.classList.add('leaving');
    el.inert = true;
    setTimeout(() => el.remove(), 230);
    if (back?.isConnected) back.focus({ preventScroll: true });
  }
  while (mounted.length < want.length) {
    const page = want[mounted.length], el = h('section', { class: 'sheet' + (animate ? '' : ' still'), tabindex: '-1' });
    if (!pageContent(page, el)) { history.replaceState({ pages: mounted.map(m => m.page) }, ''); break; }
    mounted.push({ page, el, back: document.activeElement });
    pages.append(el);
    el.focus({ preventScroll: true });
  }
  mounted.forEach(({ el }, i) => { el.inert = i < mounted.length - 1; });
  screen.inert = tabs.inert = mounted.length > 0;
  toastBox.classList.toggle('low', mounted.length > 0);
  themeColor();
}

/** Füllt `el`; falsch, wenn es den Eintrag nicht mehr gibt. */
function pageContent(page, el) {
  const [type, id] = page.split(/\/(.*)/s);
  const ski = book.skis.find(s => s.id === id), entry = book.entries.find(e => e.id === id);
  if (type === 'entry' && (entry || id === 'alpin' || id === 'tour')) entryForm(el, entry, id === 'tour' ? 'TOUR' : 'ALPIN');
  else if (type === 'ski' && ski) skiDetail(el, ski);
  else if (type === 'skiedit' && (ski || id === 'new')) skiForm(el, ski);
  else if (type === 'totals') totalsForm(el);
  else if (type === 'garmin') garminPage(el);
  else return false;
  return true;
}

function sheet(el, title, right, ...content) {
  el.setAttribute('aria-label', title);
  fill(el, h('header', {}, round('close', 'Schließen', () => close()), h('h1', {}, title), right ?? h('span')), h('main', {}, content));
}
const doneButton = onclick => round('check', 'Speichern', onclick, { class: 'done' });

function render() {
  scrolls[tab] = screen.scrollTop;
  draw();
  // Die Skiseite zeigt gespeicherte Daten und zieht mit; Formulare behalten ihre Eingaben.
  for (const { page, el } of mounted) if (/^(ski|garmin)\//.test(page)) { const at = el.scrollTop; pageContent(page, el); el.scrollTop = at; }
}
function draw() {
  screen.className = 'screen' + (tab === 'season' ? ' season' : '');
  fill(screen, screens[tab]());
  screen.scrollTop = scrolls[tab] ?? 0;
  drawTabs();
  themeColor();
}
function go(next) {
  scrolls[tab] = screen.scrollTop;
  tab = next;
  draw();
}

const tabList = [['season', 'Saison'], ['days', 'Tage'], ['tours', 'Touren'], ['skis', 'Ski'], ['stats', 'Statistik']];
function drawTabs() {
  const [text, description, page] = tab === 'skis' ? ['Ski', 'Ski anlegen', 'skiedit/new'] : tab === 'tours' ? ['Tour', 'Tour eintragen', 'entry/tour'] : ['Skitag', 'Skitag eintragen', 'entry/alpin'];
  const above = store.get('plus') === 'above', at = tabList.findIndex(([key]) => key === tab);
  document.documentElement.dataset.plus = above ? 'above' : 'in';
  tabs.style.setProperty('--ground', tab === 'season' ? 'var(--sheet)' : 'var(--bg)');
  if (!tabs.firstChild) tabs.append(h('div'), h('div', { class: 'glass' },
    h('nav', { 'aria-label': 'Bereiche' }, tabList.map(([key, name]) => h('button', { type: 'button', onclick: () => key === tab ? screen.scrollTo({ top: 0, behavior: 'smooth' }) : go(key) }, icon(key), name))), h('div')));
  const [slot, bar] = tabs.children, nav = bar.firstChild;
  nav.style.setProperty('--at', at);
  [...nav.children].forEach((b, i) => i === at ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  slot.replaceChildren(...above ? [h('button', { type: 'button', class: 'above', 'aria-label': description, onclick: () => open(page) }, icon('add'), text)] : []);
  slot.hidden = !above;
  bar.lastChild.replaceChildren(...above ? [] : [h('button', { type: 'button', class: 'plus', 'aria-label': description, onclick: () => open(page) }, icon('add'))]);
}

// ---- Saison ----

const isApp = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isApple = /iPhone|iPad|iPod/.test(navigator.userAgent) || /Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1;

/** Kurzbefehle gibt es auf iPhone, iPad und Mac. */
const hasShortcuts = isApple || /Macintosh/.test(navigator.userAgent);

/** Höchstens ein Hinweis: erst die Einrichtung, dann ab und zu ein Backup. */
function hint() {
  if (isApple && !isApp) return h('div', { class: 'hint' }, h('b', {}, 'Erst als App hinzufügen'),
    'Tippe in Safari auf „Teilen“ und dann auf „Zum Home-Bildschirm“. Öffne Skibuch danach über das neue Symbol und trage erst dort etwas ein, denn die App und Safari speichern getrennt.');
  if (!book.entries.length && !book.skis.length && !book.carries.length) return h('div', { class: 'hint' }, h('b', {}, 'So fängst du an'),
    'Lege im Tab Ski deine Ski an und trage dann mit + deine Skitage ein. Frühere Saisons gehen über das Menü oben rechts. Alles bleibt nur auf diesem Gerät.');
  if (store.get('changed') && M.addDays(store.get('since') ?? M.today(), 60) <= M.today()) return h('div', { class: 'hint' }, h('b', {}, 'Zeit für ein Backup'),
    'Deine Daten liegen nur auf diesem Gerät. Speichere ab und zu eine Kopie, zum Beispiel in iCloud oder Google Drive.',
    h('div', { class: 'row' }, pill('Backup exportieren', exportBackup), textButton('Später', () => { store.set('since', M.today()); render(); })));
}

function seasonScreen() {
  const s = M.season(book, year), carry = M.carryOf(book, year);
  const years = [...M.seasons(book).map(x => x.startYear), M.seasonOf(M.today())];
  const to = y => { year = y; render(); };
  const fact = (name, value, kind) => h('div', {}, h('b', {}, value), h('div', { class: 'row m' }, kind && dot(kind), name));
  return [
    h('div', { class: 'sky' }, svg(scene),
      h('header', {},
        round('back', 'Vorherige Saison', () => to(year - 1), { disabled: year <= Math.min(...years) }),
        h('span', {}, M.seasonLabel(year)),
        h('div', {}, year < Math.max(...years) && round('forward', 'Nächste Saison', () => to(year + 1)), round('more', 'Menü', menu))),
      h('div', { class: 'big' }, String(s.days)), h('div', { class: 'unit' }, s.days === 1 ? 'Skitag' : 'Skitage')),
    h('div', { class: 'panel' }, h('div', {},
      hint(),
      h('div', { class: 'facts' },
        fact('Alpin', s.split ? String(s.alpineDays) : '–', 'ALPIN'), fact('Touren', s.split ? String(s.tourDays) : '–', 'TOUR'), fact('Höhenmeter', s.split ? grouped(s.ascent) : '–')),
      (!carry || book.entries.some(e => M.seasonOf(e.date) === year)) && calendar(),
      carry && muted(`${days(M.carryDays(carry))} aus Notizen`))),
  ];
}

/** Ein Punkt pro Tag, eine Zeile pro Monat. Piste und Tour am selben Tag: zweifarbiger Punkt. */
function calendar() {
  const kinds = new Map();
  for (const e of book.entries) if (M.seasonOf(e.date) === year) kinds.set(e.date, (kinds.get(e.date) ?? new Set()).add(e.kind));
  const used = [...kinds.keys()].map(d => d.slice(0, 7));
  const months = Array.from({ length: 12 }, (_, i) => `${i < 4 ? year : year + 1}-${String((i + 8) % 12 + 1).padStart(2, '0')}`);
  const first = [`${year}-12`, ...used].sort()[0], last = [`${year + 1}-04`, ...used].sort().at(-1);
  return h('div', { class: 'months' }, months.filter(m => m >= first && m <= last).map(m => {
    const dots = [];
    for (let d = m + '-01'; d.startsWith(m); d = M.addDays(d, 1)) {
      const k = kinds.get(d);
      dots.push(k ? h('i', { class: 'on', vars: { '--l': k.has('ALPIN') ? 'var(--alpin)' : 'var(--tour)', '--r': k.has('TOUR') ? 'var(--tour)' : 'var(--alpin)' } }) : h('i'));
    }
    const count = [...kinds.keys()].filter(d => d.startsWith(m)).length;
    return h('div', { role: 'img', 'aria-label': `${monthLong(m + '-01')}: ${days(count)}` }, muted(monthShort(m + '-01').slice(0, 3)), h('div', { class: 'month' }, dots));
  }));
}

function menu() {
  dialog('menu', 'Menü', close => {
    const entry = (text, action) => h('button', { type: 'button', class: 'entry', onclick: () => { close(); action(); } }, text);
    const setting = (labels, keys, name, apply) => segmented(labels, Math.max(0, keys.indexOf(store.get(name))), i => { store.set(name, keys[i]); apply(); });
    return [
      muted('Darstellung'), setting(['Auto', 'Hell', 'Dunkel'], ['auto', 'light', 'dark'], 'look', applyLook),
      muted('Plus-Button'), setting(['In der Leiste', 'Darüber'], ['in', 'above'], 'plus', drawTabs),
      entry('Frühere Saisons eintragen', () => open('totals/')), hasShortcuts && entry('Garmin (Test)', () => open('garmin/')), entry('Backup exportieren', exportBackup), entry('Backup importieren', importBackup),
      muted('Alle Daten liegen nur auf diesem Gerät.'),
    ];
  });
}

const media = matchMedia('(prefers-color-scheme: dark)');
function applyLook() {
  const look = store.get('look', 'auto');
  document.documentElement.dataset.theme = look === 'dark' || look === 'auto' && media.matches ? 'dark' : 'light';
  themeColor();
}
media.addEventListener('change', applyLook);
function themeColor() {
  const color = getComputedStyle(document.documentElement).getPropertyValue(tab === 'season' && !mounted.length ? '--sky-top' : '--bg').trim();
  document.querySelector('meta[name=theme-color]').content = color;
}

// ---- Backup ----

async function exportBackup() {
  const file = new File([M.toJson(book)], `skibuch-${M.today()}.json`, { type: 'application/json' });
  try {
    // Auf dem iPhone öffnet das Teilen-Menü mit "In Dateien sichern".
    if (isApple && navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] });
    else {
      const url = URL.createObjectURL(file);
      h('a', { href: url, download: file.name }).click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    }
  } catch (e) {
    if (e.name !== 'AbortError') toast('Export fehlgeschlagen');
    return;
  }
  store.set('changed', false);
  store.set('since', M.today());
  render();
  toast('Backup exportiert');
}

function importBackup() {
  const input = h('input', { type: 'file', accept: '.json,application/json', onchange: async () => {
    let incoming;
    try { incoming = M.parse(await input.files[0].text()); } catch { return toast('Das ist kein gültiges Skibuch-Backup'); }
    const summary = b => `${b.entries.length === 1 ? '1 Eintrag' : `${b.entries.length} Einträge`}, ${b.skis.length} Ski, ${b.carries.length} Saisons aus Notizen`;
    dialog('', 'Backup importieren', close => [
      h('h2', {}, 'Backup importieren?'),
      h('p', { class: 'm' }, `In der Datei: ${summary(incoming)}.\nIn der App: ${summary(book)}.\n\nHinzufügen ergänzt nur, was fehlt. Ersetzen löscht vorher alles in der App.`),
      pill('Hinzufügen', () => { close(); update(M.merge(book, incoming), 'Daten hinzugefügt'); }),
      textButton('Alles ersetzen', () => { close(); update(incoming, 'Daten ersetzt'); }, 'err'),
      textButton('Abbrechen', close),
    ]);
  } });
  input.click();
}

// ---- Tage ----

function daysScreen() {
  const list = [...book.entries].sort(by('date'));
  return h('div', { class: 'wrap' }, h('h1', {}, 'Tage'),
    !list.length && !book.carries.length && empty('Noch keine Skitage', 'Mit + trägst du einen Tag oder mehrere am Stück ein.'),
    M.seasons(book).map(s => {
      const carry = M.carryOf(book, s.startYear);
      return [
        h('div', { class: 'head' }, h('h2', {}, M.seasonLabel(s.startYear)), muted(s.days === 1 ? '1 Skitag' : `${s.days} Skitage`)),
        card(
          list.filter(e => M.seasonOf(e.date) === s.startYear).map(e => {
            const ski = book.skis.find(x => x.id === e.skiId)?.name;
            return h('button', { type: 'button', class: 'item', onclick: () => open('entry/' + e.id) }, dot(e.kind),
              h('div', { class: 'grow' }, h('div', {}, e.place || label(e.kind)), muted([e.place && label(e.kind), ski].filter(Boolean).join(' · ') || 'Kein Ski zugeordnet')),
              muted(day(e.date)));
          }),
          carry && h('button', { type: 'button', class: 'item m-item', onclick: () => open('totals/') },
            muted(`${days(M.carryDays(carry))} aus Notizen` + (carry.until < M.seasonEnd(s.startYear) ? ` bis ${full(carry.until)}` : '')))),
      ];
    }));
}

// ---- Touren ----

function toursScreen() {
  const all = book.entries.filter(e => e.kind === 'TOUR').sort(by('date'));
  if (!all.length) return h('div', { class: 'wrap' }, h('h1', {}, 'Touren'), empty('Noch keine Touren', 'Mit + trägst du deine erste Skitour ein.'));
  const results = h('div', { class: 'stack' });
  // Jedes Suchwort muss irgendwo in der Tour vorkommen, z. B. "stubaital 2026".
  const search = () => {
    const words = query.toLowerCase().trim().split(/\s+/);
    const shown = all.filter(t => {
      const text = [t.place, t.mountain, t.region, t.partners, t.notes, full(t.date), M.seasonLabel(M.seasonOf(t.date))].join(' ').toLowerCase();
      return words.every(w => text.includes(w));
    });
    clear.hidden = !query;
    results.replaceChildren(muted(`${shown.length === 1 ? '1 Tour' : `${shown.length} Touren`} · ${grouped(sum(shown.map(t => t.ascent ?? 0)))} hm`, 'note'), ...shown.map(tourCard));
  };
  const input = h('input', { type: 'search', 'aria-label': 'Touren suchen', placeholder: 'Tour, Berg, Region, Person, Jahr', enterkeyhint: 'search', autocomplete: 'off', value: query,
    oninput: () => { query = input.value; search(); }, onkeydown: e => { if (e.key === 'Enter') input.blur(); } });
  const clear = round('close', 'Suche leeren', () => { query = input.value = ''; search(); input.focus(); }, { class: 'plain' });
  search();
  return h('div', { class: 'wrap' }, h('h1', {}, 'Touren'), h('div', { class: 'search' }, icon('search'), input, clear), results);
}

function tourCard(t) {
  const facts = [t.ascent != null && `${grouped(t.ascent)} hm`, t.minutes != null && duration(t.minutes), t.km != null && `${comma(t.km)} km`].filter(Boolean);
  const mountain = t.place.toLowerCase().includes(t.mountain.toLowerCase()) ? '' : t.mountain;
  return h('button', { type: 'button', class: 'card pad', onclick: () => open('entry/' + t.id) },
    h('div', { class: 'title' }, t.place), muted([full(t.date), mountain, t.region, t.partners].filter(x => x.trim()).join(' · ')),
    facts.length > 0 && h('div', { class: 'tags' }, facts.map(f => h('span', {}, f))));
}

// ---- Formularteile ----

function segmented(labels, selected, onSelect) {
  const el = h('div', { class: 'segments', vars: { '--n': labels.length } }, labels.map((text, i) => h('button', { type: 'button', onclick: () => { mark(i); onSelect(i); } }, text)));
  const mark = at => { el.style.setProperty('--at', at); [...el.children].forEach((b, i) => b.setAttribute('aria-pressed', i === at)); };
  mark(selected);
  return el;
}

/** Zeile mit Beschriftung links; `max` erlaubt nur Ziffern bis zu dieser Länge. */
function field(name, f, key, { placeholder = 'Optional', max, unit, mode, onchange } = {}) {
  const input = fieldInput(name, f, key, { placeholder, max, mode, onchange });
  return h('label', { class: 'form' }, h('span', {}, name), input, unit && h('span', { class: 'm' }, unit));
}
function fieldInput(name, f, key, { placeholder = '0', max, mode, cls, onchange }) {
  const input = h('input', { 'aria-label': name, placeholder, class: cls, inputmode: mode ?? (max && 'numeric'), autocomplete: 'off', enterkeyhint: 'done', value: f[key],
    oninput: () => { if (max) { const v = digits(input.value, max); if (v !== input.value) input.value = v; } f[key] = input.value; onchange?.(input); },
    onkeydown: e => { if (e.key === 'Enter') input.blur(); } });
  return input;
}
const toggle = (name, f, key) => h('label', { class: 'form' }, h('span', { class: 'grow' }, name), h('input', { type: 'checkbox', role: 'switch', class: 'switch', checked: f[key], onchange: e => { f[key] = e.target.checked; } }));

// ---- Eintrag ----

function entryForm(el, old, startKind) {
  const usable = id => book.skis.some(s => s.id === id && !s.archived) ? id : null;
  const lastSki = kind => (kind === 'TOUR' && M.tourSki(book)?.id) || usable(book.entries.filter(e => e.kind === kind).sort(by('date'))[0]?.skiId);
  const text = v => v == null ? '' : String(v).replace('.', ',');
  const kind0 = old?.kind ?? startKind;
  const f = {
    kind: kind0, date: old?.date ?? M.today(), count: 1, ski: old ? old.skiId : lastSki(kind0),
    place: old?.place ?? '', mountain: old?.mountain ?? '', summit: text(old?.summit), region: old?.region ?? '', ascent: text(old?.ascent),
    hours: old?.minutes == null ? '' : String(Math.floor(old.minutes / 60)), minutes: old?.minutes == null ? '' : String(old.minutes % 60),
    km: text(old?.km), partners: old?.partners ?? '', notes: old?.notes ?? '',
  };
  const isTour = () => f.kind === 'TOUR', several = () => !old && !isTour();
  const int = v => v === '' ? null : Number(v);
  const kmValue = () => f.km.trim() === '' ? null : Number(f.km.trim().replace(',', '.'));
  const kmBad = () => isTour() && !(kmValue() === null || kmValue() >= 0 && Number.isFinite(kmValue()));
  const done = doneButton(save);
  const check = () => { done.disabled = kmBad() || !M.isDate(f.date) || isTour() && !f.place.trim(); };

  function save() {
    const base = M.newEntry({ id: old?.id ?? M.newId(), date: f.date, kind: f.kind, skiId: f.ski, place: f.place.trim(), notes: f.notes.trim(), garminId: old?.garminId ?? null });
    const time = f.hours === '' && f.minutes === '' ? null : Number(f.hours) * 60 + Number(f.minutes);
    const entry = isTour() ? { ...base, mountain: f.mountain.trim(), summit: int(f.summit), region: f.region.trim(), ascent: int(f.ascent), minutes: time, km: kmValue(), partners: f.partners.trim() } : base;
    let next, message;
    if (several()) {
      next = M.putDays(book, entry, f.count);
      const added = next.entries.length - book.entries.length;
      message = added === 0 ? 'War schon eingetragen' : added === 1 ? '1 Skitag eingetragen' : `${added} Skitage eingetragen`;
    } else {
      next = M.putEntry(book, entry);
      message = isTour() ? 'Tour gespeichert' : 'Skitag gespeichert';
    }
    if (update(next, message)) close();
  }

  function draw() {
    const date = h('input', { type: 'date', 'aria-label': 'Datum', min: '1950-01-01', max: '2100-12-31', value: f.date, onchange: () => {
      f.date = date.validity.valid ? date.value : '';
      until.textContent = f.date && f.count > 1 ? `bis ${day(M.addDays(f.date, f.count - 1))}` : '';
      date.classList.toggle('err', !f.date);
      check();
    } });
    const until = muted(f.date && f.count > 1 ? `bis ${day(M.addDays(f.date, f.count - 1))}` : '');
    const choices = book.skis.filter(s => !s.archived || s.id === f.ski);
    const place = options => ({ ...options, onchange: check });
    sheet(el, old ? 'Eintrag bearbeiten' : isTour() ? 'Neue Skitour' : 'Neuer Skitag', done,
      segmented(['Alpin', 'Skitour'], isTour() ? 1 : 0, i => { f.kind = i ? 'TOUR' : 'ALPIN'; if (!old) f.ski = lastSki(f.kind); draw(); }),
      card(
        h('div', { class: 'form' }, h('span', { class: 'grow' }, several() && f.count > 1 ? 'Erster Tag' : 'Datum'), date),
        several() && h('div', { class: 'form' }, h('div', { class: 'grow' }, days(f.count) + (f.count > 1 ? ' am Stück' : ''), until),
          h('div', { class: 'stepper' }, round('remove', 'Ein Tag weniger', () => { f.count--; draw(); }, { class: 'plain', disabled: f.count <= 1 }), round('add', 'Ein Tag mehr', () => { f.count++; draw(); }, { class: 'plain', disabled: f.count >= 60 })))),
      card(h('div', { class: 'chips' }, 'Ski', !choices.length && muted('Noch keine Ski angelegt. Das geht im Tab Ski.'),
        h('div', {}, choices.map(s => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(s.id === f.ski), onclick: () => { f.ski = f.ski === s.id ? null : s.id; draw(); } }, h('span', tone(s.color), s.name)))))),
      isTour() ? [
        card(field('Tour', f, 'place', place({ placeholder: 'Name eingeben' })), field('Berg', f, 'mountain'), field('Höhe des Berges', f, 'summit', { placeholder: '0', max: 4, unit: 'm' }), field('Region', f, 'region')),
        card(
          field('Höhenmeter', f, 'ascent', { placeholder: '0', max: 5, unit: 'hm' }),
          field('Strecke', f, 'km', { placeholder: '0', mode: 'decimal', unit: 'km', onchange: input => { input.classList.toggle('err', kmBad()); check(); } }),
          h('div', { class: 'form' }, h('span', { class: 'grow' }, 'Dauer'), fieldInput('Stunden', f, 'hours', { max: 2, cls: 'short' }), h('span', { class: 'm' }, 'h'), fieldInput('Minuten', f, 'minutes', { max: 2, cls: 'short' }), h('span', { class: 'm' }, 'min'))),
        card(field('Personen', f, 'partners')),
      ] : card(field('Skigebiet', f, 'place')),
      card(h('textarea', { 'aria-label': 'Bemerkungen', placeholder: 'Bemerkungen', rows: 3, value: f.notes, oninput: e => { f.notes = e.target.value; } })),
      old && deleteRow('Eintrag löschen', () => { if (update({ ...book, entries: book.entries.filter(e => e.id !== old.id) }, 'Eintrag gelöscht')) close(); }));
    check();
  }
  draw();
}

// ---- Frühere Saisons ----

/** Gesamtzahl der Skitage je Saison, für alles aus der Zeit vor der App. Leer heißt: keine Angabe. */
function totalsForm(el) {
  const now = M.today(), current = M.seasonOf(now);
  const f = {}, rows = [];
  const done = doneButton(() => {
    const next = rows.reduce((b, r) => M.putTotal(b, r.year, f[r.year] === '' ? null : Number(f[r.year]), now), book);
    if (next === book || update(next, 'Saisons gespeichert')) close();
  });
  const row = y => {
    f[y] = M.carryOf(book, y) ? String(M.daysUntil(book, y, now)) : '';
    const dated = M.daysUntil(book, y, now, true);
    const error = h('div', { class: 'm err note', role: 'alert', hidden: true });
    error.style.paddingBottom = '12px';
    const r = { year: y, bad: false };
    rows.push(r);
    return [field(M.seasonLabel(y) + (y === current ? ' bisher' : ''), f, y, { placeholder: String(dated), max: 3, unit: 'Tage', onchange: input => {
      const n = Number(f[y]);
      r.bad = f[y] !== '' && (n < Math.max(1, dated) || n > 366);
      input.classList.toggle('err', r.bad);
      error.hidden = !r.bad;
      error.textContent = dated > n ? `${days(dated)} sind schon einzeln eingetragen, weniger geht nicht.` : 'Bitte 1 bis 366 eingeben oder leer lassen.';
      done.disabled = rows.some(x => x.bad);
    } }), error];
  };
  const older = card();
  const add = n => { for (let i = 0; i < n; i++) more.before(...row(current - rows.length)); };
  const more = h('button', { type: 'button', class: 'form text', onclick: () => add(5) }, 'Ältere Saisons anzeigen');
  older.append(more);
  const first = card(row(current));
  add(Math.max(10, current - Math.min(current, ...book.carries.map(c => c.startYear))));
  sheet(el, 'Frühere Saisons', done,
    h('div', {}, first, muted('Alle Skitage bis heute. Was du danach einträgst, zählt dazu.', 'note')),
    h('div', {}, older, muted('Gesamtzahl der Saison. Tage und Touren, die du einzeln einträgst, sind darin schon enthalten.', 'note')));
}

// ---- Ski ----

function skisScreen() {
  const active = book.skis.filter(s => !s.archived), archived = book.skis.filter(s => s.archived);
  const list = h('div', { class: 'stack' });
  const move = (i, to) => { const ids = active.map(s => s.id); ids.splice(to, 0, ...ids.splice(i, 1)); update(M.reorder(book, ids)); };
  list.append(...active.map((s, i) => skiCard(s,
    i > 0 && h('button', { type: 'button', class: 'sr', onclick: () => move(i, i - 1) }, `${s.name} nach oben`),
    i < active.length - 1 && h('button', { type: 'button', class: 'sr', onclick: () => move(i, i + 1) }, `${s.name} nach unten`))));
  sortable(list, move);
  return h('div', { class: 'wrap' }, h('h1', {}, 'Ski'), !book.skis.length && empty('Noch keine Ski', 'Mit + legst du dein erstes Paar an.'), list,
    archived.length > 0 && [h('h2', { class: 'section' }, 'Archiv'), h('div', { class: 'stack' }, archived.map(s => skiCard(s)))]);
}

const skiCard = (ski, ...extra) => h('div', { class: 'ski' },
  h('button', { ...toned(ski.color, 'card'), type: 'button', onclick: () => open('ski/' + ski.id) },
    h('div', { class: 'row' }, h('span', { class: 'grow name' }, ski.name), h('span', {}, `${days(M.skiDays(book, ski))} gesamt`)), since(ski, true)), extra);

/** Skitage seit dem letzten Service; ohne Service alle Tage des Skis. `short` für die Übersicht: ohne Datum. */
const since = (ski, short) => h('div', { class: 'since' }, [['Kanten', 'edges'], ['Belag', 'wax']].map(([name, what]) => {
  const last = M.lastService(book, ski.id, what);
  return h('div', {}, h('b', {}, days(last ? M.daysSince(book, ski.id, last) : M.skiDays(book, ski))), muted(short ? name : last ? `${name} seit ${full(last)}` : `${name}: kein Eintrag`));
}));

/** Karten lange drücken und verschieben; `onMove` bekommt beim Loslassen alten und neuen Platz. */
function sortable(list, onMove) {
  let timer, drag = null, swallow = false;
  const items = () => [...list.children];

  const place = () => {
    const dy = drag.y - drag.y0 + screen.scrollTop - drag.scroll0;
    const { boxes, from } = drag, me = boxes[from], center = me.top + me.height / 2 + dy;
    drag.to = from;
    boxes.forEach((b, i) => {
      const middle = b.top + b.height / 2;
      if (i > from && center > middle) drag.to = i;
      if (i < from && center < middle) drag.to = Math.min(drag.to, i);
    });
    items().forEach((el, i) => {
      const shift = i === from ? dy : i > from && i <= drag.to ? -(me.height + 12) : i < from && i >= drag.to ? me.height + 12 : 0;
      el.style.transform = shift ? `translateY(${shift}px)` : '';
    });
  };
  // Am oberen und unteren Rand rollt die Liste mit.
  const roll = () => {
    if (!drag) return;
    const over = drag.y - (innerHeight - 150), under = 90 - drag.y;
    if (over > 0 || under > 0) { screen.scrollTop += over > 0 ? Math.min(over * .12, 14) : -Math.min(under * .12, 14); place(); }
    requestAnimationFrame(roll);
  };
  const lift = (el, e) => {
    drag = { from: items().indexOf(el), to: items().indexOf(el), y0: e.clientY, y: e.clientY, scroll0: screen.scrollTop, id: e.pointerId,
      boxes: items().map(x => ({ top: x.offsetTop, height: x.offsetHeight })) };
    el.firstChild.setPointerCapture?.(e.pointerId);
    list.classList.add('dragging');
    el.classList.add('lifted');
    navigator.vibrate?.(15);
    requestAnimationFrame(roll);
  };
  const drop = commit => {
    clearTimeout(timer);
    if (!drag) return;
    const { from, to } = drag;
    drag = null;
    swallow = true; // Der Klick nach dem Loslassen soll die Karte nicht öffnen.
    setTimeout(() => { swallow = false; }, 50);
    list.classList.remove('dragging');
    items().forEach(x => { x.style.transform = ''; x.classList.remove('lifted'); });
    if (commit && from !== to) onMove(from, to);
  };
  let start;
  list.addEventListener('pointerdown', e => {
    const el = e.target.closest('.ski');
    if (!el || e.button || drag || e.target.closest('.sr')) return;
    start = e;
    clearTimeout(timer);
    timer = setTimeout(() => lift(el, e), 420);
  });
  list.addEventListener('pointermove', e => {
    if (drag) { if (e.pointerId === drag.id) { drag.y = e.clientY; place(); } }
    else if (start && Math.hypot(e.clientX - start.clientX, e.clientY - start.clientY) > 9) clearTimeout(timer);
  });
  list.addEventListener('pointerup', () => drop(true));
  list.addEventListener('pointercancel', () => drop(false));
  list.addEventListener('touchmove', e => { if (drag) e.preventDefault(); }, { passive: false });
  list.addEventListener('contextmenu', e => e.preventDefault());
  list.addEventListener('click', e => { if (swallow) { e.stopPropagation(); e.preventDefault(); } }, true);
}

function skiDetail(el, ski) {
  const n = M.skiDays(book, ski), log = book.services.filter(s => s.skiId === ski.id).sort(by('date'));
  const add = (what, title, confirm, message) => () => pickDate(title, confirm, date => update(M.addService(book, ski.id, date, what), message));
  sheet(el, ski.name, round('edit', 'Ski bearbeiten', () => open('skiedit/' + ski.id)),
    h('div', toned(ski.color, 'card total'), h('b', {}, String(n)), muted(n === 1 ? 'Tag gesamt' : 'Tage gesamt')),
    h('div', { class: 'card pad' }, since(ski), h('div', { class: 'pair' },
      pill('Geschliffen', add('edges', 'Kanten geschliffen', 'Kanten eintragen', 'Kanten eingetragen')), pill('Gewachst', add('wax', 'Belag gewachst', 'Wachsen eintragen', 'Wachsen eingetragen')))),
    log.length > 0 && h('div', {}, h('h2', { class: 'section' }, 'Verlauf'), card(log.map(s => h('div', { class: 'form' },
      h('div', { class: 'grow' }, [s.edges && 'Kanten', s.wax && 'Belag'].filter(Boolean).join(' und '), muted(full(s.date))),
      round('delete', `Service vom ${full(s.date)} löschen`, () => update({ ...book, services: book.services.filter(x => x.id !== s.id) }, 'Service gelöscht'), { class: 'plain err' }))))));
}

function skiForm(el, old) {
  const f = { name: old?.name ?? '', start: old?.startDays ? String(old.startDays) : '', archived: old?.archived ?? false, color: old?.color ?? null, touring: !!old && book.tourSkiId === old.id };
  const done = doneButton(() => {
    const ski = { ...(old ?? M.newSki({})), name: f.name.trim(), startDays: Number(f.start), archived: f.archived, color: f.color };
    const tourSkiId = f.touring ? ski.id : book.tourSkiId === ski.id ? null : book.tourSkiId;
    if (update({ ...M.putSki(book, ski), tourSkiId }, 'Ski gespeichert')) close();
  });
  const check = () => { done.disabled = !f.name.trim(); };
  const swatch = (name, index) => h('button', { type: 'button', class: 'swatch', role: 'radio', 'aria-label': name, 'aria-checked': String(f.color === index), onclick: () => { f.color = index; draw(); } },
    h('span', {}, h('i', index === null ? { class: 'none' } : { vars: { '--tone': colors[index][1] } })));
  const draw = () => {
    sheet(el, old ? 'Ski bearbeiten' : 'Neuer Ski', done,
      card(field('Name', f, 'name', { placeholder: 'Name eingeben', onchange: check })),
      h('div', toned(f.color, 'card'), h('div', { class: 'chips' }, 'Farbe', h('div', { class: 'swatches', role: 'radiogroup', 'aria-label': 'Farbe' }, swatch('Keine Farbe', null), colors.map(([name], i) => swatch(name, i))))),
      h('div', {}, card(field('Tage vor der App', f, 'start', { placeholder: '0', max: 4 })), muted(old?.startUntil ? `Enthält alle Tage bis ${full(old.startUntil)}.` : 'Skitage, die schon auf dem Ski sind.', 'note')),
      h('div', {}, card(toggle('Standard-Tourenski', f, 'touring')), muted('Ist bei neuen Touren vorausgewählt.', 'note')),
      old && h('div', {}, card(toggle('Archiviert', f, 'archived')), muted('Erscheint nicht mehr zur Auswahl, die Tage bleiben.', 'note')),
      // Benutzte Ski lassen sich nur archivieren, sonst verlören alte Skitage ihre Zuordnung.
      old && !book.entries.some(e => e.skiId === old.id) && deleteRow('Ski löschen', () => {
        const next = { ...book, skis: book.skis.filter(s => s.id !== old.id), services: book.services.filter(s => s.skiId !== old.id), tourSkiId: book.tourSkiId === old.id ? null : book.tourSkiId };
        const steps = stack().length;
        if (update(next, 'Ski gelöscht')) close(steps);
      }));
    check();
  };
  draw();
}

// ---- Garmin ----

let garmin = { list: null, more: 0, error: '', paste: false }; // more: ab welcher Aktivität die nächste Seite beginnt

const garminTours = () => store.get('garmin-tours', M.TOUR_DEFAULT);

/** Startet den Kurzbefehl. Er bekommt nur Zeitraum und Seite, den Schlüssel kennt allein er. */
function askGarmin(start = 0) {
  // Nach geänderter Auswahl zählt wieder die ganze Saison, sonst fehlten ältere Touren der neuen Sportart.
  const synced = store.get('garmin-synced-tours') === garminTours().join() && store.get('garmin-synced');
  const since = synced ? M.addDays(synced, -14) : `${M.seasonOf(M.today())}-09-01`; // zwei Wochen Überlappung für spät übertragene Aktivitäten
  store.set('garmin-waiting', { start });
  garmin = { ...garmin, error: '', paste: false };
  render();
  location.href = `shortcuts://run-shortcut?name=${encodeURIComponent('Skibuch Garmin')}&input=text&text=${encodeURIComponent(`&startDate=${since}&start=${start}`)}`;
}

async function readGarmin() {
  let text;
  try { text = await navigator.clipboard.readText(); } catch { garmin.paste = true; return render(); }
  takeGarmin(text);
}

function takeGarmin(text) {
  const { start } = store.get('garmin-waiting', { start: 0 });
  let list;
  try { list = M.parseGarmin(text); } catch (e) { garmin.error = e.message; return render(); }
  garmin = { list: start ? [...garmin.list ?? [], ...list] : list, more: list.length === M.GARMIN_PAGE ? start + M.GARMIN_PAGE : 0, error: '', paste: false };
  const next = M.importGarmin(book, list, garminTours()), added = next.entries.length - book.entries.length;
  // Rückgängig entfernt die Einträge, merkt sich die Aktivitäten aber, sonst kämen sie beim nächsten Abgleich wieder.
  if (next !== book && !update(next, added ? `${added === 1 ? '1 Eintrag' : `${added} Einträge`} von Garmin` : null, { ...book, garminSeen: next.garminSeen })) return;
  if (!added) toast('Nichts Neues bei Garmin');
  store.set('garmin-waiting', null);
  // Erst wenn alles da ist, darf der nächste Abgleich später beginnen.
  if (!garmin.more) { store.set('garmin-synced', M.today()); store.set('garmin-synced-tours', garminTours().join()); }
  navigator.clipboard?.writeText('').catch(() => {});
  render();
}

function toggleTour(type) {
  const old = garminTours();
  store.set('garmin-tours', Object.keys(M.TOUR_TYPES).filter(t => old.includes(t) !== (t === type)));
  store.set('garmin-waiting', null); // Geholtes galt für die alte Auswahl
  garmin = { list: null, more: 0, error: '', paste: false };
  render();
}

function garminPage(el) {
  const synced = store.get('garmin-synced'), waiting = store.get('garmin-waiting');
  const link = (text, href) => h('a', { class: 'pill', href, target: '_blank', rel: 'noopener' }, text);
  const skis = book.skis.filter(s => !s.archived);
  const setup = h('details', { class: 'card pad setup', open: !synced && !waiting }, h('summary', {}, 'Einmalig einrichten'),
    h('p', { class: 'm' }, '1. Erstelle bei Garmin Connect einen Personal API Key, am besten für ein Jahr, und kopiere ihn.'), link('Garmin Connect öffnen', 'https://connect.garmin.com/app/settings/personalApiToken'),
    h('p', { class: 'm' }, '2. Lade den Kurzbefehl. Beim Hinzufügen fragt er nach dem Schlüssel, dort fügst du ihn ein. Der Name muss „Skibuch Garmin“ bleiben.'), link('Kurzbefehl laden', 'Skibuch%20Garmin.shortcut'),
    h('p', { class: 'm' }, 'Der Schlüssel bleibt in deinem Kurzbefehl und geht nur an Garmin. Ist er abgelaufen, lade den Kurzbefehl mit einem neuen Schlüssel noch einmal.'));
  sheet(el, 'Garmin', null,
    h('div', { class: 'card pad steps' },
      waiting ? [pill('Übernehmen', readGarmin), muted('Der Kurzbefehl holt deine Aktivitäten. Komm danach hierher zurück, tippe auf „Übernehmen“ und dann auf „Einsetzen“.'), textButton('Noch einmal holen', () => askGarmin(waiting.start))]
        : [pill('Von Garmin holen', () => askGarmin()), muted('Skitouren kommen mit Messdaten ins Skibuch, Ski als Alpintag.' + (synced ? ` Zuletzt am ${full(synced)}.` : ''))],
      garmin.error && h('p', { class: 'm err', role: 'alert' }, garmin.error),
      garmin.paste && h('textarea', { 'aria-label': 'Garmin-Daten einfügen', class: 'paste', rows: 2, placeholder: 'Hier lange drücken und einsetzen', oninput: e => takeGarmin(e.target.value) })),
    garmin.more > 0 && !waiting && pill('Ältere Aktivitäten holen', () => askGarmin(garmin.more)),
    setup,
    card(h('div', { class: 'chips' }, 'Das zählt als Skitour', h('div', {}, Object.entries(M.TOUR_TYPES).map(([type, name]) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(garminTours().includes(type)),
      onclick: () => toggleTour(type) }, h('span', {}, name)))),
      muted('Wähle, womit deine Uhr Skitouren aufzeichnet. Beim nächsten Abgleich wird die ganze Saison geprüft.'))),
    skis.length > 0 && card(h('div', { class: 'chips' }, 'Standard-Tourenski', h('div', {}, skis.map(s => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(s.id === book.tourSkiId),
      onclick: () => update({ ...book, tourSkiId: s.id === book.tourSkiId ? null : s.id }) }, h('span', tone(s.color), s.name)))))),
    garmin.list?.length > 0 && h('div', {}, h('h2', { class: 'section' }, 'Von Hand hinzufügen'), card(garmin.list.map(a => {
      const known = !!M.entryFor(book, a, garminTours());
      return h('button', { type: 'button', class: 'item', disabled: known, onclick: () => addGarmin(a) },
        h('div', { class: 'grow' }, a.name || M.garminLabel(a), muted(`${full(a.date)} · ${M.garminLabel(a)}`)), icon(known ? 'check' : 'add'), h('span', { class: 'sr' }, known ? 'Schon im Skibuch' : 'Hinzufügen'));
    }))));
}

function addGarmin(a) {
  const add = (kind, text) => () => { document.querySelector('dialog').close(); update({ ...book, entries: [...book.entries, M.garminEntry(book, a, kind)], garminSeen: [...new Set([...book.garminSeen, a.id])] }, text); };
  dialog('', 'Aktivität hinzufügen', close => [h('h2', {}, a.name || M.garminLabel(a)),
    h('p', { class: 'm' }, `${full(a.date)} · ${M.garminLabel(a)}\n\nAls Tour werden Höhenmeter, Strecke und Dauer übernommen, als Alpintag nur das Datum.`),
    pill('Als Skitour', add('TOUR', 'Tour hinzugefügt')), pill('Als Alpintag', add('ALPIN', 'Alpintag hinzugefügt')), textButton('Abbrechen', close)]);
}

// ---- Statistik ----

function statsScreen() {
  const seasons = M.seasons(book);
  if (!seasons.length) return h('div', { class: 'wrap' }, h('h1', {}, 'Statistik'), empty('Noch keine Statistik', 'Sie füllt sich mit deinen ersten Skitagen.'));
  const tours = book.entries.filter(e => e.kind === 'TOUR');
  const pair = (...items) => h('div', { class: 'pair' }, items.map(([name, value]) => h('div', {}, h('b', {}, value), muted(name))));
  const section = (title, content) => [h('h2', { class: 'section' }, title), content];
  const bars = (...rows) => h('div', { class: 'card bars' }, rows);
  /** Name, gestapelter Balken relativ zu `max`, Wert. */
  const bar = (name, value, max, parts, onclick, { wide, description } = {}) => h(onclick ? 'button' : 'div', { type: onclick && 'button', class: 'bar', onclick, 'aria-label': description, vars: wide ? { '--w': '128px' } : {} },
    h('span', {}, name), h('span', {}, parts.filter(([n]) => n > 0).map(([n, cls]) => h('i', { class: cls, vars: { width: `${100 * n / max}%` } }))), h('span', {}, value));
  const toSeason = y => () => { year = y; go('season'); };
  const mean = list => Math.round(sum(list) / list.length);

  const finished = seasons.filter(s => s.startYear < M.seasonOf(M.today()));
  const best = seasons.reduce((a, b) => b.days > a.days ? b : a);
  const out = [h('h1', {}, 'Statistik'),
    pair(['Skitage gesamt', grouped(sum(seasons.map(s => s.days)))], ['Längste am Stück', days(M.longestRun(book))]),
    pair([`Rekord ${M.seasonLabel(best.startYear)}`, days(best.days)], ['Schnitt je Saison', finished.length ? days(mean(finished.map(s => s.days))) : '–']),
    finished.length > 0 && finished.length < seasons.length && muted('Der Schnitt zählt nur abgeschlossene Saisons.')];

  // Auch Saisons ohne Daten zeigen, damit Lücken sichtbar bleiben.
  const rows = [];
  for (let y = seasons[0].startYear; y >= seasons.at(-1).startYear; y--) {
    const s = seasons.find(x => x.startYear === y), name = M.seasonLabel(y);
    if (!s) rows.push(bar(name, '–', 1, []));
    else rows.push(bar(name, String(s.days), best.days, s.split ? [[s.alpineDays, 'ALPIN'], [s.tourDays, 'TOUR']] : [[s.days, 'open']], toSeason(y),
      { description: `${name}: ${days(s.days)}` + (s.split ? `, davon Alpin ${s.alpineDays}, Touren ${s.tourDays}` : '') }));
  }
  const legend = (name, cls) => h('span', { class: 'm' }, dot(cls), name);
  out.push(section('Skitage pro Saison', bars(h('div', { class: 'legend' }, legend('Alpin', 'ALPIN'), legend('Touren', 'TOUR'), seasons.some(s => !s.split) && legend('nicht aufgeteilt', 'open')), rows)));

  if (tours.length) {
    const climbed = tours.filter(t => t.ascent != null).map(t => t.ascent);
    out.push(section('Skitouren', [
      pair(['Touren', String(tours.length)], ['Höhenmeter gesamt', grouped(sum(climbed))]),
      pair(['Höhenmeter pro Tour', climbed.length ? grouped(mean(climbed)) : '–'], ['Strecke gesamt', `${comma(sum(tours.map(t => t.km ?? 0)))} km`])]));
    const records = [['Meiste Höhenmeter', 'ascent', n => `${grouped(n)} hm`], ['Höchster Berg', 'summit', n => `${grouped(n)} m`], ['Längste Strecke', 'km', n => `${comma(n)} km`], ['Längste Dauer', 'minutes', duration]].map(([name, key, format]) => {
      const known = tours.filter(t => t[key] != null);
      if (!known.length) return null;
      const t = known.reduce((a, b) => b[key] > a[key] ? b : a);
      return h('button', { type: 'button', class: 'item', onclick: () => open('entry/' + t.id) }, h('div', { class: 'grow' }, t.place, muted(`${name} · ${full(t.date)}`)), h('b', { class: 'title' }, format(t[key])));
    }).filter(Boolean);
    if (records.length) out.push(section('Rekorde', card(records)));
    const climbing = seasons.filter(s => s.ascent > 0), most = Math.max(...climbing.map(s => s.ascent));
    if (climbing.length > 1) out.push(section('Höhenmeter pro Saison', bars(climbing.map(s => bar(M.seasonLabel(s.startYear), grouped(s.ascent), most, [[s.ascent, 'TOUR']], toSeason(s.startYear))))));
    for (const [title, list] of [['Häufigste Berge', tours.map(t => t.mountain)], ['Häufigste Regionen', tours.map(t => t.region)], ['Unterwegs mit', tours.flatMap(t => [...new Set(M.people(t.partners))])]]) {
      const ranking = M.top(list);
      if (ranking.length) out.push(section(title, bars(ranking.map(([name, n]) => bar(name, String(n), ranking[0][1], [[n, 'TOUR']], null, { wide: true })))));
    }
  }
  const skis = book.skis.map(s => [s, M.skiDays(book, s)]).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  if (skis.length) out.push(section('Tage pro Ski', bars(skis.map(([s, n]) => bar(s.name, String(n), skis[0][1], [[n, 'ALPIN']], () => open('ski/' + s.id), { wide: true })))));
  return h('div', { class: 'wrap' }, out);
}

// ---- Start ----

const screens = { season: seasonScreen, days: daysScreen, tours: toursScreen, skis: skisScreen, stats: statsScreen };
applyLook();
draw();
showPages(false);

if ('serviceWorker' in navigator) {
  // Eine neue Version wird im Hintergrund geladen und gilt ab dem nächsten Start.
  navigator.serviceWorker.register('sw.js').then(reg => {
    const activate = () => reg.waiting?.postMessage('aktivieren');
    activate();
    reg.addEventListener('updatefound', () => reg.installing?.addEventListener('statechange', activate));
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
  }).catch(() => {});
}
