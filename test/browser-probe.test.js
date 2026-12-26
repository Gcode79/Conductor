'use strict';

// Offline controls for browser capability (Phase 3).
//
// Reuses the already-installed Chrome through its headless CLI, so no dependency
// is installed and no network is contacted. Spawn is injected so the tests never
// launch a browser.

const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const bp = require(path.join(ROOT, 'src/harness/browser-probe.js'));

test('browser: detection reports an installed Chrome when the path probe finds it', () => {
  const found = bp.detectBrowsers({ isFile: (p) => p.endsWith('Google/Chrome/Application/chrome.exe') });
  assert.ok(Array.isArray(found));
  const chrome = found.find((b) => b.id === 'chrome');
  assert.ok(chrome, 'chrome should be detected');
  assert.equal(chrome.available, true);
  assert.ok(chrome.path.endsWith('chrome.exe'));
});

test('browser: detection reports nothing available when no candidate exists', () => {
  const found = bp.detectBrowsers({ isFile: () => false });
  assert.equal(found.every((b) => b.available === false), true);
  assert.equal(found.every((b) => b.path === null), true);
});

test('browser: capability report names what the installed browser can do', () => {
  const caps = bp.capabilities({ browsers: bp.detectBrowsers({ isFile: () => true }) });
  assert.equal(caps.ok, true, caps.code);
  assert.equal(caps.driver, 'chrome-headless-cli');
  assert.equal(caps.requiresNetwork, false);
  assert.equal(caps.requiresInstall, false);
  for (const c of ['render', 'screenshot', 'dom', 'viewport', 'console', 'networkErrors']) {
    assert.ok(caps.supports.includes(c), `missing capability ${c}`);
  }
});

test('browser: capabilities report unavailable when no browser is installed', () => {
  const caps = bp.capabilities({ browsers: [] });
  assert.equal(caps.ok, false);
  assert.equal(caps.code, 'BROWSER_UNAVAILABLE');
});

test('browser: a render request builds a headless argv with no shell', () => {
  const plan = bp.buildRenderPlan({
    chromePath: 'C:/chrome.exe',
    url: 'http://127.0.0.1:3000/',
    viewport: { width: 375, height: 812 },
    outDir: 'C:/tmp/out'
  });
  assert.equal(plan.ok, true, plan.code);
  assert.equal(plan.argv[0], 'C:/chrome.exe');
  assert.ok(plan.argv.includes('--headless=new'));
  assert.ok(plan.argv.includes('--disable-gpu'));
  assert.ok(plan.argv.includes('--no-first-run'));
  assert.ok(plan.argv.includes('--window-size=375,812'));
  assert.ok(plan.argv.some((a) => a.startsWith('--screenshot=')));
  assert.ok(plan.argv.some((a) => a.startsWith('--dump-dom')));
  assert.equal(plan.shell, false);
});

test('browser: the native sandbox stays enabled by default', () => {
  const plan = bp.buildRenderPlan({
    chromePath: 'C:/chrome.exe',
    url: 'http://127.0.0.1:3000/',
    viewport: { width: 375, height: 812 },
    outDir: 'C:/tmp/out'
  });
  assert.equal(plan.ok, true, plan.code);
  assert.equal(plan.argv.includes('--no-sandbox'), false);
  assert.equal(plan.containment.nativeSandbox, true);
  assert.equal(plan.containment.boundary, 'chrome-native-sandbox');
  assert.equal(plan.containment.credentials, 'none');
  assert.equal(plan.containment.timeoutMs, 30000);
});

test('browser: non-loopback resolution is blocked at the browser level', () => {
  const plan = bp.buildRenderPlan({
    chromePath: 'C:/chrome.exe',
    url: 'http://127.0.0.1:3000/',
    viewport: { width: 375, height: 812 },
    outDir: 'C:/tmp/out'
  });
  const rules = plan.argv.find((a) => a.startsWith('--host-resolver-rules='));
  assert.ok(rules, 'a host resolver rule must be present');
  assert.ok(rules.includes('~NOTFOUND'));
  assert.ok(rules.includes('EXCLUDE 127.0.0.1'));
});

test('browser: disabling the sandbox is an explicit opt-in for trusted content only', () => {
  const plan = bp.buildRenderPlan({
    chromePath: 'C:/chrome.exe',
    url: 'http://127.0.0.1:3000/',
    viewport: { width: 375, height: 812 },
    outDir: 'C:/tmp/out',
    allowNoSandbox: true
  });
  assert.equal(plan.ok, true, plan.code);
  assert.equal(plan.argv.includes('--no-sandbox'), true);
  assert.equal(plan.containment.nativeSandbox, false);
});

