'use strict';

// Mechanical bundle gate (scripts/check-round-bundle.js): each fixture
// replicates one standalone-round reporting failure (wrong starting
// identity, intent-written/unmapped change maps, missing or unbound
// captures, recycled probe evidence, ACCEPT over a failed bundle) and
// must fail closed; the conforming bundle must pass.

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { spawnSync } = require('node:child_process');
const { checkBundle, initManifest, computeHunks, pngColorStats, sha256, scanStylesheetContrast, scanPremiumLint } = require('../scripts/check-round-bundle');

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crcTable = pngBuffer._crcTable || (pngBuffer._crcTable = (() => {
    const t = [];
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })());
  let crc = 0xffffffff;
  for (const b of Buffer.concat([Buffer.from(type, 'latin1'), data])) crc = crcTable[(crc ^ b) & 0xff] ^ (crc >>> 8);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE((crc ^ 0xffffffff) >>> 0, 0);
  return Buffer.concat([len, Buffer.from(type, 'latin1'), data, crcBuf]);
}

function makePng(width, height, solid) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const raw = Buffer.alloc(height * (1 + width * 3));
  for (let y = 0; y < height; y++) {
    const row = y * (1 + width * 3);
    raw[row] = 0;
    for (let x = 0; x < width; x++) {
      const o = row + 1 + x * 3;
      if (solid) { raw[o] = 24; raw[o + 1] = 24; raw[o + 2] = 24; }
      else { raw[o] = (x * 7 + y * 13) % 256; raw[o + 1] = (x * 3 + y * 29) % 256; raw[o + 2] = (x * 11 + y * 5) % 256; }
    }
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function pngBuffer(width) {
  return makePng(width, 64, false);
}

function solidPng(width, height) {
  return makePng(width, height, true);
}

// Sparse dark section (FAQ on near-black, RapidFix Round 6): ~89% one
// dark color, ~11% varied pixels. Real content, but low color diversity —
// must NOT trip the blank/error-page signature (calibration: error pages
// measure 142-157 sampled distinct; sparse real sections ~470).
function makeSparsePng(width, height) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const raw = Buffer.alloc(height * (1 + width * 3));
  for (let y = 0; y < height; y++) {
    const row = y * (1 + width * 3);
    for (let x = 0; x < width; x++) {
      const o = row + 1 + x * 3;
      if (x % 9 === 0) { raw[o] = (x * 7 + y * 13) % 256; raw[o + 1] = (x * 3 + y * 29) % 256; raw[o + 2] = (x * 11 + y * 5) % 256; }
      else { raw[o] = 24; raw[o + 1] = 24; raw[o + 2] = 24; }
    }
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function makeBundle(t, mutate) {
  const dir = fs.mkdtempSync(path.join(__dirname, '..', '.tmp-round-bundle-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const styleLine = '<style>body{background:#fff;color:#000}</style>';
  const startingText = ['l1', 'l2', 'l3', 'l4', 'l5', 'l6', 'l7', styleLine].join('\n') + '\n';
  const finalText = ['l1', 'L2-changed', 'l3', 'l4', 'l5', 'L6-changed', 'l7', styleLine].join('\n') + '\n';
  fs.writeFileSync(path.join(dir, 'baseline.html'), startingText);
  fs.writeFileSync(path.join(dir, 'index.html'), finalText);
  fs.writeFileSync(path.join(dir, 'round-375-hero.png'), pngBuffer(375));

  const manifest = initManifest({
    startingFile: 'baseline.html',
    startingData: Buffer.from(startingText),
    finalFile: 'index.html',
    captureWidths: [375],
    captureSections: ['hero'],
    capturePrefix: 'round',
    nonce: 'testnonce123',
  });
  const finalHash = sha256(Buffer.from(finalText));
  const disposition = {
    startingSha256: manifest.startingSha256,
    finalSha256: finalHash,
    hunks: [
      { index: 1, defectId: 'L1' },
      { index: 2, defectId: 'L2' },
    ],
    captures: [{ file: 'round-375-hero.png', width: 375, capturedForSha256: finalHash }],
    probes: [{ id: 'load', observedAt: '2026-12-31T10:00:00Z', nonce: 'testnonce123', output: '0 console errors' }],
    verdict: 'accept',
  };
  const extra = { reportSuffix: '', previousText: null };
  if (mutate) mutate({ dir, manifest, disposition, extra, startingText, finalText, finalHash });
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  const report = `# Report\n\nREVIEW: ACCEPT\n${extra.reportSuffix}\n\`\`\`conductor-disposition\n${JSON.stringify(disposition, null, 2)}\n\`\`\`\n`;
  fs.writeFileSync(path.join(dir, 'report.md'), report);
  let previousReportPath;
  if (extra.previousText != null) {
    fs.writeFileSync(path.join(dir, 'prev.md'), extra.previousText);
    previousReportPath = 'prev.md';
  }
  return { dir, manifestPath: 'manifest.json', reportPath: 'report.md', previousReportPath };
}

function run(t, mutate) {
  const b = makeBundle(t, mutate);
  return checkBundle({ manifestPath: b.manifestPath, reportPath: b.reportPath, previousReportPath: b.previousReportPath, baseDir: b.dir });
}

describe('check-round-bundle: conforming bundle passes', () => {
  it('hashes, hunk map, captures, freshness, and verdict all agree', (t) => {
    const r = run(t);
    assert.equal(r.ok, true, JSON.stringify(r.errors));
    assert.deepEqual(r.checks, { identity: true, diffMap: true, captures: true, freshness: true, cssContrast: true, premiumLint: true, verdictConsistent: true });
    assert.equal(r.final.size, 85);
  });

  it('initManifest locks starting hash/size, nonce, and capture matrix', () => {
    const data = Buffer.from('x\n');
    const m = initManifest({ startingFile: 'b.html', startingData: data, finalFile: 'index.html', captureWidths: [375, 768], captureSections: ['hero', 'faq'], capturePrefix: 'round5', nonce: 'n1' });
    assert.equal(m.startingSha256, sha256(data));
    assert.equal(m.startingSize, 2);
    assert.equal(m.roundNonce, 'n1');
    assert.deepEqual(m.requiredCaptures.map((c) => c.file), ['round5-375-hero.png', 'round5-375-faq.png', 'round5-768-hero.png', 'round5-768-faq.png']);
  });

  it('--init --test-folder creates the dedicated folder, copies baseline in, locks manifest paths', (t) => {
    const dir = fs.mkdtempSync(path.join(__dirname, '..', '.tmp-round-bundle-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const src = path.join(dir, 'live.html');
    fs.writeFileSync(src, 'hello\n');
    const folder = path.join(dir, 'round-test');
    const script = path.join(__dirname, '..', 'scripts', 'check-round-bundle.js');
    const r = spawnSync(process.execPath, [script, '--init', '--starting-file', src, '--final-file', 'index.html', '--test-folder', folder, '--capture-widths', '375,768', '--capture-sections', 'hero', '--capture-prefix', 'roundx', '--nonce', 'n9'], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const m = JSON.parse(fs.readFileSync(path.join(folder, 'manifest.json'), 'utf8'));
    assert.equal(m.startingFile, 'baseline.html');
    assert.equal(m.testFolder, folder);
    assert.equal(m.startingSha256, sha256(Buffer.from('hello\n')));
    assert.equal(fs.readFileSync(path.join(folder, 'baseline.html'), 'utf8'), 'hello\n');
    assert.equal(m.requiredCaptures.length, 2);
    assert.equal(m.requiredCaptures[0].file, 'roundx-375-hero.png');
    // Missing starting file fails cleanly (JSON error, exit 2), no stack trace.
    const missing = spawnSync(process.execPath, [script, '--init', '--starting-file', path.join(dir, 'nope.html'), '--test-folder', path.join(dir, 'round-missing')], { encoding: 'utf8' });
    assert.equal(missing.status, 2, missing.stdout + missing.stderr);
    assert.ok(JSON.parse(missing.stdout).errors.some((e) => e.startsWith('starting-file-unreadable')));
    // A dedicated folder is never re-initialized over an existing round.
    const again = spawnSync(process.execPath, [script, '--init', '--starting-file', src, '--final-file', 'index.html', '--test-folder', folder], { encoding: 'utf8' });
    assert.equal(again.status, 2, again.stdout + again.stderr);
    assert.ok(JSON.parse(again.stdout).errors.some((e) => e.startsWith('test-folder-occupied')));
  });

  it('--build-report scaffolds a passing report from disk; producer authors no JSON', (t) => {
    const dir = fs.mkdtempSync(path.join(__dirname, '..', '.tmp-round-bundle-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const text = 'same bytes\nbody{background:#fff;color:#000}\n';
    fs.writeFileSync(path.join(dir, 'baseline.html'), text);
    fs.writeFileSync(path.join(dir, 'index.html'), text);
    fs.writeFileSync(path.join(dir, 'round-375-hero.png'), pngBuffer(375));
    const manifest = initManifest({
      startingFile: 'baseline.html', startingData: Buffer.from(text), finalFile: 'index.html',
      captureWidths: [375], captureSections: ['hero'], capturePrefix: 'round', nonce: 'scaffoldnonce',
    });
    fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2));
    fs.writeFileSync(path.join(dir, 'probe-log.json'), JSON.stringify([{ id: 'load', observedAt: '2026-12-31T11:00:00Z', output: '0 console errors' }]));
    const script = path.join(__dirname, '..', 'scripts', 'check-round-bundle.js');
    const r = spawnSync(process.execPath, [script, '--build-report', '--manifest', path.join(dir, 'manifest.json'), '--verdict', 'accept'], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const out = JSON.parse(r.stdout);
    assert.equal(out.ok, true);
    assert.equal(out.hunks, 0);
    assert.equal(out.captures, 1);
    assert.deepEqual(out.missingCaptures, []);
    assert.equal(out.probes, 1);
    // The scaffolded report passes the checker unchanged.
    const checked = checkBundle({ manifestPath: 'manifest.json', reportPath: 'report.md', baseDir: dir });
    assert.equal(checked.ok, true, JSON.stringify(checked.errors));
    // Refuses to overwrite without --force.
    const again = spawnSync(process.execPath, [script, '--build-report', '--manifest', path.join(dir, 'manifest.json')], { encoding: 'utf8' });
    assert.equal(again.status, 2, again.stdout + again.stderr);
    assert.ok(JSON.parse(again.stdout).errors.some((e) => e.startsWith('report-exists')));
  });

  it('sparse dark real section does not trip blank/error content signature', (t) => {
    const sparse = makeSparsePng(375, 64);
    const stats = pngColorStats(sparse);
    assert.ok(stats.dominantShare > 0.85, `dominant ${stats.dominantShare}`);
    assert.ok(stats.distinct > 300, `distinct ${stats.distinct} must clear the recalibrated threshold (error pages: 142-157)`);
    const r = run(t, ({ dir }) => {
      fs.writeFileSync(path.join(dir, 'round-375-hero.png'), sparse);
    });
    assert.equal(r.ok, true, JSON.stringify(r.errors));
  });

  it('contrast probes are recomputed from recorded fg/bg and token-checked', (t) => {
    const { parseColor, contrastRatioOf } = require('../scripts/check-round-bundle');
    function build(probe) {
      const dir = fs.mkdtempSync(path.join(__dirname, '..', '.tmp-round-bundle-'));
      t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
      const text = ':root{--faint:#7a7e88;--dim:#a8acb8}\nbody{background:#0e0f12;color:#ececf1}\n';
      fs.writeFileSync(path.join(dir, 'baseline.html'), text);
      fs.writeFileSync(path.join(dir, 'index.html'), text);
      fs.writeFileSync(path.join(dir, 'round-375-hero.png'), pngBuffer(375));
      const manifest = initManifest({
        startingFile: 'baseline.html', startingData: Buffer.from(text), finalFile: 'index.html',
        captureWidths: [375], captureSections: ['hero'], capturePrefix: 'round', nonce: 'contrastnonce',
      });
      fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2));
      const finalHash = sha256(Buffer.from(text));
      const disposition = {
        startingSha256: manifest.startingSha256, finalSha256: finalHash, hunks: [],
        captures: [{ file: 'round-375-hero.png', width: 375, capturedForSha256: finalHash }],
        probes: [
          { id: 'load', observedAt: '2026-12-31T12:00:00Z', nonce: 'contrastnonce', output: 'ok' },
          probe,
        ],
        verdict: 'accept',
      };
      fs.writeFileSync(path.join(dir, 'report.md'), `# R\n\nREVIEW: ACCEPT\n\`\`\`conductor-disposition\n${JSON.stringify(disposition, null, 2)}\n\`\`\`\n`);
      return checkBundle({ manifestPath: 'manifest.json', reportPath: 'report.md', baseDir: dir });
    }
    const round2 = (n) => Math.round(n * 100) / 100;
    const goodRatio = round2(contrastRatioOf(parseColor('#7a7e88'), parseColor('#0e0f12')));
    const good = build({ id: 'contrast:faint-text', observedAt: '2026-12-31T12:01:00Z', nonce: 'contrastnonce', output: { fg: 'rgb(122,126,136)', bg: '#0e0f12', contrastRatio: goodRatio } });
    assert.equal(good.ok, true, JSON.stringify(good.errors));
    const dimRatio = round2(contrastRatioOf(parseColor('#a8acb8'), parseColor('#0e0f12')));
    const wrongToken = build({ id: 'contrast:faint-text', observedAt: '2026-12-31T12:01:00Z', nonce: 'contrastnonce', output: { fg: 'rgb(168,172,184)', bg: '#0e0f12', contrastRatio: dimRatio } });
    assert.equal(wrongToken.ok, false);
    assert.ok(wrongToken.errors.some((e) => e.startsWith('contrast-fg-mismatch-token')), JSON.stringify(wrongToken.errors));
    const transp = build({ id: 'contrast:faint-text', observedAt: '2026-12-31T12:01:00Z', nonce: 'contrastnonce', output: { fg: '#7a7e88', bg: 'rgba(0,0,0,0)', contrastRatio: 9.26 } });
    assert.equal(transp.ok, false);
    assert.ok(transp.errors.some((e) => e.startsWith('contrast-transparent')), JSON.stringify(transp.errors));
  });

  it('stylesheet contrast is computed from the candidate CSS, not producer claims', (t) => {
    const { scanStylesheetContrast, parseColor, contrastRatioOf } = require('../scripts/check-round-bundle');
    function buildCss(css) {
      const dir = fs.mkdtempSync(path.join(__dirname, '..', '.tmp-round-bundle-'));
      t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
      const text = css + '\n';
      fs.writeFileSync(path.join(dir, 'baseline.html'), text);
      fs.writeFileSync(path.join(dir, 'index.html'), text);
      fs.writeFileSync(path.join(dir, 'round-375-hero.png'), pngBuffer(375));
      const manifest = initManifest({
        startingFile: 'baseline.html', startingData: Buffer.from(text), finalFile: 'index.html',
        captureWidths: [375], captureSections: ['hero'], capturePrefix: 'round', nonce: 'cssnonce',
      });
      fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2));
      const finalHash = sha256(Buffer.from(text));
      const disposition = {
        startingSha256: manifest.startingSha256, finalSha256: finalHash, hunks: [],
        captures: [{ file: 'round-375-hero.png', width: 375, capturedForSha256: finalHash }],
        probes: [{ id: 'load', observedAt: '2026-12-31T12:00:00Z', nonce: 'cssnonce', output: 'ok' }],
        verdict: 'accept',
      };
      fs.writeFileSync(path.join(dir, 'report.md'), `# R\n\nREVIEW: ACCEPT\n\`\`\`conductor-disposition\n${JSON.stringify(disposition, null, 2)}\n\`\`\`\n`);
      return checkBundle({ manifestPath: 'manifest.json', reportPath: 'report.md', baseDir: dir });
    }
    // Opaque rule-internal pair below AA at small text fails the bundle,
    // and ACCEPT over it fails verdict consistency too.
    const bad = buildCss(':root{--bg:#888888;--faint:#777777} p{color:var(--faint);background:var(--bg);font-size:12px}');
    assert.equal(bad.ok, false, JSON.stringify(bad.errors));
    assert.equal(bad.checks.cssContrast, false);
    assert.ok(bad.errors.some((e) => e.startsWith('contrast-stylesheet: p')), JSON.stringify(bad.errors));
    // Same-ish pairing (3.45:1) at 24px is large text: AA large threshold 3.0 passes.
    const largeRatio = contrastRatioOf(parseColor('#8a8a8a'), parseColor('#ffffff'));
    assert.ok(largeRatio >= 3.0 && largeRatio < 4.5, `calibration: ${largeRatio}`);
    const large = buildCss('h1{color:#8a8a8a;background:#ffffff;font-size:24px}');
    assert.equal(large.ok, true, JSON.stringify(large.errors));
    // Translucent-only stylesheet: the pair is skipped AND nothing opaque
    // was examined — unverifiable is not a pass (V4).
    const translucent = buildCss('div{color:#ffffff;background:rgba(255,255,255,.5);font-size:12px}');
    assert.equal(translucent.ok, false, JSON.stringify(translucent.errors));
    assert.equal(translucent.checks.cssContrast, false);
    assert.ok(translucent.errors.some((e) => e.startsWith('contrast-stylesheet: no opaque')), JSON.stringify(translucent.errors));
    // Direct scan API: token report excludes translucent tokens and the base on itself.
    const scan = scanStylesheetContrast(':root{--bg:#08080a;--card:rgba(255,255,255,.05);--text:#ececf1;--faint:#7a7e88}');
    assert.deepEqual(scan.tokenPairs.map((x) => x.token), ['--text', '--faint']);
    assert.equal(scan.tokenPairs.find((x) => x.token === '--faint').passesAA, true);
  });

  it('declared baseline captures are pixel-diffed (visual-diff) and enforced', (t) => {
    const { pngDiffFraction, decodePngPixels } = require('../scripts/check-round-bundle');
    // Unit: identical → 0; pattern vs solid → most pixels change; width mismatch → null.
    const pat = pngBuffer(375);
    assert.equal(decodePngPixels(pat).width, 375);
    assert.equal(pngDiffFraction(pat, pat).changedFraction, 0);
    const frac = pngDiffFraction(solidPng(375, 64), pat).changedFraction;
    assert.ok(frac > 0.3 && frac < 1, `calibration: ${frac}`);
    assert.equal(pngDiffFraction(pat, pngBuffer(376)), null);
    // Manifest declaration names the pair file.
    const m = initManifest({
      startingFile: 'b.html', startingData: Buffer.from('x\n'), finalFile: 'index.html',
      captureWidths: [375], captureSections: ['hero'], capturePrefix: 'round9', nonce: 'n', baselineCaptures: true,
    });
    assert.equal(m.requiredCaptures[0].baselineFile, 'round9-base-375-hero.png');
    const bare = initManifest({ startingFile: 'b.html', startingData: Buffer.from('x\n'), finalFile: 'index.html', nonce: 'n' });
    assert.equal('baselineFile' in bare.requiredCaptures[0], false);
    // Bundle: declared + present → passes with a reported fraction.
    const paired = run(t, ({ dir, manifest }) => {
      manifest.requiredCaptures[0].baselineFile = 'round-base-375-hero.png';
      fs.writeFileSync(path.join(dir, 'round-base-375-hero.png'), solidPng(375, 64));
    });
    assert.equal(paired.ok, true, JSON.stringify(paired.errors));
    assert.ok(paired.visualDiff['round-375-hero.png'].changedFraction > 0.3, JSON.stringify(paired.visualDiff));
    assert.equal(paired.visualDiff['round-375-hero.png'].baselineFile, 'round-base-375-hero.png');
    // Bundle: declared + missing → fails closed under captures.
    const orphan = run(t, ({ manifest }) => {
      manifest.requiredCaptures[0].baselineFile = 'round-base-375-hero.png';
    });
    assert.equal(orphan.ok, false);
    assert.equal(orphan.checks.captures, false);
    assert.ok(orphan.errors.some((e) => e.startsWith('baseline-capture-missing: round-base-375-hero.png')), JSON.stringify(orphan.errors));
  });

  it('hostile PNGs, oversized captures, and escaping baselines fail closed (decode caps)', (t) => {
    const { decodePngPixels, pngDiffFraction, scanStylesheetContrast, MAX_CAPTURE_BYTES } = require('../scripts/check-round-bundle');
    const zlib = require('node:zlib');
    // Huge declared dimensions with a tiny payload: rejected on IHDR
    // arithmetic before any allocation (producer-supplied evidence is
    // untrusted input to the checker).
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(100000, 0); ihdr.writeUInt32BE(100000, 4);
    ihdr[8] = 8; ihdr[9] = 2; ihdr[12] = 0;
    const hostile = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk('IHDR', ihdr),
      chunk('IDAT', zlib.deflateSync(Buffer.alloc(16))),
      chunk('IEND', Buffer.alloc(0)),
    ]);
    const { pngColorStats } = require('../scripts/check-round-bundle');
    assert.throws(() => pngColorStats(hostile), /exceed capture limits/);
    assert.throws(() => decodePngPixels(hostile), /exceed capture limits/);
    assert.equal(pngDiffFraction(hostile, hostile), null);
    // Palette PNGs normalize through PLTE.
    const pihdr = Buffer.alloc(13);
    pihdr.writeUInt32BE(2, 0); pihdr.writeUInt32BE(1, 4);
    pihdr[8] = 8; pihdr[9] = 3; pihdr[12] = 0;
    const palettePng = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk('IHDR', pihdr),
      chunk('PLTE', Buffer.from([255, 0, 0, 0, 255, 0])),
      chunk('IDAT', zlib.deflateSync(Buffer.from([0, 0, 1]))),
      chunk('IEND', Buffer.alloc(0)),
    ]);
    const decoded = decodePngPixels(palettePng);
    assert.deepEqual([...decoded.rgb], [255, 0, 0, 0, 255, 0]);
    // @media-nested rule pairs are scanned (pinned behavior).
    const media = scanStylesheetContrast('@media (max-width:640px){ p{color:#777777;background:#888888;font-size:12px} }');
    assert.equal(media.failures.length, 1);
    assert.equal(media.failures[0].selector, 'p');
    // Oversized capture file: stat-rejected before read.
    const bloated = run(t, ({ dir }) => {
      fs.truncateSync(path.join(dir, 'round-375-hero.png'), MAX_CAPTURE_BYTES + 1);
    });
    assert.equal(bloated.ok, false);
    assert.ok(bloated.errors.some((e) => e.startsWith('capture-too-large: round-375-hero.png')), JSON.stringify(bloated.errors));
    // Baseline pair escaping the test folder fails containment.
    const escape = run(t, ({ manifest }) => {
      manifest.requiredCaptures[0].baselineFile = '../escape.png';
    });
    assert.equal(escape.ok, false);
    assert.ok(escape.errors.some((e) => e.startsWith('bundle-escape: baseline capture ../escape.png')), JSON.stringify(escape.errors));
  });

  it('premium lint fails img-without-alt, bare focus-outline removal, and sub-44 tap targets', (t) => {
    const { scanPremiumLint } = require('../scripts/check-round-bundle');
    function buildHtml(html) {
      const dir = fs.mkdtempSync(path.join(__dirname, '..', '.tmp-round-bundle-'));
      t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
      const text = html + '\n';
      fs.writeFileSync(path.join(dir, 'baseline.html'), text);
      fs.writeFileSync(path.join(dir, 'index.html'), text);
      fs.writeFileSync(path.join(dir, 'round-375-hero.png'), pngBuffer(375));
      const manifest = initManifest({
        startingFile: 'baseline.html', startingData: Buffer.from(text), finalFile: 'index.html',
        captureWidths: [375], captureSections: ['hero'], capturePrefix: 'round', nonce: 'lintnonce',
      });
      fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2));
      const finalHash = sha256(Buffer.from(text));
      const disposition = {
        startingSha256: manifest.startingSha256, finalSha256: finalHash, hunks: [],
        captures: [{ file: 'round-375-hero.png', width: 375, capturedForSha256: finalHash }],
        probes: [{ id: 'load', observedAt: '2026-12-31T12:00:00Z', nonce: 'lintnonce', output: 'ok' }],
        verdict: 'accept',
      };
      fs.writeFileSync(path.join(dir, 'report.md'), `# R\n\nREVIEW: ACCEPT\n\`\`\`conductor-disposition\n${JSON.stringify(disposition, null, 2)}\n\`\`\`\n`);
      return checkBundle({ manifestPath: 'manifest.json', reportPath: 'report.md', baseDir: dir });
    }
    const bad = buildHtml('<img src="x.png"><style>a:focus{outline:none}</style>');
    assert.equal(bad.ok, false, JSON.stringify(bad.errors));
    assert.equal(bad.checks.premiumLint, false);
    assert.ok(bad.errors.some((e) => e.startsWith('premium-lint: img-missing-alt')), JSON.stringify(bad.errors));
    assert.ok(bad.errors.some((e) => e.startsWith('premium-lint: focus-outline-none')), JSON.stringify(bad.errors));
    assert.equal(bad.checks.verdictConsistent, false);
    // Empty alt (decorative) passes; focus outline with compensating ring passes.
    const good = buildHtml('<img src="x.png" alt=""><style>body{background:#fff;color:#000} a:focus{outline:none;box-shadow:0 0 0 2px #fff}</style>');
    assert.equal(good.ok, true, JSON.stringify(good.errors));
    // Tap-target sizing fails the bundle (targets still recorded).
    const small = buildHtml('<style>body{background:#fff;color:#000} button{padding:4px;min-height:20px}</style>');
    assert.equal(small.ok, false, JSON.stringify(small.errors));
    assert.equal(small.checks.premiumLint, false);
    assert.ok(small.errors.some((e) => e.startsWith('premium-lint: tap-target-below-44')), JSON.stringify(small.errors));
    assert.deepEqual(small.premiumScan.targets, [{ selector: 'button', property: 'min-height', px: 20 }]);
    // Direct API: non-interactive small text rules are not tap targets.
    const scan = scanPremiumLint('<style>.hint{min-height:12px}</style><p>hi</p>');
    assert.deepEqual(scan.targets, []);
    assert.deepEqual(scan.failures, []);
  });

  it('premium lint auto-applies the hero visual gate: simulated mockups and non-compliant hero images fail', () => {
    const { scanPremiumLint } = require('../scripts/check-round-bundle');
    const kinds = (html) => scanPremiumLint(html).failures.map((f) => f.kind);
    // Simulated CSS device mockup with no real <img> in the hero: the
    // defect the old lint passed vacuously for ten rounds.
    assert.ok(kinds('<section class="hero"><div class="ba-phone"></div></section>').includes('hero-fake-visual'));
    // Compliant single-file embed: data-URI exempt from srcset, dims
    // reserved, priority fetch, credited provenance.
    assert.deepEqual(
      kinds('<section class="hero"><figure><img src="data:image/webp;base64,AAAA" alt="Technician repairing a phone" width="900" height="1200" fetchpriority="high"><figcaption>Photo credit: X via Pexels</figcaption></figure></section>'),
      [],
    );
    // CSS aspect-ratio reserves layout without width/height attrs.
    assert.deepEqual(
      kinds('<style>.hp img{aspect-ratio:4/5}</style><section class="hero"><div class="hp"><img src="data:image/jpeg;base64,AA" alt="Repair" fetchpriority="high"></div><figcaption>Photo: x</figcaption></section>'),
      [],
    );
    // Bare external hero image: unreserved, no srcset, no priority, no credit.
    const bare = kinds('<section class="hero"><img src="https://images.pexels.com/photos/1/x.jpg" alt="Repair"></section>');
    for (const k of ['hero-img-unreserved-layout', 'hero-img-missing-srcset', 'hero-img-missing-priority', 'hero-img-missing-provenance']) {
      assert.ok(bare.includes(k), `${k} in ${JSON.stringify(bare)}`);
    }
    // Paid-stock preview host auto-rejects even when otherwise compliant.
    assert.ok(kinds('<section class="hero"><img src="https://as1.ftcdn.net/x.jpg" srcset="https://as1.ftcdn.net/x.jpg 800w" alt="Repair" width="10" height="10" fetchpriority="high"><figcaption>Photo: x</figcaption></section>').includes('hero-img-unlicensed-source'));
    // Lazy hero image and empty hero alt fail the gate.
    assert.ok(kinds('<section class="hero"><img src="data:image/jpeg;base64,AA" alt="Repair" width="10" height="10" fetchpriority="high" loading="lazy"><figcaption>Photo: x</figcaption></section>').includes('hero-img-lazy'));
    assert.ok(kinds('<section class="hero"><img src="data:image/jpeg;base64,AA" alt="" width="10" height="10" fetchpriority="high"><figcaption>Photo: x</figcaption></section>').includes('hero-img-missing-alt'));
    // No hero section: hero gate stays out of non-hero surfaces entirely.
    assert.deepEqual(kinds('<img src="x.png" alt="">'), []);
    // Fictional NANP contact numbers (555-01XX) in tel: hrefs fail;
    // a real-format number and a "(555)" input placeholder do not.
    assert.ok(kinds('<a href="tel:+15550123456">Call</a>').includes('placeholder-contact'));
    assert.ok(kinds('<a href="tel:555-0145">Call</a>').includes('placeholder-contact'));
    assert.ok(kinds('<a href="tel:+12125550143">Call</a>').includes('placeholder-contact'));
    assert.deepEqual(kinds('<a href="tel:+15552125555">Call</a>'), []);
    assert.deepEqual(kinds('<input placeholder="(555) 012-3456">'), []);
  });

  it('premium lint Round 11 gate audit: dead mockup CSS, single-file embed, provenance precision, specimen scope', () => {
    const { scanPremiumLint } = require('../scripts/check-round-bundle');
    const kinds = (html, opts) => scanPremiumLint(html, opts).failures.map((f) => f.kind);
    const photo = '<section class="hero"><figure><img src="https://images.unsplash.com/photo-1/x.jpg" srcset="https://images.unsplash.com/photo-1/x.jpg 1200w" alt="Engineer at a lab bench with a laptop" width="1200" height="800" fetchpriority="high"><figcaption>Photo: Unsplash contributor - CC0 (Unsplash License)</figcaption></figure></section>';
    // The delivered Round 11 candidate\'s defect triple, none of which
    // the old lint caught: remote srcset on a single-file surface,
    // generic contributor + CC0 mislabel, dead mockup CSS behind a
    // real photo.
    const defect = scanPremiumLint(`<style>.ba-phone{position:relative}.ba-fixed{color:red}</style>${photo}`, { singleFile: true });
    assert.ok(defect.failures.some((f) => f.kind === 'hero-img-not-embedded'));
    assert.ok(defect.failures.some((f) => f.kind === 'hero-img-provenance-imprecise' && /contributor/.test(f.detail) && /CC0/.test(f.detail)));
    assert.ok(defect.failures.some((f) => f.kind === 'hero-mockup-css-remnant'));
    // Without the singleFile pin the embed rule stays out (external
    // delivery with srcset is compliant); remnant + provenance still fire.
    const unpinned = kinds(`<style>.ba-phone{position:relative}</style>${photo}`);
    assert.ok(!unpinned.includes('hero-img-not-embedded'));
    assert.ok(unpinned.includes('hero-mockup-css-remnant'));
    // Corrected candidate shape passes: embedded data-URI, named
    // photographer, host-correct license, no dead CSS.
    const fixed = '<section class="hero"><figure><img src="data:image/webp;base64,AAAA" alt="Engineer at a lab bench with a laptop" width="1200" height="800" fetchpriority="high"><figcaption>Photo by Jane Doe via Unsplash (Unsplash License)</figcaption></figure></section>';
    assert.deepEqual(kinds(fixed, { singleFile: true }), []);
    // Mockup CSS backed by served markup is the fake-visual failure,
    // not a remnant (no double-report).
    const mockupKinds = kinds('<style>.ba-phone{position:relative}</style><section class="hero"><div class="ba-phone"></div></section>');
    assert.ok(mockupKinds.includes('hero-fake-visual'));
    assert.ok(!mockupKinds.includes('hero-mockup-css-remnant'));
    // Specimen scope: fictional fixture contact downgrades to a
    // warning; ship-grade (unpinned) keeps the hard failure.
    const spec = scanPremiumLint('<a href="tel:+15550123456">Call</a>', { specimen: true });
    assert.deepEqual(spec.failures, []);
    assert.ok((spec.warnings || []).some((w) => w.kind === 'placeholder-contact'));
    assert.ok(kinds('<a href="tel:+15550123456">Call</a>').includes('placeholder-contact'));
    // Dispatch pins land in the manifest.
    const m = initManifest({ startingFile: 'baseline.html', startingData: Buffer.from('<p>x</p>'), specimen: true, singleFile: true });
    assert.equal(m.specimen, true);
    assert.equal(m.singleFile, true);
  });

  it('probe expectations validate recorded values, not just presence (V6)', (t) => {
    const { initManifest, normalizeProbeExpectations } = require('../scripts/check-round-bundle');
    // Dotted-path numeric + string expectations pass against recorded probes.
    const pass = run(t, ({ manifest, disposition }) => {
      disposition.probes[0].output = { bookingTop: 0.48, consoleErrors: 0 };
      manifest.probeExpectations = [
        { id: 'load', field: 'output.bookingTop', op: 'lt', value: 5 },
        { id: 'load', field: 'output.consoleErrors', op: 'eq', value: 0 },
      ];
    });
    assert.equal(pass.ok, true, JSON.stringify(pass.errors));

    // Wrong recorded value fails freshness even though the probe is present.
    const wrong = run(t, ({ manifest }) => {
      manifest.probeExpectations = [{ id: 'load', field: 'output', op: 'eq', value: '1 console error' }];
    });
    assert.equal(wrong.ok, false);
    assert.equal(wrong.checks.freshness, false);
    assert.ok(wrong.errors.some((e) => e.startsWith('probe-expectation: load output expected eq')), JSON.stringify(wrong.errors));

    // The Round 9 P7 shape: pinning the right field exposing a wrong-target value fails.
    const wrongTarget = run(t, ({ manifest, disposition }) => {
      disposition.probes[0].output = { bookingTop: 2595.48 };
      manifest.probeExpectations = [{ id: 'load', field: 'output.bookingTop', op: 'lt', value: 5 }];
    });
    assert.ok(wrongTarget.errors.some((e) => e.startsWith('probe-expectation: load output.bookingTop expected lt 5 got 2595.48')), JSON.stringify(wrongTarget.errors));

    // Missing probe and missing field both fail closed.
    const missingProbe = run(t, ({ manifest }) => {
      manifest.probeExpectations = [{ id: 'nav:instant-arrival', field: 'output.bookingTop', op: 'lt', value: 5 }];
    });
    assert.ok(missingProbe.errors.some((e) => e.startsWith('probe-expectation: nav:instant-arrival probe missing')), JSON.stringify(missingProbe.errors));
    const missingField = run(t, ({ manifest }) => {
      manifest.probeExpectations = [{ id: 'load', field: 'output.bookingTop', op: 'lt', value: 5 }];
    });
    assert.ok(missingField.errors.some((e) => e.startsWith('probe-expectation: load output.bookingTop expected lt 5 got undefined')), JSON.stringify(missingField.errors));

    // Malformed expectations are refused at dispatch time.
    assert.throws(
      () => initManifest({ startingFile: 'b.html', startingData: Buffer.from('x\n'), probeExpectations: [{ id: 'a', field: 'output', op: 'contains', value: 1 }] }),
      /probeExpectations\[0\]/,
    );
    assert.throws(() => normalizeProbeExpectations([{ id: 'a', field: 'output', op: 'gt' }]), /requires a value/);
    assert.deepEqual(normalizeProbeExpectations([{ id: 'a', field: 'output', op: 'exists', value: 9 }]), [{ id: 'a', field: 'output', op: 'exists' }]);
  });

  it('--init --probe-expectations locks validated expectations into the manifest (V6)', (t) => {
    const dir = fs.mkdtempSync(path.join(__dirname, '..', '.tmp-round-bundle-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const src = path.join(dir, 'live.html');
    fs.writeFileSync(src, 'hello\n');
    const expFile = path.join(dir, 'expectations.json');
    fs.writeFileSync(expFile, JSON.stringify([
      { id: 'hero:photo-loaded', field: 'output.naturalWidth', op: 'gt', value: 0 },
      { id: 'load', field: 'output', op: 'exists' },
    ]));
    const folder = path.join(dir, 'round-exp');
    const script = path.join(__dirname, '..', 'scripts', 'check-round-bundle.js');
    const r = spawnSync(process.execPath, [script, '--init', '--starting-file', src, '--final-file', 'index.html', '--test-folder', folder, '--probe-expectations', expFile, '--nonce', 'n6'], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const m = JSON.parse(fs.readFileSync(path.join(folder, 'manifest.json'), 'utf8'));
    assert.deepEqual(m.probeExpectations, [
      { id: 'hero:photo-loaded', field: 'output.naturalWidth', op: 'gt', value: 0 },
      { id: 'load', field: 'output', op: 'exists' },
    ]);
  });

  it('cssContrast fails when the stylesheet scan examines zero pairs (V4)', (t) => {
    const r = run(t, ({ dir, disposition }) => {
      const text = 'plain text, no styles at all\n';
      fs.writeFileSync(path.join(dir, 'index.html'), text);
      disposition.finalSha256 = sha256(Buffer.from(text));
      disposition.captures[0].capturedForSha256 = disposition.finalSha256;
    });
    assert.equal(r.checks.cssContrast, false);
    assert.ok(r.errors.some((e) => e.startsWith('contrast-stylesheet: no opaque')), JSON.stringify(r.errors));
  });

  it('pixel-identical baseline captures warn while hunks are claimed but unmapped to the section (V7)', (t) => {
    const r = run(t, ({ dir, manifest }) => {
      manifest.requiredCaptures[0].baselineFile = 'round-base-375-hero.png';
      fs.writeFileSync(path.join(dir, 'round-base-375-hero.png'), fs.readFileSync(path.join(dir, 'round-375-hero.png')));
    });
    assert.equal(r.visualDiff['round-375-hero.png'].changedFraction, 0);
    assert.deepEqual(r.visualDiff['round-375-hero.png'].mappedVisualHunks, []);
    assert.ok(Array.isArray(r.warnings) && r.warnings.some((w) => w.startsWith('visual-diff-zero: round-375-hero.png')), JSON.stringify(r.warnings));
    assert.equal(r.ok, true, JSON.stringify(r.errors));
  });

  it('pixel-identical capture fails hard when a visual hunk maps to its section (V7 completed)', (t) => {
    const build = (startHeroLine, finalHeroLine, mode) => run(t, ({ dir, manifest, disposition }) => {
      const style = '<style>body{background:#fff;color:#000}</style>';
      const startText = [style, '<main>', '<section class="hero" id="hero">', startHeroLine, '</section>', '</main>'].join('\n') + '\n';
      const finalText = [style, '<main>', '<section class="hero" id="hero">', finalHeroLine, '</section>', '</main>'].join('\n') + '\n';
      fs.writeFileSync(path.join(dir, 'baseline.html'), startText);
      fs.writeFileSync(path.join(dir, 'index.html'), finalText);
      manifest.startingSha256 = sha256(Buffer.from(startText));
      manifest.startingSize = Buffer.from(startText).length;
      disposition.startingSha256 = manifest.startingSha256;
      disposition.finalSha256 = sha256(Buffer.from(finalText));
      disposition.captures[0].capturedForSha256 = disposition.finalSha256;
      disposition.hunks = [{ index: 1, defectId: 'HERO-1' }];
      manifest.requiredCaptures[0].baselineFile = 'round-base-375-hero.png';
      const bytes = mode === 'same'
        ? fs.readFileSync(path.join(dir, 'round-375-hero.png'))
        : solidPng(375, 64);
      fs.writeFileSync(path.join(dir, 'round-base-375-hero.png'), bytes);
    });
    // Visual hero text change + pixel-identical hero capture: hard fail.
    const same = build('<h1>Old headline</h1>', '<h1>New headline</h1>', 'same');
    assert.equal(same.ok, false, JSON.stringify(same.errors));
    assert.equal(same.checks.captures, false);
    assert.equal(same.checks.verdictConsistent, false);
    assert.deepEqual(same.visualDiff['round-375-hero.png'].mappedVisualHunks, [1]);
    assert.ok(same.errors.some((e) => e.startsWith('visual-diff-zero: round-375-hero.png') && e.includes('map to section "hero"')), JSON.stringify(same.errors));
    // Same mapped change with a genuinely changed capture: passes, mapping still recorded.
    const changed = build('<h1>Old headline</h1>', '<h1>New headline</h1>', 'solid');
    assert.equal(changed.ok, true, JSON.stringify(changed.errors));
    assert.ok(changed.visualDiff['round-375-hero.png'].changedFraction > 0);
    assert.deepEqual(changed.visualDiff['round-375-hero.png'].mappedVisualHunks, [1]);
    // Script-only edit inside the hero: behavior hunk, pixels legitimately
    // unchanged — warning-level, not a hard fail.
    const script = build('<script>var a = 1;</script>', '<script>var a = 2;</script>', 'same');
    assert.equal(script.ok, true, JSON.stringify(script.errors));
    assert.deepEqual(script.visualDiff['round-375-hero.png'].mappedVisualHunks, []);
    assert.ok(script.warnings.some((w) => w.startsWith('visual-diff-zero:')), JSON.stringify(script.warnings));
    // Aria-label-only edit inside the hero: non-visual, warning-level.
    const aria = build('<button aria-label="Old">Go</button>', '<button aria-label="New">Go</button>', 'same');
    assert.equal(aria.ok, true, JSON.stringify(aria.errors));
    assert.deepEqual(aria.visualDiff['round-375-hero.png'].mappedVisualHunks, []);
  });

  it('hunk-range and landmark primitives map mechanically (V7 units)', () => {
    const { computeHunkRanges, landmarkRanges, hunkIsVisual } = require('../scripts/check-round-bundle');
    const cases = [
      [['a', 'b', 'c'], ['a', 'B', 'c']],
      [['a', 'b', 'c'], ['a', 'c']],
      [['a', 'c'], ['a', 'b', 'c']],
      [['x'], ['y']],
      [[], ['n1']],
      [['n1'], []],
    ];
    for (const [a, b] of cases) {
      const ranges = computeHunkRanges(a, b);
      assert.equal(ranges.length, computeHunks(a, b), JSON.stringify([a, b]));
      assert.equal(ranges[0].index, 1);
    }
    const landmarks = landmarkRanges([
      '<main>',
      '<section class="hero" id="hero">',
      '<footer class="review-meta">x</footer>',
      '</section>',
      '</main>',
      '<footer class="site-footer">foot</footer>',
    ]);
    const hero = landmarks.find((l) => l.names.has('hero'));
    assert.ok(hero && hero.start === 2 && hero.end === 4);
    const nestedFooter = landmarks.find((l) => l.names.has('review-meta'));
    assert.equal(nestedFooter.names.has('footer'), false, 'nested landmark gets no bare tag alias');
    const siteFooter = landmarks.find((l) => l.names.has('site-footer'));
    assert.equal(siteFooter.names.has('footer'), true, 'outermost landmark keeps its tag alias');
    assert.equal(hunkIsVisual({ deleted: ['<h1>Old</h1>'], added: ['<h1>New</h1>'] }), true);
    assert.equal(hunkIsVisual({ deleted: ['<div class="a">x</div>'], added: ['<div class="b">x</div>'] }), true);
    assert.equal(hunkIsVisual({ deleted: ['<script>var a=1</script>'], added: ['<script>var a=2</script>'] }), false);
    assert.equal(hunkIsVisual({ deleted: ['<button aria-label="Old">Go</button>'], added: ['<button aria-label="New">Go</button>'] }), false);
    assert.equal(hunkIsVisual({ deleted: ['<a href="#a">Go</a>'], added: ['<a href="#b">Go</a>'] }), false);
  });

  it('intent pinned at dispatch constrains the build: pair validation + hero action (V14)', (t) => {
    const { scanPremiumLint, initManifest, checkBundle } = require('../scripts/check-round-bundle');
    const kinds = (html, opts) => scanPremiumLint(html, opts).failures.map((f) => f.kind);
    const heroBtn = '<section class="hero"><h1>Hi</h1><a class="btn btn-glow" href="#booking">Book</a></section>';
    // Pinned intent requires a primary hero action.
    assert.ok(kinds('<section class="hero"><h1>Hi</h1><a class="hero-estimate" href="#x">maybe</a></section>', { intent: 'booking' }).includes('hero-intent-cta-missing'));
    assert.deepEqual(kinds(heroBtn, { intent: 'booking', heroArchetype: 'local-service' }).filter((k) => k.startsWith('intent') || k === 'hero-intent-cta-missing'), []);
    assert.deepEqual(kinds('<section class="hero"><button type="button">Call</button></section>', { intent: 'call', heroArchetype: 'typography' }), []);
    // Pair validation: trial intent on a local-service (booking) surface fails.
    assert.ok(kinds(heroBtn, { intent: 'trial', heroArchetype: 'local-service' }).includes('intent-archetype-mismatch'));
    assert.ok(kinds(heroBtn, { intent: 'purchase', heroArchetype: 'saas' }).includes('intent-archetype-mismatch'));
    assert.ok(kinds('<p>x</p>', { intent: 'Bad Intent' }).includes('intent-unknown'));
    assert.deepEqual(kinds('<section class="hero"><a class="btn" href="#donate">Donate</a></section>', { intent: 'donate', heroArchetype: 'nonprofit' }), [], 'custom intent/archetype slugs pass when coherent');
    assert.ok(kinds('<p>x</p>', { intent: 'booking' }).includes('hero-section-missing'), 'intent alone also requires the hero section');

    // Dispatch-time validation: unknown intent and mismatched pairs refuse init.
    assert.throws(
      () => initManifest({ startingFile: 'b.html', startingData: Buffer.from('x\n'), intent: 'Bad Intent' }),
      /intent must be a slug/,
    );
    const custom = initManifest({ startingFile: 'b.html', startingData: Buffer.from('x\n'), intent: 'donate', heroArchetype: 'nonprofit' });
    assert.equal(custom.intent, 'donate');
    assert.equal(custom.heroArchetype, 'nonprofit');
    assert.throws(
      () => initManifest({ startingFile: 'b.html', startingData: Buffer.from('x\n'), intent: 'trial', heroArchetype: 'local-service' }),
      /does not match heroArchetype/,
    );
    const paired = initManifest({ startingFile: 'b.html', startingData: Buffer.from('x\n'), intent: 'booking', heroArchetype: 'local-service' });
    assert.equal(paired.intent, 'booking');
    assert.equal(paired.heroArchetype, 'local-service');

    // Bundle level: a hand-edited mismatched pair in the manifest fails premium lint.
    const mismatch = run(t, ({ manifest }) => { manifest.heroArchetype = 'saas'; manifest.intent = 'booking'; });
    assert.equal(mismatch.checks.premiumLint, false);
    assert.ok(mismatch.errors.some((e) => e.startsWith('premium-lint: intent-archetype-mismatch')), JSON.stringify(mismatch.errors));

    // Bundle level: coherent pair + compliant local-service hero (photo + CTA) passes lint.
    const compliant = run(t, ({ dir, manifest, disposition }) => {
      manifest.heroArchetype = 'local-service';
      manifest.intent = 'booking';
      const text = '<style>body{background:#fff;color:#000}</style>\n<section class="hero"><figure><img src="data:image/webp;base64,AAAA" alt="Technician repairing a phone" width="900" height="1200" fetchpriority="high"><figcaption>Photo credit: X via Pexels</figcaption></figure><a class="btn btn-glow" href="#booking">Book a repair</a></section>\n';
      fs.writeFileSync(path.join(dir, 'index.html'), text);
      disposition.finalSha256 = sha256(Buffer.from(text));
      disposition.captures[0].capturedForSha256 = disposition.finalSha256;
    });
    assert.equal(compliant.checks.premiumLint, true, JSON.stringify(compliant.errors));
    assert.equal(typeof checkBundle, 'function');

    // CLI: --intent locks with its archetype; a mismatched pair exits 2.
    const dir = fs.mkdtempSync(path.join(__dirname, '..', '.tmp-round-bundle-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const src = path.join(dir, 'live.html');
    fs.writeFileSync(src, 'hello\n');
    const script = path.join(__dirname, '..', 'scripts', 'check-round-bundle.js');
    const ok = spawnSync(process.execPath, [script, '--init', '--starting-file', src, '--test-folder', path.join(dir, 'round-intent'), '--hero-archetype', 'local-service', '--intent', 'booking', '--nonce', 'n8'], { encoding: 'utf8' });
    assert.equal(ok.status, 0, ok.stdout + ok.stderr);
    const locked = JSON.parse(fs.readFileSync(path.join(dir, 'round-intent', 'manifest.json'), 'utf8'));
    assert.equal(locked.intent, 'booking');
    assert.equal(locked.heroArchetype, 'local-service');
    const bogus = spawnSync(process.execPath, [script, '--init', '--starting-file', src, '--test-folder', path.join(dir, 'round-badpair'), '--hero-archetype', 'local-service', '--intent', 'trial'], { encoding: 'utf8' });
    assert.equal(bogus.status, 2, bogus.stdout + bogus.stderr);
    assert.ok(JSON.parse(bogus.stdout).errors.some((e) => e.startsWith('init-invalid: intent')), bogus.stdout);
  });

  it('hero archetype pinned at dispatch enforces the business-model visual (V13)', (t) => {
    const { scanPremiumLint, initManifest } = require('../scripts/check-round-bundle');
    const kinds = (html, archetype) => scanPremiumLint(html, { heroArchetype: archetype }).failures.map((f) => f.kind);
    const compliantImg = '<img src="data:image/webp;base64,AAAA" alt="Technician repairing a phone" width="900" height="1200" fetchpriority="high">';
    // Local-service/ecommerce heroes require a real photograph.
    assert.ok(kinds('<section class="hero"><h1>Hi</h1></section>', 'local-service').includes('hero-archetype-visual-missing'));
    assert.ok(kinds('<section class="hero"><h1>Hi</h1></section>', 'ecommerce').includes('hero-archetype-visual-missing'));
    assert.deepEqual(kinds(`<section class="hero"><figure>${compliantImg}<figcaption>Photo credit: X via Pexels</figcaption></figure></section>`, 'local-service'), []);
    // Typography-first needs no photograph; SaaS may frame a real-UI screenshot.
    assert.deepEqual(kinds('<section class="hero"><h1>Hi</h1></section>', 'typography'), []);
    assert.deepEqual(kinds(`<section class="hero"><div class="device-frame">${compliantImg}<figcaption>Photo: x</figcaption></div></section>`, 'saas'), []);
    // Pinned archetype with no hero section, and unknown archetypes, fail closed.
    assert.ok(kinds('<p>hi</p>', 'saas').includes('hero-section-missing'));
    assert.ok(kinds('<p>hi</p>', 'Bad Archetype').includes('hero-archetype-unknown'));
    // Custom slugs for future models/intents are permitted (no codified pair check).
    assert.deepEqual(kinds('<section class="hero"><h1>Hi</h1><a class="btn" href="#donate">Donate</a></section>', 'nonprofit'), [], 'custom archetype slug carries no codified visual rule');
    assert.deepEqual(kinds('<p>hi</p>'), [], 'unpinned stays backward compatible');

    // Dispatch-time validation.
    assert.throws(
      () => initManifest({ startingFile: 'b.html', startingData: Buffer.from('x\n'), heroArchetype: 'Bad Archetype' }),
      /heroArchetype must be a slug/,
    );
    const m = initManifest({ startingFile: 'b.html', startingData: Buffer.from('x\n'), heroArchetype: 'local-service' });
    assert.equal(m.heroArchetype, 'local-service');

    // Bundle level: pinning local-service on the default (section-less,
    // image-less) fixture fails premium lint; a compliant hero photo passes it.
    const pinned = run(t, ({ manifest }) => { manifest.heroArchetype = 'local-service'; });
    assert.equal(pinned.checks.premiumLint, false);
    assert.ok(pinned.errors.some((e) => e.startsWith('premium-lint: hero-section-missing')), JSON.stringify(pinned.errors));
    const compliant = run(t, ({ dir, manifest, disposition }) => {
      manifest.heroArchetype = 'local-service';
      const text = `<style>body{background:#fff;color:#000}</style>\n<section class="hero"><figure>${compliantImg}<figcaption>Photo credit: X via Pexels</figcaption></figure></section>\n`;
      fs.writeFileSync(path.join(dir, 'index.html'), text);
      disposition.finalSha256 = sha256(Buffer.from(text));
      disposition.captures[0].capturedForSha256 = disposition.finalSha256;
    });
    assert.equal(compliant.checks.premiumLint, true, JSON.stringify(compliant.errors));

    // CLI: --hero-archetype locks into the manifest; an invalid value exits 2.
    const dir = fs.mkdtempSync(path.join(__dirname, '..', '.tmp-round-bundle-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const src = path.join(dir, 'live.html');
    fs.writeFileSync(src, 'hello\n');
    const script = path.join(__dirname, '..', 'scripts', 'check-round-bundle.js');
    const ok = spawnSync(process.execPath, [script, '--init', '--starting-file', src, '--test-folder', path.join(dir, 'round-arch'), '--hero-archetype', 'local-service', '--nonce', 'n7'], { encoding: 'utf8' });
    assert.equal(ok.status, 0, ok.stdout + ok.stderr);
    assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'round-arch', 'manifest.json'), 'utf8')).heroArchetype, 'local-service');
    const bogus = spawnSync(process.execPath, [script, '--init', '--starting-file', src, '--test-folder', path.join(dir, 'round-bogus'), '--hero-archetype', 'Bad Archetype'], { encoding: 'utf8' });
    assert.equal(bogus.status, 2, bogus.stdout + bogus.stderr);
    assert.ok(JSON.parse(bogus.stdout).errors.some((e) => e.startsWith('init-invalid: heroArchetype')), bogus.stdout);
  });

  it('probes pinned in the manifest at --init are required (probe-missing fails closed)', (t) => {
    const missing = run(t, ({ manifest, disposition }) => {
      manifest.requiredProbes = ['load', 'contrast:faint-text', 'nav:instant-arrival'];
    });
    assert.equal(missing.ok, false);
    assert.ok(missing.errors.some((e) => e.startsWith('probe-missing: contrast:faint-text')), JSON.stringify(missing.errors));
    assert.ok(missing.errors.some((e) => e.startsWith('probe-missing: nav:instant-arrival')), JSON.stringify(missing.errors));
    const satisfied = run(t, ({ manifest, disposition }) => {
      manifest.requiredProbes = ['load'];
    });
    assert.equal(satisfied.ok, true, JSON.stringify(satisfied.errors));
    const m = initManifest({
      startingFile: 'b.html', startingData: Buffer.from('x\n'), finalFile: 'index.html',
      captureWidths: [375], captureSections: ['hero'], capturePrefix: 'round', nonce: 'n2',
      requiredProbes: [' load ', 'nav:instant-arrival'],
    });
    assert.deepEqual(m.requiredProbes, ['load', 'nav:instant-arrival']);
    const bare = initManifest({
      startingFile: 'b.html', startingData: Buffer.from('x\n'), finalFile: 'index.html', nonce: 'n3',
    });
    assert.equal('requiredProbes' in bare, false);
  });

  it('--build-report refuses an ACCEPT verdict while captures are missing', (t) => {
    const { buildReport } = require('../scripts/check-round-bundle');
    const dir = fs.mkdtempSync(path.join(__dirname, '..', '.tmp-round-bundle-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    fs.writeFileSync(path.join(dir, 'baseline.html'), 'x\n');
    fs.writeFileSync(path.join(dir, 'index.html'), 'x\n');
    const manifest = initManifest({
      startingFile: 'baseline.html', startingData: Buffer.from('x\n'), finalFile: 'index.html',
      captureWidths: [375], captureSections: ['hero'], capturePrefix: 'round', nonce: 'guardnonce',
    });
    fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2));
    const r = buildReport({ manifestPath: 'manifest.json', baseDir: dir, verdict: 'accept' });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.startsWith('verdict-over-incomplete-bundle')), JSON.stringify(r.errors));
    assert.equal(fs.existsSync(path.join(dir, 'report.md')), false);
  });

  it('--build-report marks every computed hunk UNMAPPED for edit rounds', (t) => {
    const { buildReport } = require('../scripts/check-round-bundle');
    const dir = fs.mkdtempSync(path.join(__dirname, '..', '.tmp-round-bundle-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    fs.writeFileSync(path.join(dir, 'baseline.html'), 'a\nb\nc\n');
    fs.writeFileSync(path.join(dir, 'index.html'), 'a\nB-changed\nc\n');
    const manifest = initManifest({
      startingFile: 'baseline.html', startingData: Buffer.from('a\nb\nc\n'), finalFile: 'index.html',
      captureWidths: [375], captureSections: ['hero'], capturePrefix: 'round', nonce: 'editscaffold',
    });
    fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2));
    const r = buildReport({ manifestPath: 'manifest.json', baseDir: dir });
    assert.equal(r.ok, true, JSON.stringify(r.errors));
    assert.equal(r.hunks, 1);
    assert.deepEqual(r.missingCaptures, ['round-375-hero.png']);
    const { disposition } = require('../scripts/check-round-bundle').parseDisposition(fs.readFileSync(path.join(dir, 'report.md'), 'utf8'));
    assert.deepEqual(disposition.hunks, [{ index: 1, defectId: 'UNMAPPED' }]);
    assert.equal(disposition.verdict, 'pending');
  });

  it('computeHunks counts coalesced edit groups', () => {
    assert.equal(computeHunks(['a'], ['a']), 0);
    assert.equal(computeHunks(['a', 'b', 'c'], ['a', 'B', 'c']), 1);
    assert.equal(computeHunks(['a', 'b', 'c', 'd', 'e'], ['A', 'b', 'c', 'd', 'E']), 2);
  });
});

describe('check-round-bundle: identity failures fail closed', () => {
  it('disposition starting hash != disk (wrong-baseline round)', (t) => {
    const r = run(t, ({ disposition }) => { disposition.startingSha256 = 'c'.repeat(64); });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.startsWith('disposition-start-hash-mismatch')));
    assert.ok(r.errors.some((e) => e.startsWith('verdict-over-failed-bundle')));
  });

  it('manifest starting hash != disk baseline file', (t) => {
    const r = run(t, ({ manifest }) => { manifest.startingSha256 = 'd'.repeat(64); });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.startsWith('starting-hash-mismatch')));
  });

  it('evidence resolving outside the test folder fails closed (bundle-escape)', (t) => {
    const r = run(t, ({ dir, manifest }) => {
      manifest.startingFile = path.join(dir, '..', 'package.json');
    });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.startsWith('bundle-escape: startingFile')), JSON.stringify(r.errors));
  });

  it('prose-only report without structured block cannot pass', (t) => {
    const r = run(t, ({ disposition }) => { delete disposition.hunks; });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.startsWith('hunk-map-count') || e.startsWith('change-map-missing')));
  });
});

