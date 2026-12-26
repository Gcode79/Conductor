'use strict';

// Offline controls for premium design and frontend quality (Phase 4).
//
// Every check is computed from counted observations on a design manifest, so a
// page that merely renders cannot pass. Generic AI styling, missing states,
// absent breakpoints and unlabelled controls all fail.

const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const dq = require(path.join(ROOT, 'src/harness/design-quality.js'));

function manifest(over = {}) {
  return {
    typography: { sizesPx: [12, 14, 16, 20, 24, 32, 48], families: ['Inter'], lineHeights: [1.5, 1.25] },
    spacing: { valuesPx: [4, 8, 12, 16, 24, 32, 48, 64], basePx: 4 },
    color: {
      tokens: ['--bg', '--surface', '--text', '--muted', '--accent', '--danger'],
      contrast: [{ pair: 'text/bg', ratio: 12.6 }, { pair: 'muted/bg', ratio: 5.1 }, { pair: 'accent/bg', ratio: 4.6 }]
    },
    components: { total: 12, variants: 4, sharedPrimitives: 6 },
    breakpoints: { desktop: 1280, tablet: 768, mobile: 375 },
    accessibility: { images: 8, imagesWithAlt: 8, inputs: 6, inputsLabelled: 6, landmarks: 3, focusVisible: true },
    states: { loading: true, error: true, empty: true, success: true },
    navigation: { routes: ['/', '/bookings', '/bookings/:id', '/settings'], reachable: ['/', '/bookings', '/bookings/:id', '/settings'] },
    interactions: { controls: 14, withHandlers: 14 },
    ...over
  };
}

test('design: a complete manifest passes every check', () => {
  const r = dq.evaluate(manifest());
  assert.equal(r.ok, true, JSON.stringify(r.failures));
  assert.equal(r.code, 'DESIGN_QUALITY_OK');
});

test('design: a single font size is generic styling and fails', () => {
  const r = dq.evaluate(manifest({ typography: { sizesPx: [16], families: ['Inter'], lineHeights: [1.5] } }));
  assert.equal(r.ok, false);
  assert.ok(r.failures.some((f) => f.id === 'DQ-TYPO-SCALE'));
});

test('design: a typographic scale without a clear ratio fails', () => {
  const r = dq.evaluate(manifest({ typography: { sizesPx: [16, 17, 18], families: ['Inter'], lineHeights: [1.5] } }));
  assert.equal(r.ok, false);
  assert.ok(r.failures.some((f) => f.id === 'DQ-TYPO-RATIO'));
});

test('design: spacing that is not on a base grid fails', () => {
  const r = dq.evaluate(manifest({ spacing: { valuesPx: [5, 7, 11, 13], basePx: 4 } }));
  assert.equal(r.ok, false);
  assert.ok(r.failures.some((f) => f.id === 'DQ-SPACING-GRID'));
});

test('design: fewer than four spacing steps fails', () => {
  const r = dq.evaluate(manifest({ spacing: { valuesPx: [4, 8], basePx: 4 } }));
  assert.equal(r.ok, false);
  assert.ok(r.failures.some((f) => f.id === 'DQ-SPACING-SCALE'));
});

test('design: a colour system without tokens fails', () => {
  const r = dq.evaluate(manifest({ color: { tokens: [], contrast: [{ pair: 'text/bg', ratio: 12 }] } }));
  assert.equal(r.ok, false);
  assert.ok(r.failures.some((f) => f.id === 'DQ-COLOR-TOKENS'));
});

test('design: text contrast below 4.5:1 fails', () => {
  const r = dq.evaluate(manifest({ color: { tokens: ['--bg', '--text', '--muted', '--accent'], contrast: [{ pair: 'text/bg', ratio: 3.1 }] } }));
  assert.equal(r.ok, false);
  assert.ok(r.failures.some((f) => f.id === 'DQ-COLOR-CONTRAST'));
});

test('design: a missing breakpoint fails responsive coverage', () => {
  const r = dq.evaluate(manifest({ breakpoints: { desktop: 1280, tablet: 768 } }));
  assert.equal(r.ok, false);
  assert.ok(r.failures.some((f) => f.id === 'DQ-RESPONSIVE'));
});

test('design: an image without alt text fails accessibility', () => {
  const r = dq.evaluate(manifest({ accessibility: { ...manifest().accessibility, imagesWithAlt: 7 } }));
  assert.equal(r.ok, false);
  assert.ok(r.failures.some((f) => f.id === 'DQ-A11Y-ALT'));
});

test('design: an unlabelled input fails accessibility', () => {
  const r = dq.evaluate(manifest({ accessibility: { ...manifest().accessibility, inputsLabelled: 5 } }));
  assert.equal(r.ok, false);
  assert.ok(r.failures.some((f) => f.id === 'DQ-A11Y-LABEL'));
});

test('design: a missing focus indicator fails accessibility', () => {
  const r = dq.evaluate(manifest({ accessibility: { ...manifest().accessibility, focusVisible: false } }));
  assert.equal(r.ok, false);
  assert.ok(r.failures.some((f) => f.id === 'DQ-A11Y-FOCUS'));
});

test('design: a missing loading state fails', () => {
  const r = dq.evaluate(manifest({ states: { loading: false, error: true, empty: true, success: true } }));
  assert.equal(r.ok, false);
  assert.ok(r.failures.some((f) => f.id === 'DQ-STATE-LOADING'));
});

test('design: a missing empty state fails', () => {
  const r = dq.evaluate(manifest({ states: { loading: true, error: true, empty: false, success: true } }));
  assert.equal(r.ok, false);
  assert.ok(r.failures.some((f) => f.id === 'DQ-STATE-EMPTY'));
});

test('design: an unreachable route fails navigation completeness', () => {
  const r = dq.evaluate(manifest({ navigation: { routes: ['/', '/bookings', '/settings'], reachable: ['/', '/bookings'] } }));
  assert.equal(r.ok, false);
  assert.ok(r.failures.some((f) => f.id === 'DQ-NAV-REACHABLE'));
});

test('design: a control without a handler fails interaction coverage', () => {
  const r = dq.evaluate(manifest({ interactions: { controls: 14, withHandlers: 11 } }));
  assert.equal(r.ok, false);
  assert.ok(r.failures.some((f) => f.id === 'DQ-INTERACTION'));
});

test('design: a component set without shared primitives fails consistency', () => {
  const r = dq.evaluate(manifest({ components: { total: 12, variants: 4, sharedPrimitives: 0 } }));
  assert.equal(r.ok, false);
  assert.ok(r.failures.some((f) => f.id === 'DQ-COMPONENT-PRIMITIVES'));
});

test('design: a missing section is reported rather than assumed present', () => {
  const m = manifest();
  delete m.states;
  const r = dq.evaluate(m);
  assert.equal(r.ok, false);
  assert.ok(r.failures.some((f) => f.id === 'DQ-SECTION-MISSING'));
});

test('design: the score reflects counted checks and is deterministic', () => {
  const a = dq.evaluate(manifest());
  const b = dq.evaluate(manifest());
  assert.equal(a.score, b.score);
  assert.equal(a.score, 100);
  const partial = dq.evaluate(manifest({ states: { loading: false, error: true, empty: true, success: true } }));
  assert.ok(partial.score < 100);
  assert.equal(partial.checksTotal, a.checksTotal);
});

test('design: evaluation is pure and does not mutate the manifest', () => {
  const m = manifest();
  const before = JSON.stringify(m);
  dq.evaluate(m);
  assert.equal(JSON.stringify(m), before);
});