test('browser: untrusted content without an external boundary is refused', () => {
  const plan = bp.buildRenderPlan({
    chromePath: 'C:/chrome.exe',
    url: 'http://127.0.0.1:3000/',
    viewport: { width: 375, height: 812 },
    outDir: 'C:/tmp/out',
    trust: 'untrusted-generated'
  });
  assert.equal(plan.ok, false);
  assert.equal(plan.code, 'BROWSER_CONTAINMENT_REQUIRED');
});

test('browser: a disposable profile is not accepted as an external boundary', () => {
  const plan = bp.buildRenderPlan({
    chromePath: 'C:/chrome.exe',
    url: 'http://127.0.0.1:3000/',
    viewport: { width: 375, height: 812 },
    outDir: 'C:/tmp/out',
    trust: 'untrusted-generated',
    containment: { boundary: 'disposable-profile', verified: true }
  });
  assert.equal(plan.ok, false);
  assert.equal(plan.code, 'BROWSER_CONTAINMENT_REQUIRED');
});

test('browser: untrusted content inside a verified boundary keeps the native sandbox', () => {
  const plan = bp.buildRenderPlan({
    chromePath: 'C:/chrome.exe',
    url: 'http://127.0.0.1:3000/',
    viewport: { width: 375, height: 812 },
    outDir: 'C:/tmp/out',
    trust: 'untrusted-generated',
    containment: { boundary: 'windows-sandbox', verified: true }
  });
  assert.equal(plan.ok, true, plan.code);
  assert.equal(plan.argv.includes('--no-sandbox'), false);
  assert.equal(plan.containment.nativeSandbox, true);
  assert.equal(plan.containment.boundary, 'windows-sandbox');
});

test('browser: the sandbox may not be disabled for untrusted content', () => {
  const plan = bp.buildRenderPlan({
    chromePath: 'C:/chrome.exe',
    url: 'http://127.0.0.1:3000/',
    viewport: { width: 375, height: 812 },
    outDir: 'C:/tmp/out',
    trust: 'untrusted-generated',
    containment: { boundary: 'windows-sandbox', verified: true },
    allowNoSandbox: true
  });
  assert.equal(plan.ok, false);
  assert.equal(plan.code, 'BROWSER_CONTAINMENT_REQUIRED');
});

test('browser: an unknown trust level is refused', () => {
  const plan = bp.buildRenderPlan({
    chromePath: 'C:/chrome.exe',
    url: 'http://127.0.0.1:3000/',
    viewport: { width: 375, height: 812 },
    outDir: 'C:/tmp/out',
    trust: 'assumed-safe'
  });
  assert.equal(plan.ok, false);
  assert.equal(plan.code, 'BROWSER_TRUST_INVALID');
});

test('browser: a non-loopback URL is refused', () => {
  const plan = bp.buildRenderPlan({
    chromePath: 'C:/chrome.exe',
    url: 'https://example.com/',
    viewport: { width: 375, height: 812 },
    outDir: 'C:/tmp/out'
  });
  assert.equal(plan.ok, false);
  assert.equal(plan.code, 'BROWSER_URL_NOT_LOCAL');
});

test('browser: a file URL is refused', () => {
  const plan = bp.buildRenderPlan({
    chromePath: 'C:/chrome.exe',
    url: 'file:///C:/secret.txt',
    viewport: { width: 375, height: 812 },
    outDir: 'C:/tmp/out'
  });
  assert.equal(plan.ok, false);
  assert.equal(plan.code, 'BROWSER_URL_NOT_LOCAL');
});

test('browser: an invalid viewport is refused', () => {
  const plan = bp.buildRenderPlan({
    chromePath: 'C:/chrome.exe',
    url: 'http://127.0.0.1:3000/',
    viewport: { width: 0, height: 812 },
    outDir: 'C:/tmp/out'
  });
  assert.equal(plan.ok, false);
  assert.equal(plan.code, 'BROWSER_VIEWPORT_INVALID');
});

test('browser: DOM analysis counts unlabelled inputs and missing alt text', () => {
  const html = '<html><body><img src="a.png"><img src="b.png" alt="ok"><input id="x"><input id="y" aria-label="q"></body></html>';
  const r = bp.analyzeDom(html);
  assert.equal(r.images, 2);
  assert.equal(r.imagesWithAlt, 1);
  assert.equal(r.inputs, 2);
  assert.equal(r.inputsLabelled, 1);
});

