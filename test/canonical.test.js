'use strict';

// Canonical serialization strictness + deterministic depth bound
// (src/core/canonical.js). The depth cap exists because the raw
// recursion RangeError point depends on stack size: the same deeply
// nested input must be accepted or rejected identically everywhere,
// since canonical output feeds evidence hashes.

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { canonical, MAX_CANONICAL_DEPTH } = require('../src/core/canonical');

describe('canonical: deterministic nesting bound (audit pass 2027-01-01)', () => {
  const nestArray = (d) => { let v = 1; for (let i = 0; i < d; i++) v = [v]; return v; };
  const nestObject = (d) => { let v = 1; for (let i = 0; i < d; i++) v = { a: v }; return v; };

  it('accepts nesting well under the cap, byte-identical to JSON', () => {
    assert.equal(canonical(nestArray(500)), '['.repeat(500) + '1' + ']'.repeat(500));
    assert.equal(canonical({ b: [1, { d: 2 }], a: null }), '{"a":null,"b":[1,{"d":2}]}');
  });

  it('rejects nesting beyond the cap with TypeError (never RangeError)', () => {
    for (const deep of [nestArray(5000), nestObject(5000)]) {
      assert.throws(() => canonical(deep), { name: 'TypeError', message: /nesting deeper than/ });
    }
    assert.ok(MAX_CANONICAL_DEPTH >= 100 && MAX_CANONICAL_DEPTH <= 10000, `sane cap: ${MAX_CANONICAL_DEPTH}`);
  });

  it('the boundary is the exported constant, not the call stack', () => {
    const atCap = nestArray(MAX_CANONICAL_DEPTH);
    const overCap = nestArray(MAX_CANONICAL_DEPTH + 5);
    assert.doesNotThrow(() => canonical(atCap));
    assert.throws(() => canonical(overCap), { name: 'TypeError', message: /nesting deeper/ });
  });

  it('strictness spot-checks unchanged: circular and non-JSON values throw TypeError', () => {
    const circular = { a: 1 };
    circular.self = circular;
    assert.throws(() => canonical(circular), { name: 'TypeError', message: /circular/ });
    assert.throws(() => canonical({ bad: undefined }), { name: 'TypeError' });
    assert.throws(() => canonical(Number.NaN), { name: 'TypeError', message: /non-finite/ });
  });
});
