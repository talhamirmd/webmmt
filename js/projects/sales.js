'use strict';
/* ====================================================================
   Project 3: the sales dashboard

   1. The days        weekends, Ramadan, Eid and the start of school
   2. The sales       about 150,000 made-up sales, two years of them
   3. Adding up       one walk through the list gives every chart its numbers
   4. The forecast    learn from two years, look 13 weeks ahead
   5. SQL             the same question, the way you would ask a database
   6. The charts
   7. The screen      filters, big numbers and the rest (React)
   ==================================================================== */
{
const { useState, useMemo, useRef, useEffect, useLayoutEffect } = React;


/* ---------- 1. The days ---------- */

const weeks = 104, days = weeks * 7;                                      // two years. Whole weeks, so a comparison never has one weekend more.
const ahead = 13 * 7;                                                     // how many days the forecast looks ahead
const firstDay = Math.floor((Date.now() + 3 * 36e5) / 864e5) - days;      // counted from 1970, in Riyadh. The last day in the list is yesterday.
const dateOf = day => new Date((firstDay + day) * 864e5);                 // day 0 is the first one in the list
const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const hours = Array.from({ length: 15 }, (_, i) => i + 9);                // open from nine in the morning until midnight

// Everything that changes how much people buy. Ramadan and Eid move through the year, but the
// browser knows the Umm al-Qura calendar, also for the days that are still to come.
let calendar;
const getCalendar = () => calendar ??= makeCalendar();
function makeCalendar() {
  const hijri = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', { month: 'numeric', day: 'numeric', timeZone: 'UTC' });
  return Array.from({ length: days + ahead }, (_, day) => {
    const date = dateOf(day), year = date.getUTCFullYear(), pieces = hijri.formatToParts(date);
    const [hijriMonth, hijriDay] = ['month', 'day'].map(type => +pieces.find(piece => piece.type === type).value);
    const toSchool = (date - Date.UTC(year, 7, 23)) / 864e5;              // the school year starts around 23 August
    return {
      weekday: (firstDay + day + 4) % 7,                                  // 1 January 1970 was a Thursday
      ramadan: hijriMonth === 9,
      eid: (hijriMonth === 10 && hijriDay < 5) || (hijriMonth === 12 && hijriDay > 7 && hijriDay < 14),
      toSchool,
      payday: date.getUTCDate() > 26,
      yearEnd: date.getUTCMonth() === 11 && date.getUTCDate() > 9,
      angle: (date - Date.UTC(year, 0, 1)) / 864e5 / 365.25 * 2 * Math.PI // where we are in the year, on a circle
    };
  });
}


/* ---------- 2. The sales ---------- */

const shops = [                                                           // size, growth in a year, and the day it opened
  { name: 'Olaya', size: 1.5, growth: .07 },
  { name: 'Malaz', size: 1.1, growth: .02 },
  { name: 'Nakheel', size: 1, growth: .16 },
  { name: 'Narjis', size: 1.1, growth: .1, opened: 262 },
  { name: 'Suwaidi', size: 1.05, growth: -.19 },
  { name: 'Rawdah', size: .8, growth: .05 }
];
const products = [                                                        // how often it is sold, usual price, how much the price varies, and the rush before school
  { name: 'Paper and notebooks', often: 27, price: 38, varies: .7, rush: 1.2 },
  { name: 'Pens and art', often: 24, price: 24, varies: .6, rush: 1 },
  { name: 'Printers and ink', often: 13, price: 255, varies: .6, rush: 0, yearEnd: .3 },
  { name: 'Desks and chairs', often: 4.5, price: 690, varies: .5, rush: .2, yearEnd: .4 },
  { name: 'School bags', often: 8, price: 118, varies: .35, rush: 6 },
  { name: 'Computer extras', often: 15, price: 142, varies: .6, rush: .3 }
];
const busyDays = [1.15, 1.1, 1.05, 1.02, 1.08, .55, .95];                 // Sunday to Saturday
const busyHours = {                                                       // from 9 to 23 o'clock
  normal: [.5, .9, 1, .7, .5, .45, .5, .8, 1.1, 1.2, 1.15, 1.05, .8, .4, 0],
  friday: [0, 0, 0, 0, 0, 0, 0, .7, 1.1, 1.25, 1.3, 1.2, .95, .5, 0],
  ramadan: [.1, .35, .5, .5, .5, .5, .45, .35, .1, 0, .2, .7, 1.2, 1.35, 1.1]
};

// Chance, but the same every time you come back: every day of every shop has its own starting number
function dice(seed) {
  const roll = () => {
    seed = seed + 0x6D2B79F5 | 0;
    let n = Math.imul(seed ^ seed >>> 15, 1 | seed);
    n = n + Math.imul(n ^ n >>> 7, 61 | n) ^ n;
    return ((n ^ n >>> 14) >>> 0) / 4294967296;
  };
  roll.bell = () => Math.sqrt(-2 * Math.log(1 - roll())) * Math.cos(2 * Math.PI * roll());        // mostly close to 0, seldom beyond 2 or -2
  roll.pick = sums => { const n = roll() * sums[sums.length - 1]; let i = 0; while (sums[i] <= n) i++; return i; };
  return roll;
}
const runningSum = list => { let sum = 0; return list.map(n => sum += n); };

// How many sales to expect in a shop on a day
function expected(shop, day) {
  const { weekday, ramadan, eid, toSchool, payday } = getCalendar()[day], { size, growth, opened = 0 } = shops[shop];
  if (day < opened) return 0;
  const rush = Math.exp(-((toSchool / 10) ** 2));
  const known = opened ? 1 - .65 * Math.exp(-(day - opened) / 60) : 1;    // people still have to find a new shop
  return 31 * size * (1 + growth) ** (day / 365) * busyDays[weekday] * known * (1 + .75 * rush) * (ramadan ? .78 : 1) * (eid ? .3 : 1) * (payday ? 1.12 : 1);
}

let sold;
const getSales = () => sold ??= makeSales();
function makeSales() {
  const room = 200000, sales = { day: new Uint16Array(room), hour: new Uint8Array(room), shop: new Uint8Array(room), product: new Uint8Array(room), amount: new Int32Array(room) };
  const firstRow = new Int32Array(days + 1);                              // the sales of day 5 are the rows firstRow[5] up to firstRow[6]
  let row = 0;
  for (let day = 0; day < days; day++) {
    firstRow[day] = row;
    const { weekday, ramadan, toSchool, yearEnd } = getCalendar()[day], rush = Math.exp(-((toSchool / 10) ** 2));
    const hourSums = runningSum(busyHours[ramadan ? 'ramadan' : weekday === 5 ? 'friday' : 'normal']);
    const productSums = runningSum(products.map(p => p.often * (1 + p.rush * rush) * (yearEnd && p.yearEnd ? 1 + p.yearEnd : 1)));
    const mood = Math.exp(.05 * dice(firstDay + day).bell());             // weather, traffic, holidays: the same for all shops
    for (let shop = 0; shop < shops.length; shop++) {
      const roll = dice((firstDay + day) * 31 + shop * 7919), mean = expected(shop, day) * mood * Math.exp(.07 * roll.bell());
      for (let left = Math.round(mean + Math.sqrt(mean) * roll.bell()); left > 0; left--, row++) {
        const product = roll.pick(productSums), { price, varies } = products[product];
        sales.day[row] = day;
        sales.hour[row] = hours[roll.pick(hourSums)];
        sales.shop[row] = shop;
        sales.product[row] = product;
        sales.amount[row] = Math.max(2, Math.round(price * Math.exp(varies * roll.bell()) * 2)) * 50;        // in halalas, rounded to half a riyal
      }
    }
  }
  firstRow[days] = row;
  return { ...sales, firstRow, count: row };
}


/* ---------- 3. Adding up ---------- */

// One walk through the sales from one day to another gives the numbers for every chart.
// A chart never filters itself: choose Olaya, and the other shops keep their bars, so you can still compare.
function addUp(choice, from, to) {
  const { day, hour, shop, product, amount, firstRow } = getSales(), calendar = getCalendar();
  const sums = { total: 0, count: 0, byDay: new Float64Array(to - from), byShop: new Float64Array(shops.length), byProduct: new Float64Array(products.length), byHour: new Float64Array(7 * 24) };
  for (let i = firstRow[from]; i < firstRow[to]; i++) {
    const weekday = calendar[day[i]].weekday, money = amount[i];
    const shopFits = choice.shop === null || choice.shop === shop[i];
    const productFits = choice.product === null || choice.product === product[i];
    const timeFits = (choice.weekday === null || choice.weekday === weekday) && (choice.hour === null || choice.hour === hour[i]);
    if (shopFits && productFits && timeFits) { sums.total += money; sums.count++; sums.byDay[day[i] - from] += money; }
    if (productFits && timeFits) sums.byShop[shop[i]] += money;
    if (shopFits && timeFits) sums.byProduct[product[i]] += money;
    if (shopFits && productFits) sums.byHour[weekday * 24 + hour[i]] += money;
  }
  return sums;
}

// Put a list of days together in pieces of so many days
const inPieces = (list, size) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => { let sum = 0; for (let k = i * size; k < Math.min(list.length, (i + 1) * size); k++) sum += list[k]; return sum; });