describe('check-round-bundle: change-map failures fail closed', () => {
  it('missing hunk row (unmapped actual change)', (t) => {
    const r = run(t, ({ disposition }) => { disposition.hunks = disposition.hunks.slice(0, 1); });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.startsWith('hunk-map-count')));
    assert.ok(r.errors.some((e) => e.startsWith('hunk-unmapped-index: 2')));
  });

  it('empty defectId is unmapped', (t) => {
    const r = run(t, ({ disposition }) => { disposition.hunks[1].defectId = ''; });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.startsWith('hunk-unmapped:')));
  });

  it('duplicate hunk index fails', (t) => {
    const r = run(t, ({ disposition }) => { disposition.hunks[1].index = 1; });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.startsWith('hunk-map-duplicate-index')));
  });
});

describe('check-round-bundle: capture failures fail closed', () => {
  it('missing capture file', (t) => {
    const r = run(t, ({ dir }) => fs.rmSync(path.join(dir, 'round-375-hero.png')));
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.startsWith('capture-missing')));
  });

  it('PNG width mismatch vs manifest viewport', (t) => {
    const r = run(t, ({ dir }) => fs.writeFileSync(path.join(dir, 'round-375-hero.png'), pngBuffer(800)));
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.startsWith('capture-width-mismatch')));
  });

  it('byte-identical captures for distinct sections (dead-server error pages)', (t) => {
    const r = run(t, ({ dir, manifest, disposition, finalHash }) => {
      manifest.requiredCaptures.push({ file: 'round-375-faq.png', width: 375, section: 'faq' });
      disposition.captures.push({ file: 'round-375-faq.png', width: 375, capturedForSha256: finalHash });
      fs.copyFileSync(path.join(dir, 'round-375-hero.png'), path.join(dir, 'round-375-faq.png'));
    });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.startsWith('capture-duplicate-content')), JSON.stringify(r.errors));
  });

  it('declared baseline pair listed as extra does not trip duplicate-content (verification-only seam)', (t) => {
    // Round 9: starting==final, so each baseline/candidate pair is
    // legitimately byte-identical. Older scaffolds listed the baseline
    // PNG among disposition captures; the checker must not group it
    // with candidates (the pair block validates it instead).
    const r = run(t, ({ dir, manifest, disposition, finalHash }) => {
      manifest.requiredCaptures[0].baselineFile = 'round-base-375-hero.png';
      fs.writeFileSync(path.join(dir, 'round-base-375-hero.png'), fs.readFileSync(path.join(dir, 'round-375-hero.png')));
      disposition.captures.push({ file: 'round-base-375-hero.png', width: 375, capturedForSha256: finalHash });
    });
    assert.equal(r.ok, true, JSON.stringify(r.errors));
    assert.equal(r.visualDiff['round-375-hero.png'].changedFraction, 0);
  });

  it('--build-report excludes declared baseline PNGs from disposition extras', (t) => {
    const { buildReport } = require('../scripts/check-round-bundle');
    const dir = fs.mkdtempSync(path.join(__dirname, '..', '.tmp-round-bundle-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const text = 'same\n';
    fs.writeFileSync(path.join(dir, 'baseline.html'), text);
    fs.writeFileSync(path.join(dir, 'index.html'), text);
    const manifest = initManifest({
      startingFile: 'baseline.html', startingData: Buffer.from(text), finalFile: 'index.html',
      captureWidths: [375], captureSections: ['hero'], capturePrefix: 'round9', nonce: 'n', baselineCaptures: true,
    });
    fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest));
    fs.writeFileSync(path.join(dir, 'round9-375-hero.png'), pngBuffer(375));
    fs.writeFileSync(path.join(dir, 'round9-base-375-hero.png'), pngBuffer(375));
    const r = buildReport({ manifestPath: path.join(dir, 'manifest.json'), baseDir: dir, verdict: 'accept' });
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.equal(r.extras, 0);
    const reportText = fs.readFileSync(path.join(dir, 'report.md'), 'utf8');
    assert.ok(!reportText.includes('round9-base-375-hero.png'), 'baseline seam leaked into disposition captures');
  });

  it('blank/error-page diversity signature fails even with unique bytes', (t) => {
    const r = run(t, ({ dir }) => {
      fs.writeFileSync(path.join(dir, 'round-375-hero.png'), solidPng(375, 64));
    });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.startsWith('capture-content-suspect')), JSON.stringify(r.errors));
  });

  it('listed extra capture that is missing fails closed', (t) => {
    const r = run(t, ({ disposition, finalHash }) => {
      disposition.captures.push({ file: 'round-999-extra.png', width: 999, capturedForSha256: finalHash });
    });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.startsWith('capture-missing: round-999-extra.png')), JSON.stringify(r.errors));
  });

  it('listed extra blank capture fails closed', (t) => {
    const r = run(t, ({ dir, disposition, finalHash }) => {
      fs.writeFileSync(path.join(dir, 'round-375-extra.png'), solidPng(375, 64));
      disposition.captures.push({ file: 'round-375-extra.png', width: 375, capturedForSha256: finalHash });
    });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.startsWith('capture-content-suspect') && e.includes('round-375-extra.png')), JSON.stringify(r.errors));
  });

  it('pngColorStats separates gradient content from a solid frame', () => {
    const rich = pngColorStats(pngBuffer(375));
    assert.ok(rich.distinct >= 500 && rich.dominantShare < 0.85, JSON.stringify(rich));
    const flat = pngColorStats(solidPng(375, 64));
    assert.equal(flat.distinct, 1);
    assert.ok(flat.dominantShare > 0.99);
  });

  it('capture bound to a different html hash (pre-edit capture)', (t) => {
    const r = run(t, ({ disposition }) => { disposition.captures[0].capturedForSha256 = 'e'.repeat(64); });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.startsWith('capture-unbound')));
  });
});

