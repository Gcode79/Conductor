'use strict';

// Synthetic external-resource metadata for creative asset intelligence.
// This is a METADATA FIXTURE ONLY: no network access, no external services,
// no real assets. It exists to demonstrate that a design assignment can route
// discovery beyond existing project assets while verifying licensing,
// provenance and commercial-use fields offline.
// The `license` values in the fixtures below are synthetic gate-demonstration data,
// not licenses covering this repository (see LICENSE and NOTICE at the root).

const SYNTHETIC_EXTERNAL = Object.freeze([
  { id: 'ext-style-01', provider: 'synthetic-stock', kind: 'reference', tags: ['design', 'style', 'premium', 'visual'], license: 'CC0-1.0', commercialUse: true, attributionRequired: false, provenance: 'synthetic metadata fixture (no network)' },
  { id: 'ext-icon-set-02', provider: 'synthetic-icons', kind: 'asset', tags: ['icon', 'interface', 'ui'], license: 'MIT', commercialUse: true, attributionRequired: true, provenance: 'synthetic metadata fixture (no network)' },
  { id: 'ext-font-03', provider: 'synthetic-fonts', kind: 'font', tags: ['typography', 'font', 'design'], license: 'OFL-1.1', commercialUse: true, attributionRequired: true, provenance: 'synthetic metadata fixture (no network)' },
  { id: 'ext-photo-04', provider: 'synthetic-photos', kind: 'photography', tags: ['photo', 'landing', 'visual'], license: 'UNVERIFIED', commercialUse: false, attributionRequired: true, provenance: 'synthetic metadata fixture (no network)' }
]);

function discoverExternalAssets({ query = '' } = {}) {
  const tokens = String(query).toLowerCase().split(/[^a-z0-9-]+/).filter((t) => t.length >= 3);
  return SYNTHETIC_EXTERNAL.filter((r) => tokens.some((t) => r.tags.some((tag) => t === tag || t.startsWith(tag))))
    .map((r) => ({ ...r }))
    .sort((a, b) => a.id.localeCompare(b.id));
}

// Commercial-use gate: only assets with verified license + commercial rights may
// be selected. UNVERIFIED or non-commercial assets are rejected with a reason.
function selectForCommercialUse({ query }) {
  const candidates = discoverExternalAssets({ query });
  const selected = [];
  const rejected = [];
  for (const c of candidates) {
    if (c.license === 'UNVERIFIED') rejected.push({ id: c.id, reason: 'license unverified' });
    else if (!c.commercialUse) rejected.push({ id: c.id, reason: 'commercial use not permitted' });
    else selected.push(c);
  }
  return { selected, rejected };
}

module.exports = { SYNTHETIC_EXTERNAL, discoverExternalAssets, selectForCommercialUse };
