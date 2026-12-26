'use strict';

// Explicit-path staging for the GitHub synchronization checkpoint.
//
// SOP-GIT-001 forbids indiscriminate staging. This tool stages ONLY the paths in
// the declared inventory, refuses any path that is sensitive or a raw benchmark
// artifact, and defaults to a dry run. It never commits, pushes, merges, rewrites
// history or removes anything from the index.

const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');

const INVENTORY = Object.freeze({
  production: [
    'src/core/leadership.js',
    'src/core/sop-registry.js',
    'src/core/execution-contract.js',
    'src/core/skill-activation.js',
    'src/core/sop-verification.js',
    'src/adapters/contract-prompt.js',
    'src/core/agent-selection.js',
    'src/core/security-verification.js',
    'src/core/runtime.js',
    'src/core/ledger.js',
    'src/adapters/compliance.js',
    'src/harness/multidisciplinary.js',
    'src/harness/observation-provenance.js',
    'src/harness/engineering-executor.js',
    'src/harness/engineering-run.js',
    'src/harness/engineering-lifecycle.js',
    'src/harness/acceptance-contract.js',
    'src/harness/design-quality.js',
    'src/harness/backend-quality.js',
    'src/harness/context-index.js',
    'src/harness/model-capability.js',
    'src/harness/browser-probe.js',
    'src/harness/attestation-orchestration.js',
    'src/harness/dependency-disposition.js',
    'scripts/ci/cli.js',
    'scripts/ci/benchmark-evidence.js',
    'scripts/ci/benchmark-roots.js',
    'scripts/ci/dependency-closure.js',
    'scripts/iso/benchmark-authorize.js',
    'scripts/iso/benchmark-sandbox-run.js',
    'scripts/iso/session-a-run.js',
    'scripts/iso/ops-probe-runbound-payload.js',
    'src/harness/anonymous-qualification.js',
    'src/harness/benchmark-authorization.js',
    'src/harness/benchmark-execution-record.js',
    'src/harness/kilo-provider-transport.js',
    'src/harness/qualification-authorization.js'
  ],
  tests: [
    'test/leadership.test.js',
    'test/sop-registry.test.js',
    'test/professional-execution.test.js',
    'test/model-integration.test.js',
    'test/agent-selection.test.js',
    'test/multidisciplinary.test.js',
    'test/runtime-sop.test.js',
    'test/observation-provenance.test.js',
    'test/engineering-executor.test.js',
    'test/engineering-run.test.js',
    'test/engineering-lifecycle.test.js',
    'test/engineering-negative-controls.test.js',
    'test/acceptance-contract.test.js',
    'test/design-quality.test.js',
    'test/backend-quality.test.js',
    'test/context-index.test.js',
    'test/model-capability.test.js',
    'test/model-adaptation.test.js',
    'test/browser-probe.test.js',
    'test/attestation-orchestration.test.js',
    'test/attestation-successor.test.js',
    'test/dependency-disposition.test.js',
    'test/benchmark-classification.test.js',
    'test/benchmark-roots.test.js',
    'test/benchmark-trust-boundary.test.js',
    'test/dependency-closure.test.js',
    'test/dependency-resolution.test.js',
    'test/ops-probe-runbound.test.js',
    'test/anonymous-qualification.test.js',
    'test/benchmark-contracts.test.js',
    'test/ci-validators.test.js',
    'test/qualification-route-registry.test.js'
  ],
  fixtures: ['test/helpers/observation-fixture.js'],
  docs: [
    'docs/MODEL-INTEGRATION-AND-ORCHESTRATION-2026-12-25.md',
    'docs/PROFESSIONAL-EXECUTION-REMEDIATION-2026-12-25.md',
    'docs/DYNAMIC-LEADERSHIP-SOP-ARCHITECTURE-2026-12-25.md',
    'docs/PRIMARY-RUNTIME-INTEGRATION-AND-GITHUB-CHECKPOINT-2026-12-25.md',
    'docs/TARGETED-ACCEPTANCE-REMEDIATION-2026-12-25.md',
    'docs/KILO-PRE-EXECUTION-QUALIFICATION-2026-12-25.md',
    'docs/AUTONOMOUS-EXECUTION-SPRINT-2026-12-25.md',
    'docs/PREMIUM-HARNESS-2026-12-25.md',
    'docs/RUNTIME-INTEGRATION-2026-12-25.md',
    'docs/FINAL-OFFLINE-HARDENING-2026-12-25.md',
    'docs/KILO-AUDIT-REMEDIATION-2026-12-25.md',
    'docs/ATTESTATION-RUN-BINDING-PROCEDURE.md',
    'docs/REVIEW-FINDING-DISPOSITION.md',
    'docs/BENCHMARK-READINESS-MATRIX.md',
    'docs/AUTHORIZATION-REQUEST-DRAFT-0.2C.md'
  ],
  config: ['baseline/freeze/freeze-pins.json'],
  scripts: ['scripts/ci/candidate-identity.js'],
  skills: [
    'skills/LICENSE',
    'skills/PROVENANCE.json',
    'skills/ai-regression-testing/SKILL.md',
    'skills/api-design/SKILL.md',
    'skills/architecture-decision-records/SKILL.md',
    'skills/autonomous-loops/SKILL.md',
    'skills/backend-patterns/SKILL.md',
    'skills/blueprint/SKILL.md',
    'skills/browser-qa/SKILL.md',
    'skills/context-budget/SKILL.md',
    'skills/contract-first/SKILL.md',
    'skills/database-migrations/SKILL.md',
    'skills/frontend-design-direction/SKILL.md',
    'skills/frontend-patterns/SKILL.md',
    'skills/security-review/SKILL.md',
    'skills/verification-loop/SKILL.md'
  ]
});