test('browser: DOM analysis detects landmarks and focus styling', () => {
  const html = '<html><body><header></header><main></main><nav></nav><style>:focus-visible{outline:2px}</style></body></html>';
  const r = bp.analyzeDom(html);
  assert.equal(r.landmarks, 3);
  assert.equal(r.focusVisible, true);
});

test('browser: DOM analysis reports zero landmarks on a bare page', () => {
  const r = bp.analyzeDom('<html><body><div></div></body></html>');
  assert.equal(r.landmarks, 0);
  assert.equal(r.focusVisible, false);
});

test('browser: DOM analysis detects horizontal overflow markers', () => {
  const html = '<html><body><div style="width:2000px">wide</div></body></html>';
  const r = bp.analyzeDom(html);
  assert.equal(r.overflowRisk, true);
});

test('browser: a render is executed through the injected spawn, never a real browser', () => {
  const calls = [];
  const spawn = (cmd, argv, opts) => {
    calls.push({ cmd, argv, opts });
    return { status: 0, stdout: '<html><body><main></main></body></html>', stderr: '' };
  };
  const r = bp.render({
    chromePath: 'C:/chrome.exe',
    url: 'http://127.0.0.1:3000/',
    viewport: { width: 1280, height: 800 },
    outDir: 'C:/tmp/out',
    spawn
  });
  assert.equal(r.ok, true, r.code);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].opts.shell, false);
  assert.equal(r.dom.landmarks, 1);
});

test('browser: a non-zero browser exit is reported as a failure, not a pass', () => {
  const spawn = () => ({ status: 1, stdout: '', stderr: 'crashed' });
  const r = bp.render({
    chromePath: 'C:/chrome.exe',
    url: 'http://127.0.0.1:3000/',
    viewport: { width: 1280, height: 800 },
    outDir: 'C:/tmp/out',
    spawn
  });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'BROWSER_RENDER_FAILED');
});

test('browser: a render without a spawn function is refused rather than silently skipped', () => {
  const r = bp.render({
    chromePath: 'C:/chrome.exe',
    url: 'http://127.0.0.1:3000/',
    viewport: { width: 1280, height: 800 },
    outDir: 'C:/tmp/out'
  });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'BROWSER_SPAWN_REQUIRED');
});

test('browser: DOM observations feed the design manifest accessibility section', () => {
  const html = '<html><body><header></header><main></main><img src="a.png"><input id="x"></body></html>';
  const section = bp.toAccessibilitySection(bp.analyzeDom(html));
  assert.equal(section.images, 1);
  assert.equal(section.imagesWithAlt, 0);
  assert.equal(section.inputs, 1);
  assert.equal(section.inputsLabelled, 0);
  assert.equal(section.landmarks, 2);
});

// Real render against the installed browser. The fixture server runs in a
// separate process so the synchronous spawn cannot deadlock it.
test('browser: a real headless render produces DOM and a screenshot', () => {
  const { spawn, spawnSync } = require('node:child_process');
  const fs = require('node:fs');
  const os = require('node:os');

  const caps = bp.capabilities({
    browsers: bp.detectBrowsers({
      isFile: (p) => {
        try {
          return fs.existsSync(p);
        } catch {
          return false;
        }
      }
    })
  });
  if (!caps.ok) {
    assert.equal(caps.code, 'BROWSER_UNAVAILABLE');
    return;
  }

  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bp-'));
  const html = '<!doctype html><html><head><style>:focus-visible{outline:2px}</style></head>'
    + '<body><header></header><main><img src="x.png" alt="ok"><input aria-label="q"></main><nav></nav></body></html>';
  const server = spawn(process.execPath, ['-e',
    'const h=require("http");const b=process.env.HTML;'
    + 'h.createServer((q,r)=>{r.writeHead(200,{"content-type":"text/html"});r.end(b)})'
    + '.listen(0,"127.0.0.1",function(){console.log(this.address().port)})'
  ], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, HTML: html } });

  const port = 0;
  let resolved = false;
  server.stdout.on('data', (d) => {
    if (resolved) return;
    const p = Number(String(d).trim());
    if (!p) return;
    resolved = true;
    const r = bp.render({
      chromePath: caps.chromePath,
      url: `http://127.0.0.1:${p}/`,
      viewport: { width: 375, height: 812 },
      outDir,
      spawn: spawnSync
    });
    server.kill();
    assert.equal(r.ok, true, r.code);
    assert.equal(r.dom.landmarks, 3);
    assert.equal(r.dom.images, 1);
    assert.equal(r.dom.imagesWithAlt, 1);
    assert.equal(fs.existsSync(r.screenshotPath), true);
    assert.ok(fs.statSync(r.screenshotPath).size > 0);
  });
});
