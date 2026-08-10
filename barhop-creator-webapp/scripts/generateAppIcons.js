#!/usr/bin/env node
// ─────────────────────────────────────────────────────────────────────────────
// App icons + tight logo crop, generated from one source wordmark.
//
//   npm run icons            # regenerate everything from public/assets/Logo.png
//   npm run icons -- --check # verify the outputs are current, exit 1 if not
//
// WHY THIS EXISTS: favicon.ico / logo192.png / logo512.png are binaries with no
// readable source. Hand-exporting them means nobody can tell which logo revision
// they came from, and they silently rot when the brand mark changes. This makes
// Logo.png the single source and every icon a reproducible derivation of it.
//
// WHY ZERO DEPENDENCIES: same reasoning as scripts/validateBorderArt.js — a
// build-adjacent script that runs on a fresh clone with no install step. Node's
// zlib does the only hard part; PNG's container format is a dozen lines.
//
// WHY THE WORDMARK GETS CROPPED: the Figma export centres a 3.6:1 wordmark on a
// 1500x1000 canvas, so ~68% of the file is transparent padding. Rendering it
// needed hand-tuned negative offsets to crop back to the art (see git history of
// components/ui/Decor.js). Cropping at the source deletes that whole problem.
// ─────────────────────────────────────────────────────────────────────────────

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ROOT = path.join(__dirname, '..');
const SOURCE = path.join(ROOT, 'public', 'assets', 'Logo.png');

/** Alpha at or below this is transparent — matches borderArtValidation.js. */
const TRANSPARENT_MAX_ALPHA = 8;

/**
 * Inset of the wordmark inside a square icon, as a fraction per side.
 *
 * 0.12 is not cosmetic. It makes the wordmark 76% of the canvas wide, and a
 * 3.6:1 mark that wide still sits inside the circle Android's maskable-icon
 * spec crops to (a chord at +/-10.5% from centre is 77% wide), so the same
 * file serves as both a plain and a maskable icon without clipping "BarHop".
 */
const ICON_INSET = 0.12;

/** Icons are flattened onto white: the wordmark's type is #033947. */
const ICON_BACKGROUND = [255, 255, 255];

const PNG_MAGIC = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

// ── PNG codec (8-bit RGBA, non-interlaced) ───────────────────────────────────

function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function chunk(type, body) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(body.length);
  const tag = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([tag, body])));
  return Buffer.concat([len, tag, body, crc]);
}

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

function decodePng(buffer) {
  if (!buffer.subarray(0, 8).equals(PNG_MAGIC)) throw new Error('not a PNG');

  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = -1;
  let interlace = 0;
  const idat = [];

  let offset = 8;
  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    const body = buffer.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      bitDepth = body[8];
      colorType = body[9];
      interlace = body[12];
    } else if (type === 'IDAT') {
      idat.push(body);
    } else if (type === 'IEND') {
      break;
    }
    offset += 12 + length; // length + type + data + CRC
  }

  if (colorType !== 6 || bitDepth !== 8 || interlace !== 0) {
    throw new Error(
      `Logo.png must be 8-bit RGBA non-interlaced; found colour type ${colorType}, ${bitDepth}-bit, interlace ${interlace}`
    );
  }

  const raw = zlib.inflateSync(Buffer.concat(idat));
  const bpp = 4;
  const stride = width * bpp;
  const data = Buffer.alloc(height * stride);

  let pos = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[pos++];
    const line = raw.subarray(pos, pos + stride);
    pos += stride;
    const cur = data.subarray(y * stride, (y + 1) * stride);
    const prev = y > 0 ? data.subarray((y - 1) * stride, y * stride) : null;
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? cur[i - bpp] : 0;
      const b = prev ? prev[i] : 0;
      const c = prev && i >= bpp ? prev[i - bpp] : 0;
      let v = line[i];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) v += paeth(a, b, c);
      cur[i] = v & 0xff;
    }
  }

  return { width, height, data };
}

/**
 * Encodes RGBA pixels as PNG. Tries every scanline filter and keeps the one
 * that deflates smallest — the icons ship to every device, and picking per
 * image costs milliseconds while saving real bytes over always using filter 0.
 */
