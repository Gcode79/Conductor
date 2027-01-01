'use strict';

// Shared canonical serialization and hashing.
// Recursive, key-sorted - safe for nested structures (unlike an array
// replacer, which is a property allowlist applied at every level).
//
// Strict by design: only genuine JSON data (null, booleans, finite numbers,
// strings, arrays, plain objects) can be canonicalised. Values that JSON
// would silently alter or drop - undefined, functions, symbols, BigInt,
// non-finite numbers, Dates and other class instances, circular graphs -
// throw a TypeError instead of producing a lossy or invalid encoding.
// This matters because the output is a security hash input: two distinct
// values must never canonicalise to the same string, and a serialisation
// that cannot be stored and re-read must not be accepted in the first place
// (an earlier lenient version emitted a literal `undefined`, producing
// ledger records whose stored bytes could never re-verify).

const crypto = require('node:crypto');

// Nesting cap: raw recursion depth (and therefore the RangeError
// point) depends on stack size, which would make acceptance of the
// same input environment-dependent. A fixed cap keeps the boundary
// deterministic; genuine JSON data never nests anywhere near it.
const MAX_CANONICAL_DEPTH = 1000;

function canonical(value) {
  return encode(value, new Set(), 0);
}

function encode(value, ancestors, depth) {
  if (depth > MAX_CANONICAL_DEPTH) {
    throw new TypeError(`canonical: nesting deeper than ${MAX_CANONICAL_DEPTH} is not valid JSON data`);
  }
  if (value === null) return 'null';
  const t = typeof value;
  if (t === 'boolean') return value ? 'true' : 'false';
  if (t === 'number') {
    if (!Number.isFinite(value)) {
      throw new TypeError(`canonical: non-finite number ${value} is not valid JSON data`);
    }
    return JSON.stringify(value);
  }
  if (t === 'string') return JSON.stringify(value);
  if (t === 'object') {
    if (ancestors.has(value)) {
      throw new TypeError('canonical: circular structure is not valid JSON data');
    }
    ancestors.add(value);
    try {
      if (Array.isArray(value)) {
        return '[' + value.map((v) => encode(v, ancestors, depth + 1)).join(',') + ']';
      }
      const proto = Object.getPrototypeOf(value);
      if (proto !== Object.prototype && proto !== null) {
        const name = value.constructor && value.constructor.name ? value.constructor.name : 'object';
        throw new TypeError(`canonical: ${name} instances are not plain JSON data; convert to a plain object first`);
      }
      return '{' + Object.keys(value).sort()
        .map((k) => JSON.stringify(k) + ':' + encode(value[k], ancestors, depth + 1)).join(',') + '}';
    } finally {
      ancestors.delete(value);
    }
  }
  // undefined, function, symbol, bigint
  throw new TypeError(`canonical: values of type ${t} are not valid JSON data`);
}

function sha256(input) {
  return crypto.createHash('sha256').update(String(input)).digest('hex');
}

// Byte-exact variant for Buffer/Uint8Array inputs (evidence-file digests):
// update() semantics without string coercion, so non-UTF8 bytes hash
// identically everywhere this is used.
function sha256Bytes(bytes) {
  return crypto.createHash('sha256').update(bytes).digest('hex');
}

module.exports = { canonical, sha256, sha256Bytes, MAX_CANONICAL_DEPTH };
