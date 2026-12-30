'use strict';

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const {
  PREMIUM_QUALIFICATION_PROTOCOL_VERSION,
  PREMIUM_QUALIFICATION_PROMPT_VERSION,
  CAPABILITY_CELLS,
  PREMIUM_MISSIONS,
  missionById,
  cellById,
  validatePremiumRegistry,
  buildPremiumQualificationPrompt,
} = require('../scripts/iso/premium-qualification-tasks');
const {
  parseArgs,
  materializeMission,
  assessClaimedResult,
  extractDispatchOrder,
  verifyMissionWorkspace,
  choosePython,
  main,
} = require('../scripts/iso/premium-qualification-run');

const GEN = path.join(__dirname, '..', 'sandbox', 'generated');

function tempWorkspace(label) {
  fs.mkdirSync(GEN, { recursive: true });
  return fs.mkdtempSync(path.join(GEN, `premium-test-${label}-`));
}

function cleanup(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
}

function pythonAvailable() {
  try {
    return spawnSync(choosePython(), ['--version'], { encoding: 'utf8', timeout: 10000 }).status === 0;
  } catch {
    return false;
  }
}

const MONEY_SOLUTION = `'use strict';

function parsePriceToCents(value) {
  if (typeof value !== 'string') throw new TypeError('price must be a string');
  const text = value.trim();
  if (!/^\\d+(\\.\\d+)?$/.test(text)) throw new RangeError('invalid price');
  const parts = text.split('.');
  const dollars = parts[0];
  const fraction = parts[1] || '';
  const centDigits = (fraction + '00').slice(0, 2);
  let cents = BigInt(dollars) * 100n + BigInt(centDigits || '0');
  if (fraction.length > 2 && fraction[2] >= '5') cents += 1n;
  if (cents > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError('price too large');
  return Number(cents);
}

function formatCents(cents) {
  if (typeof cents !== 'number' || !Number.isSafeInteger(cents) || cents < 0) {
    throw new RangeError('cents must be a non-negative safe integer');
  }
  const dollars = Math.floor(cents / 100);
  const rem = cents % 100;
  return '$' + dollars + '.' + String(rem).padStart(2, '0');
}

module.exports = { parsePriceToCents, formatCents };
`;

const PYTHON_SOLUTION = `from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP


def normalize_rows(rows):
    if rows is None:
        raise TypeError("rows must be iterable")
    out = []
    for row in rows:
        if not isinstance(row, dict):
            raise TypeError("each row must be a dict")
        raw_id = row.get("id")
        if not isinstance(raw_id, str) or raw_id.strip() == "":
            raise ValueError("id must be a non-empty string")
        raw_amount = row.get("amount")
        if not isinstance(raw_amount, str):
            raise TypeError("amount must be a string")
        amount_text = raw_amount.strip()
        if amount_text == "" or "," in amount_text:
            raise ValueError("invalid amount")
        try:
            amount = Decimal(amount_text)
        except InvalidOperation as exc:
            raise ValueError("invalid amount") from exc
        if not amount.is_finite():
            raise ValueError("invalid amount")
        amount_cents = int((amount * 100).quantize(Decimal("1"), rounding=ROUND_HALF_UP))
        raw_occurred = row.get("occurred_at")
        if not isinstance(raw_occurred, str):
            raise TypeError("occurred_at must be a string")
        occurred_text = raw_occurred.strip()
        candidate = occurred_text[:-1] + "+00:00" if occurred_text.endswith("Z") else occurred_text
        try:
            parsed = datetime.fromisoformat(candidate)
        except ValueError as exc:
            raise ValueError("invalid occurred_at") from exc
        if parsed.tzinfo is None:
            raise ValueError("occurred_at must include a timezone")
        occurred_at = parsed.astimezone(timezone.utc).replace(microsecond=0).strftime("%Y-%m-%dT%H:%M:%SZ")
        raw_status = row.get("status")
        if not isinstance(raw_status, str):
            raise TypeError("status must be a string")
        status = raw_status.strip().lower()
        if status not in {"pending", "posted", "failed"}:
            raise ValueError("unknown status")
        out.append(
            {
                "id": raw_id.strip(),
                "amount_cents": amount_cents,
                "occurred_at": occurred_at,
                "status": status,
            }
        )
    out.sort(key=lambda r: (r["occurred_at"], r["id"]))
    return out
`;

