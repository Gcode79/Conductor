'use strict';

// Premium design and frontend quality gates (Phase 4).
//
// Every check is computed from counted observations on a design manifest, so a
// page that merely renders cannot pass. Generic AI styling (one font size, no
// spacing grid, no tokens), missing states, absent breakpoints and unlabelled
// controls all fail.
//
// Pure: the manifest is never mutated.

const SECTIONS = Object.freeze([
  'typography', 'spacing', 'color', 'components', 'breakpoints',
  'accessibility', 'states', 'navigation', 'interactions'
]);

const MIN_CONTRAST = 4.5;
const MIN_SPACING_STEPS = 4;
const MIN_TYPO_SIZES = 4;
const MIN_TYPO_RATIO = 1.15;

function isCount(v) {
  return Number.isInteger(v) && v >= 0;
}

function check(id, ok, detail) {
  return { id, ok: Boolean(ok), detail: detail || null };
}

function evaluate(manifest = {}) {
  const failures = [];
  const checks = [];
  const add = (c) => { checks.push(c); if (!c.ok) failures.push(c); };

  const missing = SECTIONS.filter((s) => !manifest[s] || typeof manifest[s] !== 'object');
  add(check('DQ-SECTION-MISSING', missing.length === 0, missing.length ? `missing sections: ${missing.join(', ')}` : null));

  const t = manifest.typography || {};
  const sizes = Array.isArray(t.sizesPx) ? [...new Set(t.sizesPx)].sort((a, b) => a - b) : [];
  add(check('DQ-TYPO-SCALE', sizes.length >= MIN_TYPO_SIZES, `distinct sizes ${sizes.length} < ${MIN_TYPO_SIZES}`));
  const ratios = sizes.slice(1).map((s, i) => s / sizes[i]).filter((r) => Number.isFinite(r) && r > 0);
  const maxRatio = ratios.length ? Math.max(...ratios) : 0;
  add(check('DQ-TYPO-RATIO', maxRatio >= MIN_TYPO_RATIO, `largest step ratio ${maxRatio.toFixed(3)} < ${MIN_TYPO_RATIO}`));

  const sp = manifest.spacing || {};
  const values = Array.isArray(sp.valuesPx) ? sp.valuesPx : [];
  const base = Number.isInteger(sp.basePx) && sp.basePx > 0 ? sp.basePx : 0;
  add(check('DQ-SPACING-SCALE', values.length >= MIN_SPACING_STEPS, `spacing steps ${values.length} < ${MIN_SPACING_STEPS}`));
  const offGrid = base > 0 ? values.filter((v) => !Number.isInteger(v) || v % base !== 0) : values;
  add(check('DQ-SPACING-GRID', base > 0 && offGrid.length === 0, base === 0 ? 'no base grid' : `off-grid values: ${offGrid.join(', ')}`));

  const c = manifest.color || {};
  const tokens = Array.isArray(c.tokens) ? c.tokens : [];
  add(check('DQ-COLOR-TOKENS', tokens.length >= 4, `colour tokens ${tokens.length} < 4`));
  const contrast = Array.isArray(c.contrast) ? c.contrast : [];
  const lowContrast = contrast.filter((p) => !(typeof p.ratio === 'number' && p.ratio >= MIN_CONTRAST));
  add(check('DQ-COLOR-CONTRAST', contrast.length > 0 && lowContrast.length === 0, lowContrast.length ? `below ${MIN_CONTRAST}:1: ${lowContrast.map((p) => p.pair).join(', ')}` : 'no contrast pairs'));

  const comp = manifest.components || {};
  add(check('DQ-COMPONENT-PRIMITIVES', isCount(comp.sharedPrimitives) && comp.sharedPrimitives > 0, 'no shared primitives'));

  const bp = manifest.breakpoints || {};
  const bpOk = ['desktop', 'tablet', 'mobile'].every((k) => Number.isInteger(bp[k]) && bp[k] > 0);
  add(check('DQ-RESPONSIVE', bpOk, 'desktop, tablet and mobile breakpoints are all required'));

  const a = manifest.accessibility || {};
  add(check('DQ-A11Y-ALT', isCount(a.images) && isCount(a.imagesWithAlt) && a.imagesWithAlt >= a.images, `${a.imagesWithAlt}/${a.images} images have alt text`));
  add(check('DQ-A11Y-LABEL', isCount(a.inputs) && isCount(a.inputsLabelled) && a.inputsLabelled >= a.inputs, `${a.inputsLabelled}/${a.inputs} inputs are labelled`));
  add(check('DQ-A11Y-FOCUS', a.focusVisible === true, 'no visible focus indicator'));

  const st = manifest.states || {};
  for (const s of ['loading', 'error', 'empty', 'success']) {
    add(check(`DQ-STATE-${s.toUpperCase()}`, st[s] === true, `missing ${s} state`));
  }

  const nav = manifest.navigation || {};
  const routes = Array.isArray(nav.routes) ? nav.routes : [];
  const reachable = new Set(Array.isArray(nav.reachable) ? nav.reachable : []);
  const unreachable = routes.filter((r) => !reachable.has(r));
  add(check('DQ-NAV-REACHABLE', routes.length > 0 && unreachable.length === 0, unreachable.length ? `unreachable: ${unreachable.join(', ')}` : 'no routes'));

  const it = manifest.interactions || {};
  add(check('DQ-INTERACTION', isCount(it.controls) && isCount(it.withHandlers) && it.withHandlers >= it.controls, `${it.withHandlers}/${it.controls} controls have handlers`));

  const passed = checks.filter((x) => x.ok).length;
  return {
    ok: failures.length === 0,
    code: failures.length === 0 ? 'DESIGN_QUALITY_OK' : 'DESIGN_QUALITY_FAILED',
    score: checks.length === 0 ? 0 : Math.round((passed / checks.length) * 10000) / 100,
    checksTotal: checks.length,
    checksPassed: passed,
    checks,
    failures
  };
}

module.exports = { SECTIONS, MIN_CONTRAST, evaluate };