/* ---------- 4. The forecast ---------- */

// What the forecast may know about a day. All of it is also known for days that are still to come.
function factsOf(day, opened) {
  const { weekday, ramadan, eid, toSchool, payday, angle } = getCalendar()[day];
  return [1, day / 365, weekday === 1, weekday === 2, weekday === 3, weekday === 4, weekday === 5, weekday === 6,
    ramadan, eid, toSchool > -16 && toSchool < 14, payday, Math.sin(angle), Math.cos(angle), opened ? Math.log(1 + (day - opened) / 30) : 0].map(Number);
}

// Poisson regression: find one weight for every fact, so that e^(all weights of a day added up) comes close to
// what was really sold. Because of the e, the facts multiply: a Friday is "so many times" a Sunday, in a small shop and in a big one.
function learn(facts, sales) {
  const n = facts[0].length;
  let weights = new Array(n).fill(0);
  weights[0] = Math.log(sales.reduce((sum, one) => sum + one, 0) / sales.length + 1);
  for (let round = 0; round < 8; round++) {                               // every round comes closer. After eight nothing moves any more.
    const rows = weights.map(() => new Float64Array(n + 1));
    facts.forEach((fact, day) => {
      let sum = 0;
      for (let k = 0; k < n; k++) sum += weights[k] * fact[k];
      const guess = Math.exp(sum), aim = sum + (sales[day] - guess) / guess;
      for (let j = 0; j < n; j++) {
        if (!fact[j]) continue;
        const pull = guess * fact[j];
        for (let k = 0; k < n; k++) rows[j][k] += pull * fact[k];
        rows[j][n] += pull * aim;
      }
    });
    for (let j = 1; j < n; j++) rows[j][j] += rows[0][0] * .002;          // keeps weights small when there is little to learn from
    weights = solve(rows);
  }
  return weights;
}

// Solve n equations with n unknowns: take away one unknown after the other (Gauss)
function solve(rows) {
  const n = rows.length, result = new Array(n).fill(0);
  for (let i = 0; i < n; i++) for (let k = i + 1; k < n; k++) {
    const times = rows[k][i] / rows[i][i];
    for (let j = i; j <= n; j++) rows[k][j] -= times * rows[i][j];
  }
  for (let i = n - 1; i >= 0; i--) {
    let left = rows[i][n];
    for (let k = i + 1; k < n; k++) left -= rows[i][k] * result[k];
    result[i] = left / rows[i][i];
  }
  return result;
}

