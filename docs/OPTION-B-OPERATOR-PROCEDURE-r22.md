# Option B — corrected operator procedure (r22)

REVIEW ONLY. Supersedes r21 for execution. No deployment, service creation, elevation or ACL change authorized. Do not run the legacy hardener. A missing prerequisite means STOP, not substitution.

## Preflight and transaction boundary

1. Require separate written approval, a trusted elevated provisioning context, an independently retained signed-off copy of the pins below and an administrator-only journal outside the target and repository. Quiesce consumers. Record actor, token, volume, file IDs, owners, SDDL and contents of existing ancestors. Require local NTFS, canonical absolute paths and expected trusted ownership of C:\ and C:\ProgramData. Do not modify either. Reject reparse points on every component of source and destination, including leaves. Open each component without following links, check FileAttributeTagInfo and final path, retain handles denying delete sharing, use handle-relative operations and reject multi-link files. Recheck identities before use and rollback. Path checks followed by unattended path-based writes are insufficient.
2. Under the real service token and non-elevated operator token, and by reviewing the complete ancestor ACLs for other non-admin principals, rule out replacement of ProgramData and DELETE_CHILD on ProgramData that could remove Conductor, plus owner/DACL takeover. Ability to create a sibling alone is not protection or an automatic failure. Require C:\ProgramData\Conductor absent; on collision, inaccessible state or existing tree abort without adopting or touching it.
3. Use a trusted Windows provisioning tool capable of atomic secure creation with an explicit security descriptor and exclusive create (NtCreateFile FILE_CREATE, OBJ_DONT_REPARSE). No create-then-harden interval. Require success status and FILE_CREATED, not merely a valid handle. Journal intent before each operation and record returned volume/file ID, name, type and creation result immediately. Unknown creation outcome requires manual reconciliation, never automatic deletion.
4. Fail fast throughout: PowerShell `$ErrorActionPreference = 'Stop'`; immediately after each native command `if ($LASTEXITCODE -ne 0) { throw "native exit $LASTEXITCODE" }`. Check each API status and returned byte count, expected object identity, hash and security descriptor; abort on partial success, warnings, unexpected access or missing evidence. No ignore-errors, force, recursion or broad grants. On failure keep verifier disabled and use only the rollback below.

## Exact protected set

Create parent `C:\ProgramData\Conductor`, then its child `anchor`, then only the following four files under `anchor` from the listed baseline sources. Hash the same bytes read from pinned source handles before creation; flush, reopen securely and independently hash each destination. No overwrites.

| Relative source | SHA-256 |
|---|---|
| baseline/accountability/verifier-registry.anchor.json | 4e587d78daadfa62bc5b8fce67dcfe5ca436f89d05e75d095ffae48b6ffd2b1a |
| baseline/freeze/r10-evidence-chain.head | 2fba73b6a25c28d6295c76ec39f141724bf1e6ef92cc91625eea0940eaba9525 |
| baseline/freeze/r10-evidence-chain.json | eb39353869720ff5131407a271c0c7407a8d3831cdb05b56a4f77dae88b62593 |
| baseline/freeze/r10-successor-immutable.sha256 | be6ae3f3ca2b452391be99730306801ee62eac0cb7a98dc1942108b68ce33301 |

At creation and after closing all write handles require owner BUILTIN\Administrators (S-1-5-32-544) on **each of six objects**, not the individual elevated user. Protected DACL, no inheritance or propagation, exactly these allow ACEs, no others:

- Both directories: `O:BAD:P(A;;FA;;;SY)(A;;FA;;;BA)(A;;0x001000A0;;;LS)` — SYSTEM and Administrators full; LOCAL SERVICE (S-1-5-19) traverse, read attributes and synchronize only, no listing.
- Each file: `O:BAD:P(A;;FA;;;SY)(A;;FA;;;BA)(A;;FR;;;LS)` — same administrators; LOCAL SERVICE file generic read only, no execute.

Read owner SID, DACL protection bit and exact ACE tuples back by handle for every object. Reject extra entries, unexpected children, reparse points or identity changes. Record six independent comparisons. Never grant the filtered operator token access merely because its elevated counterpart provisions the store.

## Effective access and operational consumption

1. Use the actual launched verifier process, not a substitute service or an administrator impersonating a list of groups. Capture PID, image hash, effective thread token (process token only when not impersonating), user SID, service SID, privileges, integrity, restricted and deny-only groups. Require LOCAL SERVICE, no privilege bypass. Repeat negative probes with the actual non-elevated operator. Never OR individual SID rights. Use actual handle opens, with AccessCheck on a duplicate of the complete effective token and correctly mapped generic rights as corroboration.
2. Require traversal and read/hash of all four files under the service token. For both tokens request each forbidden right separately with OPEN_EXISTING, no mutation: write data/add file, append/add subdirectory, write EA/attributes, DELETE, WRITE_DAC, WRITE_OWNER and directory DELETE_CHILD. Include parent and child and check both sides of every rename/replacement. Require access denied, not not-found, sharing error or an untested right. Test directory add and delete-child on both directories. Any unexpected success closes the handle and blocks acceptance.
3. Require trusted, non-user-writable verifier code, launcher, dependency resolution, runtime and path configuration. The operational caller must use `createVerifierRegistry({ trusted, anchorPath: 'C:\\ProgramData\\Conductor\\anchor\\verifier-registry.anchor.json' })` in `src/core/verifier.js:93`, require `anchored === true` and exact `anchorSource`, and abort before accepting evidence otherwise. Bind chain head, chain JSON and manifest reads to the other three absolute protected paths above, validate pins, chain linkage and manifest checks, never fall back to repository, caller digest or environment. Keep the three known manifest differences visible; no automatic acceptance. Permit read-only access to those exact files in any runtime permission sandbox.
4. Capture successful file-open/read events for the actual verifier PID against all four expected file IDs, and correlate its anchor digest, source and verification decision. Require a separate disposable negative-control run with protected inputs unavailable and repository copies present to fail closed; do not rename or tamper with protected objects. Standalone hash checks, a helper registry or successful ACL display are not operational proof. Without operational wiring and this trace, status is BLOCKED.

## Rollback and residual trust

Keep consumers stopped. Verify journal integrity, original absence and matching handle identities, owners, DACLs, link counts and expected contents. Stop on any discrepancy or foreign child. Remove only journal-confirmed newly created files by matching handle in reverse creation order, then newly created anchor and Conductor directories only if still identical and empty, using nonrecursive directory disposition. Never follow links, remove ancestors, change pre-existing permissions, or delete unjournaled/changed content. Verify absence and compare ancestor identities and security descriptors to pre-state. Retain the journal and report any incomplete cleanup. Leave verification disabled, not redirected.

Elevated administrators, SYSTEM, privileged backup/restore or ownership operators, kernel and offline disk access remain trusted. They can replace code, ACLs, evidence or the store. This procedure is not a defense against them.
