'use strict';

// Phase 4 machine governance: every definition registry validates clean
// against its schema contract (schemas/*.schema.json + per-registry
// validators), and the generated surface map is deterministic and current.

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { validateDefinitions, generateSurfaceMap, generateStatusBlock, applyStatusBlock, EXPECTED_SCHEMAS, SURFACE_MAP_PATH, INDEX_PATH } = require('../scripts/validate-definitions');
const { listDomains } = require('../src/core/domain');

describe('definition conformance (Phase 4)', () => {
  it('all registries and schemas validate clean', () => {
    const result = validateDefinitions();
    assert.equal(result.ok, true, result.issues.join(' | '));
    assert.deepEqual(result.issues, []);
  });

  it('every schema file parses with the expected $id, title, and required fields', () => {
    for (const [file, title] of Object.entries(EXPECTED_SCHEMAS)) {
      const parsed = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'schemas', file), 'utf8'));
      assert.equal(parsed.$id, `conductor://schemas/${file}`, file);
      assert.equal(parsed.title, title, file);
      assert.equal(parsed.type, 'object', file);
      assert.ok(Array.isArray(parsed.required) && parsed.required.length > 0, file);
      assert.ok(parsed.properties && typeof parsed.properties === 'object', file);
    }
  });

  it('surface map generation is deterministic and committed copy is current', () => {
    const a = generateSurfaceMap();
    const b = generateSurfaceMap();
    assert.equal(a, b);
    assert.ok(a.startsWith('# Conductor surface map (generated)'));
    assert.ok(a.includes('## Spine roles (7)'));
    assert.ok(a.includes('lead-nurture'), 'lead nurture domain in map');
    assert.ok(a.includes('scaling'), 'scaling domain in map');
    assert.ok(a.includes('conductor-common-ruleset'));
    const committed = fs.readFileSync(SURFACE_MAP_PATH, 'utf8');
    assert.equal(committed, a, 'docs/SURFACE-MAP.md drifted; regenerate with node scripts/validate-definitions.js');
  });

  it('generated status block in docs/INDEX.md is present and current (F-12)', () => {
    const committed = fs.readFileSync(INDEX_PATH, 'utf8');
    const applied = applyStatusBlock(committed);
    assert.ok(applied.applied, 'generated:status markers present in docs/INDEX.md');
    assert.equal(applied.markdown, committed, 'docs/INDEX.md status block drifted; regenerate with node scripts/validate-definitions.js');
    const block = generateStatusBlock();
    assert.ok(block.includes('protocol v5'), block);
    assert.ok(block.includes('Slice-4 domain benchmarks: 12 tasks'), block);
  });

  it('surface map covers every registered domain', () => {
    const map = generateSurfaceMap();
    for (const d of listDomains()) {
      assert.ok(map.includes(d.id), d.id);
      assert.ok(map.includes(d.titleByRole.Builder), `${d.id} builder lead title`);
    }
  });
});