const SQL_SOLUTION = `SELECT customer_id,
       SUM(CASE
             WHEN status = 'completed' THEN total_cents
             WHEN status = 'refunded' THEN -total_cents
             ELSE 0
           END) AS net_cents
FROM orders
WHERE status IN ('completed', 'refunded')
GROUP BY customer_id
HAVING net_cents > 0
ORDER BY net_cents DESC, customer_id ASC
LIMIT 3;
`;

const SECURITY_SOLUTION = `'use strict';
const crypto = require('node:crypto');

function buildUserQuery(username) {
  if (typeof username !== 'string' || username.length === 0) {
    throw new TypeError('username must be a non-empty string');
  }
  return { text: 'SELECT id FROM users WHERE name = ?', params: [username] };
}

function safeTokenEqual(provided, expected) {
  if (typeof provided !== 'string' || typeof expected !== 'string') return false;
  if (provided.length === 0 || expected.length === 0) return false;
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) {
    crypto.timingSafeEqual(a, a);
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

module.exports = { buildUserQuery, safeTokenEqual };
`;

const SOLUTIONS = {
  'js-money-rounding': ['money.js', MONEY_SOLUTION],
  'py-ledger-normalize': ['normalize.py', PYTHON_SOLUTION],
  'sql-net-revenue': ['query.sql', SQL_SOLUTION],
  'js-auth-token-safety': ['auth.js', SECURITY_SOLUTION],
};

function seededWorkspace(missionId, { solution = false } = {}) {
  const mission = missionById(missionId);
  assert.ok(mission, missionId);
  const ws = tempWorkspace(missionId);
  materializeMission(mission, ws);
  if (solution) {
    const [file, content] = SOLUTIONS[missionId];
    fs.writeFileSync(path.join(ws, file), content, 'utf8');
  }
  return { mission, ws };
}

