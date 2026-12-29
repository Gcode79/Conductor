'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { validateSchemaDialect, classifyKey } = require('../src/core/schema-dialect.js');

describe('classifyKey', () => {
  it('accepts gemini allowlist keys, risks standard-only keys, violates extension keys', () => {
    assert.equal(classifyKey('type'), null);
    assert.equal(classifyKey('properties'), null);
    assert.equal(classifyKey('nullable'), null);
    assert.equal(classifyKey('enum'), null);
    assert.equal(classifyKey('additionalProperties'), 'risk');
    assert.equal(classifyKey('anyOf'), 'risk');
    assert.equal(classifyKey('$ref'), 'risk');
    assert.equal(classifyKey('negatable'), 'violation');
    assert.equal(classifyKey('x-custom-extension'), 'violation');
  });
});

describe('validateSchemaDialect', () => {
  it('passes a clean gemini-shaped schema', () => {
    const schema = {
      type: 'object',
      properties: {
        q: { type: 'string', description: 'query', format: 'date-time' },
        n: { type: 'integer', enum: [1, 2, 3] },
        wrap: { type: 'object', properties: { ok: { type: 'boolean', nullable: true } }, required: ['ok'] },
        list: { type: 'array', items: { type: 'string' } },
      },
      required: ['q'],
    };
    assert.deepEqual(validateSchemaDialect(schema), []);
  });

  it('flags the zapier negatable corpus as a violation with exact path', () => {
    const schema = { type: 'object', properties: { limit: { type: 'integer', negatable: true } } };
    assert.deepEqual(validateSchemaDialect(schema), [
      { path: 'inputSchema.properties.limit.negatable', key: 'negatable', severity: 'violation' },
    ]);
  });

  it('flags standard-JSON-Schema-only keys as risks with nested paths', () => {
    const schema = { type: 'object', properties: { inner: { type: 'object', additionalProperties: false } }, additionalProperties: true };
    assert.deepEqual(validateSchemaDialect(schema), [
      { path: 'inputSchema.properties.inner.additionalProperties', key: 'additionalProperties', severity: 'risk' },
      { path: 'inputSchema.additionalProperties', key: 'additionalProperties', severity: 'risk' },
    ]);
  });

  it('does not walk data subtrees (default/example/enum/const values)', () => {
    const schema = {
      type: 'object',
      properties: {
        mode: { type: 'string', enum: ['negatable', 'plain'], default: { negatable: { deep: true } } },
        cfg: { type: 'object', default: { anything: 1 }, example: { whatever: 2 } },
      },
    };
    const findings = validateSchemaDialect(schema);
    // 'default'/'example' keys themselves are standard-only (risk);
    // their VALUES must never be walked as schema.
    assert.deepEqual(findings.map((f) => [f.path, f.severity]), [
      ['inputSchema.properties.mode.default', 'risk'],
      ['inputSchema.properties.cfg.default', 'risk'],
      ['inputSchema.properties.cfg.example', 'risk'],
    ]);
  });

  it('tolerates null/undefined/non-object schemas', () => {
    assert.deepEqual(validateSchemaDialect(null), []);
    assert.deepEqual(validateSchemaDialect(undefined), []);
    assert.deepEqual(validateSchemaDialect('nope'), []);
    assert.deepEqual(validateSchemaDialect(42), []);
  });
});