// Every shop gets its own forecast, and they are added up. Then the test: hide the last eight weeks, forecast them, and compare.
function forecast(choice) {
  const { day, shop, product, amount, count } = getSales(), testDays = 56;
  const real = shops.map(() => new Float64Array(days)), guess = new Float64Array(days + ahead), tested = new Float64Array(testDays), truth = new Float64Array(days);
  for (let i = 0; i < count; i++) if (choice.product === null || choice.product === product[i]) real[shop[i]][day[i]] += amount[i];
  shops.forEach(({ opened = 0 }, s) => {
    if (choice.shop !== null && choice.shop !== s) return;
    const facts = [], sales = real[s].slice(opened);
    for (let d = opened; d < days + ahead; d++) facts.push(factsOf(d, opened));
    const say = (weights, fact) => Math.exp(fact.reduce((sum, value, k) => sum + value * weights[k], 0));
    const weights = learn(facts.slice(0, sales.length), sales), before = learn(facts.slice(0, sales.length - testDays), sales.slice(0, -testDays));
    facts.forEach((fact, i) => { guess[opened + i] += say(weights, fact); });
    for (let i = 0; i < testDays; i++) tested[i] += say(before, facts[sales.length - testDays + i]);
    real[s].forEach((n, d) => { truth[d] += n; });
  });
  const realWeeks = inPieces(truth.slice(-testDays), 7), off = inPieces(tested, 7).map((n, i) => Math.abs(n / realWeeks[i] - 1));
  // How far is the truth from the guess? Find the two borders that eight out of ten days (or weeks) of the last year stayed between.
  // It has learned from those days, so there it looks better than it will be. That is why the borders move a little further out.
  const spread = size => {
    const guesses = inPieces(guess.slice(days - 364, days), size), list = inPieces(truth.slice(-364), size).map((n, i) => n / guesses[i]).sort((a, b) => a - b);
    const learned = 15, seen = days / size, wider = Math.sqrt((seen + learned) / (seen - learned));
    return [.1, .9].map(part => list[Math.floor(list.length * part)] ** wider);
  };
  return { byDay: guess.slice(days), spread: { 1: spread(1), 7: spread(7) }, off: off.reduce((sum, n) => sum + n, 0) / off.length };
}


/* ---------- 5. SQL ---------- */

const isoDate = day => dateOf(day).toISOString().slice(0, 10);
const questions = [['total', 'the big numbers'], ['time', 'the sales over time'], ['shop', 'the shops'], ['product', 'the products'], ['hours', 'the busy hours']];

function writeSql(about, choice, from, to) {
  const range = (start, end) => `sold_at >= '${isoDate(start)}' AND sold_at < '${isoDate(end)}'`;
  const compare = from >= 364 && (about === 'shop' || about === 'product');
  const where = [compare ? `(${range(from, to)}\n    OR ${range(from - 364, to - 364)})` : range(from, to)];
  if (choice.shop !== null && about !== 'shop') where.push(`shop = '${shops[choice.shop].name}'`);
  if (choice.product !== null && about !== 'product') where.push(`product = '${products[choice.product].name}'`);
  if (choice.weekday !== null && about !== 'hours') where.push(`DAYNAME(sold_at) = '${weekdays[choice.weekday]}'`);
  if (choice.hour !== null && about !== 'hours') where.push(`HOUR(sold_at) = ${choice.hour}`);
  const when = (start, end, name) => `SUM(CASE WHEN ${range(start, end)}\n      THEN amount ELSE 0 END) AS ${name}`;
  const daily = to - from <= ahead;
  const [columns, rest] = {
    total: [['SUM(amount) AS sales', 'COUNT(*) AS receipts', 'ROUND(AVG(amount), 2) AS average_sale'], ''],
    time: daily ? [['DATE(sold_at) AS day', 'SUM(amount) AS sales'], '\nGROUP BY DATE(sold_at)\nORDER BY day']
      : [[`FLOOR(DATEDIFF(sold_at, '${isoDate(from)}') / 7) + 1 AS week`, 'SUM(amount) AS sales'], '\nGROUP BY week\nORDER BY week'],
    hours: [['DAYNAME(sold_at) AS weekday', 'HOUR(sold_at) AS hour', 'SUM(amount) AS sales'], '\nGROUP BY DAYOFWEEK(sold_at), DAYNAME(sold_at), HOUR(sold_at)\nORDER BY DAYOFWEEK(sold_at), hour']
  }[about] || [compare ? [about, when(from, to, 'sales'), when(from - 364, to - 364, 'a_year_earlier')] : [about, 'SUM(amount) AS sales'], `\nGROUP BY ${about}\nORDER BY sales DESC`];
  return `SELECT\n  ${columns.join(',\n  ')}\nFROM sales\nWHERE ${where.join('\n  AND ')}${rest};`;
}

const Sql = ({ text }) => html`<pre className="sql" tabIndex="0"><code>${text.split(/('[^']*'|\b(?:SELECT|FROM|WHERE|AND|OR|GROUP BY|ORDER BY|AS|CASE|WHEN|THEN|ELSE|END|DESC)\b)/).map((piece, i) => i % 2 ? html`<span key=${i} className=${piece[0] === "'" ? 'text' : 'word'}>${piece}</span>` : piece)}</code></pre>`;

// All sales that fit the choice, as a file for Excel, Power BI or a database
function download(choice, from, to) {
  const { day, hour, shop, product, amount, firstRow } = getSales(), lines = ['sold_at,shop,product,amount'];
  for (let i = firstRow[from]; i < firstRow[to]; i++) {
    const fits = (choice.shop === null || choice.shop === shop[i]) && (choice.product === null || choice.product === product[i]) && (choice.hour === null || choice.hour === hour[i]) && (choice.weekday === null || choice.weekday === getCalendar()[day[i]].weekday);
    if (fits) lines.push(`${isoDate(day[i])} ${String(hour[i]).padStart(2, '0')}:${String(i * 37 % 60).padStart(2, '0')},${shops[shop[i]].name},${products[product[i]].name},${(amount[i] / 100).toFixed(2)}`);
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }));
  link.download = 'sales.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 5000);
}


/* ---------- 6. The charts ---------- */

