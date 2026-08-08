#!/usr/bin/env node
/* eslint-disable no-console */
// ─────────────────────────────────────────────────────────────────────────────
// Border artwork checker — CLI.
//
//   node scripts/validateBorderArt.js <file-or-dir> [--slice=96] [--avatar]
//
// Runs the SAME checks the Border Studio runs before an upload
// (src/lib/borderArtValidation.js), so art can be vetted in bulk from a folder
// without opening the dashboard. Exits non-zero if any file has errors, which
// makes it usable as a pre-commit or CI step.
//
// ── Why the PNG decoder is hand-rolled ───────────────────────────────────────
// It needs zero dependencies, and its constraints double as the format check:
// it decodes exactly 8-bit RGBA, non-interlaced PNG (colour type 6) — which is
// precisely what the art spec requires — and refuses everything else with a
// message naming what was found. A library would happily decode a palette PNG
// with no alpha and let it through to fail later on a device.
// ─────────────────────────────────────────────────────────────────────────────

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const {
  validateBorderArt,
  suggestSlice,
} = require('../src/lib/borderArtValidation');

const PNG_MAGIC = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

/**
 * Decodes a non-interlaced, 8-bit RGBA PNG into the shape the validator wants.
 * Throws with a human-readable reason for anything outside that format.
 */
function decodePng(buffer) {
  if (!buffer.subarray(0, 8).equals(PNG_MAGIC)) {
    throw new Error('not a PNG file');
  }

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

  if (colorType !== 6) {
    const names = {
      0: 'greyscale',
      2: 'RGB (no alpha)',
      3: 'palette',
      4: 'greyscale + alpha',
    };
    throw new Error(
      `must be PNG-24 with alpha (colour type 6); found ${names[colorType] ?? `type ${colorType}`}`
    );
  }
  if (bitDepth !== 8) throw new Error(`must be 8-bit; found ${bitDepth}-bit`);
  if (interlace !== 0) throw new Error('must not be interlaced');

  const raw = zlib.inflateSync(Buffer.concat(idat));
  const bpp = 4;
  const stride = width * bpp;
  const out = Buffer.alloc(stride * height);

  // Undo the per-scanline filters (PNG spec §9.2). Each row is prefixed with
  // one filter-type byte and is predicted from the row above and the pixel to
  // the left, so this must run top-to-bottom in order.
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const rowIn = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const rowOut = out.subarray(y * stride, (y + 1) * stride);
    const prev = y > 0 ? out.subarray((y - 1) * stride, y * stride) : null;

    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? rowOut[i - bpp] : 0; // left
      const b = prev ? prev[i] : 0; // up
      const c = prev && i >= bpp ? prev[i - bpp] : 0; // up-left
      const x = rowIn[i];

      switch (filter) {
        case 0:
          rowOut[i] = x;
          break;
        case 1:
          rowOut[i] = (x + a) & 0xff;
          break;
        case 2:
          rowOut[i] = (x + b) & 0xff;
          break;
        case 3:
          rowOut[i] = (x + ((a + b) >> 1)) & 0xff;
          break;
        case 4: {
          // Paeth predictor
          const p = a + b - c;
          const pa = Math.abs(p - a);
          const pb = Math.abs(p - b);
          const pc = Math.abs(p - c);
          const pred = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
          rowOut[i] = (x + pred) & 0xff;
          break;
        }
        default:
          throw new Error(`unknown scanline filter ${filter}`);
      }
    }
  }

  return { width, height, data: out };
}

const COLORS = {
  reset: '[0m',
  red: '[31m',
  yellow: '[33m',
  green: '[32m',
  dim: '[2m',
  bold: '[1m',
};

function reportFile(file, { slice, kind }) {
  const buffer = fs.readFileSync(file);
  let image;
  try {
    image = decodePng(buffer);
  } catch (error) {
    console.log(
      `${COLORS.bold}${path.basename(file)}${COLORS.reset}  ${COLORS.red}✗ ${error.message}${COLORS.reset}`
    );
    return { errors: 1, warnings: 0 };
  }

  // An unspecified slice is inferred, exactly as the Studio pre-fills its
  // slider — so the CLI reports on what an admin would most likely publish.
  const effectiveSlice =
    kind === 'avatar' ? undefined : (slice ?? suggestSlice(image));

  const result = validateBorderArt(image, {
    slice: effectiveSlice,
    kind,
    byteLength: buffer.length,
  });

  const status = result.ok
    ? `${COLORS.green}✓ ok${COLORS.reset}`
    : `${COLORS.red}✗ ${result.errors} error${result.errors === 1 ? '' : 's'}${COLORS.reset}`;
  const sliceNote =
    kind === 'avatar'
      ? ''
      : `${COLORS.dim} slice=${effectiveSlice}${slice === undefined ? ' (inferred)' : ''}${COLORS.reset}`;
  console.log(
    `${COLORS.bold}${path.basename(file)}${COLORS.reset}  ${image.width}×${image.height}  ${status}${sliceNote}`
  );

  for (const c of result.checks) {
    if (c.passed) continue;
    const mark = c.level === 'error' ? `${COLORS.red}✗` : `${COLORS.yellow}!`;
    console.log(`   ${mark} ${c.label}${COLORS.reset} — ${c.detail}`);
  }

  return { errors: result.errors, warnings: result.warnings };
}

function main() {
  const args = process.argv.slice(2);
  const target = args.find((a) => !a.startsWith('--'));
  const sliceArg = args.find((a) => a.startsWith('--slice='));
  const kind = args.includes('--avatar') ? 'avatar' : 'card';

  if (!target) {
    console.error(
      'usage: node scripts/validateBorderArt.js <file-or-dir> [--slice=96] [--avatar]'
    );
    process.exit(2);
  }

  const stat = fs.statSync(target);
  const files = stat.isDirectory()
    ? fs
        .readdirSync(target)
        .filter((f) => f.toLowerCase().endsWith('.png'))
        .map((f) => path.join(target, f))
    : [target];

  if (files.length === 0) {
    console.log('No .png files found.');
    return;
  }

  const slice = sliceArg ? Number(sliceArg.split('=')[1]) : undefined;
  let errors = 0;
  let warnings = 0;

  for (const file of files) {
    const result = reportFile(file, { slice, kind });
    errors += result.errors;
    warnings += result.warnings;
    console.log('');
  }

  console.log(
    `${files.length} file${files.length === 1 ? '' : 's'} · ${errors} error${errors === 1 ? '' : 's'} · ${warnings} warning${warnings === 1 ? '' : 's'}`
  );
  process.exit(errors > 0 ? 1 : 0);
}

main();
