'use strict';
/* ====================================================================
   Project 2: the tax invoice maker

   1. The money        counted in halalas, so nothing gets lost in rounding
   2. The five facts   what the QR code has to say, byte for byte
   3. The QR code      drawn from the squares that qr.js gives back
   4. The screen       the invoice itself is the form (React)

   The rules come from the tax authority (ZATCA): "Electronic Invoice
   Security Features Implementation Standards", chapter 4, and the
   "XML Implementation Standard" for the VAT numbers.
   ==================================================================== */
{
const { useState, useMemo } = React;


/* ---------- 1. The money ---------- */

// 100 halalas are one riyal. Whole numbers only: with 0.1 + 0.2 a computer gets 0.30000000000000004.
const vatRate = 15;                                                        // per cent
const vatOf = halalas => Math.round(halalas * vatRate / 100);
const money = halalas => (halalas / 100).toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const toHalalas = text => Math.min(99999999, Math.round(parseFloat(text.replace(/,/g, '')) * 100) || 0);

function addUp(lines) {
  const net = lines.reduce((sum, line) => sum + line.amount * line.price, 0);
  return { net, vat: vatOf(net), total: net + vatOf(net) };
}


/* ---------- 2. The five facts ---------- */

// The code must hold five facts, in this order. Each one is written as: its number (one byte),
// how many bytes it takes (one byte), and then the text itself. All of that becomes one line of letters (Base64).
const factNames = ['Seller', 'VAT number', 'Date and time', 'Total with VAT', 'VAT'];

function writeFacts(facts) {
  const bytes = [], ends = [];
  facts.forEach((fact, i) => {
    const letters = new TextEncoder().encode(fact);
    bytes.push(i + 1, letters.length, ...letters);
    ends.push(bytes.length);
  });
  const text = btoa(String.fromCharCode(...bytes));
  // Every letter of Base64 holds 6 bits. Which fact do they belong to? Look at the middle of the letter.
  const factOf = Array.from(text, (_, i) => Math.min(facts.length - 1, ends.findIndex(end => (i * 6 + 3) / 8 < end) + (i * 6 + 3 >= bytes.length * 8 ? facts.length : 0)));
  return { text, factOf };
}

function readFacts(text) {
  const bytes = Uint8Array.from(atob(text), letter => letter.charCodeAt(0)), facts = [];
  for (let at = 0; at < bytes.length; at += 2 + bytes[at + 1]) facts.push(new TextDecoder().decode(bytes.slice(at + 2, at + 2 + bytes[at + 1])));
  return facts;
}


/* ---------- 3. The QR code ---------- */

// One drawing path for all squares that pass a test
const squares = ({ size }, test) => { let path = ''; for (let i = 0; i < size * size; i++) if (test(i)) path += `M${i % size} ${Math.floor(i / size)}h1v1h-1z`; return path; };

const QrCode = ({ qr }) => html`<svg className="qr" viewBox=${`-2 -2 ${qr.size + 4} ${qr.size + 4}`} role="img" aria-label=${t('QR code of this invoice')}><path d=${squares(qr, i => qr.dark[i])} /></svg>`;

// What a phone sees when there is coffee on the code: every square under a stain looks dark
function look(qr, stains) {
  const { size } = qr, dark = qr.dark.slice();
  const covered = i => stains.some(stain => Math.hypot(i % size + .5 - stain.x, Math.floor(i / size) + .5 - stain.y) < stain.r);
  let wrong = 0;
  const corners = [0, 0, 0];
  for (let i = 0; i < size * size; i++) {
    if (dark[i] || !covered(i)) continue;
    dark[i] = 1;
    wrong++;
    const x = i % size, y = Math.floor(i / size);
    [[0, 0], [size - 7, 0], [0, size - 7]].forEach(([cx, cy], c) => { if (x >= cx && x < cx + 7 && y >= cy && y < cy + 7) corners[c]++; });
  }
  if (corners.some(count => count > 5)) return { wrong, lost: t("A big corner is covered, so a phone can't find the code any more.") };
  const result = readQr(dark, size);
  return result ? { wrong, facts: readFacts(result.text), repaired: result.repaired } : { wrong, lost: t("Now too much is covered. It can't be read any more.") };
}

// The code from close by: point at a fact to see which squares hold it, or spill coffee on it
function CloseLook({ qr, code }) {
  const [fact, setFact] = useState(null);
  const [stains, setStains] = useState([]);
  const { size, dark, letter } = qr;
  const seen = useMemo(() => look(qr, stains), [qr, stains]);
  const isFact = i => letter[i] >= 0 && code.factOf[letter[i]] === fact;
  const spill = (x, y) => setStains(old => [...old, { x, y, r: size * (.05 + Math.random() * .025) }]);
  const point = i => ({ onPointerEnter: event => { if (event.pointerType === 'mouse') setFact(i); }, onPointerLeave: event => { if (event.pointerType === 'mouse') setFact(null); } });

  return html`
    <aside className="close-look">
      <h3>${t('A closer look at the code')}</h3>
      <svg className="qr big" viewBox=${`-2 -2 ${size + 4} ${size + 4}`} role="img" aria-label=${t('The same QR code, bigger')}
        onClick=${event => { const box = event.currentTarget.getBoundingClientRect(), step = box.width / (size + 4); spill((event.clientX - box.left) / step - 2, (event.clientY - box.top) / step - 2); }}>
        ${fact === null ? html`<path d=${squares(qr, i => dark[i])} />` : html`
          <path className="faded" d=${squares(qr, i => dark[i] && !isFact(i))} />
          <path className="light" d=${squares(qr, i => !dark[i] && isFact(i))} />
          <path className="strong" d=${squares(qr, i => dark[i] && isFact(i))} />`}
        ${stains.map((stain, i) => html`<circle key=${i} className="stain" cx=${stain.x} cy=${stain.y} r=${stain.r} />`)}
      </svg>
      <p className="spill">
        <button type="button" className="text-btn" onClick=${() => spill(size * (.3 + Math.random() * .6), size * (.3 + Math.random() * .6))}>${t('Spill some coffee')}</button>
        ${stains.length > 0 && html`<button type="button" className="text-btn" onClick=${() => setStains([])}>${t('Wipe it off')}</button>`}
      </p>
      <p className="small" aria-live="polite">${!stains.length ? t('Part of the code is spare, so it can repair itself.') : seen.lost || html`<b>${t('It can still be read.')}</b> ${t('{0} squares are wrong, and {1} bytes were repaired.', seen.wrong, seen.repaired)}`}</p>

      <ol className="facts">
        ${factNames.map((name, i) => html`
          <li key=${name}><button type="button" aria-pressed=${fact === i} onFocus=${() => setFact(i)} onBlur=${() => setFact(null)} ...${point(i)}>
            <span>${t(name)}</span><b>${seen.facts ? seen.facts[i] : '?'}</b>
          </button></li>`)}
      </ol>
      <p className="letters" aria-hidden="true">${factNames.map((name, i) => html`<span key=${name} className=${fact === i ? 'on' : ''} ...${point(i)}>${Array.from(code.text).filter((_, k) => code.factOf[k] === i).join('')}</span>`)}</p>
      <p className="small">${t('Point at a line to see where it sits in the code. The letters are what the squares spell.')}</p>
    </aside>`;
}


/* ---------- 4. The screen ---------- */

const goods = [                                                            // name, Arabic name, price in halalas
  ['Office chair', 'كرسي مكتب', 64900],
  ['Desk, 140 cm', 'مكتب ١٤٠ سم', 89900],
  ['Desk lamp', 'مصباح مكتب', 14900],
  ['Filing cabinet', 'خزانة ملفات', 52000],
  ['Whiteboard', 'سبورة بيضاء', 23500],
  ['Printer paper, 5 packs', 'ورق طباعة، ٥ رزم', 9900],
  ['Notebooks, 10 pieces', 'دفاتر، ١٠ قطع', 7500],
  ['Pens, box of 12', 'أقلام، علبة من ١٢', 3600],
  ['Wireless keyboard', 'لوحة مفاتيح لاسلكية', 18900],
  ['Monitor arm', 'حامل شاشة', 27900]
];
const mostLines = 8;
const number = 'INV-1042';

let nextLine = 1;
const makeLine = (which, amount) => ({ id: nextLine++, name: goods[which][0], arabic: goods[which][1], amount, price: goods[which][2] });
const example = () => ({
  seller: 'Pen & Paper Office Supplies', sellerVat: '399999999900003',     // both VAT numbers are only examples
  company: false, customer: '', customerVat: '399999999800003',
  when: new Date(), lines: [makeLine(0, 2), makeLine(2, 3), makeLine(5, 4)]
});

const someCompany = 'Example Company';
const isVatNumber = text => /^3\d{13}3$/.test(text);                       // 15 digits, the first and the last one are a 3
const inRiyadh = (language, options) => new Intl.DateTimeFormat(language, { timeZone: 'Asia/Riyadh', ...options });

// Text on the invoice that you can change by clicking it
const Field = ({ label, value, change, ...more }) => html`<input type="text" className="field" aria-label=${label} value=${value} size=${Math.max(4, value.length)} spellCheck="false" autoComplete="off" onChange=${event => change(event.target.value)} ...${more} />`;

// A price. While somebody is typing, keep exactly what they typed.
function Price({ value, change, label }) {
  const [typed, setTyped] = useState(null);
  return html`<${Field} label=${label} value=${typed ?? money(value)} inputMode="decimal" maxLength="10"
    change=${text => { const clean = text.replace(/[^\d.,]/g, ''); setTyped(clean); change(toHalalas(clean)); }} onFocus=${event => { setTyped(money(value)); event.target.select(); }} onBlur=${() => setTyped(null)} />`;
}

// A word in English with the same word in Arabic
const Both = ({ en, ar }) => html`<${React.Fragment}><span>${en}</span><span lang="ar" dir="rtl">${ar}</span><//>`;

function Invoices() {
  const [bill, setBill] = useState(example);
  const set = part => setBill(old => ({ ...old, ...part }));
  const setLine = (id, part) => set({ lines: bill.lines.map(line => line.id === id ? { ...line, ...part } : line) });
  const { net, vat, total } = addUp(bill.lines);

  const stamp = bill.when.toISOString().slice(0, 19) + 'Z';                // for example 2026-12-18T11:05:00Z
  const plain = halalas => (halalas / 100).toFixed(2);
  const code = useMemo(() => writeFacts([bill.seller.trim(), bill.sellerVat, stamp, plain(total), plain(vat)]), [bill.seller, bill.sellerVat, stamp, total, vat]);
  const qr = useMemo(() => makeQr(code.text), [code]);

  const printIt = () => {                                                  // the title of the page becomes the name of the PDF
    const title = document.title;
    document.title = t('Invoice {0}', number);
    addEventListener('afterprint', () => { document.title = title; }, { once: true });
    print();
  };

  return html`
    <div className="app invoices">
      <div className="top-row">
        <div className="switch" role="group" aria-label=${t('Kind of invoice')}>
          <button type="button" aria-pressed=${!bill.company} onClick=${() => set({ company: false, customer: bill.customer === someCompany ? '' : bill.customer })}>${t('Sale to a person')}</button>
          <button type="button" aria-pressed=${bill.company} onClick=${() => set({ company: true, customer: bill.customer || someCompany })}>${t('Sale to a company')}</button>
        </div>
        <span className="small">${t('Click a name, a number or a price to change it')}</span>
        <button type="button" className="text-btn" onClick=${() => setBill(example())}>${t('Reset')}</button>
        <button type="button" className="btn" onClick=${printIt}>${t('Print or save as PDF')}</button>
      </div>

      <div className="bill">
        <header>
          <div>
            <${Field} label=${t('Name of the seller')} value=${bill.seller} maxLength="60" change=${seller => set({ seller })} />
            <p>Olaya Street, Riyadh</p>
            <p>VAT number <${Field} label=${t('VAT number of the seller')} value=${bill.sellerVat} inputMode="numeric" maxLength="15" aria-invalid=${!isVatNumber(bill.sellerVat)} change=${text => set({ sellerVat: text.replace(/\D/g, '') })} /></p>
            ${!isVatNumber(bill.sellerVat) && html`<p className="problem" role="alert">${t('A VAT number has 15 digits. The first and the last one are a 3.')}</p>`}
          </div>
          <div lang="ar" dir="rtl"><b>قلم وورقة للوازم المكتبية</b><p>شارع العليا، الرياض</p><p>الرقم الضريبي <span dir="ltr">${bill.sellerVat}</span></p></div>
        </header>

        <h3><${Both} en=${bill.company ? 'Tax invoice' : 'Simplified tax invoice'} ar=${bill.company ? 'فاتورة ضريبية' : 'فاتورة ضريبية مبسطة'} /></h3>

        <dl className=${bill.company ? 'about four' : 'about'}>
          <div><dt><${Both} en="Invoice number" ar="رقم الفاتورة" /></dt><dd>${number}</dd></div>
          <div><dt><${Both} en="Date" ar="التاريخ" /></dt><dd>${inRiyadh('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(bill.when)} <span lang="ar" dir="rtl">${inRiyadh('ar-SA-u-ca-islamic-umalqura', { day: 'numeric', month: 'long', year: 'numeric' }).format(bill.when)}</span></dd></div>
          <div><dt><${Both} en="Customer" ar="العميل" /></dt><dd><${Field} label=${t('Name of the customer')} value=${bill.customer} maxLength="40" placeholder=${t(bill.company ? 'Name of the company' : 'Not needed')} change=${customer => set({ customer })} /></dd></div>
          ${bill.company && html`<div><dt><${Both} en="Customer's VAT number" ar="الرقم الضريبي للعميل" /></dt><dd><${Field} label=${t('VAT number of the customer')} value=${bill.customerVat} inputMode="numeric" maxLength="15" aria-invalid=${!isVatNumber(bill.customerVat)} change=${text => set({ customerVat: text.replace(/\D/g, '') })} />${!isVatNumber(bill.customerVat) && html`<p className="problem" role="alert">${t('15 digits, the first and the last one are a 3.')}</p>`}</dd></div>`}
        </dl>

        <table>
          <thead><tr>${[['Item', 'الصنف'], ['Quantity', 'الكمية'], ['Price', 'السعر'], [`VAT ${vatRate}%`, 'الضريبة'], ['Total', 'المجموع']].map(([en, ar]) => html`<th key=${en} scope="col"><${Both} en=${en} ar=${ar} /></th>`)}<td></td></tr></thead>
          <tbody>
            ${bill.lines.map(line => html`
              <tr key=${line.id}>
                <td>${line.arabic ? html`<${Both} en=${line.name} ar=${line.arabic} />` : html`<${Field} label=${t('Name of the item')} value=${line.name} maxLength="40" placeholder=${t('Name of the item')} change=${name => setLine(line.id, { name })} />`}</td>
                <td data-label=${t('Quantity')}><span className="amount"><button type="button" aria-label=${t('One less: {0}', line.name)} disabled=${line.amount < 2} onClick=${() => setLine(line.id, { amount: line.amount - 1 })}>−</button><b>${line.amount}</b><button type="button" aria-label=${t('One more: {0}', line.name)} disabled=${line.amount > 98} onClick=${() => setLine(line.id, { amount: line.amount + 1 })}>+</button></span></td>
                <td data-label=${t('Price')}><${Price} label=${t('Price of {0}', line.name)} value=${line.price} change=${price => setLine(line.id, { price })} /></td>
                <td data-label=${t('VAT')}><${Num}>${money(vatOf(line.amount * line.price))}<//></td>
                <td data-label=${t('Total')}><${Num}>${money(line.amount * line.price + vatOf(line.amount * line.price))}<//></td>
                <td><button type="button" className="remove" aria-label=${t('Remove {0}', line.name)} onClick=${event => { set({ lines: bill.lines.filter(other => other !== line) }); passFocus(event, event.currentTarget.closest('tr')); }}>×</button></td>
              </tr>`)}
          </tbody>
        </table>
        <select className="add" aria-label=${t('Add an item')} value="" disabled=${bill.lines.length >= mostLines} onChange=${event => {
            const which = event.target.value;
            set({ lines: [...bill.lines, which === 'own' ? { id: nextLine++, name: '', amount: 1, price: 10000 } : makeLine(+which, 1)] });
          }}>
          <option value="" disabled hidden>${bill.lines.length >= mostLines ? t('This invoice is full') : t('Add an item')}</option>
          ${goods.map(([name, arabic, price], i) => html`<option key=${name} value=${i}>${inArabic ? `${arabic}، ${money(price)}` : `${name}, ${money(price)} (${arabic})`}</option>`)}
          <option value="own">${t('Something else')}</option>
        </select>

        <footer>
          <${QrCode} qr=${qr} />
          <dl>
            <div><dt><${Both} en="Before VAT" ar="المجموع قبل الضريبة" /></dt><dd><${Num}>${money(net)}<//></dd></div>
            <div><dt><${Both} en=${`VAT ${vatRate}%`} ar="ضريبة القيمة المضافة" /></dt><dd><${Num}>${money(vat)}<//></dd></div>
            <div><dt><${Both} en="Total with VAT" ar="الإجمالي شامل الضريبة" /></dt><dd aria-live="polite">SAR ${money(total)}</dd></div>
          </dl>
        </footer>
      </div>

      <${CloseLook} qr=${qr} code=${code} />
      <p className="app-note">${t("A made-up shop with example VAT numbers. The code follows the format that the tax authority publishes for the first phase of e-invoicing. It isn't connected to the tax authority.")}</p>
    </div>`;
}

parts.Invoices = { show: Invoices };
}
