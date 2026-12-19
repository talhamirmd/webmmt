'use strict';
/* ====================================================================
   Everything that moves. The three projects are in the folder "projects".

   What this file does, in order:
   1. Small helpers
   2. Puts the pictures in place
   3. Scrolling: pictures drift away and fade. The page itself always
      scrolls normally, nothing holds it.
   4. Clicking a link: web pages move like windows on a desk
   5. Small things you can play with (pictures that scroll inside,
      skills, email)
   6. Start
   ==================================================================== */


/* ---------- 1. Small helpers ---------- */

const find = (what, inside = document) => inside.querySelector(what);
const findAll = (what, inside = document) => [...inside.querySelectorAll(what)];
const limit = n => Math.min(1, Math.max(0, n));

// How far is n on the way from a to b? 0 = not started, 1 = arrived.
const between = (n, a, b) => limit((n - a) / (b - a));

const make = (tag, className) => {
  const el = document.createElement(tag);
  el.className = className;
  return el;
};

const markCurrent = (el, yes) => yes ? el.setAttribute('aria-current', 'true') : el.removeAttribute('aria-current');

const live = document.documentElement.classList.contains('live');   // false = the visitor turned animations off
const mirror = document.documentElement.dir === 'rtl' ? -1 : 1;         // the Arabic site is laid out from right to left, so things also move the other way
const touch = matchMedia('(pointer: coarse)').matches;              // phones and tablets
const home = find('[data-page="home"]');
let page = home;                                                    // the page that is showing now


/* ---------- 2. Put the pictures in place ---------- */

// A browser window around the picture of every project
for (const win of findAll('.window')) {
  const bar = make('div', 'bar'), view = make('div', 'view');
  bar.innerHTML = '<i></i><i></i><i></i><span class="hint">' + t('Hover to scroll') + '</span>';
  view.append(...win.childNodes);
  win.append(bar, view);
}

// The three layers: page, code, data
for (const stack of findAll('.stack')) stack.append(find('#stack-parts').content.cloneNode(true));

// Make every picture fit the space it has
function fitPictures() {
  for (const win of findAll('.window', page)) {
    const scale = win.clientWidth / 640;
    const run = Math.max(0, find('.mini', win).offsetHeight * scale - find('.view', win).clientHeight);
    win.style.setProperty('--s', scale);                                // size of the picture
    win.style.setProperty('--run', run + 'px');                         // how far it can scroll
    win.style.setProperty('--glide', Math.max(1.2, run / 240) + 's');   // how long that takes
  }
  for (const stack of findAll('.stack', page)) {
    const wide = stack.parentElement.clientWidth / (innerWidth <= 700 ? 700 : 840);
    const tall = innerWidth <= 980 ? 1 : (innerHeight - 124) / 700;     // 980 and 700: same numbers as in style.css
    stack.style.setProperty('--k', Math.min(wide, tall, 1.1).toFixed(3));
  }
}


/* ---------- 3. Scrolling: pictures drift away and fade ---------- */

/* Each scene below prepares itself once and gives back a function.
   That function is called while you scroll, with:
     gone   = how many pixels of the section have passed the top of the screen
     height = the height of the section
     screen = the height of the screen                                        */
const scenes = {

  // Start: the three layers drift apart
  hero(section) {
    const lines = find('.stack-lines', section), ground = find('.stack-ground', section);
    const layers = ['.layer-page', '.layer-code', '.layer-data'].map(name => find(name, section));
    const ways = [[.1, -.5, 5], [.42, -.06, 3], [-.1, .42, -5]];       // across, down, turn
    return (gone, height, screen) => {
      const p = limit(gone / (height * .8));
      const k = parseFloat(find('.stack', section).style.getPropertyValue('--k')) || 1;
      layers.forEach((layer, i) => {
        const part = between(p, i * .06, .86 + i * .06), [x, y, turn] = ways[i];
        layer.style.transform = `translate(${mirror * x * part * part * innerWidth / k}px, ${y * part * part * screen / k}px) rotate(${turn * part}deg)`;
        layer.style.opacity = 1 - between(part, .55, 1);
      });
      lines.style.opacity = ground.style.opacity = p > .01 ? 1 - between(p, 0, .2) : '';
    };
  },

  // Experience: the line draws itself and the jobs appear when you get here
  jobs(section) {
    const history = find('.history', section);
    return (gone, height, screen) => { if (!travelling && gone > screen * -.55) history.classList.add('seen'); };
  },

  // Contact: the layers come back and fit together
  contact(section) {
    const layers = ['.layer-data', '.layer-code', '.layer-page'].map(name => find(name, section));
    const ways = [[-.3, .3, -6], [.36, .06, 4], [.12, -.5, 6]];
    return (gone, height, screen) => {
      const p = limit((gone + screen) / screen);
      layers.forEach((layer, i) => {
        const left = 1 - between(p, .3 + i * .12, .66 + i * .12), [x, y, turn] = ways[i];   // 1 = far away, 0 = in place
        layer.style.transform = `translate(${mirror * x * left * left * innerWidth}px, ${y * left * left * screen}px) rotate(${turn * left}deg)`;
        layer.style.opacity = 1 - between(left, .55, 1);
      });
    };
  }
};

