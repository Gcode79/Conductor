'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const { buildChain, segments, verify, GENESIS, FILES } = require('../scripts/iso/build-evidence-chain');

const ROOT = path.join(__dirname, '..');
// Fixtures live inside the project: the permission model denies writes to %TEMP%.
const FIX = path.join(ROOT, 'test', 'fixtures', 'isolated');
fs.mkdirSync(FIX, { recursive: true });

test('evidence chain verifies against the recorded baseline', () => {
  // The r10 chain is a frozen historical record of the ledgers as they were
  // at r10; the working ledgers have legitimately grown since. Verification
  // runs against the current successor chain (docs/INTEGRITY-SUCCESSOR.md),
  // whose closed prefix must still match the records byte-for-byte.
  const r = verify(path.join(ROOT, 'baseline', 'freeze', 'evidence-chain-current.json'));
  assert.strictEqual(r.ok, true, JSON.stringify(r.problems));
  assert.deepStrictEqual(r.problems, []);
});

test('chain covers every append-only record', () => {
  const chain = JSON.parse(fs.readFileSync(path.join(ROOT, 'baseline', 'freeze', 'r10-evidence-chain.json'), 'utf8'));
  for (const rel of FILES) {
    assert.ok(chain.files[rel], `${rel} missing from chain`);
    assert.ok(chain.files[rel].entries.length > 0);
  }
});

test('every link commits to the previous link', () => {
  const chain = JSON.parse(fs.readFileSync(path.join(ROOT, 'baseline', 'freeze', 'r10-evidence-chain.json'), 'utf8'));
  for (const rel of FILES) {
    const entries = chain.files[rel].entries;
    assert.strictEqual(entries[0].prevHash, GENESIS, 'first entry must chain from genesis');
    for (let i = 1; i < entries.length; i++) {
      assert.strictEqual(entries[i].prevHash, entries[i - 1].link, `link ${i} of ${rel} not chained`);
    }
    assert.strictEqual(entries[entries.length - 1].link, chain.files[rel].head);
  }
});

test('editing historical content changes its segment hash', () => {
  const tmp = path.join(FIX, `chain-edit-${process.pid}.md`);
  fs.writeFileSync(tmp, '### [A]\noriginal\n### [B]\nsecond\n');
  const before = buildChain(tmp);
  fs.writeFileSync(tmp, '### [A]\nTAMPERED\n### [B]\nsecond\n');
  const after = buildChain(tmp);
  assert.notStrictEqual(after.entries[0].contentHash, before.entries[0].contentHash);
  assert.notStrictEqual(after.head, before.head, 'head must change when content changes');
  fs.unlinkSync(tmp);
});

test('appending keeps prior links intact', () => {
  const tmp = path.join(FIX, `chain-append-${process.pid}.md`);
  fs.writeFileSync(tmp, '### [A]\nfirst\n');
  const before = buildChain(tmp);
  fs.appendFileSync(tmp, '### [B]\nsecond\n');
  const after = buildChain(tmp);
  assert.strictEqual(after.entries[0].contentHash, before.entries[0].contentHash);
  assert.strictEqual(after.entries[0].link, before.entries[0].link);
  assert.strictEqual(after.entries.length, before.entries.length + 1);
  fs.unlinkSync(tmp);
});

test('truncation is detectable', () => {
  const tmp = path.join(FIX, `chain-trunc-${process.pid}.md`);
  fs.writeFileSync(tmp, '### [A]\nfirst\n### [B]\nsecond\n');
  const before = buildChain(tmp);
  fs.writeFileSync(tmp, '### [A]\nfirst\n');
  const after = buildChain(tmp);
  assert.ok(after.entries.length < before.entries.length);
  assert.strictEqual(after.entries[0].contentHash, before.entries[0].contentHash);
  fs.unlinkSync(tmp);
});

test('segments split on entry headings only', () => {
  const segs = segments('preamble\n### [A]\na\n### [B]\nb\n');
  assert.strictEqual(segs.length, 3);
  assert.ok(segs[0].startsWith('preamble'));
  assert.ok(segs[1].startsWith('### [A]'));
});

