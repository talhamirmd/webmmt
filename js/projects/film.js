'use strict';
/* ====================================================================
   With AI: the film at the end of the page

   The camera flies into an opening in every photo (a door, a window,
   the gap in Kingdom Centre) and comes out at the next place.

   1. The scenes     which photos, and where the opening is
   2. The camera     what it sees at every moment
   3. The drawing    one picture of the film
   4. The screen     what visitors see and click (React)
   ==================================================================== */
{
const { useState, useEffect, useRef } = React;


/* ---------- 1. The scenes ---------- */

// Every photo is counted as 897 steps wide. "hole" is the outline of the opening: x and y of every corner.
const wide = 897;
const round = (x, y, rx, ry) => Array.from({ length: 60 }, (_, i) => [x + Math.cos(i / 30 * Math.PI) * rx, y + Math.sin(i / 30 * Math.PI) * ry]);
const scenes = [
  { id: 'turaif', shot: 2, hole: [[353, 297], [396, 297], [395, 363], [352, 362]] },                                                      // the door at the end of the lane
  { id: 'wadi', shot: 1, hole: [[298, 253], [365, 253], [371, 262], [371, 336], [296, 336], [296, 256]] },                                // under the bridge
  { id: 'masmak', shot: 1, hole: [[256.6, 283.7], [266.2, 284.6], [266, 297.2], [256.7, 296.2]] },                                        // a window in the tower
  { id: 'zal', shot: 1, hole: [[345, 341], [377, 341], [377, 392], [370, 400], [368, 430], [344, 430], [344, 362]] },                     // the end of the market
  { id: 'museum', shot: 2, hole: [[267, 195], [419, 185], [614, 185], [752, 262], [577, 425], [462, 490], [387, 478], [277, 425], [302, 362], [172, 350]] },        // the walls of the model city
  { id: 'salam', shot: 1, hole: round(560, 560, 110, 36), extra: 'rings' },                                                               // into the lake
  { id: 'library', shot: 1, hole: [[260, 201], [272, 170], [290, 147], [312, 134], [338, 150], [362, 188], [352, 197], [330, 207], [300, 212], [276, 207]] },       // between the sails
  { id: 'kafd', shot: 1, hole: [[372, 258], [373, 392], [427, 402], [429, 425], [462, 432], [463, 465], [547, 480], [572, 455], [587, 392], [625, 390], [625, 245]] },     // between the towers
  { id: 'edge', shot: 1, hole: round(245, 318, 8, 8), extra: 'sun' },                                                                     // into the sun
  { id: 'murabba', shot: 1, hole: [[597.5, 294], [597.5, 272], [600, 266], [604, 263], [608, 262], [612, 263], [616, 266], [617.5, 272], [617.5, 294]] },            // a lit window
  { id: 'kingdom', shot: 1, hole: [[353, 115], [503, 187], [500, 215], [492, 250], [482, 290], [470, 325], [456, 354], [440, 335], [420, 295], [400, 250], [380, 195], [365, 150]] },     // the gap in the tower
  { id: 'boulevard', shot: 1 }
].map(scene => ({ ...scene, ...riyadhPlaces.spots.find(spot => spot.id === scene.id), image: null }));


/* ---------- 2. The camera ---------- */

const inside = (hole, x, y) => {
  let odd = false;
  for (let i = 0, k = hole.length - 1; i < hole.length; k = i++) {
    const [ax, ay] = hole[i], [bx, by] = hole[k];
    if (ay > y !== by > y && x < (bx - ax) * (y - ay) / (by - ay) + ax) odd = !odd;
  }
  return odd;
};
const edges = hole => ({ left: Math.min(...hole.map(p => p[0])), right: Math.max(...hole.map(p => p[0])), top: Math.min(...hole.map(p => p[1])), bottom: Math.max(...hole.map(p => p[1])) });

// The biggest screen that fits in the opening. The camera ends there, so then nothing of the old photo is left.
function biggestIn(hole, shape) {
  const { left, right, top, bottom } = edges(hole);
  let best = { x: 0, y: 0, w: 0 };
  const fits = (x, y, w) => { for (let i = 0; i <= 12; i++) { const a = (i / 12 - .5) * w, b = w / shape / 2, c = (i / 12 - .5) * w / shape; if (!inside(hole, x + a, y - b) || !inside(hole, x + a, y + b) || !inside(hole, x - w / 2, y + c) || !inside(hole, x + w / 2, y + c)) return false; } return true; };
  for (let i = 1; i < 24; i++) for (let k = 1; k < 24; k++) {
    const x = left + (right - left) * i / 24, y = top + (bottom - top) * k / 24;
    if (best.w && !fits(x, y, best.w)) continue;
    let low = best.w, high = right - left;
    for (let half = 0; half < 12; half++) { const w = (low + high) / 2; if (fits(x, y, w)) low = w; else high = w; }
    if (low > best.w) best = { x, y, w: low };
  }
  return best;
}

// Look at the whole photo for a moment, then fly. A small opening takes a bit longer.
for (const scene of scenes) {
  scene.look = scene.hole ? 2 : 6;
  scene.fly = scene.hole ? 1.5 + .28 * Math.log(wide / biggestIn(scene.hole, 16 / 9).w) : 0;
  scene.long = scene.look + scene.fly;
}
const filmLong = scenes.reduce((sum, scene) => sum + scene.long, 0);

// Where the camera begins and ends in a photo, for a screen of this shape (width divided by height)
function aim(scene, shape) {
  if (scene.shape === shape) return;
  scene.shape = shape;
  const tall = wide * scene.image.naturalHeight / scene.image.naturalWidth, w = Math.min(wide, tall * shape) * .97, h = w / shape;
  const keep = (n, half, most) => Math.max(half, Math.min(most - half, n));
  scene.end = scene.hole ? biggestIn(scene.hole, shape) : { x: wide * .5, y: tall * .42, w: w * .72 };
  const near = w < wide * .75 ? 1 : .35;                                    // a narrow screen can't show the whole photo: stay close to the opening
  scene.start = { x: keep(wide / 2 + (scene.end.x - wide / 2) * near, w / 2, wide), y: keep(tall / 2 + (scene.end.y - tall / 2) * near, h / 2, tall), w };
}

const ease = n => n < .5 ? 4 * n ** 3 : 1 - (2 - 2 * n) ** 3 / 2;
// "part" of the way: 0 = the whole photo, 1 = all the way in the opening
function cameraAt({ start, end, look, long, fly }, time) {
  const part = fly ? .035 * time / long + .965 * ease(Math.max(0, time - look) / fly) : time / long;
  const w = start.w * (end.w / start.w) ** part, rest = (w - end.w) / (start.w - end.w);
  return { w, x: end.x + (start.x - end.x) * rest, y: end.y + (start.y - end.y) * rest };
}


/* ---------- 3. The drawing ---------- */

// Lay the photo so that the point "at" comes on x, y. One step of the photo is "scale" pixels.
const layPhoto = (pen, image, at, x, y, scale) => pen.drawImage(image, x - at.x * scale, y - at.y * scale, wide * scale, wide * scale * image.naturalHeight / image.naturalWidth);
const drawPhoto = (pen, { image }, view, width, height) => layPhoto(pen, image, view, width / 2, height / 2, width / view.w);

function drawFilm(canvas, number, time) {
  const pen = canvas.getContext('2d'), { width, height } = canvas, scene = scenes[number], next = scenes[number + 1];
  aim(scene, width / height);
  const view = cameraAt(scene, time), before = cameraAt(scene, Math.max(0, time - .03)), size = width / view.w;
  drawPhoto(pen, scene, view, width, height);
  const rush = 1 - view.w / before.w;
  if (rush > .02) for (let k = 1; k < 4; k++) {                             // fast: smear the picture a little, like a real camera does
    pen.globalAlpha = 1 / (k + 1);
    const w = view.w * (1 - rush * k / 3), move = 1 - w / view.w;
    drawPhoto(pen, scene, { w, x: view.x + (scene.end.x - view.x) * move, y: view.y + (scene.end.y - view.y) * move }, width, height);
  }
  pen.globalAlpha = 1;
  if (!next || time <= scene.look || !next.image?.complete) return;

  // The next place appears in the opening. At the end it fills the screen exactly, and there its own scene begins.
  const toX = x => (x - view.x) * size + width / 2, toY = y => (y - view.y) * size + height / 2;
  const shown = Math.min(1, (time - scene.look) / scene.fly / .34), path = new Path2D(), hole = edges(scene.hole);
  scene.hole.forEach(([x, y]) => path.lineTo(toX(x), toY(y)));
  path.closePath();
  aim(next, width / height);
  const x = toX(scene.end.x), y = toY(scene.end.y), w = scene.end.w * size, h = w * height / width;
  const reach = Math.max(1, (x - Math.max(0, toX(hole.left))) / w * 2, (Math.min(width, toX(hole.right)) - x) / w * 2, (y - Math.max(0, toY(hole.top))) / h * 2, (Math.min(height, toY(hole.bottom)) - y) / h * 2);
  const scale = w * reach / next.start.w;

  if (scene.extra) {
    const middleX = toX((hole.left + hole.right) / 2), middleY = toY((hole.top + hole.bottom) / 2), rx = (hole.right - hole.left) / 2 * size, ry = (hole.bottom - hole.top) / 2 * size;
    pen.globalAlpha = shown;
    if (scene.extra === 'sun') {
      const light = pen.createRadialGradient(middleX, middleY, rx * .9, middleX, middleY, rx * 2.6);
      light.addColorStop(0, '#fff8dc');
      light.addColorStop(1, '#fff8dc00');
      pen.fillStyle = light;
      pen.fillRect(0, 0, width, height);
    } else for (let ring = 1; ring < 5; ring++) {
      const far = 1 + (ring - 1 + time * .9 % 1) * .24;
      pen.beginPath();
      pen.ellipse(middleX, middleY, rx * far, ry * far, 0, 0, 7);
      pen.strokeStyle = `rgba(255,255,255,${.5 / far / ring})`;
      pen.lineWidth = Math.max(1, ry * .05);
      pen.stroke();
    }
  }
  pen.save();
  pen.clip(path);
  pen.globalAlpha = shown;
  layPhoto(pen, next.image, next.start, x, y, scale);
  pen.restore();
}


/* ---------- 4. The screen ---------- */

function Film() {
  const box = useRef(), canvas = useRef(), caption = useRef(), film = useRef();
  const [state, setState] = useState({ number: 0, playing: false, started: false, ended: false });

  useEffect(() => {
    let number = 0, time = 0, frame = 0, before = 0, playing = false, started = false, ended = false, byHand = false, loading = false;
    const tell = () => setState({ number, playing, started, ended });
    const ready = i => scenes[i].image?.complete && scenes[i].image.naturalWidth;
    const draw = () => {
      if (!ready(number)) return;
      drawFilm(canvas.current, number, time);
      const scene = scenes[number];
      caption.current.style.opacity = scene.hole ? Math.min(1, time / .5, Math.max(0, (scene.look + scene.fly * .25 - time) / .3)) : Math.min(1, time / .5);
    };
    const loop = now => {
      frame = requestAnimationFrame(loop);
      const step = Math.min(.1, (now - before) / 1000);
      before = now;
      if (!ready(number)) return;
      time += step;
      const scene = scenes[number];
      if (scene.hole && !ready(number + 1)) time = Math.min(time, scene.look);        // the next photo is still on its way: wait for it
      if (time >= scene.long) {
        if (number === scenes.length - 1) { time = scene.long; ended = true; stop(); }
        else { time -= scene.long; number++; tell(); }
      }
      draw();
    };
    function play() {
      if (playing) return;
      if (ended) { number = 0; time = 0; ended = false; }
      playing = started = true;
      load();
      before = performance.now();
      frame = requestAnimationFrame(loop);
      tell();
    }
    function stop() { playing = false; cancelAnimationFrame(frame); tell(); }
    function load() {                                                        // one photo after the other, in the order of the film
      if (loading) return;
      loading = true;
      (async () => { for (const scene of scenes) { const image = new Image(); image.src = `img/riyadh/${scene.id}-${scene.shot}.webp`; await new Promise(done => { image.onload = image.onerror = done; }); scene.image = image; if (scene === scenes[number]) draw(); } })();
    }
    film.current = {
      toggle() { byHand = true; if (playing) stop(); else play(); },
      forTests: { scenes, filmLong, at(i, t) { stop(); number = i; time = t; tell(); draw(); }, get now() { return { number, time, playing, ended }; } }
    };
    parts.Film.forTests = film.current.forTests;

    const sizes = new ResizeObserver(() => {
      const sharp = Math.min(devicePixelRatio || 1, 1.5), w = Math.round(box.current.clientWidth * sharp), h = Math.round(box.current.clientHeight * sharp);
      if (!w || !h || canvas.current.width === w && canvas.current.height === h) return;
      canvas.current.width = w;
      canvas.current.height = h;
      draw();
    });
    sizes.observe(box.current);
    const near = new IntersectionObserver(([{ isIntersecting }]) => { if (isIntersecting) load(); }, { rootMargin: '700px' });
    near.observe(box.current);
    // It starts by itself when you get there, and waits when you leave. If you pressed the button, you decide.
    const seen = new IntersectionObserver(([{ intersectionRatio }]) => {
      if (intersectionRatio > .5 && lively && !byHand && !ended) play();
      if (playing && intersectionRatio < .2) stop();
    }, { threshold: [0, .2, .55] });
    seen.observe(box.current);
    return () => { stop(); sizes.disconnect(); near.disconnect(); seen.disconnect(); };
  }, []);

  const { number, playing, started, ended } = state, scene = scenes[number], [, by, licence, file] = scene.photos[scene.shot - 1];
  return html`
    <div className=${`film${ended ? ' ended' : ''}`} ref=${box}>
      <canvas ref=${canvas} role="button" tabIndex="0" aria-label=${t(playing ? 'Pause the film: a flight through twelve places in Riyadh' : 'Play the film: a flight through twelve places in Riyadh')} onClick=${() => film.current.toggle()}
        onKeyDown=${event => { if (event.key === ' ' || event.key === 'Enter') { event.preventDefault(); film.current.toggle(); } }}></canvas>
      <p className="film-name" ref=${caption} aria-hidden="true">${t(scene.name)}</p>
      <a className="photo-by" href=${'https://commons.wikimedia.org/wiki/File:' + encodeURIComponent(file.replaceAll(' ', '_'))} target="_blank" rel="noopener">${t('Photo: {0}, {1}', by, licence)}</a>
      ${!playing && html`<button type="button" tabIndex="-1" aria-hidden="true" className="film-start" onClick=${() => film.current.toggle()}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z" /></svg>${t(ended ? 'Play again' : started ? 'Play' : 'Play the film')}</button>`}
    </div>`;
}

parts.Film = { show: Film };
}
