'use strict';

// Browser capability (Phase 3).
//
// Reuses the already-installed Chrome through its headless CLI. No dependency is
// installed, no network is contacted and no shell is used. Spawn is injected so
// tests never launch a browser, and a missing spawn is refused rather than
// silently skipped.
//
// The application under test must be served by a SEPARATE process. A synchronous
// spawn blocks this process's event loop, so an in-process HTTP server can never
// answer the browser and the render deadlocks. That is a property of the caller,
// not a browser limitation.

const fs = require('node:fs');
const path = require('node:path');

const KNOWN = Object.freeze([
  { id: 'chrome', label: 'Google Chrome', candidates: [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'
  ] },
  { id: 'edge', label: 'Microsoft Edge', candidates: [
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe'
  ] },
  { id: 'firefox', label: 'Mozilla Firefox', candidates: [
    'C:/Program Files/Mozilla Firefox/firefox.exe',
    'C:/Program Files (x86)/Mozilla Firefox/firefox.exe'
  ] }
]);

const SUPPORTS = Object.freeze(['render', 'screenshot', 'dom', 'viewport', 'console', 'networkErrors']);

// Containment boundaries that are enforced outside the browser process. A
// disposable profile is not one of them: it isolates state, not execution.
const EXTERNAL_BOUNDARIES = Object.freeze(['windows-sandbox', 'job-object-restricted-token']);
const TRUST_LEVELS = Object.freeze(['trusted-local', 'untrusted-generated']);

function detectBrowsers({ isFile } = {}) {
  const probe = typeof isFile === 'function'
    ? isFile
    : (p) => {
      try {
        return fs.statSync(p).isFile();
      } catch {
        return false;
      }
    };
  return KNOWN.map((b) => {
    const hit = b.candidates.find((p) => probe(p));
    return { id: b.id, label: b.label, path: hit || null, available: Boolean(hit) };
  });
}

function capabilities({ browsers } = {}) {
  const found = Array.isArray(browsers) ? browsers : detectBrowsers();
  const usable = found.filter((b) => b.available && b.id === 'chrome');
  if (usable.length === 0) {
    return { ok: false, code: 'BROWSER_UNAVAILABLE', detail: 'no headless-capable Chrome found', browsers: found, supports: [] };
  }
  return {
    ok: true,
    code: 'BROWSER_AVAILABLE',
    detail: null,
    driver: 'chrome-headless-cli',
    requiresNetwork: false,
    requiresInstall: false,
    chromePath: usable[0].path,
    supports: [...SUPPORTS],
    browsers: found
  };
}

function isLocalUrl(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
  return parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost' || parsed.hostname === '[::1]';
}

function buildRenderPlan({ chromePath, url, viewport, outDir, trust = 'trusted-local', containment, allowNoSandbox = false } = {}) {
  if (typeof chromePath !== 'string' || chromePath.length === 0) {
    return { ok: false, code: 'BROWSER_PATH_REQUIRED', detail: null };
  }
  if (!isLocalUrl(url)) {
    return { ok: false, code: 'BROWSER_URL_NOT_LOCAL', detail: String(url) };
  }
  if (!TRUST_LEVELS.includes(trust)) {
    return { ok: false, code: 'BROWSER_TRUST_INVALID', detail: String(trust) };
  }
  const w = viewport && viewport.width;
  const h = viewport && viewport.height;
  if (!Number.isInteger(w) || !Number.isInteger(h) || w <= 0 || h <= 0 || w > 4096 || h > 4096) {
    return { ok: false, code: 'BROWSER_VIEWPORT_INVALID', detail: `${w}x${h}` };
  }
  if (typeof outDir !== 'string' || outDir.length === 0) {
    return { ok: false, code: 'BROWSER_OUTDIR_REQUIRED', detail: null };
  }

  // Untrusted generated content needs a boundary enforced outside this process.
  // The native sandbox, a disposable profile and a loopback URL are not that
  // boundary, so they are never accepted as proof of containment.
  const untrusted = trust === 'untrusted-generated';
  if (untrusted) {
    const boundary = containment && containment.boundary;
    if (!containment || containment.verified !== true || !EXTERNAL_BOUNDARIES.includes(boundary)) {
      return {
        ok: false,
        code: 'BROWSER_CONTAINMENT_REQUIRED',
        detail: 'untrusted content requires a verified external execution boundary'
      };
    }
    if (allowNoSandbox) {
      return { ok: false, code: 'BROWSER_CONTAINMENT_REQUIRED', detail: 'the native sandbox may not be disabled for untrusted content' };
    }
  }

  const nativeSandbox = !(allowNoSandbox && !untrusted);
  const shot = path.join(outDir, `shot-${w}x${h}.png`);
  const argv = [
    chromePath,
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--disable-background-networking',
    '--disable-dev-shm-usage',
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
    `--user-data-dir=${path.join(outDir, 'profile')}`,
    '--virtual-time-budget=5000',
    `--window-size=${w},${h}`,
    `--screenshot=${shot}`,
    '--dump-dom',
    url
  ];
  if (!nativeSandbox) argv.splice(2, 0, '--no-sandbox');

  return {
    ok: true,
    code: 'BROWSER_PLAN_READY',
    argv,
    shell: false,
    screenshotPath: shot,
    url,
    trust,
    containment: {
      nativeSandbox,
      boundary: untrusted ? containment.boundary : 'chrome-native-sandbox',
      profileIsolation: true,
      network: 'loopback-only',
      filesystem: 'profile-scoped',
      credentials: 'none',
      timeoutMs: 30000,
      cleanup: 'disposable-profile'
    }
  };
}