describe('check-round-bundle: recycled evidence fails closed', () => {
  it('DTSTAMP token repeated from previous round report', (t) => {
    const r = run(t, ({ extra }) => {
      extra.reportSuffix = 'ICS probe: DTSTART:20261231T043318Z';
      extra.previousText = 'Previous round ICS probe: DTSTART:20261231T043318Z';
    });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.startsWith('recycled-dtstamp')));
  });

  it('probe with stale/missing round nonce', (t) => {
    const r = run(t, ({ disposition }) => { disposition.probes[0].nonce = 'oldnonce'; });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.startsWith('probe-stale-nonce')));
  });

  it('probe without observedAt timestamp', (t) => {
    const r = run(t, ({ disposition }) => { delete disposition.probes[0].observedAt; });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.startsWith('probe-timestamp-missing')));
  });
});

describe('input size caps (defect-free pass)', () => {
  const { readCapped, MAX_TEXT_BYTES } = require('../scripts/check-round-bundle');
  const tmp = (t) => {
    const dir = fs.mkdtempSync(path.join(__dirname, '..', '.tmp-round-bundle-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    return dir;
  };
  it('readCapped fails closed before allocating oversize input', (t) => {
    const dir = tmp(t);
    const big = path.join(dir, 'big.txt');
    fs.writeFileSync(big, Buffer.alloc(64));
    assert.throws(() => readCapped(big, 32), (e) => e.code === 'FILE_TOO_LARGE');
    assert.equal(readCapped(big, MAX_TEXT_BYTES).length, 64);
  });
  it('oversize manifest fails closed as manifest-unreadable, not a crash', (t) => {
    const dir = tmp(t);
    fs.writeFileSync(path.join(dir, 'manifest.json'), Buffer.alloc(MAX_TEXT_BYTES + 1, 0x78));
    fs.writeFileSync(path.join(dir, 'report.md'), '# R\n');
    const r = checkBundle({ manifestPath: 'manifest.json', reportPath: 'report.md', baseDir: dir });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.startsWith('manifest-unreadable') && /file too large/i.test(e)), JSON.stringify(r.errors));
  });
  it('oversize report fails closed as report-unreadable', (t) => {
    const dir = tmp(t);
    fs.writeFileSync(path.join(dir, 'manifest.json'), '{}');
    fs.writeFileSync(path.join(dir, 'report.md'), Buffer.alloc(MAX_TEXT_BYTES + 1, 0x79));
    const r = checkBundle({ manifestPath: 'manifest.json', reportPath: 'report.md', baseDir: dir });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.startsWith('report-unreadable') && /file too large/i.test(e)), JSON.stringify(r.errors.slice(0, 4)));
  });
  it('oversize probe log degrades to a warning in buildReport, never a throw', (t) => {
    const dir = tmp(t);
    const text = '<html><body>hi</body></html>\n';
    fs.writeFileSync(path.join(dir, 'baseline.html'), text);
    fs.writeFileSync(path.join(dir, 'index.html'), text);
    const manifest = initManifest({
      startingFile: 'baseline.html', startingData: Buffer.from(text), finalFile: 'index.html',
      captureWidths: [375], captureSections: ['hero'], capturePrefix: 'round', nonce: 'capnonce',
    });
    fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest));
    fs.writeFileSync(path.join(dir, 'probe-log.json'), Buffer.alloc(MAX_TEXT_BYTES + 1, 0x7a));
    const { buildReport } = require('../scripts/check-round-bundle');
    const r = buildReport({ manifestPath: path.join(dir, 'manifest.json'), baseDir: dir });
    assert.ok(r.warnings.some((w) => w.startsWith('probe-log-invalid') && /file too large/i.test(w)), JSON.stringify(r.warnings));
  });
});

