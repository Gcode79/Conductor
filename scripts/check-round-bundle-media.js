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
// Linear-time CSS/text scanners (audit pass 2027-01-01). The scans
// below run over producer-supplied bundle text (up to the 64 MB
// capture cap). The original regexes — /([^{}]+)\{([^{}]*)\}/g for
// rules, the custom-property token pattern, /body\s*\{[^}]*.../,
// /<img\b[^>]*>/, and /<[^>]*>/ tag stripping — backtrack
// quadratically on brace/tag-free stretches (measured: 9k-line
// braceless text took ~6 s per scan, 20k lines ~33 s), turning
// grading of a hostile or merely large bundle into a hang. These
// indexOf-driven scanners reproduce the regexes' match semantics
// exactly (fuzz-verified against the originals, 140k cases) in
// linear time.

// Same matches as /([^{}]+)\{([^{}]*)\}/g: selector is the non-brace
// run before '{', body the non-brace run after it up to the first
// '}'. A '{' inside the body region makes the regex retry from just
// after the outer '{' (later starts share the same failing body).
function scanCssRules(src, onRule) {
  let cursor = 0;
  const len = src.length;
  while (cursor < len) {
    const open = src.indexOf('{', cursor);
    if (open === -1) return;
    const close = src.indexOf('}', open + 1);
    if (close === -1) return;
    const nested = src.indexOf('{', open + 1);
    if (nested !== -1 && nested < close) { cursor = open + 1; continue; }
    const selStart = Math.max(cursor, src.lastIndexOf('}', open - 1) + 1);
    if (selStart >= open) { cursor = open + 1; continue; }
    onRule(src.slice(selStart, open), src.slice(open + 1, close));
    cursor = close + 1;
  }
}

// Same matches as /(inners)\s*:\s*([^;{}]+)(?:;|(?=\}))/gi over
// custom property names: value runs to the first ';', '{', or '}';
// only ';' or '}' terminators produce a token.
function scanCssTokens(src, onToken) {
  let pos = 0;
  const len = src.length;
  const nameChar = /[a-z0-9-_]/i;
  while (pos < len) {
    const start = src.indexOf('--', pos);
    if (start === -1) return;
    let i = start + 2;
    while (i < len && nameChar.test(src[i])) i++;
    if (i === start + 2) { pos = start + 2; continue; }
    let j = i;
    while (j < len && /\s/.test(src[j])) j++;
    if (src[j] !== ':') { pos = i; continue; }
    const valueStart = j + 1;
    let term = len;
    let termChar = '';
    for (const ch of [';', '{', '}']) {
      const k = src.indexOf(ch, valueStart);
      if (k !== -1 && k < term) { term = k; termChar = ch; }
    }
    if (termChar === ';' || termChar === '}') {
      const raw = src.slice(valueStart, term);
      if (raw.length > 0) onToken(src.slice(start, i), raw.trim());
      pos = termChar === ';' ? term + 1 : term;
    } else {
      pos = valueStart;
    }
  }
}

// Same result as s.replace(/<[^>]*>/g, '').
function stripTags(s) {
  let out = '';
  let pos = 0;
  while (pos < s.length) {
    const lt = s.indexOf('<', pos);
    if (lt === -1) { out += s.slice(pos); break; }
    const gt = s.indexOf('>', lt + 1);
    if (gt === -1) { out += s.slice(pos); break; }
    out += s.slice(pos, lt);
    pos = gt + 1;
  }
  return out;
}

// Same value as /body\s*\{[^}]*background(?:-color)?\s*:\s*([^;]+)/i
// (first 'body' rule whose segment parses; within a segment the
// greedy [^}]* makes the LAST parseable 'background' win, and the
// value may run past '}' to the next ';' — quirks preserved).
function findBodyBackground(src) {
  const lower = src.toLowerCase();
  const len = src.length;
  let pos = 0;
  while (pos < len) {
    const b = lower.indexOf('body', pos);
    if (b === -1) return null;
    let j = b + 4;
    while (j < len && /\s/.test(src[j])) j++;
    if (src[j] !== '{') { pos = b + 4; continue; }
    const close = src.indexOf('}', j + 1);
    const segEnd = close === -1 ? len : close;
    const occ = [];
    let s2 = j + 1;
    while (s2 < segEnd) {
      const bi = lower.indexOf('background', s2);
      if (bi === -1 || bi >= segEnd) break;
      occ.push(bi);
      s2 = bi + 1;
    }
    for (let oi = occ.length - 1; oi >= 0; oi--) {
      const bi = occ[oi];
      for (const useColor of [true, false]) {
        let k = bi + 10;
        if (useColor) {
          if (!lower.startsWith('-color', k)) continue;
          k += 6;
        }
        let q = k;
        while (q < len && /\s/.test(src[q])) q++;
        if (src[q] !== ':') continue;
        const afterColon = q + 1;
        let v = afterColon;
        while (v < len && /\s/.test(src[v])) v++;
        if (v < len && src[v] !== ';') {
          const semi = src.indexOf(';', v);
          return src.slice(v, semi === -1 ? len : semi);
        }
        if (v > afterColon) return ' ';
      }
    }
    if (close === -1) return null;
    pos = close + 1;
  }
  return null;
}

