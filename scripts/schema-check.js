'use strict';

// Minimal JSON Schema subset checker for schemas/*.json (F-07).
//
// The repo is zero-dependency, so instance-vs-schema conformance runs on
// this checker instead of a library. It supports exactly the validation
// keywords the committed schemas use: type (object/array/string/integer/
// boolean), required, properties, additionalProperties (false or
// schema), items, pattern, minLength, minItems, maxItems, minimum,
// enum, propertyNames { enum }, minProperties. Anything else is ignored
// by checkInstance; unsupportedSchemaKeywords() audits schema documents
// so a future schema cannot silently rely on an unchecked keyword -
// extend the checker (with tests) when a schema needs more.

const SUPPORTED_KEYWORDS = new Set([
  '$schema', '$id', 'title', 'description',
  'type', 'required', 'properties', 'additionalProperties', 'items',
  'pattern', 'minLength', 'minItems', 'maxItems', 'minimum',
  'enum', 'propertyNames', 'minProperties'
]);

// Walk schema positions only (properties values, items,
// additionalProperties-as-schema, propertyNames), so instance property
// names are never mistaken for keywords.
function unsupportedSchemaKeywords(schema, at = '$', found = []) {
  if (!schema || typeof schema !== 'object' || Array.isArray(schema)) return found;
  for (const key of Object.keys(schema)) {
    if (!SUPPORTED_KEYWORDS.has(key)) found.push(`${at}: unsupported keyword "${key}"`);
  }
  for (const [name, sub] of Object.entries(schema.properties || {})) {
    unsupportedSchemaKeywords(sub, `${at}.properties.${name}`, found);
  }
  if (schema.items && typeof schema.items === 'object') {
    unsupportedSchemaKeywords(schema.items, `${at}.items`, found);
  }
  if (schema.additionalProperties && typeof schema.additionalProperties === 'object') {
    unsupportedSchemaKeywords(schema.additionalProperties, `${at}.additionalProperties`, found);
  }
  if (schema.propertyNames && typeof schema.propertyNames === 'object') {
    unsupportedSchemaKeywords(schema.propertyNames, `${at}.propertyNames`, found);
  }
  return found;
}

function checkInstance(instance, schema, at = '$', issues = []) {
  const fail = (msg) => issues.push(`${at}: ${msg}`);
  if (!schema || typeof schema !== 'object') return issues;
  if (Array.isArray(schema.enum)) {
    if (!schema.enum.includes(instance)) fail(`must be one of ${JSON.stringify(schema.enum)}`);
    return issues;
  }
  if (schema.type === 'object') {
    if (!instance || typeof instance !== 'object' || Array.isArray(instance)) { fail('must be an object'); return issues; }
    for (const req of schema.required || []) {
      if (!(req in instance)) fail(`missing required property "${req}"`);
    }
    if (schema.minProperties !== undefined && Object.keys(instance).length < schema.minProperties) {
      fail(`must have at least ${schema.minProperties} properties`);
    }
    if (schema.propertyNames && Array.isArray(schema.propertyNames.enum)) {
      for (const key of Object.keys(instance)) {
        if (!schema.propertyNames.enum.includes(key)) fail(`property name "${key}" not allowed`);
      }
    }
    const props = schema.properties || {};
    for (const [key, value] of Object.entries(instance)) {
      if (key in props) checkInstance(value, props[key], `${at}.${key}`, issues);
      else if (schema.additionalProperties === false) fail(`additional property "${key}" not allowed`);
      else if (schema.additionalProperties && typeof schema.additionalProperties === 'object') {
        checkInstance(value, schema.additionalProperties, `${at}.${key}`, issues);
      }
    }
  } else if (schema.type === 'array') {
    if (!Array.isArray(instance)) { fail('must be an array'); return issues; }
    if (schema.minItems !== undefined && instance.length < schema.minItems) fail(`must have at least ${schema.minItems} items (has ${instance.length})`);
    if (schema.maxItems !== undefined && instance.length > schema.maxItems) fail(`must have at most ${schema.maxItems} items (has ${instance.length})`);
    if (schema.items) instance.forEach((item, i) => checkInstance(item, schema.items, `${at}[${i}]`, issues));
  } else if (schema.type === 'string') {
    if (typeof instance !== 'string') { fail('must be a string'); return issues; }
    if (schema.minLength !== undefined && instance.length < schema.minLength) fail(`must be at least ${schema.minLength} chars (has ${instance.length})`);
    if (schema.pattern && !new RegExp(schema.pattern).test(instance)) fail(`must match pattern ${schema.pattern}`);
  } else if (schema.type === 'integer') {
    if (!Number.isInteger(instance)) { fail('must be an integer'); return issues; }
    if (schema.minimum !== undefined && instance < schema.minimum) fail(`must be >= ${schema.minimum}`);
  } else if (schema.type === 'boolean') {
    if (typeof instance !== 'boolean') fail('must be a boolean');
  }
  return issues;
}

module.exports = { checkInstance, unsupportedSchemaKeywords, SUPPORTED_KEYWORDS };