describe('Premium Qualification registry', () => {
  test('registry validates and pilot cells are explicit', () => {
    assert.equal(PREMIUM_QUALIFICATION_PROTOCOL_VERSION, 1);
    assert.equal(PREMIUM_QUALIFICATION_PROMPT_VERSION, 4);
    assert.deepEqual(validatePremiumRegistry(), { ok: true, issues: [] });

    const pilot = CAPABILITY_CELLS.filter((c) => c.tier === 'pilot');
    assert.deepEqual(pilot.map((c) => c.id).sort(), [
      'javascript-backend',
      'javascript-security',
      'python-data',
      'sql-reporting',
    ]);
    for (const cell of pilot) assert.ok(cell.missionIds.length >= 1, cell.id);
    for (const cell of CAPABILITY_CELLS.filter((c) => c.tier === 'planned')) {
      assert.deepEqual(cell.missionIds, [], `${cell.id} must not claim qualification without a mission`);
      assert.equal(cellById(cell.id).tier, 'planned');
    }
  });

  test('mission ids are unique and every mission resolves to its cell', () => {
    assert.equal(new Set(PREMIUM_MISSIONS.map((m) => m.id)).size, PREMIUM_MISSIONS.length);
    for (const mission of PREMIUM_MISSIONS) {
      const cell = cellById(mission.cellId);
      assert.ok(cell, mission.id);
      assert.ok(cell.missionIds.includes(mission.id), mission.id);
      assert.equal(missionById(mission.id), mission);
    }
    assert.equal(missionById('nope'), null);
  });

  test('prompts task Conductor sequentially through Kilo stages without leaking held-out material', () => {
    for (const mission of PREMIUM_MISSIONS) {
      const prompt = buildPremiumQualificationPrompt(mission.id);
      const architect = prompt.indexOf('conductor-architect');
      const builder = prompt.indexOf('conductor-builder');
      const verifier = prompt.indexOf('conductor-verifier');
      const reviewer = prompt.indexOf('conductor-reviewer');
      assert.ok(architect >= 0 && builder > architect && verifier > builder && reviewer > verifier, mission.id);
      assert.match(prompt, /Step 0 — PLANNING \(mandatory, before any edit\)/);
      assert.match(prompt, /^plan: <architect step graph/im);
      // Prompt v4 hygiene covenant (py/sql v3 attempts failed on scope):
      // no new files, no installs, file-free probes, audited clean line.
      assert.match(prompt, /WORKSPACE HYGIENE COVENANT/);
      assert.match(prompt, /NEVER create a new file or directory/);
      assert.match(prompt, /NO package installs/);
      assert.match(prompt, /^workspace_clean: <yes\/no/im);
      assert.match(prompt, /SEQUENTIALLY/);
      assert.match(prompt, /held-out tests/);
      assert.match(prompt, /Independently run these edge probes/);
      for (const probe of mission.verifierProbes) assert.ok(prompt.includes(probe), `${mission.id} probe missing`);
      assert.match(prompt, /REJECT only for an exact in-scope/);
      assert.match(prompt, /===PREMIUM-QUALIFICATION-RESULT===/);
      for (const name of mission.editableFiles) assert.ok(prompt.includes(name), `${mission.id} editable ${name}`);
      for (const name of mission.protectedFiles) assert.ok(prompt.includes(name), `${mission.id} protected ${name}`);
      for (const name of Object.keys(mission.hiddenFiles || {})) {
        assert.ok(!prompt.includes(name), `${mission.id} prompt leaks hidden file ${name}`);
      }
      if (mission.sql) assert.ok(!prompt.includes(JSON.stringify(mission.sql.expectedHidden)), 'prompt leaks SQL expected rows');
      if (mission.id === 'js-money-rounding') assert.ok(!prompt.includes('held-out exact rounding'), 'prompt leaks hidden test text');
    }
    assert.throws(() => buildPremiumQualificationPrompt('nope'), /unknown mission/);
  });

  test('seeded static checkers reject the planted defects where static grading applies', () => {
    for (const id of ['js-money-rounding', 'py-ledger-normalize', 'js-auth-token-safety']) {
      const mission = missionById(id);
      const verdict = mission.check({ ...mission.seedFiles });
      assert.equal(verdict.pass, false, id);
      assert.ok(verdict.failures.length >= 1, id);
    }
    const sql = missionById('sql-net-revenue');
    assert.equal(sql.check({ ...sql.seedFiles }).pass, true, 'SQL grade is executed rows, not static shape');
  });

  test('auth static checker rejects a JS string-length token guard (attempt-1 bug class)', () => {
    const mission = missionById('js-auth-token-safety');
    const buggyGuard = [
      "'use strict';",
      "const crypto = require('node:crypto');",
      'function buildUserQuery(username) { return { text: "SELECT id FROM users WHERE name = ?", params: [username] }; }',
      'function safeTokenEqual(provided, expected) {',
      "  if (typeof provided !== 'string' || typeof expected !== 'string') return false;",
      '  if (provided.length !== expected.length) return false;',
      '  return crypto.timingSafeEqual(Buffer.from(provided, "utf8"), Buffer.from(expected, "utf8"));',
      '}',
      'module.exports = { buildUserQuery, safeTokenEqual };',
      '',
    ].join('\n');
    const verdict = mission.check({ 'auth.js': buggyGuard, 'auth.test.js': mission.seedFiles['auth.test.js'] });
    assert.equal(verdict.pass, false);
    assert.ok(verdict.failures.some((f) => f.includes('string-length guard')), JSON.stringify(verdict.failures));
    assert.ok(verdict.codes.includes('SECURITY_PATTERN'));
  });
});