describe('symlink containment (audit pass 2027-01-01)', () => {
  const tmpRoot = (t) => {
    const dir = fs.mkdtempSync(path.join(__dirname, '..', '.tmp-round-bundle-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    return dir;
  };
  const trySymlink = (t, target, link) => {
    // The contained suite denies fs.symlinkSync (ERR_ACCESS_DENIED under
    // --permission); fall back to an uncontained child (the suite target
    // grants --allow-child-process), mirroring the shim-test pattern.
    const type = process.platform === 'win32' && fs.statSync(target).isDirectory() ? 'junction' : 'file';
    try { fs.symlinkSync(target, link, type); return true; } catch { /* contained: use child */ }
    const code = `require('fs').symlinkSync(${JSON.stringify(target)}, ${JSON.stringify(link)}, ${JSON.stringify(type)})`;
    // Node propagates the parent permission model to children, and the
    // symlink API requires FULL fs grants — widen explicitly for this
    // disposable child only (same pattern as the shim test's --allow-net).
    const r = spawnSync(process.execPath, ['--allow-fs-read=*', '--allow-fs-write=*', '-e', code], { encoding: 'utf8' });
    if (r.status === 0 && fs.existsSync(link)) return true;
    t.skip(`symlink unavailable here: ${(r.stderr || '').slice(0, 160)}`);
    return false;
  };

  it('a symlinked startingFile resolving outside the bundle fails bundle-escape', (t) => {
    const root = tmpRoot(t);
    const bundle = path.join(root, 'bundle');
    fs.mkdirSync(bundle);
    const outside = path.join(root, 'outside.html');
    const html = '<html><body>outside</body></html>\n';
    fs.writeFileSync(outside, html);
    fs.writeFileSync(path.join(bundle, 'index.html'), html);
    if (!trySymlink(t, outside, path.join(bundle, 'link.html'))) return;
    const manifest = initManifest({
      startingFile: 'link.html', startingData: Buffer.from(html), finalFile: 'index.html',
      captureWidths: [375], captureSections: ['hero'], capturePrefix: 'round', nonce: 'symnonce',
    });
    fs.writeFileSync(path.join(bundle, 'manifest.json'), JSON.stringify(manifest));
    fs.writeFileSync(path.join(bundle, 'report.md'), '# R\n(no disposition needed for the escape assertion)\n');
    const r = checkBundle({ manifestPath: 'manifest.json', reportPath: 'report.md', baseDir: bundle });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.startsWith('bundle-escape: startingFile')), JSON.stringify(r.errors));
  });

  it('buildReport refuses a manifest whose startingFile escapes the bundle', (t) => {
    const { buildReport } = require('../scripts/check-round-bundle');
    const root = tmpRoot(t);
    const bundle = path.join(root, 'bundle');
    fs.mkdirSync(bundle);
    const html = '<html><body>x</body></html>\n';
    fs.writeFileSync(path.join(root, 'outside.html'), html);
    fs.writeFileSync(path.join(bundle, 'index.html'), html);
    const manifest = initManifest({
      startingFile: '../outside.html', startingData: Buffer.from(html), finalFile: 'index.html',
      captureWidths: [375], captureSections: ['hero'], capturePrefix: 'round', nonce: 'escnonce',
    });
    fs.writeFileSync(path.join(bundle, 'manifest.json'), JSON.stringify(manifest));
    const r = buildReport({ manifestPath: path.join(bundle, 'manifest.json'), baseDir: bundle });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.startsWith('bundle-escape: startingFile')), JSON.stringify(r.errors));
  });

  it('buildReport refuses --out through a symlinked directory', (t) => {
    const { buildReport } = require('../scripts/check-round-bundle');
    const root = tmpRoot(t);
    const bundle = path.join(root, 'bundle');
    const outsideDir = path.join(root, 'outside-dir');
    fs.mkdirSync(bundle);
    fs.mkdirSync(outsideDir);
    const html = '<html><body>x</body></html>\n';
    fs.writeFileSync(path.join(bundle, 'baseline.html'), html);
    fs.writeFileSync(path.join(bundle, 'index.html'), html);
    if (!trySymlink(t, outsideDir, path.join(bundle, 'outlink'))) return;
    const manifest = initManifest({
      startingFile: 'baseline.html', startingData: Buffer.from(html), finalFile: 'index.html',
      captureWidths: [375], captureSections: ['hero'], capturePrefix: 'round', nonce: 'outnonce',
    });
    fs.writeFileSync(path.join(bundle, 'manifest.json'), JSON.stringify(manifest));
    const r = buildReport({ manifestPath: path.join(bundle, 'manifest.json'), baseDir: bundle, outPath: 'outlink/report.md' });
    assert.equal(r.ok, false, JSON.stringify(r));
    assert.ok(r.errors.some((e) => e.startsWith('report-outside-test-folder')), JSON.stringify(r.errors));
    assert.ok(!fs.existsSync(path.join(outsideDir, 'report.md')), 'nothing written outside the bundle');
  });
});

