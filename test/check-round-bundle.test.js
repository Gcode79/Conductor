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
const { checkBundle, initManifest, computeHunks, sha256 } = require('../scripts/check-round-bundle');

function pngBuffer(width) {
  const buf = Buffer.alloc(33);
  buf.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  buf.writeUInt32BE(width, 16);
  return buf;
}

function makeBundle(t, mutate) {
  const dir = fs.mkdtempSync(path.join(__dirname, '..', '.tmp-round-bundle-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const startingText = ['l1', 'l2', 'l3', 'l4', 'l5', 'l6', 'l7'].join('\n') + '\n';
  const finalText = ['l1', 'L2-changed', 'l3', 'l4', 'l5', 'L6-changed', 'l7'].join('\n') + '\n';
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
    assert.deepEqual(r.checks, { identity: true, diffMap: true, captures: true, freshness: true, verdictConsistent: true });
    assert.equal(r.final.size, 37);
  });

  it('initManifest locks starting hash/size, nonce, and capture matrix', () => {
    const data = Buffer.from('x\n');
    const m = initManifest({ startingFile: 'b.html', startingData: data, finalFile: 'index.html', captureWidths: [375, 768], captureSections: ['hero', 'faq'], capturePrefix: 'round5', nonce: 'n1' });
    assert.equal(m.startingSha256, sha256(data));
    assert.equal(m.startingSize, 2);
    assert.equal(m.roundNonce, 'n1');
    assert.deepEqual(m.requiredCaptures.map((c) => c.file), ['round5-375-hero.png', 'round5-375-faq.png', 'round5-768-hero.png', 'round5-768-faq.png']);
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
