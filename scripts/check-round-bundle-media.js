'use strict';

// Media decoding + color/contrast analysis for the round-bundle checker,
// extracted 2027-01-01 (defect-free pass, review finding 4) so the gate
// file stays navigable. Behavior unchanged; check-round-bundle.js
// re-exports every name below for existing consumers and tests.

const zlib = require('node:zlib');

// Decode hardening (2026-12-31 audit): evidence files are producer-
// supplied (untrusted). A tiny compressed PNG can declare enormous
// dimensions and force unbounded allocation inside inflateSync — the
// checker must reject on declared size BEFORE inflating, and refuse
// oversized capture files before reading them. Fail closed, never OOM.
const MAX_PNG_PIXELS = 64 * 1024 * 1024;
const MAX_PNG_RAW_BYTES = 512 * 1024 * 1024;

function pngWidth(buf) {
  if (!buf || buf.length < 24) return null;
  if (buf[0] !== 0x89 || buf[1] !== 0x50 || buf[2] !== 0x4e || buf[3] !== 0x47) return null;
  return buf.readUInt32BE(16);
}

function expectedPngRawBytes(width, height, channels) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0 || width * height > MAX_PNG_PIXELS) {
    throw new Error(`png dimensions ${width}x${height} exceed capture limits`);
  }
  const expected = height * (width * channels + 1);
  if (expected > MAX_PNG_RAW_BYTES) throw new Error(`png raw size ${expected} exceeds capture limits`);
  return expected;
}

// Minimal 8-bit non-interlaced PNG decoder (color types 0/2/3/4/6) for
// capture-content verification. Returns sampled color statistics:
// distinct sampled colors and the dominant color's share. A dead-server
// browser error page measures ~150 distinct / >90% dominant; a real
// rendered section measures thousands / <60% (calibrated 2026-12-31 on
// RapidFix Round 5 captures vs operator screenshots). Threshold is 300,
// not 500: real sparse dark sections (FAQ on near-black) measure
// ~470 distinct / >90% dominant (Round 6) and must not trip the gate,
// while error pages measure 142-157.
function pngColorStats(buf) {
  if (!buf || buf.length < 24 || buf[0] !== 0x89 || buf[1] !== 0x50 || buf[2] !== 0x4e || buf[3] !== 0x47) {
    throw new Error('not a png');
  }
  let pos = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 8;
  let colorType = 2;
  let interlace = 0;
  let palette = null;
  const idat = [];
  while (pos + 8 <= buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.subarray(pos + 4, pos + 8).toString('latin1');
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0); height = data.readUInt32BE(4);
      bitDepth = data[8]; colorType = data[9]; interlace = data[12];
    } else if (type === 'PLTE') palette = data;
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    pos += 12 + len;
  }
  if (bitDepth !== 8 || interlace !== 0) throw new Error(`unsupported png (bitDepth ${bitDepth}, interlace ${interlace})`);
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[colorType];
  if (!channels) throw new Error(`unsupported png color type ${colorType}`);
  const stride = width * channels;
  const expected = expectedPngRawBytes(width, height, channels);
  const raw = zlib.inflateSync(Buffer.concat(idat), { maxOutputLength: expected });
  if (raw.length < expected) throw new Error('truncated png pixel data');
  const counts = new Map();
  let sampled = 0;
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    const filter = raw[rowStart];
    const line = Buffer.from(raw.subarray(rowStart + 1, rowStart + 1 + stride));
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? line[i - channels] : 0;
      const b = prev[i];
      const c = i >= channels ? prev[i - channels] : 0;
      let add = 0;
      if (filter === 1) add = a;
      else if (filter === 2) add = b;
      else if (filter === 3) add = (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        add = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      line[i] = (line[i] + add) & 0xff;
    }
    prev = line;
    for (let x = (y % 7); x < width; x += 7) {
      const o = x * channels;
      let key;
      if (colorType === 3) {
        const pi = line[o] * 3;
        key = palette && pi + 2 < palette.length ? `${palette[pi]},${palette[pi + 1]},${palette[pi + 2]}` : `idx${line[o]}`;
      } else {
        key = `${line[o]},${line[o + 1] || 0},${line[o + 2] || 0}`;
      }
      counts.set(key, (counts.get(key) || 0) + 1);
      sampled++;
    }
  }
  let dominant = 0;
  for (const v of counts.values()) if (v > dominant) dominant = v;
  return { width, height, distinct: counts.size, dominantShare: sampled ? dominant / sampled : 1 };
}