// Single pictures marked with data-fly: which way they leave at the top of the screen. Across, down, turn.
const flyWays = {
  left: [-.24, -.04, -5], right: [.24, -.04, 5], up: [0, -.2, 0],
  'up-left': [-.07, -.2, -8], 'up-right': [.07, -.2, 8]
};

let y = 0;              // where we are on the page. It follows the real scroll softly.
let moving = false;
let actors = [];        // everything on this page that reacts to scrolling
let marks = [];         // the sections the menu points to
let size = {};          // the screen size that everything was measured for

function measure() {
  size = { width: innerWidth, height: innerHeight };
  fitPictures();
  if (live) findAll('[data-fly]', page).forEach(el => { el.style.transform = ''; });
  const topOf = el => el.getBoundingClientRect().top + scrollY;
  const markOf = name => page !== home ? (page.dataset.page === name ? 0 : Infinity) : find(`#${name}`, home) ? topOf(find(`#${name}`, home)) : Infinity;      // a link goes to a section of the home page, or to a page of its own
  marks = findAll('.menu a').map(link => ({ link, top: markOf(link.hash.slice(1)) }));
  if (!live) return;
  const list = findAll('[data-scene]', page).map(el => {
    const top = topOf(el), height = el.offsetHeight, play = scenes[el.dataset.scene](el);
    return screen => play(y - top, height, screen);
  });
  for (const el of findAll('[data-fly]', page)) {
    const middle = topOf(el) + el.offsetHeight / 2, [x, down, turn] = flyWays[el.dataset.fly];
    const rise = el.matches('.piece') ? 0 : 46;                         // the parts of the system stay inside their board
    list.push(screen => {
      const spot = (middle - y) / screen;                               // 1 = bottom of the screen, 0 = top
      const come = 1 - between(spot, 1.25, .85), leave = between(spot, .3, -.12);
      el.style.transform = `translate(${mirror * x * leave * innerWidth}px, ${down * leave * screen + come * rise}px) rotate(${mirror * turn * leave}deg) scale(${1 - leave * .12})`;
      el.style.opacity = 1 - between(leave, .35, 1);
    });
  }
  actors = list;
}

function draw() {
  for (const act of actors) act(size.height);
  const here = marks.filter(m => m.top <= y + size.height * .4).pop();
  for (const m of marks) markCurrent(m.link, m === here);
}

function step() {
  y += (scrollY - y) * .2;
  if (Math.abs(scrollY - y) < .4) { y = scrollY; moving = false; }
  draw();
  if (moving) requestAnimationFrame(step);
}

addEventListener('scroll', () => {
  if (moving) return;
  moving = true;
  requestAnimationFrame(step);
}, { passive: true });

addEventListener('resize', () => {
  // On phones the address bar slides away while you scroll. That is no reason to measure again.
  if (touch && innerWidth === size.width && Math.abs(innerHeight - size.height) < 130) return;
  menu.classList.remove('glides');
  measure();
  y = scrollY;
  draw();
});


/* ---------- 4. Clicking a link: web pages move like windows on a desk ---------- */

const order = ['home', 'work', 'routes', 'invoices', 'sales', 'skills', 'experience', 'ai', 'contact'];
const homeTitle = document.title;
let place = 'home';
let travelling = false;

