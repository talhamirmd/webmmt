'use strict';
/* ====================================================================
   With AI: explore Riyadh

   The places, the photos and the map are in places.js.

   1. The map        where a place is, and room for every picture
   2. A day out      the shortest way past the chosen places
   3. The screen     what visitors see and click (React)
   ==================================================================== */
{
const { useState, useEffect, useMemo, useRef } = React;
const { spots, map } = riyadhPlaces;
const kinds = [['all', 'All'], ['history', 'History'], ['city', 'City'], ['outdoors', 'Outdoors'], ['evening', 'Evening']];
const ideas = [['Old Riyadh', ['masmak', 'zal', 'murabba', 'museum']], ['New Riyadh', ['library', 'kingdom', 'kafd', 'boulevard']]];
const mostStops = 6;
const spotOf = id => spots.find(spot => spot.id === id);
const picture = (id, name) => `img/riyadh/${id}-${name}.webp`;


/* ---------- 1. The map ---------- */

// From latitude and longitude to the map of places.js
const place = ([lat, lon]) => ({ x: (lon - map.left) * Math.cos(24.7 * Math.PI / 180) * 11132, y: (map.top - lat) * 11080 });
const inTown = spots.filter(spot => !spot.away).map(spot => place(spot.at)), xs = inTown.map(p => p.x), ys = inTown.map(p => p.y);
const box = { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };

// Fit all places in the map. Some are so close together that their pictures would lie on top of each other:
// push those apart, a little at a time, and let a thin line point to where they really are.
function layOut(width, height) {
  const side = 46, apart = 54, scale = Math.min((width - side * 2) / (box.right - box.left), (height - side * 2.4) / (box.bottom - box.top));
  const shiftX = width / 2 - (box.left + box.right) / 2 * scale, shiftY = height / 2 - (box.top + box.bottom) / 2 * scale;
  const inside = (n, most) => Math.max(32, Math.min(most - 32, n));
  const pins = spots.map(({ id, at, away }) => {
    const { x, y } = place(at), spot = away ? { x: 36, y: 36 } : { x: x * scale + shiftX, y: y * scale + shiftY };      // too far for this map: in the corner on that side
    return { id, away, realX: spot.x, realY: spot.y, ...spot };
  });
  for (let round = 0; round < 300; round++) {
    for (const a of pins) for (const b of pins) {
      if (a === b) continue;
      const dx = b.x - a.x || .1, dy = b.y - a.y || .1, far = Math.hypot(dx, dy), push = (apart - far) / 2;
      if (push <= 0) continue;
      if (!a.away) { a.x -= dx / far * push; a.y -= dy / far * push; }
      if (!b.away) { b.x += dx / far * push; b.y += dy / far * push; }
    }
    for (const pin of pins) if (!pin.away) { pin.x = inside(pin.x + (pin.realX - pin.x) * .02, width); pin.y = inside(pin.y + (pin.realY - pin.y) * .02, height); }
  }
  return { scale, shiftX, shiftY, pins };
}


/* ---------- 2. A day out ---------- */

// Try every order and keep the shortest, measured in a straight line. With six places that is only 720 orders.
function inOrder(ids) {
  const spot = Object.fromEntries(ids.map(id => [id, place(spotOf(id).at)]));
  let best = ids, least = Infinity;
  const go = (done, left, long) => {
    if (long >= least) return;
    if (!left.length) { best = done; least = long; return; }
    const last = spot[done.at(-1)];
    for (const id of left) go([...done, id], left.filter(other => other !== id), long + (last ? Math.hypot(spot[id].x - last.x, spot[id].y - last.y) : 0));
  };
  go([], ids, 0);
  return best;
}

// A link that opens Google Maps with these places in it
const where = id => spotOf(id).at.join(',');
function directions(ids) {
  const ask = new URLSearchParams({ api: 1, destination: where(ids.at(-1)) });
  if (ids.length > 1) ask.set('origin', where(ids[0]));
  if (ids.length > 2) ask.set('waypoints', ids.slice(1, -1).map(where).join('|'));
  return 'https://www.google.com/maps/dir/?' + ask;
}


/* ---------- 3. The screen ---------- */

// The big photo. The new one fades in over the old one as soon as it has arrived.
function Photo({ src, alt }) {
  const [shown, setShown] = useState([{ src, alt }]);
  useEffect(() => {
    let wanted = true;
    const image = new Image();
    image.onload = image.onerror = () => wanted && setShown(old => old.at(-1).src === src ? old : [old.at(-1), { src, alt }]);
    image.src = src;
    return () => { wanted = false; };
  }, [src]);
  return shown.map((one, i) => html`<img key=${one.src} src=${one.src} alt=${i === shown.length - 1 ? one.alt : ''} className="big-photo" />`);
}

function CityMap({ chosen, visible, day, choose }) {
  const ref = useRef(), { width, height } = useSize(ref), [over, setOver] = useState(null);
  const view = useMemo(() => width ? layOut(width, height) : null, [width, height]);
  const pinOf = id => view.pins.find(pin => pin.id === id), named = view && pinOf(over || chosen);
  // The cards under the map do the same for the keyboard and for screen readers, so the pictures on the map are only for the mouse and for fingers
  return html`
    <div className="town" ref=${ref}>
      ${view && html`
        <svg className="town-streets" aria-hidden="true">
          <g transform=${`translate(${view.shiftX} ${view.shiftY}) scale(${view.scale})`}>
            ${['park', 'water', 'wadi', 'small', 'big'].map(name => html`<path key=${name} className=${name} d=${map[name]} />`)}
          </g>
          ${view.pins.map(pin => Math.hypot(pin.x - pin.realX, pin.y - pin.realY) > 6 && html`<g key=${pin.id} className="stalk"><path d=${`M${pin.x} ${pin.y}L${pin.realX} ${pin.realY}`} /><circle cx=${pin.realX} cy=${pin.realY} r="2.5" /></g>`)}
          ${day.length > 1 && html`<path key=${day.join()} className="day-line" pathLength="1" d=${'M' + day.map(id => `${pinOf(id).x} ${pinOf(id).y}`).join('L')} />`}
        </svg>
        ${view.pins.map(({ id, x, y }) => html`
          <button key=${id} type="button" tabIndex="-1" aria-hidden="true" className=${`spot${id === chosen ? ' on' : ''}${visible(id) ? '' : ' dim'}`} style=${{ left: x, top: y }}
            onClick=${() => choose(id)} onPointerEnter=${event => event.pointerType === 'mouse' && setOver(id)} onPointerLeave=${() => setOver(null)}>
            <img src=${picture(id, 'small')} alt="" />
            ${day.includes(id) && html`<b>${day.indexOf(id) + 1}</b>`}
          </button>`)}
        <span className=${`spot-name${named.y > height - 80 ? ' above' : ''}`} aria-hidden="true" style=${{ left: Math.max(100, Math.min(width - 100, named.x)), top: named.y }}>${t(spotOf(named.id).name)}${named.away && html`<small>${t(named.away)}</small>`}</span>`}
      <a className="town-credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">${t('© OpenStreetMap contributors')}</a>
    </div>`;
}

function Explore() {
  const [chosen, setChosen] = useState('turaif'), [shot, setShot] = useState(0), [kind, setKind] = useState('all'), [day, setDay] = useState([]);
  const stage = useRef(), spot = spotOf(chosen), list = spots.filter(one => kind === 'all' || one.kinds.includes(kind)), visible = id => list.some(one => one.id === id);
  const choose = id => { setChosen(id); setShot(0); if (!visible(id)) setKind('all'); };
  const step = by => choose(list[(list.indexOf(spot) + by + list.length) % list.length].id);
  const pickKind = name => {
    setKind(name);
    if (name !== 'all' && !spot.kinds.includes(name)) { setChosen(spots.find(one => one.kinds.includes(name)).id); setShot(0); }
  };
  const toggle = id => setDay(old => inOrder(old.includes(id) ? old.filter(one => one !== id) : [...old, id]));
  const start = ids => { const order = inOrder(ids); setDay(order); choose(order[0]); };
  const fromCard = id => {                                                   // the photo may be above the screen: go back up to it
    choose(id);
    if (stage.current.getBoundingClientRect().top < 0) stage.current.scrollIntoView({ behavior: lively ? 'smooth' : 'auto' });
  };
  const [alt, by, licence, file] = spot.photos[shot], planned = day.includes(chosen), full = day.length >= mostStops;

  return html`
    <div className="switch kinds" role="group" aria-label=${t('Show')}>
      ${kinds.map(([name, text]) => html`<button key=${name} type="button" aria-pressed=${kind === name} onClick=${() => pickKind(name)}>${t(text)}</button>`)}
    </div>
    <div className="explore" ref=${stage}>
      <section className="scene" aria-label=${t('The chosen place')}>
        <${Photo} src=${picture(chosen, shot + 1)} alt=${t(alt)} />
        <div className="scene-top">
          <div className="arrows">
            <button type="button" aria-label=${t('Previous place')} onClick=${() => step(-1)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg></button>
            <button type="button" aria-label=${t('Next place')} onClick=${() => step(1)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg></button>
          </div>
          <a className="photo-by" href=${'https://commons.wikimedia.org/wiki/File:' + encodeURIComponent(file.replaceAll(' ', '_'))} target="_blank" rel="noopener">${t('Photo: {0}, {1}', by, licence)}</a>
        </div>
        <div className="scene-text">
          ${spot.photos.length > 1 && html`<div className="shots">${spot.photos.map(([text], i) => html`<button key=${i} type="button" aria-label=${t('Photo {0}: {1}', i + 1, t(text))} aria-pressed=${i === shot} onClick=${() => setShot(i)}><i></i></button>`)}</div>`}
          <div aria-live="polite">
            <h2>${t(spot.name)}</h2>
            <p>${t(spot.text)}</p>
            <p className="todo">${t(spot.todo)}</p>
          </div>
          <dl><div><dt>${t('Best time')}</dt><dd>${t(spot.best)}</dd></div><div><dt>${t('How long')}</dt><dd>${t(spot.long)}</dd></div></dl>
          <div className="actions">
            <a className="btn" href=${directions([chosen])} target="_blank" rel="noopener">${t('Directions')}</a>
            ${spot.away ? html`<span className="own-trip">${t('This is a trip of its own')}</span>` : html`<button type="button" className="btn btn-plain" disabled=${!planned && full} onClick=${() => toggle(chosen)}>${t(planned ? 'Remove from my day' : full ? 'Your day is full' : 'Add to my day')}</button>`}
          </div>
        </div>
      </section>
      <${CityMap} chosen=${chosen} visible=${visible} day=${day} choose=${choose} />
    </div>
    <section className="my-day" aria-label=${t('My day')}>
          <h3>${t('My day')}</h3>
          ${day.length ? html`
            <ol>${day.map(id => html`<li key=${id}><button type="button" onClick=${() => choose(id)}>${t(spotOf(id).name)}</button><button type="button" className="remove" aria-label=${t('Remove {0}', t(spotOf(id).name))} onClick=${event => { passFocus(event, event.currentTarget.closest('li')); toggle(id); }}>×</button></li>`)}</ol>
            <a className="btn" href=${directions(day)} target="_blank" rel="noopener">${t('Open in Google Maps')}</a>
            <button type="button" className="text-btn" onClick=${() => setDay([])}>${t('Clear')}</button>` : html`
            <p>${t('Add places, and they are put in a good order. Or start with an idea:')}</p>
            <div className="ideas">${ideas.map(([name, ids]) => html`<button key=${name} type="button" onClick=${() => start(ids)}>${t(name)}</button>`)}</div>`}
    </section>
    <ul className="cards">
      ${list.map(({ id, name }) => html`
        <li key=${id}><button type="button" aria-pressed=${id === chosen} onClick=${() => fromCard(id)}><span><img src=${picture(id, 'small')} width="480" height="360" alt="" loading="lazy" /></span>${t(name)}</button></li>`)}
    </ul>`;
}

parts.Explore = { show: Explore };
}
