# Portfolio of Mir Mohammed Talha

A portfolio website with three projects that visitors can really use: a delivery route planner, a Saudi tax invoice maker and a sales dashboard. There is also a page to explore Riyadh, with photos and a map. Made with HTML, CSS, JavaScript and React.

## Open it

Double-click `index.html`. There is nothing to install or build.

## English and Arabic

The button in the menu switches the whole site between English and Arabic, and the browser remembers the choice. A link that ends with `?lang=ar` opens the site in Arabic.

- **The English text** stays where it was: in `index.html` and in the scripts.
- **The Arabic text** is the list in `js/arabic.js`, with the English on the left and the Arabic on the right. If you change an English text, change it in that list as well. A text that is not in the list stays English.
- **From right to left:** `css/arabic.css`. Maps, charts, time lines and the invoice itself stay from left to right.
- **What stays English:** names of companies and certificates, the pictures of the projects on the home page, small street names in the route planner (the map has them only in English), and the test page.

## The three projects

Everything runs in the browser, without a server. The streets of Riyadh are real. The deliveries, the shops and the sales are made up.

### Delivery route planner

Click the map to add a delivery, drag one to move it, and press "Start the day" to watch the vans. It plans up to four vans and twenty deliveries.

- **The map** has 18,845 crossings, made from OpenStreetMap. Every piece of street has a length, a typical speed and the directions you may drive in.
- **The quickest way** between two stops comes from Dijkstra's algorithm, with a binary heap as its waiting line. One search through the whole map takes about 3 milliseconds.
- **The rounds** are a vehicle routing problem. Twenty stops have far too many possible orders to try them all, so the planner uses local search: move a stop, swap two, or turn a part of a round around, as long as the plan gets better. Then it shakes the plan up and tries again, 40 times, and keeps the best one.
- **How good is it?** For 253 small days, every possible plan was tried as well. The planner found the best one on 250 of them, and was at most 1.2% off on the other three. Open `tests/planner.html` to run this test again.
- **What it leaves out:** today's traffic, how much fits in a van, and customers who are only at home at certain times.

### Tax invoice maker

Click a name, a number or a price on the invoice to change it. "Print or save as PDF" prints only the invoice.

- **The money** is counted in halalas, as whole numbers, because computers make small mistakes with decimals. Only the VAT is rounded.
- **The QR code** holds the five facts that the Saudi tax authority (ZATCA) asks for in the first phase of e-invoicing: seller, VAT number, time, total and VAT. They are written as tag, length and value, and then turned into Base64.
- **Making and reading the code** is done without a library, in `js/projects/qr.js`. Extra bytes (Reed-Solomon) repair squares that are wrong. "Spill some coffee" shows that.
- **How good is it?** Two other QR readers were tried on 50 codes of all sizes. jsQR read all of them. ZXing read 48 and missed two very large ones. 3,000 damaged codes were repaired or refused, and never read wrongly.
- **What it leaves out:** the second phase, with a digital signature and a connection to the tax authority.

### Sales dashboard

Click a shop, a product or an hour, and all the other charts follow. Drag the strip at the top to choose the weeks.

- **The data** is about 143,000 receipts from six shops over two years. The browser makes them in a few hundredths of a second, always the same ones on the same day.
- **Filtering:** every click walks through the receipts once and adds up all the charts on the way. That takes about 5 milliseconds.
- **The forecast** is a Poisson regression for every shop. It learns how much weekdays, Ramadan, Eid, payday, the start of school and the time of the year change the sales. To test itself it hides the last eight weeks and forecasts them.
- **The SQL** under the charts asks a MySQL database for the same numbers.
- **How good is it?** 300 questions were also asked to a real SQL database (SQLite), and all 10,953 numbers were the same. In 2,444 test weeks, the real sales were inside the forecast's range 80% of the time, which is what the range promises.
- **What to keep in mind:** the made-up sales follow the same kind of patterns that the forecast looks for. Real shops are harder to predict.

## With AI: explore Riyadh

