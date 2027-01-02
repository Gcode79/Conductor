'use strict';

// schema-dialect.js — provider-dialect validation for JSON-Schema tool
// parameters (MCP inputSchema objects) before they are sent to a model
// provider. Gemini's FunctionDeclaration Schema validation is strict:
// a single unknown key anywhere in a tool schema (the zapier
// `negatable` incident, declaration 352) rejects the whole request
// with a 400. Kilo's conversion passes custom extension keys through
// untouched, so ecosystem schemas must be screened locally.
//
// Severity model (v1, deliberately conservative):
//   violation — key is in neither the Gemini allowlist nor standard
//               JSON Schema vocabulary: a custom/extension key of the
//               `negatable` class. If it reaches the provider
//               verbatim, expect a dialect rejection.
//   risk      — key is standard JSON Schema but outside the Gemini
//               allowlist (additionalProperties, anyOf, $ref, ...).
//               The Kilo conversion may handle or strip these; they
//               are reported for awareness, not as failures.
// Values under default/example/examples/enum/const are data, not
// schema, and are never walked.

const GEMINI_SCHEMA_KEYS = new Set([
  'type', 'format', 'description', 'nullable', 'enum', 'items',
  'properties', 'required', 'title',
  'minLength', 'maxLength', 'minimum', 'maximum',
  'minItems', 'maxItems', 'minProperties', 'maxProperties',
]);

const STANDARD_JSON_SCHEMA_KEYS = new Set([
  '$schema', '$id', '$ref', '$defs', '$comment', '$anchor', '$dynamicRef', '$dynamicAnchor',
  'definitions', 'type', 'title', 'description', 'default', 'deprecated',
  'examples', 'example', 'const', 'enum',
  'items', 'prefixItems', 'additionalItems', 'contains', 'minContains', 'maxContains',
  'properties', 'patternProperties', 'additionalProperties', 'propertyNames',
  'required', 'dependentRequired', 'dependentSchemas', 'minProperties', 'maxProperties',
  'minLength', 'maxLength', 'pattern', 'format', 'contentEncoding', 'contentMediaType', 'contentSchema',
  'minimum', 'maximum', 'exclusiveMinimum', 'exclusiveMaximum', 'multipleOf',
  'minItems', 'maxItems', 'uniqueItems',
  'allOf', 'anyOf', 'oneOf', 'not', 'if', 'then', 'else',
]);

const SKIP_SUBTREE_KEYS = new Set(['default', 'example', 'examples', 'enum', 'const']);

function classifyKey(key) {
  if (GEMINI_SCHEMA_KEYS.has(key)) return null; // accepted by the dialect
  if (STANDARD_JSON_SCHEMA_KEYS.has(key)) return 'risk';
  return 'violation';
}

// Walk a tool inputSchema and return dialect findings:
// [{ path, key, severity }] with paths rooted at rootName, e.g.
// 'inputSchema.properties.limit.negatable'.
// Object keys whose ENTRIES are names (property names, definition
// names), not schema keywords: traverse values, never classify the name.
const NAME_MAP_KEYS = new Set(['properties', 'patternProperties', '$defs', 'definitions', 'dependentSchemas']);

function validateSchemaDialect(schema, rootName = 'inputSchema') {
  const findings = [];
  const walk = (node, p, parentKey) => {
    if (Array.isArray(node)) {
      node.forEach((item, i) => walk(item, `${p}[${i}]`, null));
      return;
    }
    if (node && typeof node === 'object') {
      const namesAreMaps = parentKey !== null && NAME_MAP_KEYS.has(parentKey);
      for (const [k, v] of Object.entries(node)) {
        const childPath = `${p}.${k}`;
        if (!namesAreMaps) {
          const severity = classifyKey(k);
          if (severity) findings.push({ path: childPath, key: k, severity });
        }
        if (!SKIP_SUBTREE_KEYS.has(k)) walk(v, childPath, k);
      }
    }
  };
  walk(schema, rootName, null);
  return findings;
}

// Return a deep-cloned schema with every violation-class key removed
// (risk-class keys are KEPT: the Kilo conversion handles standard JSON
// Schema vocabulary; only custom extension keys are proven rejected).
// Data subtrees and property names are preserved exactly. The input is
// never mutated. Returns { schema, stripped: [paths...] }.
function stripDialectViolations(schema, rootName = 'inputSchema') {
  const stripped = [];
  const walk = (node, p, parentKey) => {
    if (Array.isArray(node)) return node.map((item, i) => walk(item, `${p}[${i}]`, null));
    if (node && typeof node === 'object') {
      const namesAreMaps = parentKey !== null && NAME_MAP_KEYS.has(parentKey);
      const out = {};
      for (const [k, v] of Object.entries(node)) {
        const childPath = `${p}.${k}`;
        if (!namesAreMaps && classifyKey(k) === 'violation') {
          stripped.push(childPath);
          continue;
        }
        out[k] = SKIP_SUBTREE_KEYS.has(k) ? v : walk(v, childPath, k);
      }
      return out;
    }
    return node;
  };
  return { schema: walk(schema, rootName, null), stripped };
}

module.exports = { validateSchemaDialect, classifyKey, stripDialectViolations, GEMINI_SCHEMA_KEYS, STANDARD_JSON_SCHEMA_KEYS };
