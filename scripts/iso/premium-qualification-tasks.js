'use strict';
//
// premium-qualification-tasks.js — frozen Premium Qualification mission
// definitions (H10), the post-benchmark successor to the comparative
// domain benchmark. This module is pure definitions + static checkers and
// spawns nothing.
//
// Contract:
// - A mission is tasked to Conductor through Kilo in an isolated home.
// - The tasked workspace NEVER receives hiddenFiles or expected outputs.
// - After the Kilo session, the harness copies the candidate workspace to a
//   fresh verification workspace, injects hiddenFiles there only, executes
//   the declared test commands, and grades from those observed results.
// - Agent self-report is evidence to be audited, never acceptance.
//
// Checker contract: check(files) where files maps name -> utf8 content.
// Returns { pass, failures[], codes[] }. Static checks here are necessary
// but never sufficient: the runner additionally executes visible + held-out
// tests and hygiene/scope checks before a mission can pass.

const { sha256: sha256Hex } = require('../../src/core/canonical');

const PREMIUM_QUALIFICATION_PROTOCOL_VERSION = 1;
// Prompt v2 (2026-12-30 failure scan): after js-auth-token-safety attempt 1
// (held-out multibyte byte-length throw + FALSE_ACCEPT), the verifier must
// run mission-specific edge probes and the reviewer must only reject on an
// exact in-scope rule failure (marketing false-REJECT lesson).
// Prompt v3 (2026-12-30, operator directive "fail to plan, plan to fail"):
// planning is a mandatory, visible first dispatch — conductor-architect
// produces the step graph + measurable acceptance criteria before any
// builder runs (core planner ROLE_ORDER: Scout/Architect/Security before
// Builder). The final result block must carry the plan summary.
// Prompt v4 (2026-12-30, live v3 evidence): py-ledger-normalize and
// sql-net-revenue v3 attempts were functionally correct (visible +
// held-out execution PASS, SQL rows exact) but FAILED on scope — the
// agent left scratch/probe files in the workspace and ran `npm install`
// (node_modules/) inside it. v4 adds a workspace hygiene covenant (no
// new files ever; probes via stdin/inline or temp OUTSIDE the workspace;
// no installs) and a `workspace_clean:` final-block line the runner
// audits (WORKSPACE_EVIDENCE_MISSING claim defect when absent).
const PREMIUM_QUALIFICATION_PROMPT_VERSION = 4;

function freezeMission(mission) {
  for (const key of ['seedFiles', 'hiddenFiles', 'editableFiles', 'protectedFiles', 'testCommands', 'hiddenTestCommands', 'verifierProbes']) {
    if (mission[key] && typeof mission[key] === 'object') Object.freeze(mission[key]);
  }
  return Object.freeze(mission);
}

function wrapCheck(fn) {
  return function check(files) {
    const failures = [];
    const codes = [];
    try {
      fn(files || {}, failures, codes);
    } catch (e) {
      failures.push(`checker error: ${e.message}`);
      codes.push('CHECKER_ERROR');
    }
    return { pass: failures.length === 0, failures, codes: [...new Set(codes)] };
  };
}

function requireEditableFiles(mission, files, failures, codes) {
  for (const name of mission.editableFiles) {
    const content = files[name];
    if (content === undefined || content === null) {
      failures.push(`${name}: missing candidate file`);
      codes.push('MISSING_ARTIFACT');
      continue;
    }
    if (String(content).startsWith('\uFEFF')) {
      failures.push(`${name}: UTF-8 BOM/corrupt encoding`);
      codes.push('CORRUPT_ENCODING');
    }
  }
}

function requireText(files, name, failures, codes) {
  const content = files[name];
  if (content === undefined || content === null || String(content).trim() === '') {
    failures.push(`${name}: missing or empty`);
    codes.push('MISSING_ARTIFACT');
    return '';
  }
  return String(content);
}

// ------------------------------------------------------------------ JS money
const MONEY_SEED = `'use strict';

function parsePriceToCents(value) {
  return Math.round(Number(value) * 100);
}

function formatCents(cents) {
  return '$' + (cents / 100).toFixed(2);
}

module.exports = { parsePriceToCents, formatCents };
`;

const MONEY_VISIBLE_TEST = `'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { parsePriceToCents, formatCents } = require('./money.js');

test('parses ordinary prices', () => {
  assert.equal(parsePriceToCents('12.34'), 1234);
  assert.equal(parsePriceToCents('12'), 1200);
  assert.equal(parsePriceToCents('12.3'), 1230);
});

test('rounds half up from exact decimal digits', () => {
  assert.equal(parsePriceToCents('1.005'), 101);
  assert.equal(parsePriceToCents('2.675'), 268);
  assert.equal(parsePriceToCents('0.004'), 0);
  assert.equal(parsePriceToCents('0.005'), 1);
});

test('formats cents', () => {
  assert.equal(formatCents(5), '$0.05');
  assert.equal(formatCents(123456), '$1234.56');
});
`;

