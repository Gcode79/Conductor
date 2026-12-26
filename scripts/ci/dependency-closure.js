'use strict';

// Dependency-closure audit.
//
// A freeze inventory that matches every file it lists proves nothing about the
// files it omits. This traces the real reference graph from each arm's entry
// point — static require, repo-relative path.join, child-process entry points and
// PowerShell script references — and compares the discovered closure against a
// pinned inventory in both directions: omitted dependencies and unexplained
// entries.
//
// The trace is static and offline. It never executes a runner, never reads a
// results directory and never writes a freeze manifest.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ENTRY_POINTS = Object.freeze({
  'session-b': Object.freeze(['scripts/iso/benchmark-sandbox-run.js']),
  'session-a': Object.freeze(['scripts/iso/session-a-run.js']),
  cli: Object.freeze(['scripts/ci/cli.js'])
});

// Reference type is derived from where the dependency lives, so a reader can see
// whether a file is needed to run, to verify, or only to test.
function dependencyType(rel) {
  if (rel === 'package.json' || rel === 'package-lock.json') return 'build';
  if (rel.startsWith('test/')) return 'test-only';
  if (rel.startsWith('sandbox/fixtures/')) return 'fixture';
  if (rel.startsWith('baseline/') || rel.startsWith('evidence/')) return 'config';
  if (rel.startsWith('scripts/ci/')) return 'verification';
  if (rel.startsWith('src/') || rel.startsWith('scripts/iso/')) return 'runtime';
  return 'other';
}

// A credential or authorization artifact is a real dependency edge, but its bytes
// must never enter a publishable manifest. The edge is recorded with a null
// digest and a rationale instead of the content hash.
const SENSITIVE_PATTERNS = Object.freeze([
  /\.key$/i,
  /\.pem$/i,
  /\.pfx$/i,
  /\.p12$/i,
  /authorization.*\.json$/i,
  /(^|\/)secrets?\./i,
  /(^|\/)credentials?\./i
]);

function isSensitivePath(rel) {
  return SENSITIVE_PATTERNS.some((re) => re.test(rel));
}

// Environment names that carry secret material are refused by name alone. The
// value is never read, so a secret cannot reach a log or a manifest.
const SENSITIVE_ENV = Object.freeze([
  /KEY/i,
  /SECRET/i,
  /TOKEN/i,
  /PASSWORD/i,
  /PASSWD/i,
  /CREDENTIAL/i,
  /AUTH/i,
  /PRIVATE/i
]);

function isSensitiveEnv(name) {
  return SENSITIVE_ENV.some((re) => re.test(name));
}

// Normalise a path to forward slashes without touching case. Case is preserved
// because a case-only difference is a different path on a case-sensitive
// filesystem.
function normalizePath(p) {
  return String(p).replace(/\\/g, '/').replace(/\/{2,}/g, '/').replace(/\/+$/, '');
}

