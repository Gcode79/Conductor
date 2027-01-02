'use strict';

// Documentation wiring guards (defect-free pass, review findings 8-9):
// entry-document links must resolve (INDEX.md once linked two docs deleted
// in consolidation), and every scripts/iso/*.js file must be indexed in
// docs/ISO-SCRIPTS.md as live or frozen so new operator tooling cannot
// appear unclassified beside destructive-capable predecessors.

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');

function relativeLinks(file) {
  const text = fs.readFileSync(path.join(ROOT, file), 'utf8');
  const links = [];
  for (const m of text.matchAll(/\]\(([^)]+)\)/g)) {
    const link = m[1].split('#')[0].trim();
    if (!link || /^(https?:|mailto:)/.test(link)) continue;
    links.push(link);
  }
  return links;
}

describe('entry-document links resolve', () => {
  for (const file of ['README.md', 'docs/INDEX.md']) {
    it(`${file}: every relative link target exists`, () => {
      const broken = [];
      for (const link of relativeLinks(file)) {
        const target = path.resolve(ROOT, path.dirname(file), link);
        if (!fs.existsSync(target)) broken.push(link);
      }
      assert.deepEqual(broken, [], `${file} has broken links: ${broken.join(', ')}`);
    });
  }

  it('INDEX.md links the iso script index', () => {
    const index = fs.readFileSync(path.join(ROOT, 'docs/INDEX.md'), 'utf8');
    assert.ok(index.includes('ISO-SCRIPTS.md'));
  });
});

describe('scripts/iso index completeness', () => {
  it('every scripts/iso/*.js file is indexed as live or frozen', () => {
    const index = fs.readFileSync(path.join(ROOT, 'docs/ISO-SCRIPTS.md'), 'utf8');
    const files = fs.readdirSync(path.join(ROOT, 'scripts/iso')).filter((f) => f.endsWith('.js')).sort();
    assert.ok(files.length > 0);
    const missing = files.filter((f) => !index.includes(`\`${f}\``));
    assert.deepEqual(missing, [], `unindexed iso scripts: ${missing.join(', ')}`);
  });

  it('index sections exist and agree with the classification rule', () => {
    const index = fs.readFileSync(path.join(ROOT, 'docs/ISO-SCRIPTS.md'), 'utf8');
    assert.ok(index.includes('## Live entry points'), 'live section present');
    assert.ok(index.includes('## Frozen provenance'), 'frozen section present');
    // Known-live entry points must be in the live section, not frozen.
    const liveSection = index.split('## Frozen provenance')[0];
    for (const f of ['premium-qualification-run.js', 'benchmark-execute.js', 'conductor-only-run.js', 'route-preflight.js']) {
      assert.ok(liveSection.includes(`\`${f}\``), `${f} classified live`);
    }
  });
});