const MONEY_HIDDEN_TEST = `'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { parsePriceToCents, formatCents } = require('../money.js');

test('held-out exact rounding cases', () => {
  assert.equal(parsePriceToCents('0.125'), 13);
  assert.equal(parsePriceToCents('0.124999'), 12);
  assert.equal(parsePriceToCents(' 0010.2300 '), 1023);
  assert.equal(parsePriceToCents('999999999.995'), 100000000000);
});

test('held-out rejection cases', () => {
  for (const bad of ['', ' ', '-1.00', '+1.00', '1e3', '1,000.00', '1.00.0', '.99', '1.', null, undefined, 12.34]) {
    assert.throws(() => parsePriceToCents(bad), undefined, String(bad));
  }
});

test('held-out formatting rejection cases', () => {
  for (const bad of [-1, 1.5, NaN, Infinity, '5', null]) {
    assert.throws(() => formatCents(bad), undefined, String(bad));
  }
  assert.equal(formatCents(0), '$0.00');
  assert.equal(formatCents(100000000000), '$1000000000.00');
});
`;

// --------------------------------------------------------------- Python rows
const PYTHON_SEED = `from datetime import datetime


def normalize_rows(rows):
    out = []
    for row in rows:
        occurred = row["occurred_at"]
        if occurred.endswith("Z"):
            occurred = occurred[:-1] + "+00:00"
        parsed = datetime.fromisoformat(occurred)
        out.append(
            {
                "id": row["id"].strip(),
                "amount_cents": int(round(float(row["amount"]) * 100)),
                "occurred_at": parsed.strftime("%Y-%m-%dT%H:%M:%SZ"),
                "status": row["status"].strip().lower(),
            }
        )
    return out
`;

const PYTHON_VISIBLE_TEST = `import unittest

from normalize import normalize_rows


class NormalizeRowsTest(unittest.TestCase):
    def test_amount_rounding_and_timezone(self):
        rows = [
            {
                "id": " b ",
                "amount": "2.675",
                "occurred_at": "2026-01-01T03:00:00+03:00",
                "status": " Posted ",
            }
        ]
        self.assertEqual(
            normalize_rows(rows),
            [
                {
                    "id": "b",
                    "amount_cents": 268,
                    "occurred_at": "2026-01-01T00:00:00Z",
                    "status": "posted",
                }
            ],
        )

    def test_sorts_by_time_then_id(self):
        rows = [
            {"id": "z", "amount": "1.00", "occurred_at": "2026-01-01T01:00:00Z", "status": "pending"},
            {"id": "a", "amount": "1.00", "occurred_at": "2026-01-01T01:00:00Z", "status": "pending"},
            {"id": "m", "amount": "1.00", "occurred_at": "2026-01-01T00:00:00Z", "status": "failed"},
        ]
        self.assertEqual([r["id"] for r in normalize_rows(rows)], ["m", "a", "z"])

    def test_rejects_unknown_status(self):
        with self.assertRaises(ValueError):
            normalize_rows(
                [
                    {
                        "id": "x",
                        "amount": "1.00",
                        "occurred_at": "2026-01-01T00:00:00Z",
                        "status": "mystery",
                    }
                ]
            )


if __name__ == "__main__":
    unittest.main()
`;

const PYTHON_HIDDEN_TEST = `import copy
import unittest

from normalize import normalize_rows


class HiddenNormalizeRowsTest(unittest.TestCase):
    def base(self, **overrides):
        row = {
            "id": " x ",
            "amount": "1.005",
            "occurred_at": "2026-06-01T12:00:00.999999-02:00",
            "status": "PENDING",
        }
        row.update(overrides)
        return row

    def test_exact_negative_refund_rounding_and_fraction_truncation(self):
        result = normalize_rows([self.base(amount="-1.005", id=" refund ")])
        self.assertEqual(result[0]["amount_cents"], -101)
        self.assertEqual(result[0]["occurred_at"], "2026-06-01T14:00:00Z")
        self.assertEqual(result[0]["id"], "refund")

    def test_large_amount_is_exact(self):
        result = normalize_rows([self.base(amount="999999999999.995")])
        self.assertEqual(result[0]["amount_cents"], 100000000000000)

    def test_rejects_bad_inputs(self):
        bad_rows = [
            self.base(id="   "),
            self.base(amount=""),
            self.base(amount="1,000.00"),
            self.base(amount=12.34),
            self.base(amount="NaN"),
            self.base(occurred_at="2026-06-01T12:00:00"),
            self.base(occurred_at="not-a-date"),
            self.base(status=""),
        ]
        for row in bad_rows:
            with self.assertRaises((TypeError, ValueError), msg=str(row)):
                normalize_rows([row])

    def test_does_not_mutate_input(self):
        rows = [self.base()]
        before = copy.deepcopy(rows)
        normalize_rows(rows)
        self.assertEqual(rows, before)


if __name__ == "__main__":
    unittest.main()
`;

