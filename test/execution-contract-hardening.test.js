'use strict';

// Deliberately synthetic skill files; tests establish contract mechanics, not
// the availability or quality of installed ECC skills.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { assembleContract, verifyContract, digestOf, optimizeContext } = require('../src/core/execution-contract');
const { getSop, listSops } = require('../src/core/sop-registry');
const { ROLES } = require('../src/core/roles');

function withSkills(t, fn) {
  const root = fs.mkdtempSync(path.join(__dirname, 'fixtures', 'tmp-contract-'));
  const previous = process.env.CONDUCTOR_SKILL_ROOTS;
  try {
    for (const name of new Set(listSops().flatMap(s => s.mandatorySkills))) {
      fs.mkdirSync(path.join(root, name));
      fs.writeFileSync(path.join(root, name, 'SKILL.md'), '# Fixture only\nRequired instruction.\n');
    }
    process.env.CONDUCTOR_SKILL_ROOTS = root;
    return fn();
  } finally {
    if (previous === undefined) delete process.env.CONDUCTOR_SKILL_ROOTS;
    else process.env.CONDUCTOR_SKILL_ROOTS = previous;
    fs.rmSync(root, { recursive: true, force: true });
  }
}

function request(extra = {}) {
  return { runId: 'run', stepId: 'step', attempt: 1, baseRole: 'Builder',
    capabilityId: 'implementation', text: 'implement parser', ...extra };
}

test('registered professional SOP cannot be substituted or silently weakened', t => withSkills(t, () => {
  const other = getSop('SOP-FRONTEND-001');
  const canonical = getSop('SOP-BACKEND-001');
  for (const sop of [other, { ...canonical, executionStages: ['skip verification'] }]) {
    assert.equal(assembleContract(request({ sop })).code, 'SOP_CONTRACT_MISMATCH');
  }
  assert.equal(assembleContract(request({ sop: canonical })).ok, true);
}));

test('professional specialization cannot claim another logical role authority', t => withSkills(t, () => {
  for (const baseRole of ['Scout', 'Conductor']) {
    const result = assembleContract(request({ baseRole, capabilityId: 'research-discovery' }));
    assert.equal(result.ok, true);
    assert.equal(result.contract.leadershipRole.id, 'lead-product-manager');
    assert.deepEqual(result.contract.leadershipRole.permittedOperations, ROLES[baseRole].permittedOperations);
  }
}));

test('issued contracts are deeply immutable', t => withSkills(t, () => {
  const result = assembleContract(request());
  assert.equal(result.ok, true);
  assert.throws(() => result.contract.sop.executionStages.push('skip'));
  assert.throws(() => { result.contract.context[0] = 'forged'; });
  assert.throws(() => { result.contract.leadershipRole.permittedOperations[0] = 'provider_call'; });
  assert.equal(verifyContract({ contract: result.contract, runId: 'run', stepId: 'step', attempt: 1 }).ok, true);
}));

test('a rehashed foreign SOP cannot pass static contract verification', t => withSkills(t, () => {
  const original = assembleContract(request()).contract;
  const { digest, ...body } = structuredClone(original);
  body.sop.id = 'SOP-FRONTEND-001';
  const forged = { ...body, digest: digestOf(body) };
  assert.equal(verifyContract({ contract: forged, runId: 'run', stepId: 'step', attempt: 1 }).code, 'SOP_CONTRACT_MISMATCH');
}));

test('mandatory context over budget cannot be declared dispatchable', t => withSkills(t, () => {
  const context = optimizeContext({ mandatory: ['required'], optional: [], budgetBytes: 1 });
  assert.equal(context.ok, false);
  assert.deepEqual(context.context, ['required']);
  assert.equal(assembleContract(request({ budgetBytes: 1 })).code, 'MANDATORY_CONTEXT_BUDGET_EXCEEDED');
}));

test('explicit invalid context budgets do not become unbounded', t => withSkills(t, () => {
  for (const budgetBytes of [0, -1, 1.5, NaN, Infinity, '1000']) {
    assert.equal(assembleContract(request({ budgetBytes })).code, 'CONTEXT_BUDGET_INVALID');
  }
}));

test('dispatch permission list reflects the actual policy grant', t => withSkills(t, () => {
  const result = assembleContract(request({ baseRole: 'Scout', policy: { roleAuthority: { Scout: ['discover', 'provider_call'] } } }));
  assert.equal(result.ok, true);
  assert.deepEqual(result.contract.leadershipRole.permittedOperations, ['discover']);
  assert.equal(assembleContract(request({ baseRole: 'Scout', policy: { roleAuthority: { Architect: ['plan'] } } })).code, 'LEADERSHIP_BASE_ROLE_UNGRANTED');
}));