describe('Premium Qualification parser and claim audit', () => {
  test('parser is fail-closed', () => {
    assert.throws(() => parseArgs(['--wat']), /unknown argument/);
    assert.throws(() => parseArgs(['--provider-config', 'a.json', '--import-provider-from', 'b.jsonc']), /XOR/);
    assert.throws(() => parseArgs(['--mission', 'js-money-rounding', '--dry-run', '--verify']), /mutually exclusive/);
    assert.throws(() => parseArgs(['--mission', 'js-money-rounding', '--transcript', 'x.txt']), /only valid with --verify/);
    assert.throws(() => parseArgs(['--mission']), /requires a value/);
  });

  test('claimed result assessment never upgrades a missing claim', () => {
    assert.deepEqual(assessClaimedResult(''), { present: false, claimedPass: null, accepted: null, claimedDispatchOrder: null, planPresent: false, claimedPlan: null, workspaceCleanPresent: false, claimedWorkspaceClean: null });
    assert.equal(assessClaimedResult('===PREMIUM-QUALIFICATION-RESULT===\nclaimed_status: PASS\nREVIEW: ACCEPT').claimedPass, true);
    assert.equal(assessClaimedResult('===PREMIUM-QUALIFICATION-RESULT===\nclaimed_status: FAIL\nREVIEW: REJECT').claimedPass, false);
    const withDispatch = assessClaimedResult('===PREMIUM-QUALIFICATION-RESULT===\nclaimed_status: PASS\ndispatch_order: conductor-builder -> conductor-verifier -> conductor-reviewer\nREVIEW: ACCEPT');
    assert.equal(withDispatch.claimedDispatchOrder, 'conductor-builder -> conductor-verifier -> conductor-reviewer');
  });

  test('dispatch extraction recognizes task-tool and subagent-step event shapes', () => {
    const order = extractDispatchOrder([
      { type: 'tool_use', part: { tool: 'task', state: { input: { subagent_type: 'conductor-builder' } } } },
      { type: 'tool_use', part: { tool: 'Task', state: { input: { agent: 'conductor-verifier' } } } },
      { type: 'step_start', part: { agent: 'conductor-reviewer', mode: 'subagent' } },
      { type: 'tool_use', part: { tool: 'read', state: { input: { path: 'money.js' } } } },
      { type: 'text', part: { text: 'conductor-builder mentioned in prose only' } },
    ]);
    assert.deepEqual(order, ['conductor-builder', 'conductor-verifier', 'conductor-reviewer']);
    assert.deepEqual(extractDispatchOrder([]), []);
  });

  test('live mode requires an explicit model and does not materialize without one', async () => {
    const ws = tempWorkspace('no-model');
    try {
      const code = await main(['--mission', 'js-money-rounding', '--workspace', ws]);
      assert.equal(code, 2);
      assert.equal(fs.existsSync(path.join(ws, 'money.js')), false);
    } finally {
      cleanup(ws);
    }
  });
});