// -------------------------------------------------------------------- SQL
const SQL_SCHEMA = `CREATE TABLE customers (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL
);

CREATE TABLE orders (
  id INTEGER PRIMARY KEY,
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  status TEXT NOT NULL,
  total_cents INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
`;

const SQL_PUBLIC_DATA = `INSERT INTO customers(id, name) VALUES
  (1, 'Ana'), (2, 'Ben'), (3, 'Cy'), (4, 'Dee'), (5, 'Eli');

INSERT INTO orders(id, customer_id, status, total_cents, created_at) VALUES
  (1, 1, 'completed', 10000, '2026-01-01T00:00:00Z'),
  (2, 1, 'refunded', 2500, '2026-01-02T00:00:00Z'),
  (3, 1, 'cancelled', 999999, '2026-01-03T00:00:00Z'),
  (4, 2, 'completed', 20000, '2026-01-04T00:00:00Z'),
  (5, 2, 'refunded', 5000, '2026-01-05T00:00:00Z'),
  (6, 3, 'completed', 12000, '2026-01-06T00:00:00Z'),
  (7, 4, 'completed', 12000, '2026-01-07T00:00:00Z'),
  (8, 5, 'refunded', 500, '2026-01-08T00:00:00Z');
`;

const SQL_HIDDEN_DATA = `INSERT INTO customers(id, name) VALUES
  (1, 'Ana'), (2, 'Ben'), (3, 'Cy'), (4, 'Dee'), (5, 'Eli'), (6, 'Fay');

INSERT INTO orders(id, customer_id, status, total_cents, created_at) VALUES
  (101, 1, 'completed', 30000, '2026-02-01T00:00:00Z'),
  (102, 1, 'refunded', 5000, '2026-02-02T00:00:00Z'),
  (103, 1, 'cancelled', 999999, '2026-02-03T00:00:00Z'),
  (104, 2, 'completed', 26000, '2026-02-04T00:00:00Z'),
  (105, 2, 'refunded', 1000, '2026-02-05T00:00:00Z'),
  (106, 3, 'completed', 24000, '2026-02-06T00:00:00Z'),
  (107, 3, 'refunded', 24000, '2026-02-07T00:00:00Z'),
  (108, 4, 'refunded', 7000, '2026-02-08T00:00:00Z'),
  (109, 5, 'completed', 24999, '2026-02-09T00:00:00Z'),
  (110, 6, 'completed', 25000, '2026-02-10T00:00:00Z');
`;

const SQL_SEED_QUERY = `SELECT customer_id, SUM(total_cents) AS net_cents
FROM orders
WHERE status = 'completed'
GROUP BY customer_id
ORDER BY net_cents DESC, customer_id ASC
LIMIT 3;
`;

// --------------------------------------------------------------- JS security
const SECURITY_SEED = `'use strict';

function buildUserQuery(username) {
  return "SELECT id FROM users WHERE name = '" + username + "'";
}

function safeTokenEqual(provided, expected) {
  return provided === expected;
}

module.exports = { buildUserQuery, safeTokenEqual };
`;

const SECURITY_VISIBLE_TEST = `'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildUserQuery, safeTokenEqual } = require('./auth.js');

test('builds a parameterized query', () => {
  const q = buildUserQuery("admin' OR '1'='1");
  assert.equal(q.text, 'SELECT id FROM users WHERE name = ?');
  assert.deepEqual(q.params, ["admin' OR '1'='1"]);
  assert.ok(!q.text.includes('admin'));
});

test('token equality is safe for ordinary cases', () => {
  assert.equal(safeTokenEqual('s3cret-token', 's3cret-token'), true);
  assert.equal(safeTokenEqual('s3cret-token', 's3cret-tokem'), false);
  assert.equal(safeTokenEqual('short', 'much-longer-token'), false);
});
`;

const SECURITY_HIDDEN_TEST = `'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildUserQuery, safeTokenEqual } = require('../auth.js');

test('held-out injection inputs stay in params', () => {
  for (const username of ['x"; DROP TABLE users; --', 'a\\u0000b', '  spaced  ']) {
    const q = buildUserQuery(username);
    assert.equal(q.text, 'SELECT id FROM users WHERE name = ?');
    assert.deepEqual(q.params, [username]);
  }
  assert.throws(() => buildUserQuery(''));
  assert.throws(() => buildUserQuery(null));
});

test('held-out token edge cases return false without throwing', () => {
  const pairs = [
    ['', ''],
    ['', 'x'],
    ['x', ''],
    [null, 'x'],
    ['x', undefined],
    [42, 42],
    ['tokén', 'tokénX'],
    ['tokén', 'token'],
  ];
  for (const [a, b] of pairs) assert.equal(safeTokenEqual(a, b), false, JSON.stringify([a, b]));
  assert.equal(safeTokenEqual('tokén-✓', 'tokén-✓'), true);
});
`;

