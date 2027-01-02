'use strict';

// Kilo config-check wiring inventory (default-provisioning enforcement):
// the conductor skill/agent surface in every kilo config dir must be
// present and byte-current vs scripts/wire-kilo.js generation, or
// Step 2 preflight fails closed. Offline: fixture temp config dirs only.

const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { checkWiringInventory, parseConfigDirs } = require('../scripts/iso/kilo-config-check');
const { buildWiringAssets } = require('../scripts/wire-kilo');

const TMP = path.join(__dirname, 'fixtures', `tmp-config-check-${process.pid}`);

function writeAssets(dir, assets) {
  for (const [rel, content] of assets) {
    const p = path.join(dir, rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, content, 'utf8');
  }
}

describe('wiring inventory (kilo-config-check)', () => {
  beforeEach(() => fs.rmSync(TMP, { recursive: true, force: true }));
  afterEach(() => fs.rmSync(TMP, { recursive: true, force: true }));

  it('accepts a fully wired config dir (mode=full)', () => {
    const dir = path.join(TMP, 'full');
    writeAssets(dir, buildWiringAssets());
    const r = checkWiringInventory({ configDirs: [dir] });
    assert.equal(r.ok, true, r.problems.join('; '));
    assert.equal(r.dirs[0].mode, 'full');
    assert.equal(r.dirs[0].missingSkills.length, 0);
    assert.equal(r.dirs[0].staleSkills.length, 0);
  });

  it('accepts skills-only wiring as a supported portable mode', () => {
    const dir = path.join(TMP, 'skills-only');
    writeAssets(dir, buildWiringAssets({ skillsOnly: true }));
    const r = checkWiringInventory({ configDirs: [dir] });
    assert.equal(r.ok, true, r.problems.join('; '));
    assert.equal(r.dirs[0].mode, 'skills-only');
  });

  it('refuses a config dir with no conductor wiring at all, naming the remedy', () => {
    const dir = path.join(TMP, 'bare');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'kilo.jsonc'), '{}');
    const r = checkWiringInventory({ configDirs: [dir] });
    assert.equal(r.ok, false);
    assert.ok(r.problems.some((p) => /wiring absent/.test(p) && /wire-kilo\.js --apply/.test(p)), r.problems.join('; '));
  });

  it('refuses stale skill content (repo generation moved on)', () => {
    const dir = path.join(TMP, 'stale');
    writeAssets(dir, buildWiringAssets());
    const victim = path.join('skills', 'conductor-common-ruleset', 'SKILL.md');
    fs.appendFileSync(path.join(dir, victim), '\noperator drift\n', 'utf8');
    const r = checkWiringInventory({ configDirs: [dir] });
    assert.equal(r.ok, false);
    assert.equal(r.dirs[0].staleSkills.length, 1);
    assert.ok(r.problems.some((p) => /stale wiring/.test(p)), r.problems.join('; '));
  });

  it('refuses partial agent wiring (some agents present, some missing)', () => {
    const dir = path.join(TMP, 'partial');
    writeAssets(dir, buildWiringAssets());
    fs.rmSync(path.join(dir, 'agents', 'conductor-builder.md'));
    const r = checkWiringInventory({ configDirs: [dir] });
    assert.equal(r.ok, false);
    assert.equal(r.dirs[0].mode, 'partial-agents');
    assert.ok(r.problems.some((p) => /partial agent wiring/.test(p)), r.problems.join('; '));
  });

  it('refuses when no config dir exists at all', () => {
    const r = checkWiringInventory({ configDirs: [] });
    assert.equal(r.ok, false);
    assert.ok(r.problems.some((p) => /no kilo config dir/.test(p)));
  });

  it('checks every config dir: one bare dir fails the inventory', () => {
    const good = path.join(TMP, 'good');
    const bare = path.join(TMP, 'bare2');
    writeAssets(good, buildWiringAssets({ skillsOnly: true }));
    fs.mkdirSync(bare, { recursive: true });
    const r = checkWiringInventory({ configDirs: [good, bare] });
    assert.equal(r.ok, false);
    assert.equal(r.dirs.length, 2);
  });

  it('parseConfigDirs honours repeated --config-dir flags', () => {
    assert.deepEqual(parseConfigDirs(['--config-dir', '/a', '--config-dir', '/b']), ['/a', '/b']);
    assert.deepEqual(parseConfigDirs(['--config-dir', '/a', '--other']), ['/a']);
  });
});
