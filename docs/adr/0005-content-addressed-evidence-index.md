# ADR 0005 — Content-addressed evidence index (design only)

- Status: Proposed. Design and planning only; implementation requires separate authorization.
- Date: 2026-12-24
- Requirement: C-082 (GitHub issue #21, milestone M11)
- Supersedes: nothing. Additive to ADR 0001–0004.

## Context

`evidence/benchmark-runs` contains 3,844 run directories. Each run embeds a full fixture
workspace, so the same fixture bytes are stored once per run. Measured inventory:

| Measure | Value |
| --- | --- |
| Tracked paths (review branch head) | 37,572 |
| Unique Git blobs | 8,600 |
| Repeated paths | 28,972 (77.1% of paths) |
| Copies of `workspace/src/clamp.js` | 3,844 |

77.1% is the **repeated-path proportion**, not an achievable storage saving. Git already stores one
object per unique blob, so the repository object store is far smaller than the checkout. The
checkout footprint and the materialization cost are the real costs, and they are separate measures.

The independent review confirmed the same shape by sampling: six runs contained 41 blob paths with
23 unique blob hashes, including identical copies of `workspace/README.md`,
`workspace/src/clamp.js` and `workspace/test/clamp.test.js` in all six, while `result.json` differed.

## Decision

Adopt, as a future additive layer, a content-addressed evidence index:

1. **Immutable content objects.** Every evidence file is stored once as a SHA-256 content object
   under `evidence/objects/<sha256>`. Objects are write-once; an object whose bytes do not hash to
   its name is invalid.
2. **Versioned run manifests.** Each run keeps a manifest
   `conductor.evidence-run/v1` listing `{ path, sha256, bytes }` for every original path, plus
   `runId`, `sourceCommit`, `assignmentSha256` and `provenance`.
3. **Exact reconstruction.** A materializer rebuilds the original tree byte-for-byte from the
   manifest and objects, and verifies every digest after writing.
4. **Source commit binding.** Each run manifest records the commit it was produced from, so evidence
   cannot be silently re-attributed to a different source state.
5. **Tamper and missing-content detection.** A missing object, a digest mismatch, a duplicate path,
   or a manifest entry with no object is a hard failure. Absence is never treated as "unchanged".
6. **Atomic index publication.** The index is published by writing a new index object and then
   swapping a single pointer, so a reader never observes a partially written index.
7. **Independent verification.** The index and its objects are verified by the trusted verifier
   infrastructure in `src/core/verifier.js`; a producer cannot verify its own evidence.
8. **Historical compatibility.** Existing run directories remain in place and remain authoritative
   for the runs they record. The index is additive; no historical file is deleted, relocated or
   rewritten.
9. **Round-trip testing.** Acceptance requires a reconstruction test that materializes a run from
   objects and compares it byte-for-byte with the preserved original.
10. **Incremental adoption.** New runs may be written in both forms until reconstruction is proven,
    then object-only. Adoption is per-run and reversible.

## Consequences

- Duplicate fixture bytes become one object plus one manifest entry per run.
- The checkout can be materialized on demand instead of being committed in full.
- Every consumer must resolve evidence through the index rather than assuming a directory layout.
- The index becomes a trust-bearing artifact and therefore needs its own pinning and verification.
- Storage savings must be **measured** after adoption, not projected from the 77.1% path share.

## Explicitly out of scope

Implementation, migration of existing runs, deletion of any historical evidence, and any change to
the frozen benchmark implementation. Those require separate authorization after the comparative
benchmark.

## Alternatives considered

- **Git LFS or submodules for fixtures.** Rejected: adds an external dependency and does not bind
  evidence to a run identity.
- **Deduplicate by deleting repeated fixture copies.** Rejected: destroys the per-run record and
  rewrites history.
- **Compress each run directory.** Rejected: reduces bytes but not duplication, and defeats
  per-file digest verification.