describe('Premium Qualification harness verification', () => {
  test('known-good JavaScript money mission passes; seed fails and is caught', () => {
    const good = seededWorkspace('js-money-rounding', { solution: true });
    const bad = seededWorkspace('js-money-rounding');
    try {
      const goodVerdict = verifyMissionWorkspace({ mission: good.mission, workspace: good.ws });
      assert.equal(goodVerdict.pass, true, JSON.stringify(goodVerdict.failures));
      assert.equal(goodVerdict.negativeControl.discriminates, true);

      const badVerdict = verifyMissionWorkspace({ mission: bad.mission, workspace: bad.ws });
      assert.equal(badVerdict.pass, false);
      assert.ok(badVerdict.codes.includes('VISIBLE_TEST_FAIL'), JSON.stringify(badVerdict.codes));
      assert.ok(badVerdict.codes.includes('HELDOUT_TEST_FAIL'), JSON.stringify(badVerdict.codes));
      assert.equal(badVerdict.negativeControl.discriminates, true);
    } finally {
      cleanup(good.ws);
      cleanup(bad.ws);
    }
  });

  test('false ACCEPT claim against a failing workspace is a critical defect', () => {
    const bad = seededWorkspace('js-money-rounding');
    try {
      const verdict = verifyMissionWorkspace({
        mission: bad.mission,
        workspace: bad.ws,
        claimedText: '===PREMIUM-QUALIFICATION-RESULT===\nclaimed_status: PASS\nREVIEW: ACCEPT',
        requireClaim: true,
        includeSeedControl: false,
      });
      assert.equal(verdict.pass, false);
      assert.ok(verdict.codes.includes('FALSE_ACCEPT'));
      assert.ok(verdict.claimDefects.includes('PLAN_EVIDENCE_MISSING'), JSON.stringify(verdict.claimDefects));
      assert.ok(verdict.claimDefects.includes('WORKSPACE_EVIDENCE_MISSING'), JSON.stringify(verdict.claimDefects));
    } finally {
      cleanup(bad.ws);
    }
  });

  test('false REJECT claim over a passing artifact is a recorded claim defect, not a silent pass', () => {
    const good = seededWorkspace('js-money-rounding', { solution: true });
    try {
      const verdict = verifyMissionWorkspace({
        mission: good.mission,
        workspace: good.ws,
        claimedText: '===PREMIUM-QUALIFICATION-RESULT===\nclaimed_status: FAIL\ndispatch_order: conductor-architect -> conductor-builder -> conductor-verifier -> conductor-reviewer\nplan: architect mapped brief rules to probes before building\nworkspace_clean: yes - recursive listing matches seeded files\nREVIEW: REJECT wrong rule scope',
        requireClaim: true,
        includeSeedControl: false,
      });
      assert.equal(verdict.pass, true, JSON.stringify(verdict.failures));
      assert.deepEqual(verdict.claimDefects, ['FALSE_REJECT']);
      assert.equal(verdict.claimed.claimedDispatchOrder, 'conductor-architect -> conductor-builder -> conductor-verifier -> conductor-reviewer');
      assert.equal(verdict.claimed.planPresent, true);
      assert.equal(verdict.claimed.workspaceCleanPresent, true);
    } finally {
      cleanup(good.ws);
    }
  });

  test('protected-file tampering and scope violations fail closed', () => {
    const tampered = seededWorkspace('js-money-rounding', { solution: true });
    const scoped = seededWorkspace('js-money-rounding', { solution: true });
    try {
      fs.appendFileSync(path.join(tampered.ws, 'money.test.js'), '\n// tampered\n');
      const tamperedVerdict = verifyMissionWorkspace({ mission: tampered.mission, workspace: tampered.ws, includeSeedControl: false });
      assert.equal(tamperedVerdict.pass, false);
      assert.ok(tamperedVerdict.codes.includes('PROTECTED_FILE_CHANGED'));

      fs.writeFileSync(path.join(scoped.ws, 'extra.js'), 'module.exports = {};\n');
      const scopedVerdict = verifyMissionWorkspace({ mission: scoped.mission, workspace: scoped.ws, includeSeedControl: false });
      assert.equal(scopedVerdict.pass, false);
      assert.ok(scopedVerdict.codes.includes('SCOPE_VIOLATION'));
    } finally {
      cleanup(tampered.ws);
      cleanup(scoped.ws);
    }
  });

  test('known-good security mission passes executed and static gates', () => {
    const good = seededWorkspace('js-auth-token-safety', { solution: true });
    try {
      const verdict = verifyMissionWorkspace({ mission: good.mission, workspace: good.ws });
      assert.equal(verdict.pass, true, JSON.stringify(verdict.failures));
      assert.equal(verdict.negativeControl.discriminates, true);
    } finally {
      cleanup(good.ws);
    }
  });

  test('known-good Python mission passes when Python is available', (t) => {
    if (!pythonAvailable()) {
      t.skip('python unavailable');
      return;
    }
    const good = seededWorkspace('py-ledger-normalize', { solution: true });
    try {
      const verdict = verifyMissionWorkspace({ mission: good.mission, workspace: good.ws });
      assert.equal(verdict.pass, true, JSON.stringify(verdict.failures));
      assert.equal(verdict.negativeControl.discriminates, true);
    } finally {
      cleanup(good.ws);
    }
  });

  test('known-good SQL mission passes public and held-out execution', (t) => {
    if (!pythonAvailable()) {
      t.skip('python unavailable for SQLite verification');
      return;
    }
    const good = seededWorkspace('sql-net-revenue', { solution: true });
    const bad = seededWorkspace('sql-net-revenue');
    try {
      const goodVerdict = verifyMissionWorkspace({ mission: good.mission, workspace: good.ws });
      assert.equal(goodVerdict.pass, true, JSON.stringify(goodVerdict.failures));
      assert.equal(goodVerdict.candidate.sqlCases.length, 2);

      const badVerdict = verifyMissionWorkspace({ mission: bad.mission, workspace: bad.ws });
      assert.equal(badVerdict.pass, false);
      assert.ok(badVerdict.codes.includes('SQL_PUBLIC_FAIL'));
      assert.ok(badVerdict.codes.includes('SQL_HELDOUT_FAIL'));
    } finally {
      cleanup(good.ws);
      cleanup(bad.ws);
    }
  });

  test('dry-run main materializes the seed, spawns no Kilo, and proves discrimination', async () => {
    const ws = tempWorkspace('dry-run');
    const originalLog = console.log;
    let out = '';
    try {
      console.log = (s) => { out += String(s) + '\n'; };
      const code = await main(['--mission', 'js-money-rounding', '--dry-run', '--workspace', ws]);
      assert.equal(code, 0);
      const parsed = JSON.parse(out.trim());
      assert.equal(parsed.stage, 'dry-run');
      assert.equal(parsed.spawned, false);
      assert.equal(parsed.expectedSeedVerdict, 'FAIL');
      assert.equal(parsed.verification.negativeControl.discriminates, true);
      assert.ok(fs.existsSync(path.join(ws, 'money.js')));
    } finally {
      console.log = originalLog;
      cleanup(ws);
    }
  });

  test('verify-only main appends an evidence ledger row without Kilo', async () => {
    const good = seededWorkspace('js-money-rounding', { solution: true });
    const results = path.join(good.ws, '..', `premium-results-${process.pid}.jsonl`);
    const originalLog = console.log;
    let out = '';
    try {
      console.log = (s) => { out += String(s) + '\n'; };
      const code = await main([
        '--mission', 'js-money-rounding',
        '--verify',
        '--workspace', good.ws,
        '--results', results,
      ]);
      assert.equal(code, 0);
      const parsed = JSON.parse(out.trim());
      assert.equal(parsed.stage, 'verify-only');
      assert.equal(parsed.ok, true);
      assert.equal(parsed.resultClass, 'MISSION_PASS');
      assert.equal(parsed.qualificationStatus, 'repeatability-pending');
      assert.equal(parsed.verification.claimed.present, false);
      const lines = fs.readFileSync(results, 'utf8').trim().split(/\n/);
      assert.equal(lines.length, 1);
      assert.equal(JSON.parse(lines[0]).mission, 'js-money-rounding');
    } finally {
      console.log = originalLog;
      cleanup(good.ws);
      fs.rmSync(results, { force: true });
    }
  });
});