const short = new Intl.NumberFormat(numberLanguage, { notation: 'compact', maximumSignificantDigits: 3 });
const brief = n => n < 9999.5 ? Math.round(n).toLocaleString('en') : short.format(n);             // 8,431 or 412K or 5.9M
const riyals = halalas => t('SAR {0}', brief(halalas / 100));
const everyWeek = day => t('{0}s', t(weekdays[day]));                      // Sundays
const shortDay = day => inArabic ? t(weekdays[day]).slice(2) : weekdays[day].slice(0, 3);      // Sun. In Arabic the name without "al".
const dateText = (day, options) => new Intl.DateTimeFormat(dateLanguage, { timeZone: 'UTC', ...options }).format(dateOf(day));
const fullDate = day => dateText(day, { day: 'numeric', month: 'short', year: 'numeric' });
const fromTo = (first, last) => { const [a, b] = [first, last].map(day => fullDate(day).split(' ')); return t('{0} to {1}', a.filter((word, i) => a.slice(i).join() !== b.slice(i).join()).join(' '), b.join(' ')); };      // 5 to 11 Jan 2026
const percent = (now, before) => Math.round((now / before - 1) * 100);
const change = (now, before) => { const n = percent(now, before); return n ? t(n > 0 ? '{0}% more than a year earlier' : '{0}% less than a year earlier', Math.abs(n).toLocaleString('en')) : t('The same as a year earlier'); };
const hourText = hour => t('{0}:00 to {1}:00', hour, hour + 1);

// A round number just above the highest point, and the lines of the grid
function niceAxis(high) {
  const size = 10 ** Math.floor(Math.log10(high / 3 || 1)), step = [1, 2, 2.5, 5, 10].find(n => n * size * 4 >= high) * size;
  return { top: Math.ceil(high / step) * step, lines: Array.from({ length: Math.ceil(high / step) + 1 }, (_, i) => i * step) };
}