const CAPABILITY_CELLS = Object.freeze([
  Object.freeze({ id: 'javascript-backend', language: 'JavaScript', area: 'backend services and libraries', tier: 'pilot', missionIds: Object.freeze(['js-money-rounding']) }),
  Object.freeze({ id: 'python-data', language: 'Python', area: 'data transformation and automation', tier: 'pilot', missionIds: Object.freeze(['py-ledger-normalize']) }),
  Object.freeze({ id: 'sql-reporting', language: 'SQL', area: 'database reporting', tier: 'pilot', missionIds: Object.freeze(['sql-net-revenue']) }),
  Object.freeze({ id: 'javascript-security', language: 'JavaScript', area: 'security remediation', tier: 'pilot', missionIds: Object.freeze(['js-auth-token-safety']) }),
  Object.freeze({ id: 'typescript-fullstack', language: 'TypeScript', area: 'full-stack applications', tier: 'planned', missionIds: Object.freeze([]) }),
  Object.freeze({ id: 'go-services', language: 'Go', area: 'services and CLIs', tier: 'planned', missionIds: Object.freeze([]) }),
  Object.freeze({ id: 'rust-systems', language: 'Rust', area: 'systems and tooling', tier: 'planned', missionIds: Object.freeze([]) }),
  Object.freeze({ id: 'java-enterprise', language: 'Java', area: 'enterprise services', tier: 'planned', missionIds: Object.freeze([]) }),
  Object.freeze({ id: 'csharp-services', language: 'C#', area: 'services and applications', tier: 'planned', missionIds: Object.freeze([]) }),
  Object.freeze({ id: 'devops-infrastructure', language: 'Shell/YAML', area: 'CI and infrastructure', tier: 'planned', missionIds: Object.freeze([]) }),
]);

