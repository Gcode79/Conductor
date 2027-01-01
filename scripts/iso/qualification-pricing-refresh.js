'use strict';

// Anonymous qualification pricing-evidence refresh (activation Step 4).
//
// The supervisor refuses stale pricing evidence (PF3,
// PRICING_EVIDENCE_STALE, maxAgeMs 24h in the evidence file). This script
// re-retrieves the official Kilo catalog from the pinned endpoint
// (no credentials are sent — the catalog is the public anonymous
// source), saves the raw catalog as a timestamped evidence artifact,
// and derives evidence/kilo-anonymous-pricing.json from the single
// bound model entry. Fail-closed: a missing/ambiguous entry or a
// nonzero price leaves the existing pricing file untouched. The
// derived record is self-checked with the same evaluator the
// supervisor uses before anything is written.
//
// Refreshing pricing changes its hash, which the authorization binds
// (PF5) — so refresh FIRST, then mint (qualification-authorize.js),
// then run the supervisor, all inside the authorization's 1-hour window.
//
// Usage: node scripts/iso/qualification-pricing-refresh.js

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const auth = require(path.join(__dirname, '..', '..', 'src', 'harness', 'qualification-authorization.js'));
const constants = require(path.join(__dirname, '..', '..', 'src', 'harness', 'kilo-provider-constants.js'));
const { evaluateAnonymousPricingEvidence } = require(path.join(__dirname, '..', '..', 'src', 'harness', 'kilo-provider-pricing.js'));

const ROOT = path.resolve(__dirname, '..', '..');
const CATALOG_URL = `${constants.PINNED_ENDPOINT}/models`;
const PRICING_PATH = path.join(ROOT, 'evidence', 'kilo-anonymous-pricing.json');
const MAX_AGE_MS = 86400000;

function catalogStamp(nowMs) {
  return new Date(nowMs).toISOString().replace(/[-:]/g, '');
}

async function refreshPricing({
  fetchImpl = fetch,
  nowMs = Date.now(),
  evidenceDir = path.join(ROOT, 'evidence'),
  pricingPath = PRICING_PATH,
} = {}) {
  let res;
  try {
    res = await fetchImpl(CATALOG_URL, { headers: { accept: 'application/json' } });
  } catch (e) {
    return { ok: false, code: 'CATALOG_FETCH_FAILED', detail: e.message };
  }
  if (!res || res.ok !== true) {
    return { ok: false, code: 'CATALOG_FETCH_FAILED', detail: `status ${res && res.status}` };
  }
  const bytes = Buffer.from(await res.arrayBuffer());
  let catalog;
  try {
    catalog = JSON.parse(bytes.toString('utf8'));
  } catch {
    return { ok: false, code: 'CATALOG_MALFORMED', detail: 'catalog response is not JSON' };
  }
  const entries = Array.isArray(catalog.data) ? catalog.data : [];
  const matches = entries.filter((e) => e && e.id === auth.PROVIDER_MODEL);

  fs.mkdirSync(evidenceDir, { recursive: true });
  const catalogRel = `evidence/kilo-anonymous-catalog-${catalogStamp(nowMs)}.json`;
  fs.writeFileSync(path.join(evidenceDir, path.basename(catalogRel)), bytes);

  if (matches.length === 0) {
    return { ok: false, code: 'PRICING_EVIDENCE_UNAVAILABLE', detail: `no catalog entry for ${auth.PROVIDER_MODEL}`, catalogArtifact: catalogRel };
  }
  if (matches.length > 1) {
    return { ok: false, code: 'PRICING_EVIDENCE_AMBIGUOUS', detail: `${matches.length} catalog entries for ${auth.PROVIDER_MODEL}`, catalogArtifact: catalogRel };
  }
  const entry = matches[0];
  const pIn = Number(entry.pricing && entry.pricing.prompt);
  const pOut = Number(entry.pricing && entry.pricing.completion);
  if (!Number.isFinite(pIn) || !Number.isFinite(pOut)) {
    return { ok: false, code: 'PRICING_EVIDENCE_AMBIGUOUS', detail: 'catalog entry prices missing or non-numeric', catalogArtifact: catalogRel };
  }
  if (pIn !== 0 || pOut !== 0) {
    return { ok: false, code: 'PRICING_EVIDENCE_NONZERO', detail: `input=${pIn} output=${pOut}`, catalogArtifact: catalogRel };
  }

  const pricing = {
    source: constants.ANONYMOUS_PRICING_SOURCE,
    retrievedAt: new Date(nowMs).toISOString(),
    maxAgeMs: MAX_AGE_MS,
    catalogArtifact: catalogRel,
    catalogSha256: crypto.createHash('sha256').update(bytes).digest('hex'),
    models: [{
      routeId: auth.ROUTE_ID,
      providerModelId: auth.PROVIDER_MODEL,
      inputPricePerMillion: pIn,
      outputPricePerMillion: pOut,
      isFree: entry.isFree === true,
      mayTrainOnYourPrompts: entry.mayTrainOnYourPrompts === true,
    }],
  };
  const verdict = evaluateAnonymousPricingEvidence(pricing, { nowMs });
  if (!verdict.ok) return { ok: false, code: verdict.code, detail: verdict.detail, catalogArtifact: catalogRel };

  const text = JSON.stringify(pricing, null, 2);
  fs.writeFileSync(pricingPath, text, 'utf8');
  return {
    ok: true, code: 'PRICING_FRESH',
    catalogArtifact: catalogRel,
    pricingArtifact: 'evidence/kilo-anonymous-pricing.json',
    pricingSha256: crypto.createHash('sha256').update(text).digest('hex'),
    retrievedAt: pricing.retrievedAt,
    routeId: auth.ROUTE_ID,
  };
}

async function main() {
  const result = await refreshPricing();
  process.stdout.write(JSON.stringify(result) + '\n');
  return result.ok ? 0 : 2;
}

if (require.main === module) {
  main().then((code) => process.exit(code), (e) => { process.stderr.write(`${e.stack || e}\n`); process.exit(2); });
}

module.exports = { refreshPricing, CATALOG_URL, MAX_AGE_MS };