describe('computeHunks complexity bound (audit pass 2027-01-01)', () => {
  // Reference: the original unbounded LCS implementation, kept here
  // to pin that the bounded version agrees wherever it is exact.
  function referenceHunks(aLines, bLines) {
    const n = aLines.length;
    const m = bLines.length;
    const width = m + 1;
    const dp = new Uint32Array((n + 1) * width);
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        dp[i * width + j] = aLines[i] === bLines[j]
          ? dp[(i + 1) * width + (j + 1)] + 1
          : Math.max(dp[(i + 1) * width + j], dp[i * width + (j + 1)]);
      }
    }
    const ops = [];
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
      if (aLines[i] === bLines[j]) { ops.push(0); i++; j++; }
      else if (dp[(i + 1) * width + j] >= dp[i * width + (j + 1)]) { ops.push(-1); i++; }
      else { ops.push(1); j++; }
    }
    while (i < n) { ops.push(-1); i++; }
    while (j < m) { ops.push(1); j++; }
    let hunks = 0;
    let inHunk = false;
    for (const op of ops) {
      if (op === 0) inHunk = false;
      else if (!inHunk) { hunks++; inHunk = true; }
    }
    return hunks;
  }

  it('prefix trim is exact: seeded fuzz agrees with the reference implementation', () => {
    let seed = 424242;
    const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
    const alpha = ['a', 'b', 'c'];
    for (let t = 0; t < 3000; t++) {
      const a = Array.from({ length: Math.floor(rnd() * 10) }, () => alpha[Math.floor(rnd() * 3)]);
      const b = a.slice();
      const edits = Math.floor(rnd() * 4);
      for (let e = 0; e < edits; e++) {
        const op = Math.floor(rnd() * 3);
        const pos = Math.floor(rnd() * (b.length + 1));
        if (op === 0) b.splice(pos, 0, alpha[Math.floor(rnd() * 3)]);
        else if (op === 1 && b.length) b.splice(Math.min(pos, b.length - 1), 1);
        else if (b.length) b[Math.min(pos, b.length - 1)] = alpha[Math.floor(rnd() * 3)];
      }
      assert.equal(computeHunks(a, b), referenceHunks(a, b), `case ${t}: ${JSON.stringify(a)} -> ${JSON.stringify(b)}`);
    }
  });

  it('huge file with a localized middle edit stays gradable (prefix tier)', () => {
    const a = Array.from({ length: 200000 }, (_, i) => `line-${i}`);
    const b = a.slice();
    b[100000] = 'edited';
    assert.equal(computeHunks(a, b), 1);
  });

  it('huge file with an early edit and identical tail stays gradable (suffix tier)', () => {
    const a = Array.from({ length: 20000 }, (_, i) => `line-${i}`);
    const b = a.slice();
    b[2] = 'edited';
    assert.equal(computeHunks(a, b), 1);
  });

  it('permuted huge inputs fail closed with DIFF_TOO_LARGE instead of allocating the DP table', () => {
    const a = Array.from({ length: 9000 }, (_, i) => `line-${i}`);
    const b = a.slice().reverse();
    assert.throws(() => computeHunks(a, b), (e) => e.code === 'DIFF_TOO_LARGE');
  });

  it('checkBundle surfaces diff-too-large and fails the diff map closed', (t) => {
    const startText = Array.from({ length: 9000 }, (_, i) => `line-${i}`).join('\n') + '\n';
    const finalText = startText.split('\n').reverse().join('\n');
    const r = run(t, ({ dir, manifest, disposition }) => {
      fs.writeFileSync(path.join(dir, 'baseline.html'), startText);
      fs.writeFileSync(path.join(dir, 'index.html'), finalText);
      manifest.startingSha256 = sha256(Buffer.from(startText));
      disposition.startingSha256 = manifest.startingSha256;
      disposition.finalSha256 = sha256(Buffer.from(finalText));
      disposition.captures[0].capturedForSha256 = disposition.finalSha256;
    });
    assert.equal(r.ok, false);
    assert.equal(r.checks.diffMap, false);
    assert.ok(r.errors.some((e) => e.startsWith('diff-too-large')), JSON.stringify(r.errors));
  });
});

