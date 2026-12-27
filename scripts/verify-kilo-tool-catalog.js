'use strict';

// Compare three explicitly supplied tool-ID snapshots. No host connection,
// credential lookup, install, file write, provider call or operational gate.
const crypto = require('node:crypto');

const EXPECTED = Object.freeze(['conductor_preview', 'conductor_rehearse', 'conductor_status']);
const STAGES = Object.freeze(['baseline', 'loaded', 'removed']);
const MAX_BYTES = 1024 * 1024;
const MAX_IDS = 4096;

function result(code, evidence = {}) {
  return {
    schema: 'conductor.kilo-tool-catalog-comparison/1',
    ok: code === 'CATALOG_DELTA_VERIFIED',
    code,
    scope: 'SUPPLIED_CATALOGS_ONLY',
    provenance: 'NOT_VERIFIED',
    nativeHostQualification: 'NOT_VERIFIED',
    operationalReady: false,
    execution: 'DISABLED',
    authorization: 'NONE',
    independentAcceptance: 'NOT_EVALUATED',
    ...evidence
  };
}

function validIds(ids) {
  return Array.isArray(ids) && ids.length > 0 && ids.length <= MAX_IDS &&
    ids.every(id => typeof id === 'string' && id.length > 0 && id.length <= 512 &&
      id.trim() === id && !/[\x00-\x1f\x7f]/.test(id)) &&
    new Set(ids).size === ids.length;
}

function digest(sorted) {
  return crypto.createHash('sha256').update(JSON.stringify(sorted), 'utf8').digest('hex');
}

function same(a, b) {
  return a.length === b.length && a.every((value, i) => value === b[i]);
}

function compareCatalogs(value) {
  if (!value || typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype ||
      Reflect.ownKeys(value).length !== STAGES.length ||
      !STAGES.every(stage => Object.hasOwn(value, stage) && validIds(value[stage]))) {
    return result('CATALOG_SNAPSHOT_INVALID');
  }
  const snapshots = Object.fromEntries(STAGES.map(stage => [stage, [...value[stage]].sort()]));
  const { baseline, loaded, removed } = snapshots;
  // Do not echo unexpected tool IDs or other content from arbitrary snapshots.
  const evidence = { snapshots: Object.fromEntries(STAGES.map(stage => [stage, {
    count: snapshots[stage].length, sha256: digest(snapshots[stage])
  }])) };
  if (EXPECTED.some(id => baseline.includes(id))) return result('CATALOG_BASELINE_COLLISION', evidence);
  if (!same(loaded, [...baseline, ...EXPECTED].sort())) return result('CATALOG_LOAD_DELTA_REFUSED', evidence);
  if (!same(removed, baseline)) return result('CATALOG_REMOVAL_DELTA_REFUSED', evidence);
  return result('CATALOG_DELTA_VERIFIED', evidence);
}

function compareBytes(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length === 0 || bytes.length > MAX_BYTES) {
    return result('CATALOG_INPUT_SIZE_REFUSED');
  }
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return compareCatalogs(JSON.parse(text));
  } catch {
    return result('CATALOG_INPUT_INVALID');
  }
}

async function main(args) {
  if (args.length !== 1 || args[0] !== '--stdin') return result('CATALOG_ARGUMENTS_REFUSED');
  const chunks = [];
  let size = 0;
  for await (const chunk of process.stdin) {
    size += chunk.length;
    if (size > MAX_BYTES) return result('CATALOG_INPUT_SIZE_REFUSED');
    chunks.push(chunk);
  }
  return compareBytes(Buffer.concat(chunks));
}

if (require.main === module) {
  main(process.argv.slice(2)).catch(() => result('CATALOG_INPUT_INVALID')).then(report => {
    console.log(JSON.stringify(report));
    process.exitCode = report.ok ? 0 : 1;
  });
}

module.exports = { compareCatalogs, compareBytes, EXPECTED };
