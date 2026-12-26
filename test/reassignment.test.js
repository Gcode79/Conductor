'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const reassignment = require('../src/core/reassignment');

const AGENTS = [
  { id: 'agent-strong', toolCalling: 'reliable', reasoning: 'high', contextTokens: 200000, structuredOutput: 'reliable', coding: 'high', errorRecovery: 'strong' },
  { id: 'agent-mid', toolCalling: 'reliable', reasoning: 'medium', contextTokens: 128000, structuredOutput: 'reliable', coding: 'medium', errorRecovery: 'strong' },
  { id: 'agent-weak', toolCalling: 'unreliable', reasoning: 'low', contextTokens: 32000, structuredOutput: 'unreliable', coding: 'low', errorRecovery: 'weak' }
];

describe('failure classification', () => {
  it('never reassigns an authorization denial', () => {
    const c = reassignment.classifyFailure({ status: 'denied', error: 'policy denied dispatch' });
    assert.equal(c.class, 'authorization');
    assert.equal(c.reassignable, false);
  });

  it('never reassigns an exhausted budget', () => {
    const c = reassignment.classifyFailure({ status: 'budget_exceeded' });
    assert.equal(c.class, 'resource');
    assert.equal(c.reassignable, false);
  });

  it('never reassigns a transient fault before retrying the same agent', () => {
    const c = reassignment.classifyFailure({ status: 'interrupted' });
    assert.equal(c.class, 'transient');
    assert.equal(c.reassignable, false);
  });

  it('reassigns a non-recoverable capability failure', () => {
    const c = reassignment.classifyFailure({ status: 'failed', recoverable: false });
    assert.equal(c.class, 'capability');
    assert.equal(c.reassignable, true);
  });

  it('reassigns a contract failure', () => {
    const c = reassignment.classifyFailure({ status: 'failed', code: 'HANDOFF_INCOMPLETE' });
    assert.equal(c.class, 'contract');
    assert.equal(c.reassignable, true);
  });
});

describe('reassignment planning', () => {
  it('refuses to reassign a denial and reports why', () => {
    const p = reassignment.planReassignment({
      stepId: 's1',
      failure: { status: 'denied' },
      agents: AGENTS,
      maxReassignments: 1
    });
    assert.equal(p.ok, false);
    assert.equal(p.code, 'REASSIGNMENT_NOT_APPLICABLE');
    assert.equal(p.paidFallback, false);
  });

  it('refuses once the reassignment budget is spent', () => {
    const p = reassignment.planReassignment({
      stepId: 's1',
      failure: { status: 'failed', recoverable: false },
      agents: AGENTS,
      reassignmentsUsed: 1,
      maxReassignments: 1
    });
    assert.equal(p.ok, false);
    assert.equal(p.code, 'REASSIGNMENT_LIMIT_REACHED');
  });

  it('fails closed with a precise blocker when no qualified alternative exists', () => {
    const p = reassignment.planReassignment({
      stepId: 's1',
      failure: { status: 'failed', recoverable: false },
      agents: [AGENTS[0]],
      exclude: ['agent-strong'],
      maxReassignments: 1
    });
    assert.equal(p.ok, false);
    assert.equal(p.code, 'NO_QUALIFIED_ALTERNATIVE');
    assert.equal(p.paidFallback, false);
  });

  it('selects a different agent and excludes the failed one', () => {
    const p = reassignment.planReassignment({
      stepId: 's1',
      failure: { status: 'failed', recoverable: false },
      agents: AGENTS,
      exclude: ['agent-strong'],
      maxReassignments: 1
    });
    assert.equal(p.ok, true, p.code);
    assert.equal(p.code, 'AGENT_REASSIGNED');
    assert.notEqual(p.agent.modelId, 'agent-strong');
    assert.equal(p.reassignmentsUsed, 1);
    assert.equal(p.paidFallback, false);
    assert.equal(p.acceptanceTarget, 95);
  });

  it('reports aggregate consumption unchanged so no budget is reset', () => {
    const consumption = { calls: 7, tokens: 4200 };
    const p = reassignment.planReassignment({
      stepId: 's1',
      failure: { status: 'failed', recoverable: false },
      agents: AGENTS,
      exclude: ['agent-strong'],
      maxReassignments: 1,
      consumption
    });
    assert.equal(p.ok, true);
    assert.deepEqual(p.consumption, consumption);
  });

  it('cannot select the same agent twice as the exclusion set grows', () => {
    const first = reassignment.planReassignment({
      stepId: 's1',
      failure: { status: 'failed', recoverable: false },
      agents: AGENTS,
      exclude: ['agent-strong'],
      maxReassignments: 2
    });
    assert.equal(first.ok, true);
    const second = reassignment.planReassignment({
      stepId: 's1',
      failure: { status: 'failed', recoverable: false },
      agents: AGENTS,
      exclude: ['agent-strong', first.agent.modelId],
      reassignmentsUsed: 1,
      maxReassignments: 2
    });
    assert.equal(second.ok, true);
    assert.notEqual(second.agent.modelId, first.agent.modelId);
    assert.equal(second.reassignmentsUsed, 2);
  });
});