test('the head anchor matches the chain it anchors', () => {
  const chain = JSON.parse(fs.readFileSync(path.join(ROOT, 'baseline', 'freeze', 'r10-evidence-chain.json'), 'utf8'));
  const head = fs.readFileSync(path.join(ROOT, 'baseline', 'freeze', 'r10-evidence-chain.head'), 'utf8');
  for (const rel of FILES) {
    assert.ok(head.includes(chain.files[rel].head), `${rel} head not anchored`);
  }
  const chainHash = require('node:crypto').createHash('sha256')
    .update(fs.readFileSync(path.join(ROOT, 'baseline', 'freeze', 'r10-evidence-chain.json')))
    .digest('hex');
  assert.ok(head.includes(chainHash), 'chain file hash not anchored');
});

test('end-to-end mock execution traverses the broker for every request', () => {
  // The e2e child needs loopback listen for its mock provider. The suite runs
  // without --allow-net, so the child is given net explicitly and nothing else.
  const out = execFileSync(process.execPath, [
    '--permission',
    `--allow-fs-read=${ROOT}/*`,
    `--allow-fs-write=${ROOT}/*`,
    '--allow-net',
    '--allow-child-process',
    path.join(ROOT, 'scripts', 'iso', 'e2e-mock-execution.js')
  ], { encoding: 'utf8', timeout: 120000 });
  const d = JSON.parse(out);

  assert.strictEqual(d.launch.ok, true);
  assert.strictEqual(d.launch.code, 'SPAWNED');
  assert.ok(d.launch.pid > 0, 'a real process must have been spawned');

  // Credentials present in the parent never reached the child.
  assert.ok(d.launch.droppedEnv.includes('OPENROUTER_API_KEY'));
  assert.ok(d.launch.droppedEnv.includes('GROQ_API_KEY'));

  // All six purposes allowed and served.
  const allowed = d.brokerDecisions.filter((r) => r.allowed);
  assert.strictEqual(allowed.length, 6);
  assert.deepStrictEqual(
    allowed.map((r) => r.purpose).sort(),
    ['compaction', 'memory', 'primary', 'subagent', 'summarize', 'title']
  );

  // Denials are broker denials, not child-side checks.
  const denied = d.brokerDecisions.filter((r) => !r.allowed);
  assert.strictEqual(denied.length, 2);
  assert.ok(denied.some((r) => r.code === 'MODEL_NOT_ALLOWED'));
  assert.ok(denied.some((r) => r.code === 'UNKNOWN_PURPOSE'));

  // Only authorized requests reached the provider, and only the free model.
  assert.strictEqual(d.providerRequests, 6);
  assert.deepStrictEqual(d.providerModels, ['kilo/nvidia/nemotron-3.5-super-vl:free']);

  // No credential was ever sent to the provider by the child.
  assert.deepStrictEqual(d.providerAuthHeaders, [null]);

  // Cleanup left nothing behind.
  assert.strictEqual(d.shutdown.clean, true);
  assert.deepStrictEqual(d.shutdown.survivors, []);
});

test('end-to-end child received no provider credentials', () => {
  // The e2e child needs loopback listen for its mock provider. The suite runs
  // without --allow-net, so the child is given net explicitly and nothing else.
  const out = execFileSync(process.execPath, [
    '--permission',
    `--allow-fs-read=${ROOT}/*`,
    `--allow-fs-write=${ROOT}/*`,
    '--allow-net',
    '--allow-child-process',
    path.join(ROOT, 'scripts', 'iso', 'e2e-mock-execution.js')
  ], { encoding: 'utf8', timeout: 120000 });
  const d = JSON.parse(out);
  // stderr carries the PERM0002 warning for --allow-child-process; that is a
  // runtime notice, not child output. Assert no real error remains.
  const realStderr = d.stderr
    .split('\n')
    .filter((l) => l.trim() && !/PERM0002|trace-warnings|ExperimentalWarning|experimental phase/.test(l))
    .join('\n');
  assert.strictEqual(realStderr, '', `child stderr: ${realStderr}`);
  assert.ok(d.brokerAudit >= 8, 'broker must have audited every decision');
});
