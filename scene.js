// Berglandschaft und Symbole, dieselben Formen wie in der Android-App. Nur feste Texte, keine Nutzerdaten.

const fir = 'M0-40Q2-30 9-24L4-24Q8-14 14-10L6-10Q10-2 18 2L2 2V8H-2V2L-18 2Q-10-2-6-10L-14-10Q-8-14-4-24L-9-24Q-2-30 0-40Z';
const firs = [[28, 428, .8], [52, 422, 1], [80, 424, .7], [372, 412, .8], [394, 416, 1.05]];
const stars = [[40, 70], [90, 140], [150, 60], [230, 95], [300, 58], [360, 210], [392, 130], [30, 210], [205, 40], [330, 235]];

export const scene = `<svg class="scene" viewBox="0 0 412 540" width="412" height="540" aria-hidden="true">
<defs><linearGradient id="schnee" gradientUnits="userSpaceOnUse" x1="0" y1="410" x2="0" y2="540"><stop class="snow-top"/><stop class="snow-low" offset="1"/></linearGradient></defs>
<g class="night">${stars.map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${i % 3 ? 1 : 1.6}" fill="#fff" opacity=".8"/>`).join('')}<circle cx="338" cy="172" r="15" fill="#f3ecd2"/></g>
<circle class="day" cx="338" cy="172" r="24" fill="#fff6d8"/>
<path class="far" transform="translate(0 42)" d="M-900 330L-700 290L-560 345L-400 285L-300 340L-200 330L-90 300L0 345L38 305L70 325L118 268L160 318L205 290L262 335L320 285L352 312L412 262L520 330L620 300L740 345L860 280L980 340L1300 300V460H-900Z"/>
<g transform="translate(0 101) scale(1 .78)">
<path class="shade" d="M-900 430H-20L60 345L84 352L150 262L172 268L196 236L214 262L236 280L262 325L300 352L330 340L412 412H1300V480H-900Z"/>
<path class="light" d="M196 236L214 262L236 280L262 325L300 352L330 340L412 412V480H250L228 420L240 392L212 362L222 330L200 300L206 272Z"/>
<path class="light" opacity=".85" d="M60 345L84 352L70 372L88 398L62 430L20 450L44 400L40 380Z"/></g>
<path class="hill" d="M-900 430Q-500 400-200 440Q-90 440 0 418Q90 372 190 410T412 392Q500 380 620 410T1300 410V540H-900Z"/>
${firs.map(([x, y, s]) => `<path class="fir" transform="translate(${x} ${y}) scale(${s})" d="${fir}"/>`).join('')}
<path fill="url(#schnee)" d="M-900 450Q-500 430-200 470Q-100 500 0 462Q120 400 240 436T412 430Q500 420 620 450T1300 450V540H-900Z"/>
<path class="track" d="M262 440Q210 452 250 466T214 500T270 540M268 440Q217 453 257 467T222 501T279 540"/></svg>`;

const paths = {
  add: 'M12 5V19M5 12H19', remove: 'M5 12H19', back: 'M14.5 5.5L8 12L14.5 18.5', forward: 'M9.5 5.5L16 12L9.5 18.5',
  check: 'M5 12.5L10 17.5L19.5 7', close: 'M6 6L18 18M18 6L6 18', more: 'M5.5 12V12.01M12 12V12.01M18.5 12V12.01',
  edit: 'M4 20L5 15.5L16 4.5L19.5 8L8.5 19Z', delete: 'M5 7H19M9.5 7V4H14.5V7M7 7L8 20H16L17 7',
  search: 'M10.5 4A6.5 6.5 0 1 0 10.5 17A6.5 6.5 0 1 0 10.5 4M15.5 15.5L20.5 20.5',
  season: 'M12 3V21M4.2 7.5L19.8 16.5M19.8 7.5L4.2 16.5M9.5 4L12 6.5L14.5 4M9.5 20L12 17.5L14.5 20',
  days: 'M7 5H17A3 3 0 0 1 20 8V17A3 3 0 0 1 17 20H7A3 3 0 0 1 4 17V8A3 3 0 0 1 7 5ZM4 10H20M8.5 3V6.5M15.5 3V6.5',
  tours: 'M3.6 18.5L9 7.4Q9.6 6.4 10.2 7.4L13.3 13L15 10.6Q15.7 9.7 16.3 10.7L20.6 18.5Z',
  skis: 'M8 21V6C8 4 7 3 5.5 3M16 21V6C16 4 15 3 13.5 3M6.3 13H9.7M14.3 13H17.7', stats: 'M5 20V13M12 20V5M19 20V9',
};
const strokes = { check: 2.2, more: 2.8 };
export const iconSvg = name => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path stroke-width="${strokes[name] ?? 1.8}" d="${paths[name]}"/></svg>`;