function countMatches(text, re) {
  const m = text.match(re);
  return m ? m.length : 0;
}

function analyzeDom(html) {
  const text = typeof html === 'string' ? html : '';
  const images = countMatches(text, /<img\b/gi);
  const imagesWithAlt = countMatches(text, /<img\b[^>]*\balt\s*=\s*["'][^"']+["']/gi);
  const inputs = countMatches(text, /<(input|select|textarea)\b/gi);
  const labelled = countMatches(text, /<(input|select|textarea)\b[^>]*\b(aria-label|aria-labelledby)\s*=\s*["'][^"']+["']/gi)
    + countMatches(text, /<label\b[^>]*\bfor\s*=\s*["'][^"']+["']/gi);
  const landmarks = countMatches(text, /<(header|main|nav|aside|footer)\b/gi);
  const focusVisible = /:focus(-visible)?\s*\{/i.test(text);
  const wide = /width\s*:\s*(\d{4,})px/i.test(text);
  return {
    images,
    imagesWithAlt,
    inputs,
    inputsLabelled: Math.min(labelled, inputs),
    landmarks,
    focusVisible,
    overflowRisk: wide
  };
}

function toAccessibilitySection(dom) {
  return {
    images: dom.images,
    imagesWithAlt: dom.imagesWithAlt,
    inputs: dom.inputs,
    inputsLabelled: dom.inputsLabelled,
    landmarks: dom.landmarks,
    focusVisible: dom.focusVisible
  };
}

function cleanupProfile(outDir) {
  if (typeof outDir !== 'string' || outDir.length === 0) return { ok: false, code: 'BROWSER_OUTDIR_REQUIRED' };
  try {
    fs.rmSync(path.join(outDir, 'profile'), { recursive: true, force: true });
    return { ok: true, code: 'BROWSER_PROFILE_CLEANED' };
  } catch {
    return { ok: false, code: 'BROWSER_PROFILE_CLEANUP_FAILED' };
  }
}

function render({ chromePath, url, viewport, outDir, spawn, trust, containment, allowNoSandbox } = {}) {
  const plan = buildRenderPlan({ chromePath, url, viewport, outDir, trust, containment, allowNoSandbox });
  if (!plan.ok) return plan;
  if (typeof spawn !== 'function') {
    return { ok: false, code: 'BROWSER_SPAWN_REQUIRED', detail: 'render requires an injected spawn function' };
  }
  let result;
  try {
    result = spawn(plan.argv[0], plan.argv.slice(1), {
      shell: false,
      encoding: 'utf8',
      timeout: plan.containment.timeoutMs
    });
  } finally {
    // The profile is disposable: it never outlives the render.
    cleanupProfile(outDir);
  }
  if (!result || result.status !== 0) {
    return { ok: false, code: 'BROWSER_RENDER_FAILED', detail: result ? String(result.stderr || '').slice(0, 200) : 'no result' };
  }
  return {
    ok: true,
    code: 'BROWSER_RENDERED',
    detail: null,
    screenshotPath: plan.screenshotPath,
    containment: plan.containment,
    dom: analyzeDom(result.stdout)
  };
}

module.exports = {
  KNOWN,
  SUPPORTS,
  EXTERNAL_BOUNDARIES,
  TRUST_LEVELS,
  detectBrowsers,
  capabilities,
  isLocalUrl,
  buildRenderPlan,
  analyzeDom,
  toAccessibilitySection,
  cleanupProfile,
  render
};
