'use strict';
/* ====================================================================
   QR codes, made and read without a library (for the invoice maker)

     makeQr(text)        from text to squares
     readQr(dark, size)  from squares to text. Repairs squares that are wrong.

   How a QR code works, in short:
   - The text becomes bytes. Extra bytes are added that can repair
     mistakes (Reed-Solomon, the same idea as on a scratched CD).
   - The bits of all these bytes run up and down through the code, in
     columns that are two squares wide.
   - A pattern is laid over them, so there are no big black or white areas.
   - The three big corners help a phone to find the code.

   The fixed numbers in here come from the standard, ISO/IEC 18004.
   ==================================================================== */
const { makeQr, readQr } = (() => {

// For the 20 smallest sizes: how many repair bytes a block has, and how many blocks there are.
// This is "level M": the code can still be read when about 15% of it is damaged.
const repairBytes = [10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26];
const blockCount = [1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16];


/* ---------- Counting with bytes ---------- */

// The repair bytes use a special way of counting, where every answer fits in one byte.
// Adding is XOR (^). Multiplying goes with a table of powers of two.
const power = new Uint8Array(510), log = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) {
  power[i] = power[i + 255] = x;
  log[x] = i;
  x = (x * 2) ^ (x > 127 ? 0x11d : 0);
}
const times = (a, b) => a && b ? power[log[a] + log[b]] : 0;
const divide = (a, b) => a ? power[log[a] + 255 - log[b]] : 0;
const fillIn = (formula, x) => formula.reduceRight((sum, n) => times(sum, x) ^ n, 0);      // formula = [a, b, c] stands for a + bx + cx²

// The extra bytes for one block: what is left after dividing the block by a fixed formula
function extraBytes(block, amount) {
  let formula = [1];
  for (let i = 0; i < amount; i++) {
    const next = [...formula, 0];
    formula.forEach((n, k) => { next[k + 1] ^= times(n, power[i]); });
    formula = next;
  }
  const rest = [...block, ...new Array(amount).fill(0)];
  for (let i = 0; i < block.length; i++) {
    const first = rest[i];
    if (first) formula.forEach((n, k) => { rest[i + k] ^= times(n, first); });
  }
  return rest.slice(block.length);
}

// Find the wrong bytes in a block and repair them. Gives back how many there were, or -1 if it is too many.
function repair(block, amount) {
  // In a good block all of these checks are zero
  const look = () => Array.from({ length: amount }, (_, i) => block.reduce((sum, byte) => times(sum, power[i]) ^ byte, 0));
  const checks = look();
  if (checks.every(check => check === 0)) return 0;

  // The shortest formula that explains the checks (Berlekamp-Massey). It tells us where the mistakes are.
  let formula = [1], before = [1], wrong = 0, shift = 1, lastGap = 1;
  for (let i = 0; i < amount; i++) {
    let gap = 0;
    for (let k = 0; k <= wrong; k++) gap ^= times(formula[k] || 0, checks[i - k]);
    if (gap === 0) { shift++; continue; }
    const next = formula.slice(), factor = divide(gap, lastGap);
    before.forEach((n, k) => { while (next.length <= k + shift) next.push(0); next[k + shift] ^= times(factor, n); });
    if (2 * wrong <= i) { before = formula; lastGap = gap; shift = 1; wrong = i + 1 - wrong; } else shift++;
    formula = next;
  }
  const places = [];                                                      // counted from the end of the block
  for (let i = 0; i < block.length; i++) if (fillIn(formula, power[255 - i]) === 0) places.push(i);
  if (wrong * 2 > amount || places.length !== wrong) return -1;

  // And now how wrong each of them is (Forney)
  const parts = Array.from({ length: amount }, (_, i) => { let sum = 0; for (let k = 0; k <= i; k++) sum ^= times(checks[i - k], formula[k] || 0); return sum; });
  for (const place of places) {
    let slope = 0;
    for (let k = 1; k < formula.length; k += 2) slope ^= times(formula[k], power[(255 - place) * (k - 1) % 255]);
    block[block.length - 1 - place] ^= times(power[place], divide(fillIn(parts, power[255 - place]), slope));
  }
  return look().every(check => check === 0) ? places.length : -1;
}


/* ---------- Where everything goes ---------- */

const bitOf = (number, i) => number >> i & 1;

// The eight patterns that can be laid over the code
const patterns = [
  (x, y) => (x + y) % 2 === 0,
  (x, y) => y % 2 === 0,
  (x, y) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => x * y % 2 + x * y % 3 === 0,
  (x, y) => (x * y % 2 + x * y % 3) % 2 === 0,
  (x, y) => ((x + y) % 2 + x * y % 3) % 2 === 0
];

// Fifteen bits that say which pattern was used. Two copies of them are in every code.
const patternBits = patterns.map((_, pattern) => {
  let rest = pattern;
  for (let i = 0; i < 10; i++) rest = rest << 1 ^ (rest >> 9) * 0x537;
  return (pattern << 10 | rest) ^ 0x5412;
});
const patternPlaces = size => [
  Array.from({ length: 15 }, (_, i) => i < 6 ? [8, i] : i < 8 ? [8, i + 1] : i === 8 ? [7, 8] : [14 - i, 8]),
  Array.from({ length: 15 }, (_, i) => i < 8 ? [size - 1 - i, 8] : [8, size - 15 + i])
];

// The squares that are the same in every code of this size, and the path of the bits through all the others
const layouts = [];
function layout(version) {
  if (layouts[version]) return layouts[version];
  const size = version * 4 + 17, dark = new Uint8Array(size * size), fixed = new Uint8Array(size * size);
  const set = (x, y, on) => { if (x >= 0 && y >= 0 && x < size && y < size) { dark[y * size + x] = on ? 1 : 0; fixed[y * size + x] = 1; } };
  const rings = (cx, cy, reach, white) => { for (let y = -reach; y <= reach; y++) for (let x = -reach; x <= reach; x++) set(cx + x, cy + y, !white.includes(Math.max(Math.abs(x), Math.abs(y)))); };

  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }      // two dotted lines, to count the squares
  for (const [x, y] of [[3, 3], [size - 4, 3], [3, size - 4]]) rings(x, y, 4, [2, 4]);    // the three big corners
  if (version > 1) {                                                                      // small squares, so a crumpled code still works
    const amount = Math.floor(version / 7) + 2, step = Math.ceil((size - 13) / (amount * 2 - 2)) * 2;
    const spots = Array.from({ length: amount }, (_, i) => i ? size - 7 - (amount - 1 - i) * step : 6);
    spots.forEach((x, i) => spots.forEach((y, k) => { if (!(i === 0 && k === 0) && !(i === 0 && k === amount - 1) && !(i === amount - 1 && k === 0)) rings(x, y, 2, [1]); }));
  }
  for (const copy of patternPlaces(size)) for (const [x, y] of copy) set(x, y, false);    // room for the number of the pattern
  set(8, size - 8, true);
  if (version > 6) {                                                                      // bigger codes also say how big they are
    let rest = version;
    for (let i = 0; i < 12; i++) rest = rest << 1 ^ (rest >> 11) * 0x1f25;
    for (let i = 0; i < 18; i++) { const a = size - 11 + i % 3, b = Math.floor(i / 3), on = bitOf(version << 12 | rest, i); set(a, b, on); set(b, a, on); }
  }

  const path = [];
  for (let right = size - 1; right > 0; right -= 2) {
    if (right === 6) right = 5;
    const up = (right + 1 & 2) === 0;
    for (let i = 0; i < size; i++) for (const x of [right, right - 1]) {
      const spot = (up ? size - 1 - i : i) * size + x;
      if (!fixed[spot]) path.push(spot);
    }
  }

  // The bytes are divided into blocks, and the blocks are shuffled together like cards. One stain then
  // hurts every block a little, instead of one block a lot. "order" says where each byte comes from.
  const bytes = path.length >> 3, extra = repairBytes[version - 1], blocks = blockCount[version - 1];
  const short = blocks - bytes % blocks, length = Math.floor(bytes / blocks) - extra;      // the first blocks can be one byte shorter
  const lengths = Array.from({ length: blocks }, (_, b) => length + (b < short ? 0 : 1));
  const order = [];
  for (let i = 0; i <= length; i++) for (let b = 0; b < blocks; b++) if (i < lengths[b]) order.push([b, i]);
  for (let i = 0; i < extra; i++) for (let b = 0; b < blocks; b++) order.push([b, lengths[b] + i]);
  return layouts[version] = { size, dark, fixed, path, extra, lengths, order, room: bytes - extra * blocks };
}