describe('checker scans: linear-time behaviour (audit pass 2027-01-01)', () => {
  it('pinned semantics preserved: contrast failure, token pairs, premium lint', () => {
    const c = scanStylesheetContrast('<style>body{background:#fff} .x{color:#777;background:#fff}</style>');
    assert.deepEqual(c.failures, [{ selector: '.x', fg: '#777', bg: '#fff', ratio: 4.48, threshold: 4.5, fontSizePx: null }]);
    // Quirk preserved: a body background without a trailing ';' runs
    // past '}' in the original pattern, so no base token is found.
    assert.deepEqual(scanStylesheetContrast('<style>body{background:#fff} .x{color:#000;background:#fff}</style>').tokenPairs, []);
    assert.deepEqual(
      scanStylesheetContrast('<style>:root{--ink:#111111} body{background:#fff;} .x{color:#000;background:#fff}</style>').tokenPairs,
      [{ token: '--ink', on: '#fff', ratio: 18.88, passesAA: true }],
    );
    const p = scanPremiumLint('<img src=x><style>a:focus{outline:none} button{min-height:20px}</style>');
    assert.deepEqual(p.failures, [
      { kind: 'img-missing-alt', detail: '<img src=x>' },
      { kind: 'focus-outline-none', detail: 'a:focus' },
      { kind: 'tap-target-below-44', detail: 'button min-height 20px' },
    ]);
    assert.deepEqual(p.targets, [{ selector: 'button', property: 'min-height', px: 20 }]);
  });

  it('brace-free 200k-line text scans empty without quadratic blow-up', () => {
    // The original rule regex needed ~6 s per scan at 9k lines and
    // ~33 s at 20k (quadratic retry); at 200k lines it would stall
    // the suite for the better part of an hour. Completion here is
    // the regression guard; results must be empty.
    const big = Array.from({ length: 200000 }, (_, i) => `line-${i}`).join('\n');
    assert.deepEqual(scanPremiumLint(big), { failures: [], targets: [] });
    assert.deepEqual(scanStylesheetContrast(big), { failures: [], tokenPairs: [], pairsExamined: 0 });
  });

  it('unterminated <img fragments do not stall the premium scan', () => {
    const evil = ('<img ' + 'x'.repeat(1000)).repeat(2000);
    assert.deepEqual(scanPremiumLint(evil), { failures: [], targets: [] });
  });

  it('unterminated body{ fragments do not stall the contrast scan', () => {
    const evil = ('body{' + 'x'.repeat(1000)).repeat(2000);
    assert.deepEqual(scanStylesheetContrast(evil), { failures: [], tokenPairs: [], pairsExamined: 0 });
  });
});