// Show a page or a section at once, without movement. Gives back its title.
function show(name, options = {}) {
  const next = find(`.page[data-page="${name}"]`) || home;
  if (next !== page) { page.hidden = true; next.hidden = false; page = next; }
  mountParts(page);                                                     // react-parts.js: the project starts when its page is opened
  measure();
  const section = findAll('section[id]', next).find(el => el.id === name);
  const project = options.project && find(`.proj[data-project="${options.project}"]`, next);
  let top = 0;
  if (section) top = section.getBoundingClientRect().top + scrollY;
  if (project) top = project.getBoundingClientRect().top + scrollY - find('.nav').offsetHeight;
  scrollTo(0, options.top ?? top);
  y = scrollY;
  draw();
  place = name;
  document.title = next === home ? homeTitle : `${find('h1', next).textContent}${t(', ')}${t('Mir Mohammed Talha')}`;
  return find('h1, h2', section || next);
}

// For people who use the keyboard or a screen reader: carry on from the new title
function readFrom(title) {
  title.tabIndex = -1;
  title.focus({ preventScroll: true });
}

// A copy of what is on the screen now, inside a browser window
function copyOfPage(name) {
  const sheet = make('div', 'sheet'), bar = make('div', 'bar'), scroller = make('div', 'scroller');
  bar.innerHTML = '<i></i><i></i><i></i><span></span>';
  bar.lastChild.textContent = name === 'home' ? 'mmt' : `mmt / ${name}`;
  const copy = page.cloneNode(false);
  for (const part of page.children) {
    const box = part.getBoundingClientRect();
    const seen = box.bottom > 0 && box.top < innerHeight * 2;
    const twin = part.cloneNode(seen);                                  // parts you can't see become empty boxes, which is quicker
    if (!seen) twin.style.height = box.height + 'px';
    else {                                                              // a copy forgets what was chosen and what was drawn
      const chosen = findAll('select', part), drawn = findAll('canvas', part);
      findAll('select', twin).forEach((el, i) => { el.value = chosen[i].value; });
      findAll('canvas', twin).forEach((el, i) => { if (drawn[i].width) el.getContext('2d').drawImage(drawn[i], 0, 0); });
    }
    copy.append(twin);
  }
  findAll('[id]', copy).forEach(el => el.removeAttribute('id'));
  scroller.append(copy);
  sheet.append(scroller, bar);
  return { sheet, bar, scroller, top: scrollY };
}

// A photo of one picture: where it is on the screen and how it looks at this moment
function photo(win) {
  const copy = win.cloneNode(true), mini = find('.mini', copy);
  mini.style.transition = 'none';
  mini.style.transform = getComputedStyle(find('.mini', win)).transform;   // it may be half way through scrolling
  copy.removeAttribute('href');
  copy.classList.add('cover');
  return { copy, spot: win.getBoundingClientRect() };
}

const play = (el, frames, duration, easing = 'ease-in-out') => el.animate(frames, { duration, easing, fill: 'both' }).finished;

// Both pages shrink to windows, slide past, and the new one opens up again
function slide(from, to, way) {
  const time = 900, small = 'translateY(5%) scale(.76)', off = side => `translate(${side * 90}%, 5%) scale(.76)`;
  const barIn = [{ transform: 'translateY(-100%)' }, { transform: 'none', offset: .26 }, { transform: 'none' }];
  const barOut = [{ transform: 'none' }, { transform: 'none', offset: .74 }, { transform: 'translateY(-100%)' }];
  return Promise.all([
    play(from.sheet, [{ transform: 'none', borderRadius: '0px' }, { transform: small, borderRadius: '12px', offset: .3 }, { transform: off(-way), borderRadius: '12px', offset: .72 }, { transform: off(-way), borderRadius: '12px' }], time),
    play(to.sheet, [{ transform: off(way), borderRadius: '12px' }, { transform: off(way), borderRadius: '12px', offset: .3 }, { transform: small, borderRadius: '12px', offset: .72 }, { transform: 'none', borderRadius: '0px' }], time),
    play(from.bar, barIn, time), play(to.bar, barOut, time)
  ]);
}