function encodePng({ width, height, data }) {
  const stride = width * 4;
  let best = null;

  for (const filter of [0, 1, 2, 3, 4]) {
    const raw = Buffer.alloc(height * (stride + 1));
    for (let y = 0; y < height; y++) {
      const base = y * (stride + 1);
      raw[base] = filter;
      for (let i = 0; i < stride; i++) {
        const here = data[y * stride + i];
        const a = i >= 4 ? data[y * stride + i - 4] : 0;
        const b = y > 0 ? data[(y - 1) * stride + i] : 0;
        const c = y > 0 && i >= 4 ? data[(y - 1) * stride + i - 4] : 0;
        let v = here;
        if (filter === 1) v = here - a;
        else if (filter === 2) v = here - b;
        else if (filter === 3) v = here - ((a + b) >> 1);
        else if (filter === 4) v = here - paeth(a, b, c);
        raw[base + 1 + i] = v & 0xff;
      }
    }
    const deflated = zlib.deflateSync(raw, { level: 9 });
    if (!best || deflated.length < best.length) best = deflated;
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // colour type: RGBA
  return Buffer.concat([
    PNG_MAGIC,
    chunk('IHDR', ihdr),
    chunk('IDAT', best),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ── Pixel operations ─────────────────────────────────────────────────────────

const at = (img, x, y) => (y * img.width + x) * 4;

/** Tight bounding box of everything that isn't transparent padding. */
function inkBounds(img) {
  let x0 = img.width;
  let y0 = img.height;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      if (img.data[at(img, x, y) + 3] <= TRANSPARENT_MAX_ALPHA) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  if (x1 < 0) throw new Error('Logo.png is fully transparent');
  return { x0, y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
}

function crop(img, { x0, y0, width, height }) {
  const out = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) {
    const from = at(img, x0, y0 + y);
    img.data.copy(out, y * width * 4, from, from + width * 4);
  }
  return { width, height, data: out };
}

/**
 * Box-filter downscale. Averaging happens in PREMULTIPLIED alpha: averaging
 * straight RGBA pulls the colour of fully transparent pixels (often black) into
 * the edges, which shows up as a dark halo around the wordmark on white.
 */
function resize(img, width, height) {
  const out = Buffer.alloc(width * height * 4);
  const sx = img.width / width;
  const sy = img.height / height;
  for (let y = 0; y < height; y++) {
    const ys = Math.floor(y * sy);
    const ye = Math.max(ys + 1, Math.min(img.height, Math.ceil((y + 1) * sy)));
    for (let x = 0; x < width; x++) {
      const xs = Math.floor(x * sx);
      const xe = Math.max(xs + 1, Math.min(img.width, Math.ceil((x + 1) * sx)));
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      let n = 0;
      for (let yy = ys; yy < ye; yy++) {
        for (let xx = xs; xx < xe; xx++) {
          const i = at(img, xx, yy);
          const alpha = img.data[i + 3] / 255;
          r += img.data[i] * alpha;
          g += img.data[i + 1] * alpha;
          b += img.data[i + 2] * alpha;
          a += img.data[i + 3];
          n++;
        }
      }
      const mean = a / n;
      const unpremultiply = mean > 0 ? 255 / mean : 0;
      const o = (y * width + x) * 4;
      out[o] = Math.round(Math.min(255, (r / n) * unpremultiply));
      out[o + 1] = Math.round(Math.min(255, (g / n) * unpremultiply));
      out[o + 2] = Math.round(Math.min(255, (b / n) * unpremultiply));
      out[o + 3] = Math.round(mean);
    }
  }
  return { width, height, data: out };
}

/**
 * Centres the wordmark in an opaque square. Icons are flattened rather than
 * left transparent because iOS composites apple-touch-icon onto black, which
 * would erase #033947 type, and a transparent favicon disappears against a
 * dark browser chrome.
 */
function squareIcon(art, size, background) {
  const available = size * (1 - ICON_INSET * 2);
  const scale = Math.min(available / art.width, available / art.height);
  const w = Math.max(1, Math.round(art.width * scale));
  const h = Math.max(1, Math.round(art.height * scale));
  const scaled = resize(art, w, h);

  const data = Buffer.alloc(size * size * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = background[0];
    data[i + 1] = background[1];
    data[i + 2] = background[2];
    data[i + 3] = 255;
  }

  const ox = Math.round((size - w) / 2);
  const oy = Math.round((size - h) / 2);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const s = (y * w + x) * 4;
      const alpha = scaled.data[s + 3] / 255;
      if (alpha === 0) continue;
      const d = ((oy + y) * size + ox + x) * 4;
      for (let c = 0; c < 3; c++) {
        data[d + c] = Math.round(
          scaled.data[s + c] * alpha + data[d + c] * (1 - alpha)
        );
      }
    }
  }
  return { width: size, height: size, data };
}

/**
 * ICO container wrapping PNG payloads. Every browser still in use reads
 * PNG-in-ICO, so there is no need for the legacy BMP encoding.
 */
function buildIco(entries) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type: icon
  header.writeUInt16LE(entries.length, 4);

  const directory = Buffer.alloc(16 * entries.length);
  let offset = header.length + directory.length;
  entries.forEach((entry, i) => {
    const base = i * 16;
    directory[base] = entry.size >= 256 ? 0 : entry.size; // 0 means 256
    directory[base + 1] = entry.size >= 256 ? 0 : entry.size;
    directory[base + 2] = 0; // palette size
    directory[base + 3] = 0; // reserved
    directory.writeUInt16LE(1, base + 4); // colour planes
    directory.writeUInt16LE(32, base + 6); // bits per pixel
    directory.writeUInt32LE(entry.png.length, base + 8);
    directory.writeUInt32LE(offset, base + 12);
    offset += entry.png.length;
  });

  return Buffer.concat([header, directory, ...entries.map((e) => e.png)]);
}

// ── Main ─────────────────────────────────────────────────────────────────────

const checkOnly = process.argv.includes('--check');
const results = [];

function emit(relative, buffer) {
  const target = path.join(ROOT, relative);
  const existing = fs.existsSync(target) ? fs.readFileSync(target) : null;
  const current = existing !== null && existing.equals(buffer);
  results.push({ relative, bytes: buffer.length, current });
  if (!checkOnly && !current) fs.writeFileSync(target, buffer);
}

const source = decodePng(fs.readFileSync(SOURCE));
const bounds = inkBounds(source);
const art = bounds.width === source.width && bounds.height === source.height
  ? source
  : crop(source, bounds);

const ratio = (art.width / art.height).toFixed(3);
console.log(
  `source   public/assets/Logo.png  ${source.width}x${source.height}\n` +
    `artwork  ${art.width}x${art.height} at (${bounds.x0}, ${bounds.y0})  ratio ${ratio}:1`
);

// The tight wordmark the app actually renders.
emit('public/assets/logo-wordmark.png', encodePng(art));

// Square app icons.
for (const size of [192, 512]) {
  emit(`public/logo${size}.png`, encodePng(squareIcon(art, size, ICON_BACKGROUND)));
}
emit(
  'public/apple-touch-icon.png',
  encodePng(squareIcon(art, 180, ICON_BACKGROUND))
);
emit(
  'public/favicon.ico',
  buildIco(
    [16, 32, 48].map((size) => ({
      size,
      png: encodePng(squareIcon(art, size, ICON_BACKGROUND)),
    }))
  )
);

console.log('');
for (const r of results) {
  const kb = (r.bytes / 1024).toFixed(1).padStart(6);
  const state = r.current ? 'up to date' : checkOnly ? 'STALE' : 'written';
  console.log(`  ${kb} KB  ${r.relative.padEnd(34)} ${state}`);
}

const stale = results.filter((r) => !r.current);
if (checkOnly && stale.length) {
  console.error(
    `\n${stale.length} icon(s) do not match Logo.png — run: npm run icons`
  );
  process.exit(1);
}
console.log(
  checkOnly
    ? '\nAll icons match Logo.png.'
    : `\n${stale.length} file(s) written, ${results.length - stale.length} already current.`
);