// Same matches as /<img\b[^>]*>/gi (a word char right after "img"
// defeats \b; an unterminated tag ends the scan).
function scanImgTags(src, onTag) {
  const re = /<img/gi;
  let m;
  while ((m = re.exec(src)) !== null) {
    const start = m.index;
    const after = src[start + 4];
    if (after !== undefined && /[A-Za-z0-9_]/.test(after)) continue;
    const gt = src.indexOf('>', start + 4);
    if (gt === -1) return;
    onTag(src.slice(start, gt + 1));
    re.lastIndex = gt + 1;
  }
}

function scanStylesheetContrast(text) {
  const src = String(text || '');
  let pairsExamined = 0;
  const tokens = new Map();
  scanCssTokens(src, (name, value) => tokens.set(name.toLowerCase(), value));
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
  scanCssRules(src, (rawSelector, body) => {
    const selector = stripTags(rawSelector).trim().replace(/\s+/g, ' ').slice(0, 80);
    if (selector.startsWith('@')) return;
    const cm = body.match(/(?:^|;)\s*color\s*:\s*([^;]+)/i);
    const bm = body.match(/(?:^|;)\s*background(?:-color)?\s*:\s*([^;]+)/i);
    if (!cm || !bm) return;
    const fg = resolve(cm[1]);
    const bg = resolve(bm[1]);
    // Fully opaque only: a translucent layer composites over unknown
    // ancestors, so its effective contrast is context (reviewer-judged).
    if (!fg || !bg || fg.a !== 1 || bg.a !== 1) return;
    pairsExamined += 1;
    const fs = parseFontPx((body.match(/(?:^|;)\s*font-size\s*:\s*([^;]+)/i) || [])[1]);
    const fw = (body.match(/(?:^|;)\s*font-weight\s*:\s*([^;]+)/i) || [])[1] || '';
    const bold = /bold|bolder|[6-9]00/.test(String(fw).toLowerCase());
    const large = fs != null && (fs >= 24 || (fs >= 18.66 && bold));
    const threshold = large ? 3.0 : 4.5;
    const ratio = contrastRatioOf(fg, bg);
    if (ratio < threshold) {
      failures.push({ selector, fg: cm[1].trim(), bg: bm[1].trim(), ratio: Math.round(ratio * 100) / 100, threshold, fontSizePx: fs });
    }
  });
  // Token report: opaque color tokens against the base background
  // (--bg token if present, else body rule background, else null).
  const tokenPairs = [];
  let baseRaw = tokens.get('--bg') || null;
  if (!baseRaw) {
    const bgValue = findBodyBackground(src);
    if (bgValue !== null) baseRaw = bgValue.trim();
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
  return { failures, tokenPairs, pairsExamined };
}

// Premium lint (Tier 2b, computable Premium rows): deterministic
// source-level checks that used to be reviewer judgment.
// FAIL (bundle errors): <img> without an alt attribute (empty alt=""
// passes — decorative), :focus rules that remove the outline without
// a compensating indicator (box-shadow/border/background), fictional
// tel: contacts, the hero visual gate below, and interactive-looking
// selectors declaring min-height/min-width below the 44px tap-target
// floor (also recorded in premiumScan.targets). An author explicitly
// sizing a control under 44px is a declared violation, not a judgment
// call; selector semantics stay heuristic, so undeclared sizes are
// not inferred.
//
// Hero visual auto-apply gate (photographic-direction v2 / hero-design
// v4): a hero that simulates a real product/place/person with a CSS
// mockup instead of showing real photography auto-fails — the old
// lint passed such heroes vacuously (no <img> to check), which is how
// a fake phone mockup survived ten rounds untouched. Hero <img>s must
// carry meaningful alt, reserved layout (width/height or CSS
// aspect-ratio), responsive delivery (srcset, or a data-URI embed for
// single-file surfaces), fetchpriority=high on the first hero image
// (never lazy), provenance credited in the hero (figcaption/photo
// credit), and must not be hotlinked from paid-stock preview or
// search-thumbnail hosts. Scoped to the first hero <section> so
// non-hero surfaces are unaffected.
function extractHeroRegion(src) {
  const re = /<section\b[^>]*>/gi;
  let m;
  while ((m = re.exec(src)) !== null) {
    if (!/\bhero\b/i.test(m[0])) continue;
    const close = src.indexOf('</section>', re.lastIndex);
    return close === -1 ? src.slice(re.lastIndex) : src.slice(re.lastIndex, close);
  }
  return null;
}

function imgAttr(tag, name) {
  const m = tag.match(new RegExp("(?:^|\\s)" + name + "\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)'|([^\\s>]+))", 'i'));
  if (!m) return null;
  return m[1] !== undefined ? m[1] : (m[2] !== undefined ? m[2] : m[3]);
}

const UNLICENSED_IMG_HOSTS = /(stock\.adobe\.com|ftcdn\.net|dreamstime|istockphoto|123rf\.com|shutterstock|gettyimages|imgs\.search\.brave\.com)/i;

// Known archetypes/intents carry codified pairings and visual rules;
// custom slugs are permitted for future business models/intents
// (derived per dispatch from the user's intent — no archetype or
// intent is Conductor's default, and the RapidFix specimen's pairing
// is that instance's derivation only).
const HERO_ARCHETYPES = new Set(['local-service', 'saas', 'ecommerce', 'typography', 'immersive']);
const SLUG_RE = /^[a-z][a-z0-9-]{0,63}$/;

// Downstream conversion events from the standard's archetype table
// (Premium §8): each intent slug is only coherent paired with its
// business model's archetype — everything is built according to the
// pinned intent, and a mismatched pair fails closed.
const INTENT_EVENTS = new Set(['booking', 'call', 'trial', 'signup', 'purchase', 'inquiry', 'follow']);
const ARCHETYPE_INTENTS = Object.freeze({
  'local-service': ['booking', 'call'],
  saas: ['trial', 'signup'],
  ecommerce: ['purchase'],
  immersive: ['inquiry'],
  typography: ['call', 'follow'],
});

function scanPremiumLint(text, opts) {
  const src = String(text || '');
  const heroArchetype = opts && opts.heroArchetype ? String(opts.heroArchetype) : null;
  const intent = opts && opts.intent ? String(opts.intent) : null;
  const singleFile = !!(opts && opts.singleFile);
  const specimen = !!(opts && opts.specimen);
  const failures = [];
  const warnings = [];
  const targets = [];
  scanImgTags(src, (tag) => {
    if (!/\balt\s*=/i.test(tag)) {
      failures.push({ kind: 'img-missing-alt', detail: tag.slice(0, 100) });
    }
  });
  // Simulated contact proof: NANP fictional numbers (555-01XX) in a
  // tel: href are not a callable business — same defect class as the
  // fake hero visual. Scoped to tel: hrefs so input placeholders
  // showing the (555) format example are not flagged.
  const fictionalTel = src.match(/href\s*=\s*["']\s*tel:[^"']*?(?:555[-. ]01\d\d|55501\d\d)/i);
  if (fictionalTel) {
    // Specimen surfaces carry fictional fixture contact data by design
    // (test content, never presented as a real business's verified
    // claim); the manifest-pinned specimen scope downgrades this to a
    // warning instead of a bundle failure. Ship-grade surfaces keep
    // the hard failure.
    const entry = { kind: 'placeholder-contact', detail: fictionalTel[0].slice(0, 100) };
    if (specimen) warnings.push(entry); else failures.push(entry);
  }
  const aspectSelectors = [];
  const mockupCssTokens = new Set();
  scanCssRules(src, (rawSelector, body) => {
    const selector = stripTags(rawSelector).trim().replace(/\s+/g, ' ').slice(0, 80);
    if (/aspect-ratio\s*:/i.test(body)) aspectSelectors.push(selector.toLowerCase());
    for (const m of selector.matchAll(/\.(ba-phone|ba-frame|ba-screen|ba-cracked|ba-fixed|ba-ui|ba-apps|ba-app|ba-dock|ba-divider|ba-knob|ba-hint|phone-mock|device-mock|device-frame|browser-mock|mockup)\b/g)) {
      mockupCssTokens.add(m[1].toLowerCase());
    }
    if (selector.startsWith('@')) return;
    if (/:focus\b/.test(selector) && /outline\s*:\s*(none|0)\b/.test(body) && !/box-shadow|border|background/.test(body)) {
      failures.push({ kind: 'focus-outline-none', detail: selector });
    }
    if (/button|input|select|textarea|btn|tab|chip|pill|toggle|switch|(^|[\s>+~,.])a([\s>+~:,.[]|$)/i.test(selector)) {
      for (const prop of ['min-height', 'min-width']) {
        const mm = body.match(new RegExp(`${prop}\\s*:\\s*([\\d.]+)px`, 'i'));
        if (mm && parseFloat(mm[1]) < 44) {
          targets.push({ selector, property: prop, px: parseFloat(mm[1]) });
          failures.push({ kind: 'tap-target-below-44', detail: `${selector} ${prop} ${parseFloat(mm[1])}px` });
        }
      }
    }
  });
  const hero = extractHeroRegion(src);
  if (heroArchetype && !SLUG_RE.test(heroArchetype)) {
    failures.push({ kind: 'hero-archetype-unknown', detail: `malformed archetype "${heroArchetype}" pinned in manifest` });
  } else if ((heroArchetype || intent) && hero === null) {
    failures.push({ kind: 'hero-section-missing', detail: `intent/archetype pinned (${intent || heroArchetype}) but no hero <section> found` });
  }
  if (intent && !SLUG_RE.test(intent)) {
    failures.push({ kind: 'intent-unknown', detail: `malformed intent "${intent}" pinned in manifest` });
  } else if (intent && INTENT_EVENTS.has(intent) && heroArchetype && ARCHETYPE_INTENTS[heroArchetype] && !ARCHETYPE_INTENTS[heroArchetype].includes(intent)) {
    failures.push({ kind: 'intent-archetype-mismatch', detail: `intent "${intent}" is not the downstream event for archetype "${heroArchetype}" (expected one of ${ARCHETYPE_INTENTS[heroArchetype].join('|')})` });
  }
  if (hero !== null) {
    const heroImgs = [];
    scanImgTags(hero, (tag) => heroImgs.push(tag));
    const mock = hero.match(/class\s*=\s*["'][^"']*(ba-phone|ba-frame|phone-mock|device-mock|device-frame|browser-mock|mockup)[^"']*["']/i);
    if (mock && heroImgs.length === 0) {
      failures.push({ kind: 'hero-fake-visual', detail: mock[0].slice(0, 100) });
    }
    heroImgs.forEach((tag, idx) => {
      const srcVal = (imgAttr(tag, 'src') || '').trim();
      const alt = imgAttr(tag, 'alt');
      if (alt === null || alt.trim() === '') {
        failures.push({ kind: 'hero-img-missing-alt', detail: tag.slice(0, 80) });
      }
      const hasDims = imgAttr(tag, 'width') !== null && imgAttr(tag, 'height') !== null;
      const classes = (imgAttr(tag, 'class') || '').split(/\s+/).filter(Boolean);
      const reserved = hasDims
        || classes.some((c) => aspectSelectors.some((s) => s.includes('.' + c.toLowerCase())))
        || aspectSelectors.some((s) => /(^|[\s>+~])img(\b|\.|#|\[|:)/.test(s));
      if (!reserved) {
        failures.push({ kind: 'hero-img-unreserved-layout', detail: tag.slice(0, 80) });
      }
      if (UNLICENSED_IMG_HOSTS.test(srcVal + ' ' + (imgAttr(tag, 'srcset') || ''))) {
        failures.push({ kind: 'hero-img-unlicensed-source', detail: srcVal.slice(0, 80) });
      }
      const isDataUri = /^data:image\//i.test(srcVal);
      // Single-file surfaces (no asset pipeline) embed the hero image
      // as an optimized data-URI per photographic-direction v2; a
      // remote srcset silently breaks offline integrity and the
      // photo-loaded probe's determinism. Pinned at dispatch via
      // manifest.singleFile.
      if (singleFile && !isDataUri) {
        failures.push({ kind: 'hero-img-not-embedded', detail: srcVal.slice(0, 80) });
      }
      if (!isDataUri && imgAttr(tag, 'srcset') === null) {
        failures.push({ kind: 'hero-img-missing-srcset', detail: tag.slice(0, 80) });
      }
      if (/loading\s*=\s*["']?lazy/i.test(tag)) {
        failures.push({ kind: 'hero-img-lazy', detail: tag.slice(0, 80) });
      }
      if (idx === 0 && !/fetchpriority\s*=\s*["']?high/i.test(tag)) {
        failures.push({ kind: 'hero-img-missing-priority', detail: tag.slice(0, 80) });
      }
    });
    // Intent action: a pinned intent must be actionable above the fold —
    // the hero carries a primary CTA-classed action or a <button>.
    if (intent && !/(class\s*=\s*["'][^"']*\b(btn|button|cta)\b[^"']*["'])|(<button[\s>])/i.test(hero)) {
      failures.push({ kind: 'hero-intent-cta-missing', detail: `pinned intent "${intent}" has no primary CTA action in the hero` });
    }
    // Archetype match: the hero visual must be the proof type the
    // intended business model calls for. Local-service and ecommerce
    // heroes require a real photograph; a device mockup there is a
    // SaaS pattern borrowed across archetypes (also caught above when
    // no <img> exists at all).
    if ((heroArchetype === 'local-service' || heroArchetype === 'ecommerce') && heroImgs.length === 0) {
      failures.push({ kind: 'hero-archetype-visual-missing', detail: `${heroArchetype} hero requires a real <img> photograph` });
    }
    if (heroImgs.length > 0) {
      const credited = /<figcaption[\s>]/i.test(hero)
        || /\bphoto\s*(credit|:|by|via)\b/i.test(hero)
        || /\bcredit\b[^<]{0,60}\b(pexels|unsplash|photograph)/i.test(hero);
      if (!credited) {
        failures.push({ kind: 'hero-img-missing-provenance', detail: 'hero <img> without figcaption/photo credit in hero region' });
      } else {
        // Provenance precision (Round 11 lesson): a credit must name
        // its photographer and label the host's actual license. A
        // generic "Unsplash contributor" names nobody, and "CC0" is a
        // mislabel for Unsplash/Pexels/Pixabay library terms.
        const creditText = [...hero.matchAll(/<figcaption[\s>][\s\S]*?<\/figcaption\s*>/gi)]
          .map((m) => stripTags(m[0])).join(' ');
        const firstSrc = `${imgAttr(heroImgs[0], 'src') || ''} ${imgAttr(heroImgs[0], 'srcset') || ''}`;
        const library = /images\.unsplash\.com|unsplash\.com/i.test(firstSrc) ? 'unsplash'
          : /images\.pexels\.com|pexels\.com/i.test(firstSrc) ? 'pexels'
          : /cdn\.pixabay\.com|pixabay\.com/i.test(firstSrc) ? 'pixabay' : null;
        if (library) {
          const reasons = [];
          if (new RegExp(`\\b${library}\\s+contributor\\b`, 'i').test(creditText)) {
            reasons.push(`generic "${library} contributor" names no photographer`);
          }
          if (/\bCC0\b/.test(creditText)) {
            reasons.push(`CC0 claimed for ${library} imagery (not that host's license)`);
          }
          if (reasons.length > 0) {
            failures.push({ kind: 'hero-img-provenance-imprecise', detail: reasons.join('; ') });
          }
        }
      }
    }
  }
  // Dead mockup CSS: a simulated-visual stylesheet styling classes no
  // element in the served markup carries is a half-replaced fake
  // visual (Round 11 candidate shipped all 18 .ba rules unused behind
  // a real photo). Scoped to mockup classes, which are structural and
  // never JS-toggled; presence judged on initial markup only.
  if (mockupCssTokens.size > 0) {
    const markupOnly = src
      .replace(/<style[\s\S]*?<\/style\s*>/gi, ' ')
      .replace(/<script[\s\S]*?<\/script\s*>/gi, ' ');
    const domClasses = new Set();
    for (const m of markupOnly.matchAll(/class\s*=\s*["']([^"']*)["']/gi)) {
      for (const c of m[1].split(/\s+/).filter(Boolean)) domClasses.add(c.toLowerCase());
    }
    const remnants = [...mockupCssTokens].filter((t) => !domClasses.has(t));
    if (remnants.length > 0) {
      failures.push({ kind: 'hero-mockup-css-remnant', detail: `${remnants.length} unused mockup class rules ship dead: ${remnants.slice(0, 6).join(', ')}` });
    }
  }
  return { failures, targets, ...(warnings.length > 0 ? { warnings } : {}) };
}

module.exports = {
  pngWidth, expectedPngRawBytes, pngColorStats, decodePngPixels, pngDiffFraction,
  parseColor, relativeLuminance, contrastRatioOf, scanStylesheetContrast, scanPremiumLint, HERO_ARCHETYPES, INTENT_EVENTS, ARCHETYPE_INTENTS, SLUG_RE,
  MAX_PNG_PIXELS, MAX_PNG_RAW_BYTES,
};
