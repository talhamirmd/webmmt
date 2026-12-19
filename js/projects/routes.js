'use strict';
/* ====================================================================
   Project 1: the delivery route planner

   1. The streets        unpack the map of Riyadh (riyadh.js)
   2. The quickest way   from one crossing to all the others
   3. The rounds         which van goes where, and in which order
   4. The map            draw the streets
   5. The screen         what visitors see and click (React)

   The curly brackets around everything keep the names in here to
   themselves, so they can't clash with names in the other files.
   ==================================================================== */
{
const { useState, useMemo, useRef, useEffect, useLayoutEffect, useCallback, memo } = React;
const finger = matchMedia('(pointer: coarse)').matches;                   // phones and tablets


/* ---------- 1. The streets ---------- */

// Kinds of street, from big to small: km/h with traffic and lights, and how thick to draw them
const kinds = [
  { speed: 70, wide: 5.6 },      // motorway
  { speed: 60, wide: 5.6 },      // trunk road
  { speed: 42, wide: 4.8 },      // big city road
  { speed: 34, wide: 3.8 },      // main street
  { speed: 28, wide: 2.8 },      // busy side street
  { speed: 20, wide: 1.4 },      // street with houses
  { speed: 12, wide: 1.1 }       // narrow lane
];

let city;                        // everything below works with this. It is unpacked when somebody needs it.
const getCity = () => city ??= unpack(riyadh);

function unpack(map) {
  // The map file is one long list of small numbers, written as text. Read them one by one:
  const bytes = Uint8Array.from(atob(map.streets), letter => letter.charCodeAt(0));
  let at = 0;
  const number = () => { let n = 0, size = 1, byte; do { byte = bytes[at++]; n += (byte & 127) * size; size *= 128; } while (byte > 127); return n; };
  const signed = () => { const n = number(); return n % 2 ? -(n + 1) / 2 : n / 2; };        // can also be below zero

  // Crossings: metres from the left and from the top of the map, each counted from the one before
  const count = number(), x = new Float32Array(count), y = new Float32Array(count);
  for (let i = 0, px = 0, py = 0; i < count; i++) { x[i] = px += signed(); y[i] = py += signed(); }

  // Pieces of street between two crossings
  const streets = [];
  let from = 0, name = 0, metres = 0;
  for (let left = number(); left > 0; left--) {
    const marks = number();
    from += signed();
    const to = from + signed();
    name = (number() || name + 1) - 1;                                                     // 0 = the same name as the piece before
    const line = [x[from], y[from]];
    if (marks & 32) for (let bends = number(), bx = x[from], by = y[from]; bends > 0; bends--) line.push(bx += signed(), by += signed());
    line.push(x[to], y[to]);
    let long = 0;
    for (let i = 2; i < line.length; i += 2) long += Math.hypot(line[i] - line[i - 2], line[i + 1] - line[i - 1]);
    metres += long;
    const kind = marks & 7, slip = marks & 64;                                             // slip roads are slower than the road they belong to
    streets.push({ from, to, kind, line, long, name: map.names[name], oneWay: marks & 8, open: marks & 16, slip, seconds: long / (kinds[kind].speed * (slip ? .6 : 1) / 3.6) });
  }

  // The ways out of crossing i are number first[i] up to first[i + 1] in the lists goesTo, takes and along
  const ways = [];
  streets.forEach((street, i) => {
    if (!street.open) return;
    ways.push([street.from, street.to, i]);
    if (!street.oneWay) ways.push([street.to, street.from, i]);
  });
  ways.sort((a, b) => a[0] - b[0]);
  const first = new Int32Array(count + 1), goesTo = new Int32Array(ways.length), takes = new Float64Array(ways.length), along = new Int32Array(ways.length);
  ways.forEach(([start, end, i], w) => { first[start + 1] = w + 1; goesTo[w] = end; takes[w] = streets[i].seconds; along[w] = i; });
  for (let i = 1; i <= count; i++) first[i] = Math.max(first[i], first[i - 1]);

  // A van can't stop for a delivery on a motorway or a slip road
  const canStop = new Uint8Array(count);
  for (const street of streets) if (street.open && street.kind > 1 && !street.slip) canStop[street.from] = canStop[street.to] = 1;

  return { count, x, y, streets, first, goesTo, takes, along, canStop, metres };
}

// The crossing where a van can stop, closest to this place on the map
function nearestCrossing(mx, my) {
  const { count, x, y, canStop } = getCity();
  let best = 0, least = Infinity;
  for (let i = 0; i < count; i++) {
    const far = (x[i] - mx) ** 2 + (y[i] - my) ** 2;
    if (far < least && canStop[i]) { least = far; best = i; }
  }
  return best;
}

// The name of the street at a crossing. If it has none, look one crossing further, and so on.
function streetName(crossing) {
  const { first, goesTo, along, streets } = getCity();
  const seen = new Set([crossing]);
  for (const here of seen) {
    const names = [];
    for (let w = first[here]; w < first[here + 1]; w++) {
      if (streets[along[w]].name) names.push(streets[along[w]]);
      seen.add(goesTo[w]);
    }
    if (names.length) { const name = t(names.sort((a, b) => b.kind - a.kind)[0].name); return here === crossing ? name : t('Near {0}', name); }       // the smallest street says best where you are
    if (seen.size > 400) break;
  }
  return t('Street without a name');
}


/* ---------- 2. The quickest way ---------- */

// A waiting line that always hands out the crossing with the shortest time first
function waitingLine() {
  const who = [], when = [];
  return {
    get empty() { return !who.length; },
    add(crossing, time) {
      let i = who.length;
      while (i > 0) {
        const up = (i - 1) >> 1;
        if (when[up] <= time) break;
        who[i] = who[up]; when[i] = when[up]; i = up;
      }
      who[i] = crossing; when[i] = time;
    },
    next() {
      const result = who[0], crossing = who.pop(), time = when.pop();
      if (who.length) {
        let i = 0;
        for (;;) {
          let down = 2 * i + 1;
          if (down >= who.length) break;
          if (down + 1 < who.length && when[down + 1] < when[down]) down++;
          if (when[down] >= time) break;
          who[i] = who[down]; when[i] = when[down]; i = down;
        }
        who[i] = crossing; when[i] = time;
      }
      return result;
    }
  };
}

// Dijkstra's method. Start at one crossing and always carry on from the nearest one that isn't finished.
// At the end we know how many seconds it takes to every crossing, and which way led there.
const known = new Map();                                                  // searches are kept, so each one is done only once
function searchFrom(start) {
  if (known.has(start)) return known.get(start);
  const { count, first, goesTo, takes } = getCity();
  const time = new Float64Array(count).fill(Infinity), cameBy = new Int32Array(count).fill(-1), finished = new Uint8Array(count);
  const line = waitingLine();
  time[start] = 0;
  line.add(start, 0);
  while (!line.empty) {
    const here = line.next();
    if (finished[here]) continue;
    finished[here] = 1;
    for (let w = first[here]; w < first[here + 1]; w++) {
      const there = goesTo[w], arrive = time[here] + takes[w];
      if (arrive < time[there]) { time[there] = arrive; cameBy[there] = w; line.add(there, arrive); }
    }
  }
  if (known.size > 60) known.delete(known.keys().next().value);           // forget the oldest one
  const search = { time, cameBy };
  known.set(start, search);
  return search;
}


/* ---------- 3. The rounds ---------- */

const unload = 10 * 60;          // seconds to park and hand over one delivery
const most = 20;                 // more deliveries than this would make the map hard to read
const shakes = 40;               // how often it shakes the plan up and tries again

// Which van takes which deliveries, in which order? There are far too many possibilities to try them all.
// So: start with a simple plan and keep changing one thing, as long as the day gets shorter.
// Then shake the plan up a bit and try again, and keep the best one.
//   legs[a][b] = seconds from place a to place b. Place 0 is the warehouse, the deliveries are 1, 2, 3...
function planRounds(legs, vans, before, shakes) {
  let tried = 0;
  const put = (list, at, stop) => list.map((old, i) => i === at ? stop : old);
  const driving = round => { let sum = 0, here = 0; for (const stop of round) { sum += legs[here][stop]; here = stop; } return sum + legs[here][0]; };
  // What makes a plan good: the last van is back early (counts most), and there is little driving
  const score = rounds => {
    tried++;
    let last = 0, all = 0;
    for (const round of rounds) { const time = driving(round); all += time; last = Math.max(last, time + round.length * unload); }
    return last + all * .35;
  };

  function improve(rounds) {
    let best = score(rounds), better = true;
    const test = (a, newA, b, newB) => {
      const plan = rounds.slice();
      plan[a] = newA;
      if (b !== a) plan[b] = newB;
      const points = score(plan);
      if (points < best - .5) { best = points; rounds = plan; better = true; }
      return better;
    };
    while (better) {
      better = false;
      search: for (let a = 0; a < vans; a++) for (let i = 0; i < rounds[a].length; i++) {
        const stop = rounds[a][i], rest = rounds[a].filter(s => s !== stop);
        for (let b = 0; b < vans; b++) {
          const other = b === a ? rest : rounds[b];
          for (let j = 0; j <= other.length; j++) {
            // move this delivery to another place
            const moved = [...other.slice(0, j), stop, ...other.slice(j)];
            if (test(a, b === a ? moved : rest, b, moved)) break search;
            // swap it with a delivery of another van
            if (b > a && j < other.length && test(a, put(rounds[a], i, other[j]), b, put(other, j, stop))) break search;
          }
        }
        // drive a part of the round the other way around
        for (let j = i + 2; j <= rounds[a].length; j++) {
          const turned = [...rounds[a].slice(0, i), ...rounds[a].slice(i, j).reverse(), ...rounds[a].slice(j)];
          if (test(a, turned, a)) break search;
        }
      }
    }
    return { rounds, best };
  }

  // Start with the plan from before, if there is one. New deliveries go to the van with the least to do.
  const all = legs.slice(1).map((_, i) => i + 1);
  const rounds = Array.from({ length: vans }, (_, v) => (before?.[v] || []).filter(stop => stop < legs.length));
  for (const stop of all) if (!rounds.some(round => round.includes(stop))) rounds.reduce((a, b) => b.length < a.length ? b : a).push(stop);

  let top = improve(rounds);
  let seed = 11;
  const luck = n => (seed = seed * 16807 % 2147483647) % n;              // random, but the same every time
  for (let shake = 0; shake < shakes && all.length > 2; shake++) {
    const plan = top.rounds.map(round => round.slice());
    for (let k = 0; k < 3; k++) {
      const stop = all[luck(all.length)];
      for (const round of plan) if (round.includes(stop)) round.splice(round.indexOf(stop), 1);
      const to = plan[luck(vans)];
      to.splice(luck(to.length + 1), 0, stop);
    }
    const result = improve(plan);
    if (result.best < top.best) top = result;
  }
  // All vans are alike, so it doesn't matter which one drives which round. Let every van keep
  // as many of its old deliveries as possible, otherwise the colours would jump around on the map.
  const sameVans = (list, old) => {
    let best = list, most = -1;
    const order = (done, left) => {
      if (!left.length) { const same = done.reduce((sum, round, v) => sum + round.filter(stop => old[v].includes(stop)).length, 0); if (same > most) { most = same; best = done; } }
      left.forEach((round, i) => order([...done, round], left.filter((_, k) => k !== i)));
    };
    order([], list);
    return best;
  };
  return { rounds: before ? sameVans(top.rounds, before) : top.rounds, tried };
}

// Follow the streets from one crossing to another. The search knows how we came to a place, so read it backwards.
function streetsBetween(start, end) {
  const { streets, along } = getCity(), { cameBy } = searchFrom(start), list = [];
  for (let here = end; here !== start;) {
    const street = streets[along[cameBy[here]]], backwards = street.from === here;
    list.push([street, backwards]);
    here = backwards ? street.to : street.from;
  }
  return list.reverse();
}

// Everything about the round of one van: its line on the map with a time at every bend, and when it stops where
function driveRound(round, stops, depot) {
  const { x, y } = getCity();
  const line = [x[depot], y[depot]], times = [0], visits = [];
  let clock = 0, metres = 0, here = depot;
  for (const place of [...round.map(i => stops[i - 1]), null]) {
    for (const [street, backwards] of streetsBetween(here, place ? place.crossing : depot)) {
      const points = street.line, last = points.length - 2;
      for (let i = 2; i <= last; i += 2) {
        const at = backwards ? last - i : i, before = backwards ? at + 2 : at - 2;
        clock += Math.hypot(points[at] - points[before], points[at + 1] - points[before + 1]) / (street.long || 1) * street.seconds;
        line.push(points[at], points[at + 1]);
        times.push(clock);
      }
      metres += street.long;
    }
    if (!place) break;
    here = place.crossing;
    visits.push({ stop: place, arrive: clock, leave: clock += unload });
    line.push(x[here], y[here]);
    times.push(clock);
  }
  return { line, times, visits, metres, end: clock, driving: clock - visits.length * unload };
}

// The whole plan for a list of deliveries
let lastPlan;                                                             // { ids of the deliveries per van, vans }
function planDay(stops, vans, depot, quick) {
  const began = performance.now();
  const places = [depot, ...stops.map(stop => stop.crossing)];
  const searches = places.map(searchFrom);
  const legs = searches.map(search => places.map(place => search.time[place]));
  const before = lastPlan?.vans === vans && lastPlan.rounds.map(ids => ids.map(id => stops.findIndex(stop => stop.id === id) + 1).filter(i => i > 0));
  const { rounds, tried } = planRounds(legs, vans, before, quick ? 0 : shakes);
  lastPlan = { vans, rounds: rounds.map(round => round.map(i => stops[i - 1].id)) };
  const took = performance.now() - began;

  // To compare: deliveries handed out in the order they came in, the same number for every van
  const share = Math.ceil(stops.length / vans) || 1;
  const simple = Array.from({ length: vans }, (_, v) => stops.slice(v * share, (v + 1) * share).map((_, i) => v * share + i + 1));
  const sum = (list, what) => list.reduce((total, one) => total + one[what], 0);
  const trips = rounds.map(round => driveRound(round, stops, depot)), simpleTrips = simple.map(round => driveRound(round, stops, depot));
  return { trips, tried, took, driving: sum(trips, 'driving'), simple: sum(simpleTrips, 'driving'), metres: sum(trips, 'metres'), end: Math.max(...trips.map(trip => trip.end)) };
}

// Where is a van at this moment of the day? Also says which way it is facing.
function whereIs({ line, times }, clock) {
  let low = 0, high = times.length - 1;
  while (high - low > 1) { const middle = (low + high) >> 1; times[middle] <= clock ? low = middle : high = middle; }
  const part = times.length < 2 ? 0 : Math.min(1, Math.max(0, (clock - times[low]) / (times[high] - times[low] || 1)));
  const [ax, ay, bx, by] = times.length < 2 ? [...line, ...line] : line.slice(low * 2, low * 2 + 4);
  return { x: ax + (bx - ax) * part, y: ay + (by - ay) * part, turn: Math.atan2(by - ay, bx - ax) * 180 / Math.PI };
}


/* ---------- 4. The map ---------- */

// One drawing path for each kind of street, made once
let streetPaths;
function getStreetPaths() {
  if (streetPaths) return streetPaths;
  streetPaths = kinds.map(() => new Path2D());
  for (const { kind, line } of getCity().streets) {
    streetPaths[kind].moveTo(line[0], line[1]);
    for (let i = 2; i < line.length; i += 2) streetPaths[kind].lineTo(line[i], line[i + 1]);
  }
  return streetPaths;
}

// Make a canvas as sharp as the screen, and let it count in metres from now on
function preparePen(canvas, { width, height, scale, left, top }) {
  const sharp = Math.min(devicePixelRatio || 1, 2);
  if (canvas.width !== Math.round(width * sharp) || canvas.height !== Math.round(height * sharp)) { canvas.width = width * sharp; canvas.height = height * sharp; }
  const pen = canvas.getContext('2d');
  pen.setTransform(1, 0, 0, 1, 0, 0);
  pen.clearRect(0, 0, canvas.width, canvas.height);
  pen.setTransform(scale * sharp, 0, 0, scale * sharp, -left * scale * sharp, -top * scale * sharp);
  pen.lineCap = pen.lineJoin = 'round';
  return pen;
}

function drawStreets(canvas, view) {
  const pen = preparePen(canvas, view), paths = getStreetPaths();
  const thick = Math.pow(view.scale * 10, .6) / view.scale;               // streets get thicker when you are closer, but not as fast as the map
  pen.fillStyle = '#e8e8e5';
  pen.fillRect(view.left, view.top, view.width / view.scale, view.height / view.scale);
  for (const { kind, line } of riyadh.greens) {
    pen.fillStyle = kind === 'park' ? '#d8e0d2' : '#dfdfda';
    pen.beginPath();
    for (let i = 0; i < line.length; i += 2) pen.lineTo(line[i], line[i + 1]);
    pen.fill();
  }
  const stroke = (kind, colour, extra = 0) => { pen.strokeStyle = colour; pen.lineWidth = (kinds[kind].wide + extra) * thick; pen.stroke(paths[kind]); };
  for (const kind of [6, 5, 4]) stroke(kind, '#fff');
  for (const kind of [3, 2, 1, 0]) stroke(kind, '#bfc1be', 1.1);
  for (const kind of [3, 2, 1, 0]) stroke(kind, '#fff');
}

// The names lie on a second canvas, on top of the rounds. Here everything is counted in pixels.
function drawNames(canvas, view) {
  const pen = preparePen(canvas, view), sharp = canvas.width / view.width, small = view.width < 600;
  const write = (text, mx, my, turn, font, colour) => {
    const x = (mx - view.left) * view.scale, y = (my - view.top) * view.scale;
    if (x < 8 || y < 8 || x > view.width - 8 || y > view.height - 8) return;
    pen.setTransform(sharp, 0, 0, sharp, x * sharp, y * sharp);
    pen.rotate(turn * Math.PI / 180);
    pen.font = font;
    pen.lineWidth = 3.5;
    pen.strokeStyle = '#ffffffd9';
    pen.strokeText(text, 0, 0);
    pen.fillStyle = colour;
    pen.fillText(text, 0, 0);
  };
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  for (const [text, mx, my, turn] of riyadh.roads) write(t(text), mx, my, turn, `600 ${small ? 9.5 : 10.5}px "Schibsted Grotesk", "Plex Arabic", sans-serif`, '#6a6f78');
  for (const [text, mx, my] of riyadh.districts) write(t(text), mx, my, 0, `700 ${small ? 11 : 13}px "Schibsted Grotesk", "Plex Arabic", sans-serif`, '#8a8e95');
  for (const [text, mx, my] of riyadh.sights) {
    const x = (mx - view.left) * view.scale, y = (my - view.top) * view.scale;
    pen.setTransform(sharp, 0, 0, sharp, 0, 0);
    pen.fillStyle = '#3c4048';
    pen.beginPath();
    pen.arc(x, y, 3, 0, 7);
    pen.fill();
    write(t(text), mx, my + 13 / view.scale, 0, `600 ${small ? 10 : 11.5}px "Schibsted Grotesk", "Plex Arabic", sans-serif`, '#3c4048');
  }
}

// Show how the search spreads through the city: streets light up in the order that a van would get there
function playSearch(canvas, view, start, colour) {
  const pen = preparePen(canvas, view), { streets } = getCity(), { time } = searchFrom(start);
  const pictures = 42, reach = 11 * 60;                                   // eleven minutes of driving, shown in 42 pictures
  const thick = Math.pow(view.scale * 10, .6) / view.scale;
  const groups = Array.from({ length: pictures }, () => []);
  for (const street of streets) {
    const when = Math.max(time[street.from], time[street.to]);
    if (street.open && when < reach) groups[Math.floor(when / reach * pictures)].push(street);
  }
  canvas.style.transition = 'none';
  canvas.style.opacity = 1;
  pen.strokeStyle = colour;
  let picture = 0, stopped = false;
  (function next() {
    if (stopped) return;
    if (picture === pictures) { canvas.style.transition = 'opacity .5s'; canvas.style.opacity = 0; return; }
    pen.globalAlpha = .62 * (1 - picture / pictures) + .06;
    for (const kind of [6, 3]) {                                          // thin lines for small streets, thicker ones for big streets
      pen.beginPath();
      for (const { kind: k, line } of groups[picture]) if ((k > 3) === (kind > 3)) { pen.moveTo(line[0], line[1]); for (let i = 2; i < line.length; i += 2) pen.lineTo(line[i], line[i + 1]); }
      pen.lineWidth = (kind > 3 ? 1.5 : 3.4) * thick;
      pen.stroke();
    }
    picture++;
    requestAnimationFrame(next);
  })();
  return () => { stopped = true; canvas.style.opacity = 0; };
}

// Choose the part of the city that shows all deliveries. "panel" = pixels on the left that are covered.
function chooseView(width, height, crossings, panel) {
  const { x, y } = getCity();
  const xs = crossings.map(c => x[c]), ys = crossings.map(c => y[c]);
  const [x1, x2, y1, y2] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const space = width < 600 ? 34 : 56;
  let scale = Math.min((width - panel - space * 2) / (x2 - x1), (height - space * 2) / (y2 - y1));
  scale = Math.max(scale, width / riyadh.wide, height / riyadh.tall);      // never show more than there is on the map
  const keep = (n, high) => Math.min(Math.max(0, n), high);
  return {
    width, height, scale,
    left: keep((x1 + x2) / 2 - (panel + (width - panel) / 2) / scale, riyadh.wide - width / scale),
    top: keep((y1 + y2) / 2 - height / 2 / scale, riyadh.tall - height / scale)
  };
}


/* ---------- 5. The screen ---------- */

const colours = ['#014f9e', '#a34600', '#048568', '#9063b5'];              // one for each van. Also different for people who can't tell some colours apart.
const depotPlace = [8380, 5050];                                           // the warehouse, in metres on the map
const examplePlaces = [[5060, 3330], [9890, 4960], [6240, 6890], [7420, 3010], [5480, 5210], [9260, 6720], [6030, 4420], [8560, 3720], [7350, 6950], [4660, 6120], [9060, 5880], [6830, 5490], [7900, 6200], [10350, 6050]];

let nextId = 1;
const makeStop = crossing => ({ id: nextId++, crossing, name: streetName(crossing) });

const clockText = seconds => { const minutes = Math.round(8 * 60 + seconds / 60); return String(Math.floor(minutes / 60)).padStart(2, '0') + ':' + String(minutes % 60).padStart(2, '0'); };
const Time = ({ at }) => html`<time><${Num}>${clockText(at)}<//></time>`;
const longText = seconds => { const minutes = Math.round(seconds / 60), hours = Math.floor(minutes / 60); return hours ? t('{0} h {1} min', hours, String(minutes % 60).padStart(2, '0')) : t('{0} min', minutes); };
const kmText = metres => t('{0} km', (metres / 1000).toFixed(metres < 9950 ? 1 : 0));
const inWords = new Intl.NumberFormat(numberLanguage, { notation: 'compact', compactDisplay: 'long', maximumSignificantDigits: 3 });
const bigNumber = n => n < 1e6 ? n.toLocaleString('en') : n < 1e15 ? inWords.format(n) : t('{0} billion', inWords.format(n / 1e9));       // nobody counts in quadrillions
const ordersOf = n => n < 2 ? 1 : n * ordersOf(n - 1);                     // 12 deliveries: 12 x 11 x 10 x 9 ...


// The streets and the names are drawn once, and again only when the view changes
const Picture = memo(({ draw, view }) => {
  const canvas = useRef();
  const [font, setFont] = useState(false);                                 // the names need the typeface of the site, which may arrive a moment later
  useEffect(() => { if (draw === drawNames) Promise.all([document.fonts.load('600 12px "Schibsted Grotesk"'), inArabic && document.fonts.load('600 12px "Plex Arabic"', 'ع')]).then(() => setFont(true)); }, []);
  useLayoutEffect(() => { draw(canvas.current, view); }, [view, font]);
  return html`<canvas ref=${canvas} aria-hidden="true" />`;
});

// The lines of the rounds. Every van's line is moved a little to the side, so two lines in one street both stay visible.
const Lines = memo(({ trips, view, still }) => html`
  <svg className=${'lines' + (still ? ' still' : '')} aria-hidden="true">
    ${trips.map((trip, van) => {
      const aside = (van - (trips.length - 1) / 2) * 2.6;
      let path = '';
      for (let i = 0; i < trip.line.length; i += 2) path += (i ? 'L' : 'M') + ((trip.line[i] - view.left) * view.scale + aside).toFixed(1) + ' ' + ((trip.line[i + 1] - view.top) * view.scale - aside).toFixed(1);
      return html`<g key=${van}><path d=${path} className="edge" /><path d=${path} pathLength="1" style=${{ stroke: colours[van] }} /></g>`;
    })}
  </svg>`);

// What each van does during the day, from eight o'clock
const Sheets = memo(({ trips, chosen, choose, remove }) => html`
  <div className="sheets">
    ${trips.map((trip, van) => html`
      <section key=${van} style=${{ '--van': colours[van] }}>
        <h3>${t('Van {0}', van + 1)}</h3>
        <p>${trip.visits.length ? t('{0}, back at {1}', kmText(trip.metres), clockText(trip.end)) : t('Stays at the warehouse')}</p>
        <ol>${trip.visits.map(({ stop, arrive }, i) => html`
          <li key=${stop.id} className=${chosen === stop.id ? 'chosen' : ''} onPointerEnter=${() => choose(stop.id)} onPointerLeave=${() => choose(null)}>
            <i>${i + 1}</i><span>${stop.name}</span><${Time} at=${arrive} />
            <button type="button" className="remove" aria-label=${t('Remove {0}', stop.name)} onClick=${event => remove(event, stop.id, event.currentTarget.closest('li'))}>×</button>
          </li>`)}
        </ol>
      </section>`)}
  </div>`);

function Routes() {
  const [ready, setReady] = useState(typeof riyadh !== 'undefined');       // the map file is big, so it may arrive a moment later
  useEffect(() => {
    if (ready) return;
    const arrived = () => setReady(true);
    addEventListener('streets-ready', arrived);
    return () => removeEventListener('streets-ready', arrived);
  }, [ready]);
  return ready ? html`<${Planner} />` : html`<div className="app routes"><div className="map"><p className="loading">${t('Loading the streets of Riyadh')}</p></div></div>`;
}

function Planner() {
  const { x, y, count, metres } = getCity();
  const [depot] = useState(() => nearestCrossing(...depotPlace));
  const example = () => examplePlaces.map(place => makeStop(nearestCrossing(...place)));
  const [stops, setStops] = useState(example);
  const [vans, setVans] = useState(3);
  const [chosen, setChosen] = useState(null);                              // the delivery you point at
  const [drag, setDrag] = useState(null);                                  // { id, x, y } while you move a delivery
  const [clock, setClock] = useState(0);                                   // seconds since eight o'clock
  const [playing, setPlaying] = useState(false);
  const [fresh, setFresh] = useState(null);                                // the delivery that was added or moved last
  const box = useRef(), wave = useRef(), skipClick = useRef(false);
  const { width, height } = useSize(box);

  const plan = useMemo(() => planDay(stops, vans, depot, !!drag), [stops, vans, !!drag]);
  const [shown, setShown] = useState(stops);                               // the view only moves when you ask for a new day, never while you work
  const view = useMemo(() => width ? chooseView(width, height, [depot, ...shown.map(stop => stop.crossing)], width > 820 ? 330 : 0) : null, [width, height, shown]);
  const onScreen = crossing => ({ x: (x[crossing] - view.left) * view.scale, y: (y[crossing] - view.top) * view.scale });
  const crossingAt = event => { const edge = box.current.getBoundingClientRect(); return nearestCrossing(view.left + (event.clientX - edge.left) / view.scale, view.top + (event.clientY - edge.top) / view.scale); };

  const change = list => { setStops(list); setClock(0); setPlaying(false); };
  const add = crossings => {
    const added = crossings.slice(0, most - stops.length).map(makeStop);
    if (!added.length) return;
    change([...stops, ...added]);
    setFresh({ crossing: added[added.length - 1].crossing });
  };
  const remove = useCallback((event, id, gone) => { change(old => old.filter(stop => stop.id !== id)); setChosen(null); passFocus(event, gone); }, []);
  const move = (id, crossing) => { if (stops.find(stop => stop.id === id).crossing !== crossing) change(stops.map(stop => stop.id === id ? { ...stop, crossing, name: streetName(crossing) } : stop)); };
  const addSome = () => {
    const list = [];
    while (list.length < 4) {
      const free = width > 820 ? 330 : 20, px = free + Math.random() * (width - free - 40), py = 40 + Math.random() * (height - 90);
      list.push(nearestCrossing(view.left + px / view.scale, view.top + py / view.scale));
    }
    add(list);
  };
  const newDay = () => { const list = example(); change(list); setShown(list); setVans(3); setFresh(null); };

  // Show the search for a delivery that was just added or moved
  useEffect(() => { if (fresh && view && lively) return playSearch(wave.current, view, fresh.crossing, '#1f3a5c'); }, [fresh]);

  // Let the vans drive: the whole day passes in about eighteen seconds
  useEffect(() => {
    if (!playing) return;
    let before = performance.now(), frame;
    const tick = now => {
      const step = (now - before) / 1000 * plan.end / 18;
      before = now;
      setClock(old => Math.min(plan.end, old + step));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, plan]);
  useEffect(() => { if (clock >= plan.end) setPlaying(false); }, [clock]);

  // Moving a delivery. With a finger you tap it first, so that a swipe across the map still scrolls the page.
  const grab = (event, stop) => { if (event.pointerType !== 'mouse' && chosen !== stop.id) return; event.currentTarget.setPointerCapture(event.pointerId); setDrag({ id: stop.id, startX: event.clientX, startY: event.clientY, ...onScreen(stop.crossing) }); setChosen(stop.id); };
  const pull = event => {
    if (!drag || (!drag.moved && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 5)) return;
    const edge = box.current.getBoundingClientRect();
    setDrag({ ...drag, moved: true, x: Math.min(width - 14, Math.max(14, event.clientX - edge.left)), y: Math.min(height - 14, Math.max(14, event.clientY - edge.top)) });
    move(drag.id, crossingAt(event));
  };
  const drop = () => {
    if (drag?.moved) { skipClick.current = true; setFresh({ crossing: stops.find(stop => stop.id === drag.id).crossing }); }
    setDrag(null);
  };
  const nudge = (event, stop) => {
    const step = { ArrowLeft: [-150, 0], ArrowRight: [150, 0], ArrowUp: [0, -150], ArrowDown: [0, 150] }[event.key];
    if (step) { event.preventDefault(); move(stop.id, nearestCrossing(x[stop.crossing] + step[0], y[stop.crossing] + step[1])); }
    if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); remove(event, stop.id, event.currentTarget); }
  };

  const onMap = new Map();                                                 // for every delivery: its van, its number in the round, and when the van gets there
  plan.trips.forEach((trip, van) => trip.visits.forEach((visit, i) => onMap.set(visit.stop.id, { van, number: i + 1, ...visit })));
  const pointed = chosen && stops.find(stop => stop.id === chosen);
  const saved = Math.round((1 - plan.driving / plan.simple) * 100);
  const full = stops.length >= most, running = clock > 0;
  const hours = Math.ceil(plan.end / 900) * 900 || 3600;                   // the time line ends at a full quarter of an hour

  // It comes before the map, so that the keyboard gets to the buttons first. On phones it is shown under the map.
  const panel = html`
    <div className="panel">
      <p className="clock"><b><${Time} at=${clock} /></b><span>${t(running ? (clock >= plan.end ? 'All vans are back' : 'On the road') : 'At the warehouse')}</span></p>
      <button className="btn" type="button" disabled=${!stops.length} onClick=${() => { if (!playing && clock >= plan.end) setClock(0); setPlaying(!playing); }}>${t(playing ? 'Pause' : running && clock < plan.end ? 'Carry on' : 'Start the day')}</button>
      <div className="row"><span>${t('Vans')}</span><span className="stepper"><button type="button" aria-label=${t('One van less')} disabled=${vans < 2} onClick=${() => { setVans(vans - 1); setClock(0); setPlaying(false); }}>−</button><b aria-live="polite">${vans}</b><button type="button" aria-label=${t('One van more')} disabled=${vans > 3} onClick=${() => { setVans(vans + 1); setClock(0); setPlaying(false); }}>+</button></span></div>
      <div className="row"><span>${t(stops.length === 1 ? '{0} delivery' : '{0} deliveries', stops.length)}</span><span><button className="text-btn" type="button" disabled=${full} onClick=${addSome}>${t('Add 4')}</button><button className="text-btn" type="button" onClick=${newDay}>${t('Reset')}</button></span></div>
      ${stops.length > 0 ? html`
        <dl className="compare">
          <div><dt>${t('Driving in this plan')}</dt><dd>${longText(plan.driving)}</dd><i style=${{ width: Math.min(100, plan.driving / Math.max(plan.simple, plan.driving) * 100) + '%' }}></i></div>
          <div><dt>${t('In the order they came in')}</dt><dd>${longText(plan.simple)}</dd><i style=${{ width: plan.simple / Math.max(plan.simple, plan.driving) * 100 + '%' }}></i></div>
        </dl>
        <p className="small">${saved > 0 ? html`<b>${t('{0}% less driving.', saved)}</b> ` : ''}${stops.length > 3 ? t('{0} deliveries can be put in {1} orders. It looked at {2} plans in {3} ms.', stops.length, bigNumber(ordersOf(stops.length)), bigNumber(plan.tried), Math.max(1, Math.round(plan.took))) : t('Click the map to add more.')}</p>`
      : html`<p className="small">${t('Click anywhere on the map to add a delivery.')}</p>`}
    </div>`;

  return html`
    <div className="app routes">
      ${panel}
      <div className="map" ref=${box} onPointerDownCapture=${() => { skipClick.current = false; }} onClick=${event => {
          if (skipClick.current || event.target.closest('.pin, .about-stop, a')) return;
          if (chosen) setChosen(null); else add([crossingAt(event)]);
        }}>
        ${view && html`
          <${Picture} draw=${drawStreets} view=${view} />
          <canvas ref=${wave} className="wave" aria-hidden="true" />
          <${Lines} key=${shown[0]?.id + '-' + vans} trips=${plan.trips} view=${view} still=${!!drag} />
          <${Picture} draw=${drawNames} view=${view} />
          <span className="depot" style=${{ translate: `${onScreen(depot).x}px ${onScreen(depot).y}px` }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 21V9l9-5 9 5v12h-4v-8H7v8Z" /></svg>${t('Warehouse')}</span>
          ${stops.map(stop => {
            const { van, number, arrive } = onMap.get(stop.id), spot = drag?.moved && drag.id === stop.id ? drag : onScreen(stop.crossing);
            return html`
              <button key=${stop.id} type="button" className=${'pin' + (chosen === stop.id ? ' chosen' : '') + (running && clock >= arrive ? ' done' : '')}
                style=${{ '--van': colours[van], translate: `${spot.x}px ${spot.y}px` }} aria-label=${t('Delivery {0} of van {1}, {2}, at {3}. Arrow keys move it, Delete removes it.', number, van + 1, stop.name, clockText(arrive))}
                onPointerDown=${event => grab(event, stop)} onPointerMove=${pull} onPointerUp=${drop} onPointerCancel=${drop}
                onPointerEnter=${event => { if (event.pointerType === 'mouse' && !drag) setChosen(stop.id); }} onPointerLeave=${event => { if (event.pointerType === 'mouse' && !drag && !event.relatedTarget?.closest?.('.about-stop')) setChosen(null); }}
                onFocus=${() => setChosen(stop.id)} onClick=${() => setChosen(stop.id)} onKeyDown=${event => nudge(event, stop)}><b>${number}</b></button>`;
          })}
          ${running && plan.trips.map((trip, van) => {
            const spot = whereIs(trip, clock);
            return trip.visits.length > 0 && html`<span key=${van} className="van" aria-hidden="true" style=${{ '--van': colours[van], translate: `${(spot.x - view.left) * view.scale}px ${(spot.y - view.top) * view.scale}px`, rotate: spot.turn + 'deg' }}></span>`;
          })}
          ${pointed && !drag?.moved && html`
            <div className=${'about-stop' + (onScreen(pointed.crossing).x > width - 250 ? ' left' : '')} style=${{ translate: `${onScreen(pointed.crossing).x}px ${onScreen(pointed.crossing).y}px` }} onPointerLeave=${event => { if (event.pointerType === 'mouse') setChosen(null); }}>
              <b>${pointed.name}</b><span>${t('Van {0} at {1}', onMap.get(pointed.id).van + 1, clockText(onMap.get(pointed.id).arrive))}</span>
              <button type="button" onClick=${event => remove(event, pointed.id, box.current.querySelector('.pin.chosen'))}>${t('Remove')}</button>
            </div>`}
          ${!fresh && html`<p className="map-hint">${t(finger ? 'Tap the map to add a delivery. Tap one to move it.' : 'Click the map to add a delivery. Drag one to move it.')}</p>`}
          <a className="credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">${t('© OpenStreetMap contributors')}</a>`}
      </div>

      <div className="day">
        <div className="hours" aria-hidden="true">${Array.from({ length: Math.floor(hours / 1800) + 1 }, (_, i) => html`<span key=${i} style=${{ left: i * 1800 / hours * 100 + '%' }}><${Time} at=${i * 1800} /></span>`)}</div>
        ${plan.trips.map((trip, van) => html`
          <div key=${van} className="lane" style=${{ '--van': colours[van] }}>
            <b>${t('Van {0}', van + 1)}</b>
            <div><i style=${{ width: (trip.visits.length ? trip.end : 0) / hours * 100 + '%' }}></i>
              ${trip.visits.map(({ stop, arrive, leave }, i) => html`<span key=${stop.id} className=${(chosen === stop.id ? 'chosen' : '') + (running && clock >= arrive ? ' done' : '')} style=${{ left: (arrive + leave) / 2 / hours * 100 + '%' }}>${i + 1}</span>`)}
            </div>
          </div>`)}
        <input type="range" min="0" max=${hours} step="30" value=${clock} aria-label=${t('Time of day')} aria-valuetext=${clockText(clock)} onChange=${event => { setPlaying(false); setClock(Math.min(plan.end, +event.target.value)); }} />
        <i className="now-line" style=${{ '--at': clock / hours }}></i>
      </div>

      <${Sheets} trips=${plan.trips} chosen=${chosen} choose=${setChosen} remove=${remove} />
      <p className="app-note">${t("Made-up deliveries on real streets: {0} crossings and {1} km of road. Speeds are typical for each kind of road. It doesn't know today's traffic.", count.toLocaleString('en'), Math.round(metres / 1000).toLocaleString('en'))}</p>
    </div>`;
}

parts.Routes = {
  show: Routes,
  prepare: [getCity, getStreetPaths, ...[depotPlace, ...examplePlaces].map(place => () => searchFrom(nearestCrossing(...place)))],
  forTests: { planRounds, searchFrom, nearestCrossing, depotPlace, unload, shakes }      // tests/planner.html compares the planner with trying every plan
};
}
