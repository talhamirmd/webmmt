'use strict';
/* ====================================================================
   React, shared by every part of the site that uses it.

   The three projects are in the folder "projects". Each one puts itself
   in the list "parts" below.

   html`...` is HTML inside JavaScript. Nothing to install or build:
   change a file, save it and refresh the page.
   ==================================================================== */

const html = htm.bind(React.createElement);

// Every text on the screen goes through t(). On the Arabic site it comes back in Arabic (the list is in arabic.js), otherwise as it is.
// {0}, {1} and so on are filled in: t('Van {0}', 2) gives "Van 2".
const inArabic = document.documentElement.lang === 'ar';
const t = (text, ...values) => ((inArabic && arabic[text]) || text).replace(/\{(\d)\}/g, (_, i) => values[i]);
const dateLanguage = inArabic ? 'ar-u-ca-gregory-nu-latn' : 'en-GB', numberLanguage = inArabic ? 'ar-u-nu-latn' : 'en';
const lively = document.documentElement.classList.contains('live');      // false = the visitor turned animations off

// A number or a time in a column. All digits get the same width, so they line up, but the points and colons between them don't.
const Num = ({ children }) => html`<span className="num">${String(children).split(/([.,:])/).map((part, i) => i % 2 ? html`<s key=${i}>${part}</s>` : part)}</span>`;

// The size of an element, also when the window changes
function useSize(ref) {
  const [size, setSize] = React.useState({ width: 0, height: 0 });
  React.useLayoutEffect(() => {
    const look = () => { const { clientWidth: width, clientHeight: height } = ref.current; if (width) setSize(old => old.width === width && old.height === height ? old : { width, height }); };
    look();
    const watcher = new ResizeObserver(look);
    watcher.observe(ref.current);
    return () => watcher.disconnect();
  }, []);
  return size;
}

// Something is removed with the keyboard: carry on from the one next to it, or you would have to start from the top again
function passFocus(event, gone) {
  if (event.detail) return;                                               // it was a click with the mouse
  const near = [gone.nextElementSibling, gone.previousElementSibling].find(one => one?.matches('.pin, li, tr'));
  (near?.querySelector('.remove') || near)?.focus({ preventScroll: true });
}

const parts = {};        // name: { show: the part itself, prepare: a list of slow work that can be done beforehand }

// Put the parts on a page: <div data-react="Routes"> gets the part with the name Routes.
// site.js calls this the first time somebody opens the page.
function mountParts(page) {
  for (const spot of page.querySelectorAll('[data-react]:not([data-ready])')) {
    spot.dataset.ready = '';
    ReactDOM.flushSync(() => ReactDOM.createRoot(spot).render(html`<${parts[spot.dataset.react].show} />`));     // flushSync = draw it right now, because site.js measures it next
  }
}