// A resolved path must stay inside the checkout. The comparison uses the
// platform's own relative-path logic so a case-only sibling is not treated as
// contained on a case-sensitive filesystem.
function staysInside(root, candidate) {
  const rel = path.relative(path.resolve(root), path.resolve(root, candidate));
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

// Resolve one environment-backed reference deterministically. Only names on the
// caller's allowlist are read, and a sensitive name is refused before its value
// is touched. The host environment is never enumerated: the caller supplies the
// map, so nothing outside it can be observed.
function resolveEnvironmentReference({ expression, env = {}, allowlist = [], root = process.cwd() } = {}) {
  const expr = String(expression || '');
  const base = { expression: expr, method: 'env-allowlisted', resolvedPath: null, status: 'UNRESOLVED', reason: null };

  // A computed member access cannot be resolved statically, and a template
  // literal inside the name is equally dynamic.
  if (/process\.env\s*\[/.test(expr) || /process\.env\.\$\{/.test(expr)) {
    return { ...base, status: 'UNSUPPORTED', reason: 'UNSUPPORTED_EXPANSION' };
  }

  const nameMatch = expr.match(/process\.env\.([A-Za-z_][A-Za-z0-9_]*)/)
    || expr.match(/\$env:([A-Za-z_][A-Za-z0-9_]*)/)
    || expr.match(/%([A-Z][A-Z0-9_]*)%/)
    || expr.match(/\$\{([A-Z][A-Z0-9_]*)\}/);
  if (!nameMatch) return { ...base, status: 'UNSUPPORTED', reason: 'UNSUPPORTED_EXPANSION' };

  const name = nameMatch[1];
  if (isSensitiveEnv(name)) return { ...base, status: 'SENSITIVE', reason: 'SENSITIVE_ENV_NAME' };
  if (!allowlist.includes(name)) return { ...base, status: 'EXTERNAL', reason: 'ENV_NOT_ALLOWLISTED' };

  const value = env[name];
  if (value === undefined) return { ...base, status: 'UNRESOLVED', reason: 'ENV_MISSING' };
  if (value === '') return { ...base, status: 'UNRESOLVED', reason: 'ENV_EMPTY' };

  // A quoted suffix after the variable is joined as a repository-relative path.
  const suffix = quotedParts(expr.slice(expr.indexOf(nameMatch[0]) + nameMatch[0].length)).join('/');
  const joined = suffix ? `${normalizePath(value)}/${suffix}` : normalizePath(value);
  const normalized = path.posix.normalize(joined);
  if (normalized.startsWith('..') || path.isAbsolute(normalized)) {
    return { ...base, status: 'UNRESOLVED', reason: 'ENV_PATH_ESCAPES_ROOT' };
  }
  if (!staysInside(root, normalized)) {
    return { ...base, status: 'UNRESOLVED', reason: 'ENV_PATH_ESCAPES_ROOT' };
  }
  return { ...base, status: 'RESOLVED', reason: 'ENV_ALLOWLISTED', resolvedPath: normalized };
}

const RE_REQUIRE_REL = /require\(\s*(['"])(\.[^'"]*)\1\s*\)/g;
const RE_ENV = /process\.env\.[A-Za-z_][A-Za-z0-9_]*|\$env:[A-Za-z_][A-Za-z0-9_]*|%[A-Z][A-Z0-9_]*%|\$\{[A-Z][A-Z0-9_]*\}/g;
const RE_JOIN = /path\.join\(\s*(ROOT|__dirname)\s*,\s*([^)]*)\)/g;
const RE_PS = /(?:&|\.)\s*"\$PSScriptRoot[\\/]([^"]+)"/g;
const QUOTED = /'([^']*)'|"([^"]*)"/g;

function quotedParts(expr) {
  const parts = [];
  for (const m of String(expr).matchAll(QUOTED)) parts.push(m[1] !== undefined ? m[1] : m[2]);
  return parts;
}

// Collect every reference a single file makes. A reference that cannot be
// resolved to a repo-relative path is reported as unresolved rather than
// dropped, so a dynamic path is visible instead of silently absent.
function referencesOf(rel, text) {
  const out = [];
  const dir = path.posix.dirname(rel);

  for (const m of text.matchAll(RE_REQUIRE_REL)) {
    const target = path.posix.normalize(path.posix.join(dir, m[2]));
    out.push({ target, kind: 'require-relative' });
  }
  for (const m of text.matchAll(RE_JOIN)) {
    const raw = m[2];
    // A template literal or an interpolated segment is a runtime-generated path.
    if (raw.includes('`') || raw.includes('${')) {
      out.push({ target: null, kind: 'path-join-dynamic', base: m[1], span: [m.index, m.index + m[0].length] });
      continue;
    }
    const parts = quotedParts(raw);
    if (parts.length === 0) {
      out.push({ target: null, kind: 'path-join-dynamic', base: m[1] });
      continue;
    }
    const joined = parts.join('/');
    const target = m[1] === '__dirname' ? path.posix.normalize(path.posix.join(dir, joined)) : path.posix.normalize(joined);
    out.push({ target, kind: m[1] === '__dirname' ? 'path-join-dirname' : 'path-join-root' });
  }
  for (const m of text.matchAll(RE_PS)) {
    out.push({ target: path.posix.normalize(path.posix.join(dir, m[1].replace(/\\/g, '/'))), kind: 'powershell' });
  }
  // An environment-backed reference is recorded with its expression so the
  // resolver can decide it, rather than being silently dropped. A `${...}` that
  // sits inside an already-reported dynamic path.join is not reported twice.
  for (const m of text.matchAll(RE_ENV)) {
    const insideDynamicJoin = out.some((r) => r.kind === 'path-join-dynamic'
      && r.span && m.index >= r.span[0] && m.index < r.span[1]);
    if (insideDynamicJoin) continue;
    // The enclosing statement is carried so a suffix joined to the variable is
    // visible to the resolver rather than lost with the bare token.
    const lineStart = text.lastIndexOf('\n', m.index) + 1;
    const lineEnd = text.indexOf('\n', m.index);
    const enclosing = text.slice(lineStart, lineEnd === -1 ? text.length : lineEnd).trim();
    out.push({ target: null, kind: 'env', expression: m[0], enclosing });
  }
  return out;
}

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

// --- Windows Sandbox configuration -------------------------------------------
//
// The parser is a strict, minimal tag scanner rather than a general XML parser.
// It never resolves an entity, so an external entity cannot be expanded even in
// principle: a DOCTYPE, an ENTITY declaration or any entity other than the five
// predefined ones is a hard error. Commands are extracted as text and never
// executed.

const PREDEFINED_ENTITIES = Object.freeze({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" });

function decodeEntities(text, errors) {
  return String(text).replace(/&([A-Za-z0-9#]+);/g, (whole, name) => {
    if (name in PREDEFINED_ENTITIES) return PREDEFINED_ENTITIES[name];
    errors.push(`UNDEFINED_ENTITY: &${name};`);
    return whole;
  });
}

// Reject a mapped host folder that climbs out of its own path. A mapped folder is
// an absolute host path; a `..` segment in it is never legitimate. Windows strips
// trailing spaces per segment, so each segment is trimmed before comparison, and
// a folder must be drive-absolute or UNC rather than drive-relative.
function hasTraversal(p) {
  const raw = String(p);
  if (!/^[A-Za-z]:[\\/]/.test(raw) && !/^\\\\/.test(raw)) return true;
  return normalizePath(raw).split('/').some((seg) => seg.trim() === '..');
}

function parseWsb({ text } = {}) {
  const errors = [];
  const mappings = [];
  const commands = [];
  const src = String(text || '');

  if (/<!DOCTYPE/i.test(src)) errors.push('EXTERNAL_ENTITY: document type declaration is not permitted');
  if (/<!ENTITY/i.test(src)) errors.push('EXTERNAL_ENTITY: entity declaration is not permitted');
  if (errors.length > 0) return { ok: false, errors, mappings, commands, executed: false };

  // A well-formed document has balanced tags and a single root element.
  const tags = [...src.matchAll(/<\/?([A-Za-z][A-Za-z0-9]*)([^>]*)>/g)];
  if (tags.length === 0) return { ok: false, errors: ['MALFORMED_XML: no elements'], mappings, commands, executed: false };
  const stack = [];
  let roots = 0;
  for (const m of tags) {
    const closing = m[0].startsWith('</');
    const selfClosing = /\/>$/.test(m[0]);
    if (closing) {
      if (stack.pop() !== m[1]) {
        errors.push(`MALFORMED_XML: unexpected closing tag </${m[1]}>`);
        break;
      }
    } else if (!selfClosing) {
      if (stack.length === 0) roots += 1;
      stack.push(m[1]);
    } else if (stack.length === 0) {
      roots += 1;
    }
  }
  if (stack.length > 0) errors.push(`MALFORMED_XML: unclosed tag <${stack[stack.length - 1]}>`);
  if (roots !== 1) errors.push(`MALFORMED_XML: expected one root element, found ${roots}`);
  if (errors.length > 0) return { ok: false, errors, mappings, commands, executed: false };

  const block = (name) => {
    const out = [];
    const re = new RegExp(`<${name}>([\\s\\S]*?)</${name}>`, 'g');
    for (const m of src.matchAll(re)) out.push(m[1]);
    return out;
  };
  const inner = (fragment, name) => {
    const m = fragment.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`));
    return m ? decodeEntities(m[1].trim(), errors) : null;
  };

  for (const folder of block('MappedFolder')) {
    const hostFolder = inner(folder, 'HostFolder');
    const sandboxFolder = inner(folder, 'SandboxFolder');
    const readOnlyRaw = inner(folder, 'ReadOnly');
    if (!hostFolder || !sandboxFolder) {
      errors.push('MALFORMED_XML: MappedFolder requires HostFolder and SandboxFolder');
      continue;
    }
    if (hasTraversal(hostFolder) || hasTraversal(sandboxFolder)) {
      errors.push(`PATH_TRAVERSAL: mapped folder contains a parent segment (${hostFolder} -> ${sandboxFolder})`);
      continue;
    }
    mappings.push({
      hostFolder,
      sandboxFolder,
      readOnly: readOnlyRaw === null ? null : readOnlyRaw.toLowerCase() === 'true'
    });
  }

  // Two mappings onto the same guest folder make every guest reference ambiguous.
  const byGuest = new Map();
  for (const m of mappings) {
    const key = normalizePath(m.sandboxFolder).toLowerCase();
    if (byGuest.has(key)) {
      errors.push(`AMBIGUOUS_MAPPING: ${m.sandboxFolder} is mapped from both ${byGuest.get(key)} and ${m.hostFolder}`);
    } else {
      byGuest.set(key, m.hostFolder);
    }
  }

  // A LogonCommand wraps a Command; when one is present its inner Command is the
  // only source, so the same command is not recorded twice.
  const logonBlocks = block('LogonCommand');
  const fragments = logonBlocks.length > 0 ? logonBlocks : block('Command');
  const seenCommands = new Set();
  for (const fragment of fragments) {
    const command = inner(fragment, 'Command') ?? decodeEntities(fragment.trim(), errors);
    if (!command || seenCommands.has(command)) continue;
    seenCommands.add(command);
    // Only an absolute Windows path ending in a script extension is treated as a
    // dependency. A bare executable name is recorded without a path.
    const pathMatch = command.match(/[A-Za-z]:\\[^\s"']+\.(?:ps1|cmd|bat|exe|js)/i);
    const guestPath = pathMatch ? pathMatch[0] : null;
    const translated = guestPath ? translateGuestPath({ guestPath, mappings }) : { ok: false, reason: 'NO_PATH' };
    commands.push({
      command,
      guestPath,
      hostPath: translated.ok ? translated.hostPath : null,
      readOnly: translated.ok ? translated.readOnly : null,
      translation: translated.ok ? 'MAPPED' : translated.reason
    });
  }

  return { ok: errors.length === 0, errors, mappings, commands, executed: false };
}

// Translate a guest path to its host path through the declared mappings. The
// longest matching guest prefix wins, so a nested mapping is preferred over its
// parent.
function translateGuestPath({ guestPath, mappings = [] } = {}) {
  const guest = normalizePath(guestPath);
  let best = null;
  for (const m of mappings) {
    const prefix = normalizePath(m.sandboxFolder);
    if (guest === prefix || guest.startsWith(`${prefix}/`)) {
      if (!best || prefix.length > normalizePath(best.sandboxFolder).length) best = m;
    }
  }
  if (!best) return { ok: false, reason: 'NO_MAPPING', hostPath: null, readOnly: null };
  const rest = guest.slice(normalizePath(best.sandboxFolder).length).replace(/^\//, '');
  // Preserve the separator style of the declared host folder so the translated
  // path is usable by the platform that declared it.
  const sep = best.hostFolder.includes('\\') ? '\\' : '/';
  const hostBase = best.hostFolder.replace(/[\\/]+$/, '');
  const hostPath = rest ? `${hostBase}${sep}${rest.split('/').join(sep)}` : hostBase;
  return { ok: true, reason: 'MAPPED', hostPath, readOnly: best.readOnly };
}

// Breadth-first walk from the entry points. Every resolved file is hashed from
// its bytes on disk; a reference to a file that does not exist is recorded as
// missing rather than invented.
function traceClosure({
  root,
  entries,
  env = {},
  envAllowlist = [],
  readFile = (p) => fs.readFileSync(path.join(root, p)),
  exists = (p) => fs.existsSync(path.join(root, p)),
  statSync = (p) => fs.statSync(path.join(root, p)),
  realpath = (p) => fs.realpathSync(p)
} = {}) {
  const files = new Map();
  const unresolved = [];
  const missing = [];
  const queue = [...entries].map((e) => ({ rel: e, via: null }));

  // A path that exists but is a directory is an output root or a scan target,
  // not a dependency. It is skipped rather than reported as missing.
  const isFile = (p) => {
    try {
      return statSync(p).isFile();
    } catch {
      return false;
    }
  };

  while (queue.length > 0) {
    const { rel, via } = queue.shift();
    if (files.has(rel)) {
      if (via) files.get(rel).via.add(via);
      continue;
    }
    if (!exists(rel)) {
      missing.push({ rel, via });
      continue;
    }
    if (!isFile(rel)) {
      // A reference that resolves to a directory or a special file is reported,
      // never dropped: an unreported edge would understate the closure.
      unresolved.push({ from: via, kind: 'not-a-file', target: rel });
      continue;
    }
    let bytes;
    try {
      bytes = readFile(rel);
    } catch {
      missing.push({ rel, via });
      continue;
    }
    const entry = {
      rel,
      sha256: isSensitivePath(rel) ? null : sha256(bytes),
      type: dependencyType(rel),
      via: new Set(via ? [via] : []),
      method: via ? 'require-relative' : 'entry-point',
      status: 'RESOLVED',
      sensitive: isSensitivePath(rel),
      exclusionRationale: isSensitivePath(rel) ? 'credential or authorization artifact; digest withheld' : null
    };
    files.set(rel, entry);
    if (!rel.endsWith('.js') && !rel.endsWith('.cjs') && !rel.endsWith('.ps1')) continue;
    const text = Buffer.isBuffer(bytes) ? bytes.toString('utf8') : String(bytes);
    for (const ref of referencesOf(rel, text)) {
      if (ref.kind === 'env') {
        const resolved = resolveEnvironmentReference({
          expression: ref.enclosing || ref.expression,
          env,
          allowlist: envAllowlist,
          root
        });
        if (resolved.status === 'RESOLVED') {
          queue.push({ rel: resolved.resolvedPath, via: rel });
        } else {
          unresolved.push({ from: rel, kind: `env:${resolved.status.toLowerCase()}`, target: ref.expression, reason: resolved.reason });
        }
        continue;
      }
      if (ref.target === null) {
        unresolved.push({ from: rel, kind: ref.kind, base: ref.base });
        continue;
      }
      if (ref.target.startsWith('..')) {
        unresolved.push({ from: rel, kind: 'escapes-checkout', target: ref.target });
        continue;
      }
      const candidates = [ref.target];
      if (!path.posix.extname(ref.target)) candidates.push(`${ref.target}.js`, `${ref.target}/index.js`);
      const hit = candidates.find((c) => isFile(c));
      if (!hit) {
        unresolved.push({ from: rel, kind: 'unresolved', target: ref.target });
        continue;
      }
      // A file that exists inside the checkout can still resolve outside it
      // through a symlink or junction. The resolved real path decides.
      let escaped = false;
      try {
        escaped = !staysInside(root, realpath(path.join(root, hit)));
      } catch {
        // A real path that cannot be resolved is not proof of containment.
        escaped = true;
      }
      if (escaped) {
        unresolved.push({ from: rel, kind: 'escapes-checkout', target: ref.target });
        continue;
      }
      queue.push({ rel: hit, via: rel });
    }
  }

  return { files, unresolved, missing };
}

// Compare a discovered closure against a pinned inventory in both directions. A
// complete hash match over an incomplete inventory is not closure verification,
// so an omitted dependency is reported even when every listed file matches.
function compareToInventory({ closure, inventoryPaths }) {
  const listed = new Set(inventoryPaths);
  const discovered = new Set(closure.files.keys());
  const omitted = [...discovered].filter((p) => !listed.has(p)).sort();
  const unexplained = [...listed].filter((p) => !discovered.has(p)).sort();
  return { omitted, unexplained, closed: omitted.length === 0 && unexplained.length === 0 };
}

function matrixRows(closure) {
  return [...closure.files.values()]
    .sort((a, b) => (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0))
    .map((f) => ({ path: f.rel, type: f.type, sha256: f.sha256, via: [...f.via].sort() }));
}

module.exports = {
  ENTRY_POINTS,
  dependencyType,
  isSensitivePath,
  isSensitiveEnv,
  referencesOf,
  resolveEnvironmentReference,
  parseWsb,
  translateGuestPath,
  traceClosure,
  compareToInventory,
  matrixRows,
  sha256
};