// Numbers don't jump to a new value, they run there. "goal" is a list. If "reset" changes, it does jump.
function useGlide(goal, reset) {
  const [, redraw] = useState(0), run = useRef({ shown: goal, goal, reset }).current;
  if (run.goal !== goal) {
    run.start = lively && run.reset === reset && run.goal.length === goal.length ? { list: run.shown, at: performance.now() } : null;
    if (!run.start) run.shown = goal;
    run.goal = goal;
    run.reset = reset;
  }
  useEffect(() => {
    if (!run.start) return;
    let frame;
    const { list, at } = run.start, tick = now => {
      const part = Math.min(1, Math.max(0, (now - at) / 380)), soft = 1 - (1 - part) ** 3;
      run.shown = part < 1 ? goal.map((n, i) => list[i] + (n - list[i]) * soft) : goal;
      if (part < 1) frame = requestAnimationFrame(tick);
      redraw(n => n + 1);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [goal]);
  return run.shown;
}

// Ramadan, Eid and the start of school: the stretches to mark on the chart
function specialDays(from, to) {
  const list = [];
  for (let day = from; day < to; day++) {
    const { ramadan, eid, toSchool } = getCalendar()[day], name = ramadan ? t('Ramadan') : eid ? t('Eid') : toSchool > -16 && toSchool < 14 ? t('Back to school') : null, last = list[list.length - 1];
    if (name && last?.name === name && last.to === day) last.to++;
    else if (name) list.push({ name, from: day, to: day + 1 });
  }
  return list;
}

// Sales over time, the year before in grey, and the forecast
function TimeChart({ from, now, before, future, spread, size }) {
  const box = useRef(), { width } = useSize(box), [point, setPoint] = useState(null);
  const { past, old, next, axis, heights } = useMemo(() => {
    const past = inPieces(now, size), old = before ? inPieces(before, size) : [], next = future ? inPieces(future, size) : [];
    const axis = niceAxis(Math.max(100, ...past, ...old, ...next.map(n => n * spread[1])));
    return { past, old, next, axis, heights: [...past, ...old, ...next].map(n => n / axis.top) };
  }, [now, before, future, spread, size]);
  const shown = useGlide(heights, from + ' ' + now.length + ' ' + old.length + ' ' + next.length);

  const small = width < 600, tall = small ? 240 : 300, left = inArabic ? 58 : 44, right = small ? 10 : 18, above = 30, below = 28, count = past.length + next.length;
  const x = i => left + i / (count - 1) * (width - left - right), y = height => above + (1 - height) * (tall - above - below);
  const path = (list, start = 0) => list.map((height, i) => (i ? 'L' : 'M') + x(start + i).toFixed(1) + ' ' + y(height).toFixed(1)).join('');
  const pastLine = shown.slice(0, past.length), oldLine = shown.slice(past.length, past.length + old.length), nextLine = [shown[past.length - 1], ...shown.slice(past.length + old.length)];
  const [low, high] = spread || [1, 1], end = past.length - 1;
  const band = next.length > 0 && path(nextLine.map((n, i) => i ? n * high : n), end) + path(nextLine.map((n, i) => i ? n * low : n).reverse()).replace(/[ML]([\d.]+)/g, (_, px, at, all) => 'L' + x(end + next.length - (all.slice(0, at).match(/[ML]/g) || []).length).toFixed(1)) + 'Z';

  // Under the chart: the months (or the Sundays). If there is no room for all of them, every second, third or sixth one.
  const labels = [], names = [], roomFor = width ? (size === 1 ? 7 : 30.4 / 7) * (x(1) - x(0)) : 1, every = [1, 2, 3, 4, 6, 12].find(n => n * roomFor > 62) || 12;
  for (let i = 0; i < count && width; i++) {
    const last = from + (i + 1) * size - 1, date = dateOf(last);          // the last day of this point
    const number = size === 1 ? (getCalendar()[last].weekday === 0 ? Math.floor((firstDay + last) / 7) : null) : date.getUTCDate() <= 7 ? date.getUTCMonth() : null;
    if (number === null || number % every || x(i) < left - 4 || x(i) > width - 22) continue;
    labels.push({ at: x(i), text: dateText(last, size === 1 ? { day: 'numeric', month: 'short' } : number ? { month: 'short' } : { month: 'short', year: 'numeric' }) });
  }
  // Above the chart: the special days, as long as the words don't touch each other
  const placeOf = day => x(Math.min(count - 1, Math.max(0, (day - from) / size - .5)));
  const special = width ? specialDays(from, from + count * size) : [];
  for (const { name, from: a, to: b } of special) {
    const middle = (placeOf(a) + placeOf(b)) / 2, half = name.length * 3.5 + 6;
    if (middle - half > (names.length ? names[names.length - 1].end : left) && middle + half < width) names.push({ name, middle, end: middle + half });
  }

  const read = i => {                                                     // everything about one point, for the little window and for screen readers
    const day = from + i * size, when = size === 1 ? dateText(day, { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' }) : fromTo(day, day + size - 1);
    const event = special.find(one => one.from < day + size && one.to > day)?.name;
    return i <= end ? { when, value: past[i], event, old: old[i] } : { when, value: next[i - end - 1], event, range: t('Likely {0} to {1}', riyals(next[i - end - 1] * low), brief(next[i - end - 1] * high / 100)) };
  };
  const here = point !== null && width ? read(Math.min(point, count - 1)) : null, at = here && x(Math.min(point, count - 1));
  const follow = event => setPoint(Math.round(Math.min(1, Math.max(0, (event.clientX - box.current.getBoundingClientRect().left - left) / (width - left - right))) * (count - 1)));

  // With a finger the little window stays open, until you touch something else
  useEffect(() => {
    if (point === null) return;
    const away = event => { if (!box.current.contains(event.target)) setPoint(null); };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [point === null]);

  return html`
    <div className="plot" ref=${box} style=${{ height: tall }} onPointerDown=${follow} onPointerMove=${follow} onPointerCancel=${() => setPoint(null)} onPointerLeave=${event => { if (event.pointerType === 'mouse') setPoint(null); }}>
      ${width > 0 && html`
        <svg width=${width} height=${tall} aria-hidden="true">
          ${special.map(({ from: a, to: b }) => html`<rect key=${a} className="special" x=${placeOf(a)} y=${above - 8} width=${Math.max(2, placeOf(b) - placeOf(a))} height=${tall - above - below + 8} />`)}
          ${axis.lines.map(n => html`<g key=${n}><path className="grid" d=${`M${left} ${Math.round(y(n / axis.top)) + .5}H${width - right}`} /><text x=${left - 8} y=${y(n / axis.top) + 4} textAnchor="end">${inArabic ? `\u2067${brief(n / 100)}\u2069` : brief(n / 100)}</text></g>`)}
          ${labels.map(({ at, text }) => html`<text key=${at} x=${at} y=${tall - 7} textAnchor="middle">${text}</text>`)}
          ${names.map(({ name, middle }) => html`<text key=${middle} x=${middle} y=${above - 14} textAnchor="middle">${name}</text>`)}
          ${old.length > 0 && html`<path className="old" d=${path(oldLine)} />`}
          <path className="wash" d=${`${path(pastLine)}V${y(0)}H${x(0)}Z`} />
          ${band && html`<path className="band" d=${band} /><path className="next" d=${path(nextLine, end)} />`}
          <path className="line" d=${path(pastLine)} />
          ${here && html`<path className="cross" d=${`M${at} ${above - 8}V${y(0)}`} /><circle className=${point > end ? 'dot hollow' : 'dot'} cx=${at} cy=${y(here.value / axis.top)} r="5" />`}
        </svg>
        ${here && html`
          <div className=${'tip' + (at > width / 2 ? ' left' : '')} style=${{ left: at, top: above }}>
            <b>${riyals(here.value)}</b><span>${here.when}</span>
            ${here.range && html`<span>${here.range}</span>`}
            ${here.old > 0 && html`<span>${t('A year earlier {0}', riyals(here.old))}</span>`}
            ${here.event && html`<span>${here.event}</span>`}
          </div>`}
        <input type="range" min="0" max=${count - 1} value=${point ?? end} aria-label=${t('Sales over time, one point after the other')} aria-valuetext=${(one => point > end ? t('{0}: forecast {1}', one.when, riyals(one.value)) : `${one.when}: ${riyals(one.value)}`)(read(Math.min(point ?? end, count - 1)))}
          onChange=${event => setPoint(+event.target.value)} onFocus=${() => setPoint(point ?? end)} onBlur=${() => setPoint(null)} />`}
    </div>`;
}

// Bars that you can click. The longest is on top, and rows glide to their new place when that changes.
function Bars({ names, notes = [], now, before, chosen, choose }) {
  const list = useRef(), places = useRef({}), [pointed, setPointed] = useState(null);
  const order = names.map((_, i) => i).sort((a, b) => now[b] - now[a]), top = Math.max(...now, 1), all = now.reduce((sum, n) => sum + n, 0);
  useLayoutEffect(() => {
    for (const row of list.current.children) {
      const was = places.current[row.dataset.row], is = row.offsetTop;
      if (lively && was !== undefined && was !== is) row.animate([{ transform: `translateY(${was - is}px)` }, { transform: 'none' }], { duration: 380, easing: 'cubic-bezier(.2, .8, .2, 1)' });
      places.current[row.dataset.row] = is;
    }
  });
  return html`
    <ul className=${'bars' + (chosen !== null ? ' choosing' : '')} ref=${list}>
      ${order.map(i => html`
        <li key=${i} data-row=${i}>
          <button type="button" aria-pressed=${chosen === i} onClick=${() => choose(chosen === i ? null : i)} onPointerEnter=${() => setPointed(i)} onPointerLeave=${() => setPointed(null)} onFocus=${() => setPointed(i)} onBlur=${() => setPointed(null)}>
            <span>${names[i]}</span><b>${brief(now[i] / 100)}</b><i><i style=${{ width: now[i] / top * 100 + '%' }}></i></i>
          </button>
          ${pointed === i && html`<div className="tip"><b>${riyals(now[i])}</b><span>${t('{0}% of all sales', all ? Math.round(now[i] / all * 100) : 0)}</span>${before && before[i] > 0 && html`<span>${change(now[i], before[i])}</span>`}${notes[i] && html`<span>${notes[i]}</span>`}</div>`}
        </li>`)}
    </ul>`;
}

// Weekdays and hours. The darker the square, the more was sold.
const shades = ['#edf2f8', '#d6e1ee', '#b7cae0', '#93afd0', '#6f94c0', '#4d79af', '#33609a', '#1f487f', '#123261'];
function HeatMap({ now, weekday, hour, choose }) {
  const [spot, setSpot] = useState([0, 0]), [open, setOpen] = useState(false), table = useRef();       // the square you point at: weekday, number of the hour
  const top = Math.max(...now, 1), at = (day, h) => now[day * 24 + h];
  const fits = (day, h) => (weekday === null || weekday === day) && (hour === null || hour === h), choosing = weekday !== null || hour !== null;
  const press = (day, h) => weekday === day && hour === h ? choose(null, null) : choose(day, h);
  const walk = event => {
    const step = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[event.key];
    if (!step) return;
    event.preventDefault();
    const next = [(spot[0] + step[0] + 7) % 7, (spot[1] + step[1] + hours.length) % hours.length];
    setSpot(next);
    table.current.rows[next[0] + 1].cells[next[1] + 1].firstElementChild.focus();
  };
  const [day, place] = spot;
  return html`
    <div className="heat" onPointerLeave=${() => setOpen(false)}>
      <table ref=${table} className=${choosing ? 'choosing' : ''} onPointerOver=${event => { if (event.target.closest('th')) setOpen(false); }}>
        <thead><tr><td></td>${hours.map(h => html`<th key=${h} scope="col"><button type="button" aria-label=${t('Every day, {0}', hourText(h))} aria-pressed=${hour === h && weekday === null} onClick=${() => hour === h && weekday === null ? choose(null, null) : choose(null, h)}>${h}</button></th>`)}</tr></thead>
        <tbody onKeyDown=${walk}>
          ${weekdays.map((name, d) => html`
            <tr key=${name}>
              <th scope="row"><button type="button" aria-label=${t('{0}, all day', everyWeek(d))} aria-pressed=${weekday === d && hour === null} onClick=${() => weekday === d && hour === null ? choose(null, null) : choose(d, null)}>${shortDay(d)}</button></th>
              ${hours.map((h, i) => html`<td key=${h}><button type="button" tabIndex=${day === d && place === i ? 0 : -1} className=${fits(d, h) ? 'in' : ''} aria-label=${[t(name), hourText(h), riyals(at(d, h))].join(t(', '))} aria-pressed=${choosing && fits(d, h)} style=${{ background: shades[at(d, h) ? Math.ceil(at(d, h) / top * (shades.length - 1)) : 0] }}
                onClick=${() => press(d, h)} onFocus=${() => { setSpot([d, i]); setOpen(true); }} onBlur=${() => setOpen(false)} onPointerEnter=${() => { setSpot([d, i]); setOpen(true); }}></button></td>`)}
            </tr>`)}
        </tbody>
      </table>
      ${open && html`<div className=${'tip' + (place > 7 ? ' left' : '')} style=${{ left: `calc(40px + (100% - 40px) * ${(place + .5) / hours.length})`, top: `calc(20px + (100% - 20px) * ${(day + 1) / 7})` }}><b>${riyals(at(day, hours[place]))}</b><span>${everyWeek(day)}${t(', ')}${hourText(hours[place])}</span></div>`}
    </div>`;
}

// Two years in a small strip. Move the window, or pull one of its sides, to choose the weeks.
function Strip({ list, from, to, change }) {
  const box = useRef(), grip = useRef(null), least = 4, top = Math.max(...list, 1);
  const weekAt = event => { const edge = box.current.getBoundingClientRect(); return (event.clientX - edge.left) / edge.width * weeks; };
  const move = (what, a, b) => {
    if (what === 'from') a = Math.min(Math.max(0, a), b - least);
    else if (what === 'to') b = Math.max(Math.min(weeks, b), a + least);
    else { const long = b - a; a = Math.min(Math.max(0, a), weeks - long); b = a + long; }
    change(a, b);
  };
  const take = event => {
    const at = weekAt(event), inside = at > from && at < to, what = event.target.dataset.side || 'all', start = inside || what !== 'all' ? [from, to] : [Math.round(at - (to - from) / 2), Math.round(at + (to - from) / 2)];
    event.currentTarget.setPointerCapture(event.pointerId);
    grip.current = { what, at, start };
    if (what === 'all' && !inside) move('all', ...start);
  };
  const pull = event => {
    if (!grip.current) return;
    const { what, at, start: [a, b] } = grip.current, by = Math.round(weekAt(event) - at);
    move(what, what === 'to' ? a : a + by, what === 'from' ? b : b + by);
  };
  const side = (what, week, name) => html`<span role="slider" tabIndex="0" data-side=${what} aria-label=${name} aria-valuemin="0" aria-valuemax=${weeks} aria-valuenow=${week} aria-valuetext=${fullDate(what === 'to' ? week * 7 - 1 : week * 7)}
    onKeyDown=${event => { const by = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[event.key]; if (by) { event.preventDefault(); move(what, what === 'from' ? from + by : from, what === 'to' ? to + by : to); } }}></span>`;
  const left = from / weeks * 100, right = 100 - to / weeks * 100;
  return html`
    <div className="strip" ref=${box} onPointerDown=${take} onPointerMove=${pull} onPointerUp=${() => { grip.current = null; }} onPointerCancel=${() => { grip.current = null; }}>
      <svg viewBox=${`0 0 ${weeks} 40`} preserveAspectRatio="none" aria-hidden="true"><path d=${list.map((n, i) => `M${i} 40V${(40 - n / top * 38).toFixed(2)}h.78V40Z`).join('')} /></svg>
      <i style=${{ left: 0, width: left + '%' }}></i><i style=${{ right: 0, width: right + '%' }}></i>
      <div style=${{ left: left + '%', right: right + '%' }}>${side('from', from, t('First week'))}${side('to', to, t('Last week'))}</div>
    </div>`;
}

// Every chart can also be read as a table
const Table = ({ head, rows }) => html`
  <table className="figures">
    <thead><tr>${head.map(name => html`<th key=${name} scope="col">${name}</th>`)}</tr></thead>
    <tbody>${rows.map(([name, ...cells]) => html`<tr key=${name}><th scope="row">${name}</th>${cells.map((cell, i) => html`<td key=${i}><${Num}>${cell}<//></td>`)}</tr>`)}</tbody>
  </table>`;
const inTable = halalas => Math.round(halalas / 100).toLocaleString('en');

function timeRows(from, to, now, before, future) {
  const rows = [], size = to - from > ahead ? 'month' : to - from > 28 ? 7 : 1, end = to + (future ? future.length : 0);
  for (let day = from; day < end;) {
    let next = day + 1;
    if (size === 7) next = day + 7;
    if (size === 'month') while (next < end && next !== to && dateOf(next).getUTCDate() > 1) next++;
    const sum = (list, start) => { let total = 0; for (let d = day; d < next; d++) total += list[d - start]; return total; }, isNext = day >= to;
    rows.push([t(isNext ? '{0}, forecast' : '{0}', size === 1 ? dateText(day, { weekday: 'short', day: 'numeric', month: 'short' }) : fromTo(day, next - 1)), inTable(isNext ? sum(future, to) : sum(now, from)), ...(before ? [isNext ? '' : inTable(sum(before, from))] : [])]);
    day = next;
  }
  return rows;
}


/* ---------- 7. The screen ---------- */

const presets = [['4 weeks', 4], ['3 months', 13], ['1 year', 52], ['2 years', 104]];
const nothing = { shop: null, product: null, weekday: null, hour: null };

// What happened, in two sentences
function inWords(choice, now, before) {
  const byShop = choice.shop === null, names = byShop ? shops : products, [a, b] = byShop ? [now.byShop, before?.byShop] : [now.byProduct, before?.byProduct];
  const single = !byShop && choice.product !== null;                      // one product in one shop: there is nothing left to compare
  const whose = choice.shop === null ? t('Sales') : t("{0}'s sales", t(shops[choice.shop].name)), who = choice.product === null ? whose : t('{0} of {1}', whose, t(products[choice.product].name).toLowerCase());
  if (!now.total) return t('Nothing was sold here.');
  if (!before?.total) return t('{0} came to {1}.', who, riyals(now.total)) + (single ? '' : ' ' + t('{0} brought in the most.', t(names[a.indexOf(Math.max(...a))].name)));
  const n = percent(now.total, before.total), steps = Array.from(a, (value, i) => value - b[i]), best = steps.indexOf(Math.max(...steps)), worst = steps.indexOf(Math.min(...steps));
  const second = single ? '' : [steps[best] > 0 && t('{0} grew the most', t(names[best].name)), steps[worst] < 0 && t('{0} lost the most', t(names[worst].name))].filter(Boolean).join(t(', '));
  return t(n ? (n > 0 ? '{0} are {1}% higher than a year earlier.' : '{0} are {1}% lower than a year earlier.') : '{0} are about the same as a year earlier.', who, Math.abs(n).toLocaleString('en')) + (second ? ` ${second}.` : '');
}

function Tile({ name, value, write, before, children }) {
  const [shown] = useGlide(useMemo(() => [value], [value])), n = before ? percent(value, before) : null;
  return html`<div className="tile"><dt>${name}</dt><dd><b>${write(shown)}</b>${children || html`<span>${before ? html`${n ? html`<i className=${n < 0 ? 'down' : 'up'} aria-hidden="true"></i>` : ''}${change(value, before)}` : t('No earlier year to compare with')}</span>`}</dd></div>`;
}

function Sales() {
  const [choice, setChoice] = useState(nothing);
  const [[first, last], setWeeks] = useState([weeks - 52, weeks]);        // the weeks that are shown
  const [asTable, setAsTable] = useState(false);
  const [question, setQuestion] = useState('shop');
  const [copied, setCopied] = useState(false);
  const from = first * 7, to = last * 7, size = to - from > ahead ? 7 : 1;
  const choose = part => setChoice(old => ({ ...old, ...part }));

  const now = useMemo(() => addUp(choice, from, to), [choice, from, to]);
  const before = useMemo(() => from >= 364 ? addUp(choice, from - 364, to - 364) : null, [choice, from, to]);
  const weekByWeek = useMemo(() => inPieces(addUp(choice, 0, days).byDay, 7), [choice]);
  const single = choice.weekday !== null || choice.hour !== null;         // single hours have too few sales for a forecast
  const guess = useMemo(() => single ? null : forecast(choice), [choice.shop, choice.product, single]);
  const future = useMemo(() => guess && last === weeks ? guess.byDay.slice(0, size === 1 ? 28 : ahead) : null, [guess, last, size]);
  const soon = guess && guess.byDay.slice(0, 28).reduce((sum, n) => sum + n, 0);

  const chips = [
    choice.shop !== null && [t(shops[choice.shop].name), { shop: null }],
    choice.product !== null && [t(products[choice.product].name), { product: null }],
    single && [[choice.weekday !== null && everyWeek(choice.weekday), choice.hour !== null && hourText(choice.hour)].filter(Boolean).join(t(', ')), { weekday: null, hour: null }]
  ].filter(Boolean);
  const sql = writeSql(question, choice, from, to);
  const copy = async () => { try { await navigator.clipboard.writeText(sql); setCopied(true); setTimeout(() => setCopied(false), 1600); } catch { /* the browser doesn't allow it: the text can still be selected */ } };
  const compareRows = (names, a, b) => names.map(({ name }, i) => [t(name), a[i], b?.[i]]).sort((one, two) => two[1] - one[1]).map(([name, n, old]) => [name, inTable(n), ...(b ? [inTable(old)] : [])]);
  const head = name => [t(name), t('SAR'), ...(before ? [t('Year before')] : [])];
  const thousands = halalas => (halalas / 1e5).toFixed(halalas && halalas < 1e6 ? 1 : 0);

  return html`
    <div className="app sales">
      <div className="top-row">
        <div className="switch" role="group" aria-label=${t('How far back')}>
          ${presets.map(([name, count]) => html`<button key=${name} type="button" aria-pressed=${last === weeks && last - first === count} onClick=${() => setWeeks([weeks - count, weeks])}>${t(name)}</button>`)}
        </div>
        <span className="dates">${fromTo(from, to - 1)}</span>
        ${chips.map(([name, part]) => html`<button key=${name} type="button" className="chip" aria-label=${t('{0}, remove this filter', name)} onClick=${() => choose(part)}>${name}<i aria-hidden="true">×</i></button>`)}
        <div className="switch" role="group" aria-label=${t('How to show it')}>
          <button type="button" aria-pressed=${!asTable} onClick=${() => setAsTable(false)}>${t('Charts')}</button>
          <button type="button" aria-pressed=${asTable} onClick=${() => setAsTable(true)}>${t('Tables')}</button>
        </div>
      </div>
      <${Strip} list=${weekByWeek} from=${first} to=${last} change=${(a, b) => setWeeks([a, b])} />

      <p className="say" aria-live="polite">${inWords(choice, now, before)}</p>
      <dl className="tiles">
        <${Tile} name=${t('Sales')} value=${now.total} write=${riyals} before=${before?.total} />
        <${Tile} name=${t('Receipts')} value=${now.count} write=${brief} before=${before?.count} />
        <${Tile} name=${t('Average receipt')} value=${now.count ? now.total / now.count : 0} write=${n => t('SAR {0}', (n / 100).toFixed(2))} before=${before?.count ? before.total / before.count : 0} />
        <${Tile} name=${t('Next 4 weeks, forecast')} value=${soon || 0} write=${n => guess ? riyals(n) : t('None')}><span>${guess ? t('Tested on the last 8 weeks: {0}% off per week', Math.round(guess.off * 100)) : t('Too few sales at these times')}</span><//>
      </dl>

      <section className="chart wide">
        <div className="chart-top"><h3>${t(size === 1 ? 'Sales per day' : 'Sales per week')}</h3>
          ${!asTable && html`<ul className="legend"><li className="is-now">${t('Sales')}</li>${before && html`<li className="is-old">${t('A year earlier')}</li>`}${future && html`<li className="is-next">${t('Forecast and its likely range')}</li>`}</ul>`}</div>
        ${asTable ? html`<${Table} head=${head('When')} rows=${timeRows(from, to, now.byDay, before?.byDay, future)} />`
          : html`<${TimeChart} from=${from} now=${now.byDay} before=${before?.byDay} future=${future} spread=${guess?.spread[size]} size=${size} />`}
      </section>
      <div className="three">
        <section className="chart"><h3>${t('Shops')} <span>${t('SAR')}</span></h3>
          ${asTable ? html`<${Table} head=${head('Shop')} rows=${compareRows(shops, now.byShop, before?.byShop)} />`
            : html`<${Bars} names=${shops.map(shop => t(shop.name))} notes=${shops.map(shop => shop.opened && t('Opened on {0}', fullDate(shop.opened)))} now=${now.byShop} before=${before?.byShop} chosen=${choice.shop} choose=${shop => choose({ shop })} />`}
        </section>
        <section className="chart"><h3>${t('Products')} <span>${t('SAR')}</span></h3>
          ${asTable ? html`<${Table} head=${head('Product')} rows=${compareRows(products, now.byProduct, before?.byProduct)} />`
            : html`<${Bars} names=${products.map(product => t(product.name))} now=${now.byProduct} before=${before?.byProduct} chosen=${choice.product} choose=${product => choose({ product })} />`}
        </section>
        <section className="chart"><h3>${t('Busy hours')} ${asTable ? html`<span>${t('thousand SAR')}</span>` : html`<span className="scale">${t('few')} ${shades.map(shade => html`<i key=${shade} style=${{ background: shade }}></i>`)} ${t('many')}</span>`}</h3>
          ${asTable ? html`<${Table} head=${[t('Hour'), ...weekdays.map((_, d) => shortDay(d))]} rows=${hours.map(h => [`${h}:00`, ...weekdays.map((_, d) => thousands(now.byHour[d * 24 + h]))])} />`
            : html`<${HeatMap} now=${now.byHour} weekday=${choice.weekday} hour=${choice.hour} choose=${(weekday, hour) => choose({ weekday, hour })} />`}
        </section>
      </div>

      <section className="ask-sql">
        <div>
          <h3>${t('The same question in SQL')}</h3>
          <p>${t('This is how you would ask a database for')} <select aria-label=${t('Which numbers')} value=${question} onChange=${event => setQuestion(event.target.value)}>${questions.map(([id, name]) => html`<option key=${id} value=${id}>${t(name)}</option>`)}</select>. ${t('It changes with every click above.')}</p>
          <p className="sql-actions"><button type="button" className="text-btn" onClick=${copy}>${t(copied ? 'Copied' : 'Copy the SQL')}</button><button type="button" className="text-btn" onClick=${() => download(choice, from, to)}>${t('Download the {0} receipts', now.count.toLocaleString('en'))}</button></p>
        </div>
        <${Sql} text=${sql} />
      </section>
      <p className="app-note">${t('Example data: your browser made up these {0} receipts of six shops. The dates of Ramadan and Eid are real. The forecast is calculated from the receipts.', getSales().count.toLocaleString('en'))}</p>
    </div>`;
}

parts.Sales = { show: Sales, prepare: [getSales, () => forecast(nothing)] };
}