// Full pixel decode (Tier 2 visual-diff): same unfilter as
// pngColorStats, but materializes normalized RGB so candidate and
// baseline captures can be diffed pixel-by-pixel. Alpha is ignored
// (screenshots are opaque); palette/gray types normalize to RGB.
function decodePngPixels(buf) {
  if (!buf || buf.length < 8 || buf.readUInt32BE(0) !== 0x89504e47) throw new Error('not a png');
  let width = 0; let height = 0; let bitDepth = 8; let colorType = 2; let interlace = 0; let palette = null;
  const idat = [];
  let pos = 8;
  while (pos + 8 <= buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.subarray(pos + 4, pos + 8).toString('latin1');
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0); height = data.readUInt32BE(4);
      bitDepth = data[8]; colorType = data[9]; interlace = data[12];
    } else if (type === 'PLTE') palette = data;
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    pos += 12 + len;
  }
  if (bitDepth !== 8 || interlace !== 0) throw new Error(`unsupported png (bitDepth ${bitDepth}, interlace ${interlace})`);
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[colorType];
  if (!channels) throw new Error(`unsupported png color type ${colorType}`);
  const stride = width * channels;
  const expected = expectedPngRawBytes(width, height, channels);
  const raw = zlib.inflateSync(Buffer.concat(idat), { maxOutputLength: expected });
  if (raw.length < expected) throw new Error('truncated png pixel data');
  const rgb = Buffer.alloc(width * height * 3);
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    const filter = raw[rowStart];
    const line = Buffer.from(raw.subarray(rowStart + 1, rowStart + 1 + stride));
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? line[i - channels] : 0;
      const b = prev[i];
      const c = i >= channels ? prev[i - channels] : 0;
      let add = 0;
      if (filter === 1) add = a;
      else if (filter === 2) add = b;
      else if (filter === 3) add = (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        add = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      line[i] = (line[i] + add) & 0xff;
    }
    prev = line;
    for (let x = 0; x < width; x++) {
      const so = x * channels;
      const doff = (y * width + x) * 3;
      if (colorType === 3) {
        const pi = line[so] * 3;
        const ok = palette && pi + 2 < palette.length;
        rgb[doff] = ok ? palette[pi] : 0;
        rgb[doff + 1] = ok ? palette[pi + 1] : 0;
        rgb[doff + 2] = ok ? palette[pi + 2] : 0;
      } else if (colorType === 0 || colorType === 4) {
        rgb[doff] = rgb[doff + 1] = rgb[doff + 2] = line[so];
      } else {
        rgb[doff] = line[so];
        rgb[doff + 1] = line[so + 1] || 0;
        rgb[doff + 2] = line[so + 2] || 0;
      }
    }
  }
  return { width, height, rgb };
}

// Changed-pixel fraction between two PNG buffers: widths must match;
// heights may differ (page length changes with content) — the overlap
// rows are compared and both heights reported. Per-channel tolerance
// 16 ignores sub-visible noise. Null when undecodable or width-mismatched.
function pngDiffFraction(bufA, bufB) {
  let a;
  let b;
  try { a = decodePngPixels(bufA); b = decodePngPixels(bufB); } catch { return null; }
  if (a.width !== b.width) return null;
  const rows = Math.min(a.height, b.height);
  const total = a.width * rows;
  if (!total) return null;
  let changed = 0;
  for (let i = 0; i < total; i++) {
    const o = i * 3;
    if (Math.abs(a.rgb[o] - b.rgb[o]) > 16 || Math.abs(a.rgb[o + 1] - b.rgb[o + 1]) > 16 || Math.abs(a.rgb[o + 2] - b.rgb[o + 2]) > 16) changed++;
  }
  return { changedFraction: Math.round((changed / total) * 10000) / 10000, changedPixels: changed, totalPixels: total, heightA: a.height, heightB: b.height };
}