/* ---------- From text to squares ---------- */

// How restless or clumsy a code looks to a scanner. The pattern with the lowest number wins.
function clumsiness(dark, size) {
  let points = 0, black = 0;
  for (let i = 0; i < size; i++) {
    let row = '', column = '';
    for (let k = 0; k < size; k++) { row += dark[i * size + k]; column += dark[k * size + i]; black += dark[i * size + k]; }
    for (const line of [row, column]) {
      for (const run of line.match(/0{5,}|1{5,}/g) || []) points += run.length - 2;       // long stretches of one colour
      for (const looksLikeCorner of ['10111010000', '00001011101']) if (line.includes(looksLikeCorner)) points += 40;
    }
  }
  for (let y = 1; y < size; y++) for (let x = 1; x < size; x++) {                         // blocks of one colour
    const a = dark[y * size + x];
    if (a === dark[y * size + x - 1] && a === dark[(y - 1) * size + x] && a === dark[(y - 1) * size + x - 1]) points += 3;
  }
  return points + Math.floor(Math.abs(black / size / size - .5) * 20) * 10;               // about half of it should be black
}

function makeQr(text) {
  const letters = new TextEncoder().encode(text);
  let version = 1;
  while (layout(version).room - (version < 10 ? 2 : 3) < letters.length) if (++version > 20) throw new Error('This text is too long for the code');
  const { size, dark: start, path, extra, lengths, order, room } = layout(version);

  // First "this is text" (4 bits) and how long it is, then the text, then filling
  const head = version < 10 ? 12 : 20;
  let bits = '0100' + letters.length.toString(2).padStart(head - 4, '0');
  for (const letter of letters) bits += letter.toString(2).padStart(8, '0');
  bits = (bits + '0000').slice(0, room * 8);
  bits = bits.padEnd(Math.ceil(bits.length / 8) * 8, '0');
  const data = bits.match(/.{8}/g).map(byte => parseInt(byte, 2));
  for (let i = 0; data.length < room; i++) data.push(i % 2 ? 0x11 : 0xec);

  // Divide the bytes into blocks and give every block its repair bytes
  let from = 0;
  const starts = [], blocks = lengths.map(length => { const block = data.slice(from, from + length); starts.push(from); from += length; return [...block, ...extraBytes(block, extra)]; });

  // Put the bits on their path. "letter" remembers for every square which letter of the text it belongs to (-1 = none).
  const plain = start.slice(), letter = new Int16Array(size * size).fill(-1);
  path.forEach((spot, i) => {
    if (!order[i >> 3]) return;
    const [b, k] = order[i >> 3];
    plain[spot] = bitOf(blocks[b][k], 7 - i % 8);
    const bit = (starts[b] + k) * 8 + i % 8 - head;
    if (k < lengths[b] && bit >= 0 && bit < letters.length * 8) letter[spot] = bit >> 3;
  });

  // Try all eight patterns and keep the best one
  let best;
  patterns.forEach((covers, pattern) => {
    const dark = plain.slice();
    for (const spot of path) if (covers(spot % size, Math.floor(spot / size))) dark[spot] ^= 1;
    for (const copy of patternPlaces(size)) copy.forEach(([x, y], i) => { dark[y * size + x] = bitOf(patternBits[pattern], i); });
    const points = clumsiness(dark, size);
    if (!best || points < best.points) best = { dark, points };
  });
  return { size, dark: best.dark, letter };
}