// The clicked picture grows until it is the page (or the page shrinks back into its picture)
function zoom(growing, behind, { copy: cover, spot }, colour, opening) {
  const small = spot.width / document.documentElement.clientWidth;      // how big the picture is compared to the page
  const height = Math.max(innerHeight, spot.height / small), time = 680;
  Object.assign(cover.style, { width: spot.width + 'px', height: spot.height + 'px', transform: `scale(${1 / small})` });
  const tint = make('div', 'tint');
  tint.style.background = colour;
  growing.sheet.append(tint, cover);
  growing.bar.remove();
  behind.bar.remove();
  Object.assign(growing.sheet.style, { height: height + 'px', transformOrigin: '0 0', zIndex: 2 });
  const asPicture = { transform: `translate(${spot.left}px, ${spot.top}px) scale(${small})`, clipPath: `inset(0px 0px ${height - spot.height / small}px 0px round ${8 / small}px)` };
  const asPage = { transform: 'translate(0px, 0px) scale(1)', clipPath: 'inset(0px 0px 0px 0px round 0px)' };
  // for closing, play the same steps backwards
  const turn = frames => opening ? frames : frames.reverse().map(step => 'offset' in step ? { ...step, offset: 1 - step.offset } : step);
  const ease = 'cubic-bezier(.6, 0, .15, 1)';
  return Promise.all([
    play(growing.sheet, turn([asPicture, asPage]), time, ease),
    play(cover, turn([{ opacity: 1 }, { opacity: 1, offset: .12 }, { opacity: 0, offset: .42 }, { opacity: 0, offset: 1 }]), time),
    play(tint, turn([{ opacity: 1 }, { opacity: 1, offset: .5 }, { opacity: 0, offset: .92 }, { opacity: 0, offset: 1 }]), time),
    play(behind.sheet, turn([{ transform: 'none' }, { transform: 'scale(.93)' }]), time, ease)
  ]);
}

// Keep the page still for the moment that the windows move. At any other time nothing touches the scrolling.
const stay = event => event.preventDefault();
function holdPage(on) {
  travelling = on;
  document.body.classList.toggle('travelling', on);
  for (const type of ['wheel', 'touchmove']) on ? addEventListener(type, stay, { passive: false }) : removeEventListener(type, stay);
}

async function travel(name, options = {}) {
  if (travelling) return;
  if (!live) { readFrom(show(name, options)); return; }
  document.documentElement.classList.remove('intro');
  const desk = make('div', 'travel');
  desk.inert = true;
  holdPage(true);
  try {
    const before = place, oldPage = page;
    const from = copyOfPage(before), opened = options.picture && photo(options.picture);
    readFrom(show(name, options));
    const to = copyOfPage(name);
    desk.append(from.sheet, to.sheet);
    document.body.append(desk);
    from.scroller.scrollTop = from.top;
    to.scroller.scrollTop = to.top;
    const closing = options.project && find(`.proj[data-project="${options.project}"] .window`, home);
    const colourOf = aPage => aPage.style.getPropertyValue('--p');
    if (opened) await zoom(to, from, opened, colourOf(page), true);
    else if (closing) await zoom(from, to, photo(closing), colourOf(oldPage), false);
    else await slide(from, to, order.indexOf(name) >= order.indexOf(before) ? mirror : -mirror);
  } finally {
    desk.remove();
    holdPage(false);
    draw();
  }
  // Back was pressed again while the windows were moving: follow the address bar
  const wanted = location.hash.slice(1) || 'home';
  if (wanted !== place) travel(wanted, { top: history.state?.top });
}

addEventListener('click', event => {
  const link = event.target.closest('a[href^="#"]');
  if (!link || event.ctrlKey || event.metaKey || event.shiftKey) return;
  event.preventDefault();
  closeMenu();
  const name = link.hash.slice(1);
  if (travelling || (name === place && page !== home)) return;
  history.replaceState({ top: scrollY }, '');
  history.pushState({}, '', link.hash);
  const picture = link.matches('.window') ? link : link.closest('.proj') && find('.window', link.closest('.proj'));
  travel(name, { picture, project: link.dataset.close });
});

// Back and forward buttons of the browser
history.scrollRestoration = 'manual';
addEventListener('popstate', event => travel(location.hash.slice(1) || 'home', { top: event.state?.top }));


/* ---------- 5. Small things you can play with ---------- */

// Menu on phones
const menu = find('.menu'), menuButton = find('.menu-btn');
function closeMenu() { menu.classList.remove('open'); menuButton.setAttribute('aria-expanded', 'false'); }
menuButton.addEventListener('click', () => {
  menu.classList.add('glides');
  menuButton.setAttribute('aria-expanded', menu.classList.toggle('open'));
});
addEventListener('keydown', event => { if (event.key === 'Escape') closeMenu(); });