const FORBIDDEN = Object.freeze([
  /^evidence\/benchmark-runs\//,
  /^evidence\/qualification-consumption\//,
  /^evidence\/qualification-authorization\.key$/,
  /kilo-anonymous-qualification-authorization\.json$/,
  /^node_modules\//,
  /^test\/fixtures\/tmp-/,
  /\.env$/,
  /\.pem$/,
  /\.key$/
]);

function allPaths() {
  return Object.entries(INVENTORY).flatMap(([group, paths]) => paths.map((p) => ({ group, path: p })));
}

function inspect() {
  const entries = allPaths();
  const missing = entries.filter((e) => !fs.existsSync(path.join(ROOT, e.path)));
  const forbidden = entries.filter((e) => FORBIDDEN.some((re) => re.test(e.path)));
  return { entries, missing, forbidden };
}

function git(args) {
  return spawnSync('git', args, { cwd: ROOT, encoding: 'utf8' });
}

function main(argv) {
  const apply = argv.includes('--apply');
  const { entries, missing, forbidden } = inspect();
  console.log(`CHECKPOINT_INVENTORY=${entries.length}`);
  for (const group of Object.keys(INVENTORY)) {
    console.log(`  ${group}=${INVENTORY[group].length}`);
  }
  if (missing.length > 0) {
    for (const m of missing) console.log(`CHECKPOINT_MISSING=${m.path}`);
    console.log('CHECKPOINT_STAGING=REFUSED reason=missing_paths');
    process.exitCode = 1;
    return;
  }
  if (forbidden.length > 0) {
    for (const f of forbidden) console.log(`CHECKPOINT_FORBIDDEN=${f.path}`);
    console.log('CHECKPOINT_STAGING=REFUSED reason=forbidden_paths');
    process.exitCode = 1;
    return;
  }
  if (!apply) {
    console.log('CHECKPOINT_STAGING=DRY_RUN');
    for (const e of entries) console.log(`  stage ${e.path}`);
    return;
  }
  const res = git(['add', '--', ...entries.map((e) => e.path)]);
  if (res.status !== 0) {
    console.log(`CHECKPOINT_STAGING=FAILED ${(res.stderr || '').trim().split('\n')[0]}`);
    process.exitCode = 1;
    return;
  }
  const staged = git(['diff', '--cached', '--name-only']);
  const count = staged.stdout.split('\n').filter((l) => l.trim().length > 0).length;
  console.log(`CHECKPOINT_STAGING=APPLIED staged=${count}`);
}

if (require.main === module) main(process.argv.slice(2));

module.exports = { INVENTORY, FORBIDDEN, allPaths, inspect };
