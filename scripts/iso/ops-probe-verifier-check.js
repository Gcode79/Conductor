// Conductor — verifier component consumption check (r30).
//
// Runs as NT AUTHORITY\LOCAL SERVICE via node, using the local copy of the
// reviewed verifier module. Consumes the protected anchor path only; there is no
// fallback to a repository copy.
//
// Usage: node ops-probe-verifier-check.js <anchorDir> <outPath>

const fs = require('fs');
const path = require('path');

const verifier = require(path.join(__dirname, 'verifier.js'));

const anchorDir = process.argv[2];
const outPath = process.argv[3];
const anchorPath = path.join(anchorDir, 'verifier-registry.anchor.json');

const out = {
  loaded: false,
  anchored: false,
  anchorSource: null,
  usedRepoFallback: false,
  digest: null,
  anchorPath,
  code: null,
  reason: null,
  error: null,
};

try {
  const loaded = verifier.loadProtectedAnchor(anchorPath);
  out.loaded = loaded.ok === true;
  out.digest = loaded.digest || null;
  out.code = loaded.code || null;
  out.reason = loaded.reason || null;
  if (!loaded.ok) {
    out.error = loaded.reason || 'anchor not loaded';
  } else {
    const registry = verifier.createVerifierRegistry({ trusted: loaded.trusted, anchorPath });
    out.anchored = registry.anchored === true;
    out.anchorSource = registry.anchorSource || null;
    if (!out.anchored) out.error = registry.anchorReason || 'registry not anchored';
  }
} catch (e) {
  out.code = 'EXECUTION_ERROR';
  out.error = e.message;
}

out.usedRepoFallback = typeof out.anchorSource === 'string' && out.anchorSource.indexOf('baseline') !== -1;

fs.writeFileSync(outPath, JSON.stringify(out, null, 2));
process.exit(out.loaded && out.anchored && !out.usedRepoFallback ? 0 : 1);