// Color parsing + WCAG contrast recomputation for probe verification:
// a contrast claim is only evidence if its recorded fg/bg actually
// produce the recorded ratio (Round 7/8 probes recorded a ratio against
// a transparent background, for the wrong design token).
function parseColor(str) {
  if (typeof str !== 'string') return null;
  const s = str.trim().toLowerCase();
  let m = s.match(/^#([0-9a-f]{6})$/);
  if (m) { const n = parseInt(m[1], 16); return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, a: 1 }; }
  m = s.match(/^#([0-9a-f]{3})$/);
  if (m) { const [r, g, b] = m[1].split('').map((c) => parseInt(c + c, 16)); return { r, g, b, a: 1 }; }
  m = s.match(/^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+([\d.]+%?))?\s*\)$/);
  if (m) {
    let a = m[4] == null ? 1 : parseFloat(m[4]);
    if (String(m[4] || '').endsWith('%')) a /= 100;
    return { r: +m[1], g: +m[2], b: +m[3], a };
  }
  return null;
}

function relativeLuminance({ r, g, b }) {
  const f = (c) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

function contrastRatioOf(fg, bg) {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

// Full-stylesheet contrast scan (Tier 1 premium lint): probe-claim
// recomputation only verifies contrast someone remembered to probe.
// This scans the candidate CSS itself. FAIL scope is deliberately
// narrow and unambiguous: a single rule declaring both `color:` and an
// opaque single-color background (hex/rgb/var-to-opaque-token) whose
// WCAG ratio misses AA for its text class (4.5 normal, 3.0 large =
// >=24px, or >=18.66px bold). Translucent/gradient/inherited pairs are
// skipped here (composited result is context, reviewer-judged), but
// opaque color tokens vs the page base background are REPORTED in
// premiumScan.tokenPairs for the reviewer.
function scanStylesheetContrast(text) {
  const src = String(text || '');
  const tokens = new Map();
  for (const m of src.matchAll(/(--[a-z0-9-_]+)\s*:\s*([^;{}]+)(?:;|(?=\}))/gi)) {
    tokens.set(m[1].toLowerCase(), m[2].trim());
  }
  const resolve = (raw, depth) => {
    if (raw == null || depth > 3) return null;
    const v = String(raw).trim();
    const vm = v.match(/^var\(\s*(--[a-z0-9-_]+)\s*(?:,[^)]*)?\)$/i);
    if (vm) return resolve(tokens.get(vm[1].toLowerCase()), depth + 1);
    return parseColor(v);
  };
  const parseFontPx = (raw) => {
    if (!raw) return null;
    const m = String(raw).trim().match(/^([\d.]+)(px|rem|em)$/i);
    if (!m) return null;
    const n = parseFloat(m[1]);
    return m[2].toLowerCase() === 'px' ? n : n * 16;
  };
  const failures = [];
  for (const m of src.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selector = m[1].replace(/<[^>]*>/g, '').trim().replace(/\s+/g, ' ').slice(0, 80);
    const body = m[2];
    if (selector.startsWith('@')) continue;
    const cm = body.match(/(?:^|;)\s*color\s*:\s*([^;]+)/i);
    const bm = body.match(/(?:^|;)\s*background(?:-color)?\s*:\s*([^;]+)/i);
    if (!cm || !bm) continue;
    const fg = resolve(cm[1]);
    const bg = resolve(bm[1]);
    // Fully opaque only: a translucent layer composites over unknown
    // ancestors, so its effective contrast is context (reviewer-judged).
    if (!fg || !bg || fg.a !== 1 || bg.a !== 1) continue;
    const fs = parseFontPx((body.match(/(?:^|;)\s*font-size\s*:\s*([^;]+)/i) || [])[1]);
    const fw = (body.match(/(?:^|;)\s*font-weight\s*:\s*([^;]+)/i) || [])[1] || '';
    const bold = /bold|bolder|[6-9]00/.test(String(fw).toLowerCase());
    const large = fs != null && (fs >= 24 || (fs >= 18.66 && bold));
    const threshold = large ? 3.0 : 4.5;
    const ratio = contrastRatioOf(fg, bg);
    if (ratio < threshold) {
      failures.push({ selector, fg: cm[1].trim(), bg: bm[1].trim(), ratio: Math.round(ratio * 100) / 100, threshold, fontSizePx: fs });
    }
  }
  // Token report: opaque color tokens against the base background
  // (--bg token if present, else body rule background, else null).
  const tokenPairs = [];
  let baseRaw = tokens.get('--bg') || null;
  if (!baseRaw) {
    const bm = src.match(/body\s*\{[^}]*background(?:-color)?\s*:\s*([^;]+)/i);
    if (bm) baseRaw = bm[1].trim();
  }
  const base = resolve(baseRaw, 0);
  if (base && base.a !== 0) {
    for (const [name, raw] of tokens) {
      const c = resolve(raw, 0);
      if (!c || c.a !== 1) continue;
      if (c.r === base.r && c.g === base.g && c.b === base.b) continue; // the base token on itself
      const ratio = Math.round(contrastRatioOf(c, base) * 100) / 100;
      tokenPairs.push({ token: name, on: baseRaw, ratio, passesAA: ratio >= 4.5 });
    }
  }
  return { failures, tokenPairs };
}

