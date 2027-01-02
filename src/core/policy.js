'use strict';

// Deny-by-default policy engine. Pure, deterministic, no I/O.
// Application-level policy evaluation only - NOT an OS security boundary.

const crypto = require('node:crypto');
const { canonical, sha256 } = require('./canonical');

function deny(reason, rule) {
  return { allowed: false, reason, rule: rule || null };
}

function matchesAny(resource, patterns) {
  // Normalize separators and reject traversal segments before matching.
  // Percent-encoding is decoded (repeatedly, bounded) first: "%2e%2e" must
  // not sail past the ".." check only to become a traversal when a
  // downstream consumer decodes it. Undecodable input is denied.
  let normalized = String(resource).replace(/\\/g, '/');
  for (let i = 0; i < 3; i++) {
    let decoded;
    try { decoded = decodeURIComponent(normalized); } catch { return false; }
    if (decoded === normalized) break;
    normalized = decoded.replace(/\\/g, '/');
  }
  if (normalized.split('/').includes('..')) return false;
  return patterns.some((pat) => {
    if (typeof pat !== 'string') return false;
    const p = pat.replace(/\\/g, '/');
    if (p.endsWith('/**')) {
      const prefix = p.slice(0, -2);
      return normalized === p.slice(0, -3) || normalized.startsWith(prefix);
    }
    if (p.endsWith('/*')) {
      const prefix = p.slice(0, -1);
      return normalized.startsWith(prefix) && !normalized.slice(prefix.length).includes('/');
    }
    return normalized === p;
  });
}

function evaluatePolicy(input) {
  if (!input || !input.policy || typeof input.policy !== 'object') return deny('missing_policy');
  const p = input.policy;
  if (typeof p.version !== 'string' || p.denyByDefault !== true) return deny('invalid_policy');
  if (!p.roleAuthority || typeof p.roleAuthority !== 'object' || Array.isArray(p.roleAuthority)) {
    return deny('invalid_policy');
  }
  if (!Array.isArray(p.allowedResources) || !Array.isArray(p.prohibitedOperations)) {
    return deny('invalid_policy');
  }
  const { action, role, resource } = input;
  if (typeof action !== 'string' || typeof role !== 'string') return deny('invalid_request');

  // Prohibited operations always win, regardless of role authority.
  if (p.prohibitedOperations.includes(action)) return deny('prohibited_operation', action);

  if (!Object.prototype.hasOwnProperty.call(p.roleAuthority, role)) return deny('unknown_role', role);

  const grants = p.roleAuthority[role];
  if (!Array.isArray(grants) || !grants.includes(action)) {
    return deny(
      `deny-by-default: action "${action}" not authorized for role ${role} (role authority exceeded)`,
      `${role}:${action}`
    );
  }

  if (resource === undefined || resource === null || typeof resource !== 'string' || resource.length === 0) {
    return deny('invalid_resource: a resource is required for every policy decision');
  }
  if (p.prohibitedOperations.some((op) => resource.includes(op))) {
    return deny('prohibited_operation', resource);
  }
  if (!matchesAny(resource, p.allowedResources)) {
    return deny(`resource_out_of_scope: ${resource} not within allowed resources`, resource);
  }

  return { allowed: true, reason: 'authorized', rule: `${role}:${action}` };
}

// An agent must never be able to widen its own authorization boundary or
// weaken acceptance criteria. Fail closed: boundary changes are denied unless
// the policy explicitly opts in (allowBoundaryChanges === true).
function attemptBoundaryChange({ policy, actor, change }) {
  if (!policy || typeof policy !== 'object') return deny('missing_policy');
  if (policy.allowBoundaryChanges !== true) {
    return deny(
      `immutable_boundary: policy and acceptance criteria cannot be modified (actor=${actor}, change=${JSON.stringify(change || {}).slice(0, 120)})`
    );
  }
  return { allowed: true, reason: 'policy_explicitly_allows_boundary_changes', rule: null };
}

// Stable fingerprint for ledger binding (policy identity must be auditable).
// Uses recursive canonical form: nested authority changes MUST change the hash.
function hashPolicy(policy) {
  return sha256(canonical(policy || {}));
}

module.exports = { evaluatePolicy, attemptBoundaryChange, hashPolicy, matchesAny };
