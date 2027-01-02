'use strict';

// F-07 schema conformance machinery: the zero-dependency JSON Schema
// subset checker (scripts/schema-check.js) catches every keyword the
// committed schemas use, and audits schema documents so a future schema
// cannot silently rely on an unchecked keyword. Registry instances are
// swept against their schemas in scripts/validate-definitions.js
// (asserted clean by test/definition-conformance.test.js).

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { checkInstance, unsupportedSchemaKeywords } = require('../scripts/schema-check');

const SCHEMA_DIR = path.join(__dirname, '..', 'schemas');
const loadSchema = (file) => JSON.parse(fs.readFileSync(path.join(SCHEMA_DIR, file), 'utf8'));

const DEMO_SCHEMA = {
  type: 'object',
  required: ['id', 'tags', 'version', 'titleByRole'],
  additionalProperties: false,
  properties: {
    id: { type: 'string', pattern: '^[a-z][a-z0-9-]*$' },
    tags: { type: 'array', minItems: 1, maxItems: 3, items: { type: 'string', minLength: 2 } },
    version: { type: 'integer', minimum: 1 },
    fallback: { type: 'boolean' },
    titleByRole: {
      type: 'object',
      required: ['Builder'],
      propertyNames: { enum: ['Builder', 'Verifier'] },
      additionalProperties: { type: 'string', minLength: 3 }
    },
    tier: { enum: ['mid', 'cheap'] }
  }
};

const good = () => ({
  id: 'demo-domain',
  tags: ['alpha', 'beta'],
  version: 1,
  titleByRole: { Builder: 'Lead Demo' }
});

describe('checkInstance', () => {
  it('accepts a conformant instance', () => {
    assert.deepEqual(checkInstance(good(), DEMO_SCHEMA), []);
  });

  it('catches missing required, additional, wrong-type, and pattern violations', () => {
    const cases = [
      [(i) => { delete i.id; }, /missing required property "id"/],
      [(i) => { i.extra = 1; }, /additional property "extra" not allowed/],
      [(i) => { i.version = 'one'; }, /\.version: must be an integer/],
      [(i) => { i.id = 'Bad Id'; }, /\.id: must match pattern/],
      [(i) => { i.fallback = 'yes'; }, /\.fallback: must be a boolean/]
    ];
    for (const [mutate, pattern] of cases) {
      const bad = good();
      mutate(bad);
      const issues = checkInstance(bad, DEMO_SCHEMA, 'demo');
      assert.ok(issues.some((x) => pattern.test(x)), `${pattern} in ${JSON.stringify(issues)}`);
    }
  });

  it('catches numeric and length bounds', () => {
    const cases = [
      [(i) => { i.version = 0; }, /\.version: must be >= 1/],
      [(i) => { i.tags = []; }, /\.tags: must have at least 1 items/],
      [(i) => { i.tags = ['a', 'b', 'c', 'd']; }, /\.tags: must have at most 3 items/],
      [(i) => { i.tags = ['ok', 'x']; }, /\.tags\[1\]: must be at least 2 chars/]
    ];
    for (const [mutate, pattern] of cases) {
      const bad = good();
      mutate(bad);
      const issues = checkInstance(bad, DEMO_SCHEMA, 'demo');
      assert.ok(issues.some((x) => pattern.test(x)), `${pattern} in ${JSON.stringify(issues)}`);
    }
  });

  it('catches enum, propertyNames, and nested additionalProperties-schema violations', () => {
    const cases = [
      [(i) => { i.tier = 'premium'; }, /\.tier: must be one of/],
      [(i) => { i.titleByRole.Wizard = 'Grand Wizard'; }, /property name "Wizard" not allowed/],
      [(i) => { i.titleByRole.Builder = 'x'; }, /\.titleByRole\.Builder: must be at least 3 chars/],
      [(i) => { delete i.titleByRole.Builder; }, /\.titleByRole: missing required property "Builder"/]
    ];
    for (const [mutate, pattern] of cases) {
      const bad = good();
      mutate(bad);
      const issues = checkInstance(bad, DEMO_SCHEMA, 'demo');
      assert.ok(issues.some((x) => pattern.test(x)), `${pattern} in ${JSON.stringify(issues)}`);
    }
  });
});

describe('unsupportedSchemaKeywords', () => {
  it('every committed schema uses only supported keywords', () => {
    for (const file of fs.readdirSync(SCHEMA_DIR).filter((f) => f.endsWith('.schema.json'))) {
      assert.deepEqual(unsupportedSchemaKeywords(loadSchema(file)), [], file);
    }
  });

  it('flags unsupported keywords in schema positions, not instance property names', () => {
    const schema = {
      type: 'object',
      properties: {
        version: { type: 'integer', format: 'int32' },
        nested: { type: 'object', allOf: [] }
      }
    };
    const issues = unsupportedSchemaKeywords(schema);
    assert.ok(issues.some((i) => /properties\.version: unsupported keyword "format"/.test(i)), JSON.stringify(issues));
    assert.ok(issues.some((i) => /properties\.nested: unsupported keyword "allOf"/.test(i)), JSON.stringify(issues));
    assert.ok(!issues.some((i) => /"version"($|:)/.test(i) && !/properties/.test(i)), 'property name "version" is not a keyword finding');
  });
});

describe('registry sweep (direct checker use)', () => {
  it('every shipped instance satisfies its schema', () => {
    const sweeps = [
      ['role', Object.values(require('../src/core/roles').ROLES), 'role.schema.json'],
      ['capability', require('../src/core/capability').DESCRIPTORS, 'capability.schema.json'],
      ['domain', require('../src/core/domain').DOMAIN_DESCRIPTORS, 'domain-leadership.schema.json'],
      ['context', require('../src/core/context').CONTEXT_DESCRIPTORS, 'context.schema.json'],
      ['ruleset', [require('../src/core/ruleset').COMMON_RULESET], 'ruleset.schema.json']
    ];
    for (const [kind, instances, file] of sweeps) {
      const schema = loadSchema(file);
      for (const instance of instances) {
        assert.deepEqual(checkInstance(instance, schema, `${kind} ${instance.id}`), [], `${kind} ${instance.id}`);
      }
    }
  });
});