// Premium lint (Tier 2b, computable Premium rows): deterministic
// source-level checks that used to be reviewer judgment.
// FAIL (bundle errors): <img> without an alt attribute (empty alt=""
// passes — decorative), and :focus rules that remove the outline
// without a compensating indicator (box-shadow/border/background).
// REPORT ONLY (premiumScan.targets): interactive-looking selectors
// declaring min-height/min-width below the 44px tap-target guidance —
// selector semantics are heuristic, so a human judges these.
function scanPremiumLint(text) {
  const src = String(text || '');
  const failures = [];
  const targets = [];
  for (const m of src.matchAll(/<img\b[^>]*>/gi)) {
    if (!/\balt\s*=/i.test(m[0])) {
      failures.push({ kind: 'img-missing-alt', detail: m[0].slice(0, 100) });
    }
  }
  for (const m of src.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selector = m[1].replace(/<[^>]*>/g, '').trim().replace(/\s+/g, ' ').slice(0, 80);
    const body = m[2];
    if (selector.startsWith('@')) continue;
    if (/:focus\b/.test(selector) && /outline\s*:\s*(none|0)\b/.test(body) && !/box-shadow|border|background/.test(body)) {
      failures.push({ kind: 'focus-outline-none', detail: selector });
    }
    if (/button|input|select|textarea|btn|tab|chip|pill|toggle|switch|(^|[\s>+~,.])a([\s>+~:,.[]|$)/i.test(selector)) {
      for (const prop of ['min-height', 'min-width']) {
        const mm = body.match(new RegExp(`${prop}\\s*:\\s*([\\d.]+)px`, 'i'));
        if (mm && parseFloat(mm[1]) < 44) targets.push({ selector, property: prop, px: parseFloat(mm[1]) });
      }
    }
  }
  return { failures, targets };
}

module.exports = {
  pngWidth, expectedPngRawBytes, pngColorStats, decodePngPixels, pngDiffFraction,
  parseColor, relativeLuminance, contrastRatioOf, scanStylesheetContrast, scanPremiumLint,
  MAX_PNG_PIXELS, MAX_PNG_RAW_BYTES,
};