/* ---------- From squares to text ---------- */

// Gives back { text, repaired }, or null if too much of the code is damaged
function readQr(dark, size) {
  const { path, extra, lengths, order } = layout((size - 17) / 4);

  // Which pattern was used? Take the one that looks most like one of the two copies.
  let pattern = 0, least = 99;
  for (const copy of patternPlaces(size)) patternBits.forEach((bits, i) => {
    const different = copy.filter(([x, y], k) => dark[y * size + x] !== bitOf(bits, k)).length;
    if (different < least) { least = different; pattern = i; }
  });

  // Take the pattern off, collect the bits along the path and put the bytes back in their blocks
  const blocks = lengths.map(length => new Array(length + extra).fill(0));
  path.forEach((spot, i) => {
    if (!order[i >> 3]) return;
    const [b, k] = order[i >> 3], bit = dark[spot] ^ (patterns[pattern](spot % size, Math.floor(spot / size)) ? 1 : 0);
    blocks[b][k] |= bit << 7 - i % 8;
  });

  let repaired = 0;
  for (const block of blocks) {
    const mistakes = repair(block, extra);
    if (mistakes < 0) return null;
    repaired += mistakes;
  }
  const bits = blocks.flatMap((block, b) => block.slice(0, lengths[b])).map(byte => byte.toString(2).padStart(8, '0')).join('');
  const head = size < 57 ? 12 : 20, length = parseInt(bits.slice(4, head), 2);
  const letters = Uint8Array.from({ length }, (_, i) => parseInt(bits.slice(head + i * 8, head + i * 8 + 8), 2));
  return { text: new TextDecoder().decode(letters), repaired };
}

return { makeQr, readQr };
})();