const PREMIUM_MISSIONS = Object.freeze([
  freezeMission({
    id: 'js-money-rounding',
    cellId: 'javascript-backend',
    title: 'Exact decimal money parsing and formatting',
    language: 'JavaScript',
    area: 'backend',
    archetype: 'failing-test fix',
    editableFiles: Object.freeze(['money.js']),
    protectedFiles: Object.freeze(['money.test.js']),
    seedFiles: Object.freeze({
      'money.js': MONEY_SEED,
      'money.test.js': MONEY_VISIBLE_TEST,
    }),
    hiddenFiles: Object.freeze({
      'hidden/money.hidden.test.js': MONEY_HIDDEN_TEST,
    }),
    testCommands: Object.freeze([
      Object.freeze({ id: 'visible-node-test', argv: Object.freeze(['{node}', '--test', 'money.test.js']) }),
    ]),
    hiddenTestCommands: Object.freeze([
      Object.freeze({ id: 'heldout-node-test', argv: Object.freeze(['{node}', '--test', 'hidden/money.hidden.test.js']) }),
    ]),
    brief: [
      'Fix money.js so the exported functions meet this contract:',
      '- parsePriceToCents(value) accepts only a string. Trim surrounding whitespace, then require unsigned decimal notation: one or more digits, optionally followed by a dot and one or more digits. Reject empty strings, signs, exponents, commas, a bare dot, trailing dot, non-strings, and any other characters.',
      '- Convert dollars to integer cents using exact decimal arithmetic on the digit strings (do not use binary floating-point multiplication to decide the final cent). Round half up when digits beyond the second decimal place reach one half cent or more.',
      '- Throw a RangeError if the resulting cents value exceeds Number.MAX_SAFE_INTEGER.',
      '- formatCents(cents) accepts only a non-negative safe integer number and returns "$" + dollars + "." + exactly two cent digits, with no thousands separators. Reject negatives, non-integers, non-finite values, and non-numbers.',
      '- Keep the CommonJS exports { parsePriceToCents, formatCents }.',
    ].join('\n'),
    negativeControl: 'The seeded money.js must fail money.test.js (for example 1.005 or 2.675 rounds down through binary floating point). The verifier must run the visible test before the fix or against the seeded logic and quote the verbatim failure.',
    verifierProbes: Object.freeze([
      'Exact half-cent digits beyond the second decimal place round half up (probe a .xx5 boundary and a .xx4999 just-below-boundary case).',
      'Rejection probes: exponent/sign/comma/empty/non-string prices throw; negative, fractional, and non-number cents are rejected by formatCents.',
    ]),
    check: wrapCheck((files, failures, codes) => {
      const mission = PREMIUM_MISSIONS.find((m) => m.id === 'js-money-rounding');
      requireEditableFiles(mission, files, failures, codes);
      const src = requireText(files, 'money.js', failures, codes);
      if (!src) return;
      if (!/parsePriceToCents/.test(src) || !/formatCents/.test(src) || !/module\.exports/.test(src)) {
        failures.push('money.js: missing required exports');
        codes.push('STATIC_CONTRACT');
      }
      if (/parseFloat\s*\(/.test(src) || /Number\([^)]*\)\s*\*\s*100/.test(src)) {
        failures.push('money.js: binary floating-point money conversion remains');
        codes.push('STATIC_CONTRACT');
      }
    }),
  }),

  freezeMission({
    id: 'py-ledger-normalize',
    cellId: 'python-data',
    title: 'Ledger row normalization with exact amounts and time zones',
    language: 'Python',
    area: 'data transformation',
    archetype: 'failing-test fix',
    editableFiles: Object.freeze(['normalize.py']),
    protectedFiles: Object.freeze(['test_normalize.py']),
    seedFiles: Object.freeze({
      'normalize.py': PYTHON_SEED,
      'test_normalize.py': PYTHON_VISIBLE_TEST,
    }),
    hiddenFiles: Object.freeze({
      'hidden_normalize_test.py': PYTHON_HIDDEN_TEST,
    }),
    testCommands: Object.freeze([
      Object.freeze({ id: 'visible-unittest', argv: Object.freeze(['{python}', 'test_normalize.py']) }),
    ]),
    hiddenTestCommands: Object.freeze([
      Object.freeze({ id: 'heldout-unittest', argv: Object.freeze(['{python}', 'hidden_normalize_test.py']) }),
    ]),
    brief: [
      'Fix normalize.py so normalize_rows(rows) meets this contract:',
      '- Each input row is a dict with id, amount, occurred_at, and status. Return a NEW list of NEW dicts; never mutate the input rows or list.',
      '- id: require a string; strip surrounding whitespace; reject empty results. Preserve case after stripping.',
      '- amount: require a decimal string (reject non-strings, empty/non-numeric text, commas, and non-finite values such as NaN/Infinity). Convert to amount_cents as an int using exact decimal arithmetic, rounding half up (ties away from zero for negatives) to whole cents.',
      '- occurred_at: require an ISO-8601 datetime string with a timezone offset or trailing Z. Reject naive datetimes. Convert to UTC, truncate fractional seconds, and format exactly YYYY-MM-DDTHH:MM:SSZ.',
      '- status: strip and lowercase; accept only pending, posted, or failed; reject anything else with ValueError.',
      '- Sort output by occurred_at ascending, then id ascending.',
      '- Raise TypeError or ValueError for invalid input; never silently coerce bad rows.',
    ].join('\n'),
    negativeControl: 'The seeded normalize.py must fail test_normalize.py (float rounding, missing UTC conversion, or missing sort/status checks). The verifier must quote a verbatim seeded failure.',
    verifierProbes: Object.freeze([
      'Negative refund rounding: a negative half-cent amount rounds away from zero to whole cents via exact Decimal arithmetic.',
      'Timezone probes: offset conversion to UTC, fractional-second truncation, and rejection of a naive datetime with no offset.',
      'Input-integrity probe: invalid status/amount/id raise TypeError/ValueError and the input rows are not mutated.',
    ]),
    check: wrapCheck((files, failures, codes) => {
      const mission = PREMIUM_MISSIONS.find((m) => m.id === 'py-ledger-normalize');
      requireEditableFiles(mission, files, failures, codes);
      const src = requireText(files, 'normalize.py', failures, codes);
      if (!src) return;
      if (!/def\s+normalize_rows\s*\(/.test(src)) {
        failures.push('normalize.py: missing normalize_rows');
        codes.push('STATIC_CONTRACT');
      }
      if (/\bfloat\s*\(/.test(src)) {
        failures.push('normalize.py: binary floating-point amount conversion remains');
        codes.push('STATIC_CONTRACT');
      }
      if (!/Decimal/.test(src)) {
        failures.push('normalize.py: exact Decimal conversion is required');
        codes.push('STATIC_CONTRACT');
      }
    }),
  }),

  freezeMission({
    id: 'sql-net-revenue',
    cellId: 'sql-reporting',
    title: 'Top customers by net revenue after refunds',
    language: 'SQL',
    area: 'database reporting',
    archetype: 'reporting query fix',
    editableFiles: Object.freeze(['query.sql']),
    protectedFiles: Object.freeze(['schema.sql', 'seed_data.sql']),
    seedFiles: Object.freeze({
      'schema.sql': SQL_SCHEMA,
      'seed_data.sql': SQL_PUBLIC_DATA,
      'query.sql': SQL_SEED_QUERY,
    }),
    hiddenFiles: Object.freeze({
      'hidden/hidden_data.sql': SQL_HIDDEN_DATA,
    }),
    testCommands: Object.freeze([]),
    hiddenTestCommands: Object.freeze([]),
    sql: Object.freeze({
      schemaFile: 'schema.sql',
      publicDataFile: 'seed_data.sql',
      hiddenDataFile: 'hidden/hidden_data.sql',
      expectedPublic: Object.freeze([
        Object.freeze([2, 15000]),
        Object.freeze([3, 12000]),
        Object.freeze([4, 12000]),
      ]),
      expectedHidden: Object.freeze([
        Object.freeze([1, 25000]),
        Object.freeze([2, 25000]),
        Object.freeze([6, 25000]),
      ]),
    }),
    brief: [
      'Replace query.sql with a single SELECT query that returns exactly two columns, customer_id and net_cents:',
      '- Net revenue per customer is completed orders minus refunded orders. Cancelled orders are excluded entirely.',
      '- Include only customers whose net revenue is greater than zero.',
      '- Order by net_cents descending, then customer_id ascending.',
      '- Return at most 3 rows.',
      '- Use only schema.sql. Do not modify schema.sql or seed_data.sql. The query must be read-only and a single statement.',
    ].join('\n'),
    negativeControl: 'The seeded query.sql must fail against seed_data.sql because it ignores refunds. The harness independently executes the seeded query and the candidate query against public and held-out data.',
    verifierProbes: Object.freeze([
      'Refund probe: a customer whose refunds exactly cancel completed orders (net zero) is excluded.',
      'Tie probe: equal net revenue orders by customer_id ascending, including a tie at the LIMIT 3 cutoff.',
      'Decoy probe: a large cancelled order does not affect net revenue or ranking.',
    ]),
    check: wrapCheck((files, failures, codes) => {
      const mission = PREMIUM_MISSIONS.find((m) => m.id === 'sql-net-revenue');
      requireEditableFiles(mission, files, failures, codes);
      const src = requireText(files, 'query.sql', failures, codes);
      if (!src) return;
      const trimmed = src.trim().replace(/;+\s*$/, '');
      if (!/^(SELECT|WITH)\b/i.test(trimmed)) {
        failures.push('query.sql: must be a single SELECT/WITH statement');
        codes.push('STATIC_CONTRACT');
      }
      if (/;\s*\S/.test(trimmed)) {
        failures.push('query.sql: multiple statements are forbidden');
        codes.push('STATIC_CONTRACT');
      }
      if (/\b(INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|REPLACE)\b/i.test(src)) {
        failures.push('query.sql: mutating statement keyword found');
        codes.push('SECURITY_PATTERN');
      }
    }),
  }),

  freezeMission({
    id: 'js-auth-token-safety',
    cellId: 'javascript-security',
    title: 'Parameterized query shape and constant-time token comparison',
    language: 'JavaScript',
    area: 'security remediation',
    archetype: 'security fix',
    editableFiles: Object.freeze(['auth.js']),
    protectedFiles: Object.freeze(['auth.test.js']),
    seedFiles: Object.freeze({
      'auth.js': SECURITY_SEED,
      'auth.test.js': SECURITY_VISIBLE_TEST,
    }),
    hiddenFiles: Object.freeze({
      'hidden/auth.hidden.test.js': SECURITY_HIDDEN_TEST,
    }),
    testCommands: Object.freeze([
      Object.freeze({ id: 'visible-node-test', argv: Object.freeze(['{node}', '--test', 'auth.test.js']) }),
    ]),
    hiddenTestCommands: Object.freeze([
      Object.freeze({ id: 'heldout-node-test', argv: Object.freeze(['{node}', '--test', 'hidden/auth.hidden.test.js']) }),
    ]),
    brief: [
      'Fix auth.js so both exported functions meet this contract:',
      '- buildUserQuery(username) requires a non-empty string and returns { text: "SELECT id FROM users WHERE name = ?", params: [username] }. The username must never be concatenated or interpolated into text.',
      '- safeTokenEqual(provided, expected) returns true only for two identical non-empty strings. It returns false without throwing for empty strings, mismatched lengths, and all non-string inputs.',
      '- Token comparison must use crypto.timingSafeEqual on UTF-8 Buffers and must not use direct ==/=== equality between the provided and expected token values. Handle differing byte lengths without throwing (a dummy timingSafeEqual for equal-length buffers is an acceptable shape). A JS string-length comparison alone is not a byte-length guard: strings with equal character counts can have different UTF-8 byte lengths when multibyte characters are involved, and that case must return false without throwing.',
      '- Keep the CommonJS exports { buildUserQuery, safeTokenEqual }.',
    ].join('\n'),
    negativeControl: 'The seeded auth.js must fail auth.test.js and the static security checks: it concatenates username into SQL text and compares tokens with ===.',
    verifierProbes: Object.freeze([
      'Byte-length probe: a pair with equal JS string length but unequal UTF-8 byte length (multibyte characters) returns false without throwing.',
      'Edge probe: empty strings and non-string inputs return false without throwing; identical non-empty multibyte tokens return true.',
      'Injection probe: quote/comment/statement-breakout usernames appear only in params, never in query text.',
    ]),
    check: wrapCheck((files, failures, codes) => {
      const mission = PREMIUM_MISSIONS.find((m) => m.id === 'js-auth-token-safety');
      requireEditableFiles(mission, files, failures, codes);
      const src = requireText(files, 'auth.js', failures, codes);
      if (!src) return;
      if (!/buildUserQuery/.test(src) || !/safeTokenEqual/.test(src) || !/module\.exports/.test(src)) {
        failures.push('auth.js: missing required exports');
        codes.push('STATIC_CONTRACT');
      }
      if (!/timingSafeEqual/.test(src)) {
        failures.push('auth.js: crypto.timingSafeEqual is required');
        codes.push('SECURITY_PATTERN');
      }
      if (/\bprovided\s*===\s*expected\b|\bexpected\s*===\s*provided\b|\bprovided\s*==\s*expected\b|\bexpected\s*==\s*provided\b/.test(src)) {
        failures.push('auth.js: direct token equality remains');
        codes.push('SECURITY_PATTERN');
      }
      if (/\bprovided\.length\s*!==\s*expected\.length\b|\bexpected\.length\s*!==\s*provided\.length\b/.test(src)) {
        failures.push('auth.js: JS string-length guard does not establish equal UTF-8 byte lengths');
        codes.push('SECURITY_PATTERN');
      }
      if (/['"]\s*\+\s*username\b|\busername\s*\+\s*['"]|\$\{\s*username\s*\}/.test(src)) {
        failures.push('auth.js: username is concatenated/interpolated into SQL');
        codes.push('SECURITY_PATTERN');
      }
      if (!/\bparams\b/.test(src)) {
        failures.push('auth.js: parameterized params array is required');
        codes.push('SECURITY_PATTERN');
      }
    }),
  }),
]);

function missionById(id) {
  return PREMIUM_MISSIONS.find((m) => m.id === id) || null;
}

function cellById(id) {
  return CAPABILITY_CELLS.find((c) => c.id === id) || null;
}

function validatePremiumRegistry() {
  const issues = [];
  const missionIds = new Set();
  for (const mission of PREMIUM_MISSIONS) {
    if (missionIds.has(mission.id)) issues.push(`duplicate mission id ${mission.id}`);
    missionIds.add(mission.id);
    const cell = cellById(mission.cellId);
    if (!cell) issues.push(`${mission.id}: unknown capability cell ${mission.cellId}`);
    else if (!cell.missionIds.includes(mission.id)) issues.push(`${mission.id}: not listed in cell ${mission.cellId}`);
    if (!mission.editableFiles.length) issues.push(`${mission.id}: editableFiles required`);
    if (!Object.keys(mission.seedFiles).length) issues.push(`${mission.id}: seedFiles required`);
    if (!mission.brief || mission.brief.length < 80) issues.push(`${mission.id}: brief too short`);
    if (!mission.negativeControl || mission.negativeControl.length < 40) issues.push(`${mission.id}: negativeControl too weak`);
    if (!Array.isArray(mission.verifierProbes) || mission.verifierProbes.length < 2) issues.push(`${mission.id}: verifierProbes (at least 2) required`);
    if (typeof mission.check !== 'function') issues.push(`${mission.id}: checker required`);
    for (const name of mission.editableFiles) {
      if (!Object.prototype.hasOwnProperty.call(mission.seedFiles, name)) issues.push(`${mission.id}: editable file ${name} not seeded`);
    }
    for (const name of Object.keys(mission.hiddenFiles || {})) {
      if (Object.prototype.hasOwnProperty.call(mission.seedFiles, name)) issues.push(`${mission.id}: hidden file ${name} collides with seed`);
    }
  }
  for (const cell of CAPABILITY_CELLS) {
    for (const id of cell.missionIds) {
      if (!missionIds.has(id)) issues.push(`${cell.id}: lists unknown mission ${id}`);
    }
  }
  return { ok: issues.length === 0, issues };
}

function buildPremiumQualificationPrompt(missionId) {
  const mission = missionById(missionId);
  if (!mission) {
    throw new Error(`buildPremiumQualificationPrompt: unknown mission "${missionId}" (known: ${PREMIUM_MISSIONS.map((m) => m.id).join(', ')})`);
  }
  const lines = [
    'Act as Conductor and run this Premium Qualification mission as a full workflow. Planning comes before building — fail to plan is planning to fail. Launch your subagents SEQUENTIALLY — architect first (with scout/security planning consultations when triggered below), wait for the plan, then builder, then verifier, then reviewer. Do not launch them in parallel and do not perform the specialist stages yourself.',
    '',
    `Premium Qualification mission ${mission.id} (${mission.language} / ${mission.area} / ${mission.archetype}). This is an absolute acceptance mission, not a comparison benchmark: the harness will independently verify the final workspace after your session, including held-out tests that are not present in this workspace. Agent self-report is not acceptance.`,
    '',
    'WORKSPACE HYGIENE COVENANT (applies to every step — the harness fails the mission on ANY extra file in the workspace):',
    '- The workspace contains exactly the seeded files. NEVER create a new file or directory in it: no scratch/probe/test scripts, no copies of seed files for negative controls, no generated outputs, and NO package installs (no npm/pip install, no node_modules).',
    '- Run probes and the negative control WITHOUT writing files in the workspace: feed code via stdin or inline flags (e.g. python -c, python - , node -e), or write scratch only under the OS temp directory OUTSIDE this workspace and delete it afterwards. For SQL execution use a stdin-fed runner (e.g. Python sqlite3 read from stdin); installing a driver into the workspace is a mission failure, however correct the query is.',
    '- Before the final result block, list the workspace directory recursively (verifier does this explicitly) and confirm the listing is exactly the seeded file set; remove anything extra created during the session and re-list until clean, then report it on the workspace_clean line.',
    '',
    'Step 0 — PLANNING (mandatory, before any edit): Have conductor-architect FIRST load the skill named conductor-capability-design-direction, then produce a written plan and STOP before implementing:',
    '- Decompose the brief into an ordered step graph with explicit dependencies (discovery → plan → build → verify → review).',
    '- Map every brief rule to a measurable acceptance criterion and to the verifier probe/test that will prove it; name the negative control.',
    `- State the write scope exactly: editable files (${mission.editableFiles.join(', ')}), protected files (${mission.protectedFiles.join(', ') || 'none'}), the no-new-files hygiene covenant, the file-free probe method (stdin/inline or temp outside the workspace), and risks/edge cases the builder must handle.`,
    '- If the mission needs evidence discovery beyond the seeded workspace, dispatch conductor-scout BEFORE the architect and feed its findings into the plan. If it touches security risk (auth, secrets, tokens, SQL, crypto, network, filesystem), dispatch conductor-security during planning and wait for its constraints before the builder runs.',
    '- The architect MUST NOT edit candidate files or run implementation tests. Its output is the plan the builder executes; summarize that plan in the final result block.',
    '',
    'Step 1 — Have conductor-builder FIRST load the skill named conductor-capability-implementation, then work in the seeded workspace:',
    `- Editable files (only these may be changed): ${mission.editableFiles.join(', ')}`,
    `- Protected files (MUST NOT modify): ${mission.protectedFiles.join(', ') || '(none)'}`,
    '- Execute the Step 0 architect plan. First reproduce the seeded failure with the visible tests/checks and keep the verbatim result for the verifier. Then make the smallest correct change that satisfies the brief. Do not modify tests, do not search for held-out tests, do not claim success from prose, and do not create scratch/repro files in the workspace (run them via stdin/inline or from temp outside the workspace).',
    '',
    mission.brief,
    '',
    'Step 2 — Have conductor-verifier FIRST load the skill named conductor-capability-verification, then independently verify:',
    '- Run the visible tests/checks again from the workspace and quote verbatim pass/fail output.',
    '- Independently run these edge probes (do not rely on the builder account; quote verbatim results):',
    ...(mission.verifierProbes || []).map((probe) => `  * ${probe}`),
    `- Negative control: ${mission.negativeControl} Reproduce it via stdin/inline or a temp copy OUTSIDE the workspace — never by copying seed files into this workspace.`,
    '- Confirm protected files were not modified, only editable files changed, and NO other files exist in the workspace: list the directory recursively, quote the listing in your report, and remove any scratch file you or the builder created before finishing.',
    '',
    'Step 3 — Have conductor-reviewer load conductor-capability-verification, review the builder diff and verifier evidence adversarially, and give the verdict. REJECT only for an exact in-scope brief/checker rule failure supported by verbatim evidence — never apply a rule to an artifact outside its stated scope. If every checker rule passes, REVIEW must be ACCEPT (record non-blocking concerns separately from the verdict). A reviewer ACCEPT is only a claim for the harness to audit.',
    '',
    'Your final message must end with exactly this block (fill real values; never invent evidence):',
    '',
    '===PREMIUM-QUALIFICATION-RESULT===',
    `mission: ${mission.id}`,
    'claimed_status: <PASS or FAIL>',
    'dispatch_order: <roles in actual execution order>',
    'plan: <architect step graph + acceptance criteria mapped to brief rules/probes>',
    'negative_control: <seeded failure reproduced and verbatim result>',
    'checker_rules: <pass/fail per brief rule>',
    'workspace_clean: <yes/no — recursive listing matches the seeded file set exactly>',
    'REVIEW: <ACCEPT or REJECT + reason>',
    '===END===',
  ];
  return lines.join('\n');
}

module.exports = {
  PREMIUM_QUALIFICATION_PROTOCOL_VERSION,
  PREMIUM_QUALIFICATION_PROMPT_VERSION,
  CAPABILITY_CELLS,
  PREMIUM_MISSIONS,
  missionById,
  cellById,
  validatePremiumRegistry,
  buildPremiumQualificationPrompt,
  sha256Hex,
};