// Phones can't hover, so there a button scrolls the picture (also for visitors who turned animations off)
for (const button of findAll('.look')) button.addEventListener('click', () => {
  const down = find('.window', button.closest('.proj')).classList.toggle('gliding');
  button.textContent = t(down ? 'Back to the top' : 'Scroll the picture');
});

// Click the layers: they fit together or come apart
for (const stack of findAll('.stack')) stack.addEventListener('click', () => stack.classList.toggle('closed'));

// Skills: a light runs through the system to the part you pick, and the panel shows where it was used
const details = find('.details-in'), pieces = findAll('.piece');
function pick(piece, quietly) {
  const [title, ...skills] = find('.label', piece).childNodes;
  pieces.forEach(el => { el.classList.toggle('on', el === piece); find('button', el).setAttribute('aria-pressed', el === piece); });
  details.innerHTML = '<h3></h3><p></p><dl></dl>';
  find('h3', details).textContent = title.textContent;
  find('p', details).textContent = skills.map(node => node.textContent).join('').trim();
  find('dl', details).innerHTML = find('dl', piece).innerHTML;
  if (quietly) return;
  find('.board').classList.add('used');
  if (!live) return;
  details.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 280, easing: 'ease-out' });
  findAll('.link').forEach(link => link.getAnimations({ subtree: true }).forEach(run => run.cancel()));      // a quick second click starts over
  const at = pieces.indexOf(piece), way = pieces.slice(0, at % 4);         // four in a row: first along the top, then down if it stands below
  if (at > 3) way.push(piece);
  way.forEach((el, i) => {
    const link = find('.link', el), end = link.matches('.down') ? 'translateY(26px)' : 'translateX(24px)';
    link.animate([{ opacity: 1, transform: 'none' }, { opacity: 1, transform: end }], { pseudoElement: '::after', duration: 200, delay: i * 200 });
  });
}
for (const piece of pieces) find('button', piece).addEventListener('click', () => pick(piece));

// On small screens the panel can be put away again
find('.close').addEventListener('click', () => find('.board').classList.remove('used'));

// Email: copy it and say so
const email = find('.email'), copied = find('.copied');
email.addEventListener('click', async () => {
  let text = t('Copied');
  try { await navigator.clipboard.writeText(email.dataset.copy); } catch { text = t('Please copy it by hand'); }
  copied.textContent = text;
  copied.classList.remove('stamp');
  void copied.offsetWidth;
  copied.classList.add('stamp');
});

if (live && !touch) {
  // A small label next to the mouse says what a click on a picture does, and the layers drift a little
  const follow = make('div', 'follow');
  follow.textContent = t('Open and try it');
  follow.setAttribute('aria-hidden', 'true');
  document.body.append(follow);
  addEventListener('pointermove', event => {
    follow.classList.toggle('show', !travelling && !!event.target.closest?.('a.window'));
    follow.style.translate = `${event.clientX}px ${event.clientY}px`;
    for (const stack of findAll('.stack', page)) {
      stack.style.setProperty('--mx', (event.clientX / innerWidth - .5) * 2);
      stack.style.setProperty('--my', (event.clientY / innerHeight - .5) * 2);
    }
  }, { passive: true });
  addEventListener('scroll', () => follow.classList.remove('show'), { passive: true });
}

// A thin ring wherever you click something
if (live) addEventListener('pointerdown', event => {
  if (!event.target.closest?.('a, button, summary')) return;
  const ring = make('div', 'ring');
  ring.style.left = event.clientX + 'px';
  ring.style.top = event.clientY + 'px';
  ring.addEventListener('animationend', () => ring.remove());
  document.body.append(ring);
});


/* ---------- 6. Start ---------- */

pick(pieces[2], true);
const start = () => show(location.hash.slice(1) || 'home');
start();
document.fonts.ready.then(() => { measure(); y = scrollY; draw(); });     // measure again once the letters have their final size
addEventListener('load', () => { if (location.hash) requestAnimationFrame(start); });     // the browser also jumps to the # by itself, so put that right
setTimeout(() => document.documentElement.classList.remove('intro'), 1300);

// When everything is on the screen and the browser has nothing to do, it gets the projects ready. Then they open at once.
addEventListener('load', () => {
  const whenIdle = window.requestIdleCallback || (work => setTimeout(work, 700));
  for (const { prepare = [] } of Object.values(parts)) for (const work of prepare) whenIdle(work);
});