Twelve places to see in Riyadh, with 24 photos. Click a photo or a picture on the map, choose a kind of place, or put up to six places in "My day".

- **My day** tries every order of the chosen places and keeps the shortest, measured in a straight line. The button opens that route in Google Maps, which needs the internet.
- **The photos** come from Wikimedia Commons, with the photographer in the corner.
- **The film** at the end is not a video file. The browser draws it from the photos: the camera flies into an opening in every photo, such as the gap in Kingdom Centre, and comes out at the next place. The outlines of the openings are at the top of `js/projects/film.js`. If you change one of those photos, draw its outline again.
- **The map** shows the main roads from OpenStreetMap. Places that are close together are pushed apart, and a thin line points to the real spot.
- **What it leaves out:** opening times and prices, because they change. The best times and how long to stay are advice, not facts. Check the texts now and then: places close, and Riyadh Season has new dates every year.
- The page was built together with an AI assistant.

## What is in this folder

| File | What it does |
| --- | --- |
| `index.html` | The text and the order of the pages |
| `css/style.css` | The look of the site: colours, lettering, sizes, phones |
| `css/projects.css` | The look of the three projects |
| `css/ai.css` | The look of the page With AI |
| `css/arabic.css` | The site from right to left, and the language button |
| `js/arabic.js` | Every text in Arabic |
| `js/site.js` | Everything that moves: pictures that drift away as you scroll, pages that slide and grow when you click |
| `js/projects/` | The three projects: `routes.js`, `invoices.js` with `qr.js`, and `sales.js`. The streets are in `riyadh.js` |
| `js/projects/explore.js` | The page With AI: photos, map and day out. The places, texts and map are in `places.js` |
| `js/projects/film.js` | The film at the end of that page |
| `js/react-parts.js` | What the three projects share |
| `js/react/` | React 18.3.1 and htm 3.1.1. Leave these as they are |
| `img/` | The pictures of the projects and the icon in the browser tab. The photos of Riyadh are in `img/riyadh/` |
| `fonts/` | The three typefaces |
| `tests/planner.html` | Compares the route planner with trying every possible plan |

## Change something

Change the file, save it and refresh the page.

- **Text:** in `index.html`. The words inside a project are in its file in `js/projects/`.
- **Colours:** the list at the top of `css/style.css`. Each colour is in there once and changes everywhere. The colours of the vans are in `routes.js`. They were chosen so that colour-blind people can tell them apart.
- **Skills:** in `index.html`, look for `How the pieces fit together`. Each part has a label and a list of where it was used.
- **Places in Riyadh:** the list at the top of `js/projects/places.js`.
- **Example data:** `examplePlaces` in `routes.js`, `goods` in `invoices.js`, `shops` and `products` in `sales.js`.
- **The pictures on the home page** are screenshots. If a project looks different after your change, take a new one, save it in `img/` with the same name, and write its width and height in `index.html`.
- **A button to the code on GitHub:** in `index.html`, find the page of the project, for example `data-page="routes"`, and add this under its line with `made-with`:

  ```html
  <a class="btn" href="https://github.com/your-username/your-project" target="_blank" rel="noopener">See the code</a>
  ```

## Put it online for free with GitHub Pages

1. Make a new public repository on GitHub with the name `your-username.github.io`.
2. Upload everything that is inside this folder, so that `index.html` is at the top level.
3. In the repository, open Settings, then Pages, and choose the branch `main`.
4. After a few minutes the site is at `https://your-username.github.io`.

## Licences

- **Map:** © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), Open Database License. See `js/projects/LICENCE-map.txt`. Keep the line on both maps that says so.
- **Photos of Riyadh:** Creative Commons licences, see `img/riyadh/LICENCE-photos.txt`. Keep the names of the photographers on the photos.
- **React:** MIT licence. **htm:** Apache 2.0 licence. Both texts are in `js/react/`.
- **Schibsted Grotesk, JetBrains Mono and IBM Plex Sans Arabic:** SIL Open Font License. The texts are in `fonts/`.