describe('checker --lint-file conduction receipt (Round 11 gate audit)', () => {
  const SCRIPT = path.join(__dirname, '..', 'scripts', 'check-round-bundle.js');
  const DEFECTIVE = '<!DOCTYPE html><html><head><title>t</title></head><body><section class="hero"><div class="device-mock">fake visual</div><h1>Hi</h1></section></body></html>';
  const CLEAN = '<!DOCTYPE html><html><head><title>t</title></head><body><section class="hero"><h1>Hi</h1><figure><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" alt="Technician portrait" width="10" height="10" fetchpriority="high" loading="eager"><figcaption>Photo: Alex Rivera, Rivera Studio</figcaption></figure></section></body></html>';
  const REMOTE = '<!DOCTYPE html><html><head><title>t</title></head><body><section class="hero"><h1>Hi</h1><figure><img src="https://images.example.com/photo-1?w=600" srcset="https://images.example.com/photo-1?w=1200 1200w" alt="Technician portrait" width="10" height="10" fetchpriority="high" loading="eager"><figcaption>Photo: Alex Rivera, Rivera Studio</figcaption></figure></section></body></html>';

  function lintFile(content, extraArgs) {
    const dir = fs.mkdtempSync(path.join(__dirname, '..', '.tmp-round-bundle-'));
    const file = path.join(dir, 'candidate.html');
    fs.writeFileSync(file, content, 'utf8');
    try {
      return spawnSync(process.execPath, [SCRIPT, '--lint-file', file].concat(extraArgs || []), { encoding: 'utf8' });
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }

  it('exits 1 with the lint failure kinds on a defective hero document', () => {
    const r = lintFile(DEFECTIVE);
    assert.equal(r.status, 1, r.stdout);
    const out = JSON.parse(r.stdout);
    assert.equal(out.ok, false);
    assert.ok(out.failures.some((f) => f.kind === 'hero-fake-visual'), JSON.stringify(out.failures));
  });

  it('exits 0 on a clean hero document', () => {
    const r = lintFile(CLEAN);
    assert.equal(r.status, 0, r.stdout);
    const out = JSON.parse(r.stdout);
    assert.equal(out.ok, true);
    assert.deepEqual(out.failures, []);
  });

  it('honours --single-file: a remote hero image fails only under the pin', () => {
    const unpinned = lintFile(REMOTE);
    assert.equal(unpinned.status, 0, unpinned.stdout);
    const pinned = lintFile(REMOTE, ['--single-file']);
    assert.equal(pinned.status, 1, pinned.stdout);
    const out = JSON.parse(pinned.stdout);
    assert.ok(out.failures.some((f) => f.kind === 'hero-img-not-embedded'), JSON.stringify(out.failures));
  });

  it('exits 2 when the lint target cannot be read', () => {
    const r = spawnSync(process.execPath, [SCRIPT, '--lint-file', path.join(__dirname, '..', 'no-such-candidate.html')], { encoding: 'utf8' });
    assert.equal(r.status, 2, r.stdout);
    const out = JSON.parse(r.stdout);
    assert.equal(out.ok, false);
    assert.match(out.errors[0], /lint-file-unreadable/);
  });
});
