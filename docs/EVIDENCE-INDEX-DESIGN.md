# C-082 — Content-Addressed Evidence Index: Design

**Status: DESIGN + P1 PROTOTYPE ON ISOLATED FIXTURES (2027-01-02).**
Backlog entry C-082 (Milestone 9). P0 is this design/schema decision
plus the read-only inventory. P1 exists as `scripts/iso/evidence-index.js`
(generate/verify/materialize) exercised **only on isolated fixture
roots** under `test/evidence-index.test.js`; the CLI refuses the real
`evidence/` and `fixtures/` roots by default. **Publication over real
evidence (P2) and any dedup/materialization behavior change (P3)
remain gated on separate operator decisions.** Nothing here moves,
deletes, overwrites, or rewrites any historical evidence, frozen
manifest, Session B record, or r46 record — the index is an additive
overlay, and that property is the core invariant (§5).

Base measurement: commit `93c35333823c7df79c8646399fce2a0f38dbef97`,
tree `3563a0655403c5188efc227918cfd3503d58e5f0` (2027-01-02).

## 1. Problem and goals

Evidence assets (`evidence/`, reusable `fixtures/`) are path-addressed
only: integrity rests on scattered sha256 pins in prose, manifests, and
code constants. There is no single verifiable statement of "these exact
bytes, at these exact paths, bound to this source commit and these
accepted run manifests." Goals:

- **G1 Integrity binding.** One versioned document binds every in-scope
  path to its SHA-256 content hash and byte length, bound to the source
  commit and to the accepted run manifests that cite the evidence.
- **G2 Exact reconstruction.** From the index + blob store, the in-scope
  tree can be materialized byte-exact (path/byte reconstruction), and
  the materialization can be proven equal to the indexed state.
- **G3 Tamper evidence.** Any byte drift in a blob, an entry, a binding,
  or the index itself is detected by recomputation, never by trusting
  filenames.
- **G4 Determinism.** Index bytes are a pure function of indexed content:
  same tree + same bindings ⇒ identical index digest, on any machine.
- **G5 Additive only.** Existing paths stay where they are. The index
  references evidence; it does not relocate it.

Non-goals: storage savings claims (Git already deduplicates identical
blobs; §7 accounting rules apply), deletion or dedup of repeated paths,
replacing the ledger chain or frozen-manifest pins, changing any
evidence file's bytes.

## 2. Read-only inventory (measured 2027-01-02)

Scope: `git ls-files evidence fixtures` at the base commit above.

| Metric | Value |
|---|---|
| Tracked files in scope | 408 (`evidence/` 374, `fixtures/` 34) |
| Total bytes (path-addressed) | 6,364,391 |
| Unique content blobs (distinct SHA-256) | 368 |
| Unique bytes (one copy per blob) | 5,849,356 |
| Repeated bytes (extra copies beyond first) | 515,035 (8.1%) |
| Duplicate groups / paths | 27 groups / 67 paths |

Largest repeated contents: `evidence/appcontainer-canary-20261223/firewall-in-post.txt`
(245,772 B × 2 paths), `firewall-post.txt` (168,184 B × 2),
`evidence/baseline-0.2b-20261222/models-isolate-agents.txt` (19,468 B × 5).
The two firewall pairs are exact byte duplicates at different paths —
under this design both paths remain, referencing one blob each (§5).

Regeneration (read-only; run from repo root):

```sh
git ls-files evidence fixtures | while read f; do sha256sum "$f"; done
# group by hash: unique blobs = distinct hashes; repeated bytes =
# sum over groups of size × (count − 1)
```

## 3. Schema v1

Two artifacts: a **blob store** and an **index document**. The index
document's own SHA-256 (over its canonical bytes, §3.2) is its identity.

### 3.1 Index document

```json
{
  "schema": "conductor-evidence-index/1",
  "sourceCommit": "<full 40-char commit SHA>",
  "sourceTree": "<full tree SHA>",
  "bindings": {
    "runManifests": [
      { "path": "evidence/<accepted-manifest>", "sha256": "<64-hex>" }
    ]
  },
  "entries": [
    { "path": "evidence/...", "sha256": "<64-hex>", "bytes": 12345 }
  ],
  "blobs": {
    "<sha256>": { "bytes": 12345, "paths": ["evidence/...", "..."] }
  }
}
```

- `entries` is sorted by `path` (bytewise); `blobs` keys sorted.
- Every entry's `sha256` appears in `blobs`; `blobs[h].paths` is exactly
  the paths of entries with hash `h`, sorted; `bytes` agrees everywhere.
- `bindings.runManifests` enumerates accepted run manifests by path +
  SHA-256, captured at generation. A binding is a claim the freeze
  makes; verification (§4) re-hashes those files.

### 3.2 Canonical serialization and blob layout

- Index bytes = `canonical(indexDoc)` encoded UTF-8, exactly per
  `src/core/canonical.js` semantics (recursively sorted keys,
  deterministic scalar rendering) — the same function the runtime uses
  for ledger hashing, so no new serialization rules are introduced.
  No trailing newline (canonical output is the whole file).
- Blob store layout (prototype decision, §8): `blobs/<sha256[0:2]>/<sha256>`,
  content = exact indexed bytes.
- Publication pointer: a small text file containing the current index
  digest + newline. The pointer is the only mutable name; everything it
  names is content-addressed and immutable.

### 3.3 Identity

Index id = `sha256(canonical(indexDoc))`. Two indexes with equal ids are
byte-identical documents (up to SHA-256 collision resistance, guarded
in §6/TN-6).

## 4. Verification and equivalence

Verification is recomputation, in order; first mismatch fails closed
with a named code (codes are design-level, finalized at prototype):

1. **Pointer/integrity:** read pointer digest → load `index-<digest>`;
   `sha256(file bytes) == digest` else `INDEX_DIGEST_MISMATCH`.
2. **Canonical form:** `canonical(parse(bytes)) == bytes` else
   `INDEX_NONCANONICAL` (catches hand-edits and serializer drift).
3. **Internal consistency:** entries sorted; every entry hash present in
   `blobs`; `paths` sets partition the entries exactly; byte counts
   agree — else `INDEX_INCONSISTENT`.
4. **Bindings:** each `runManifests` file exists in the tree and hashes
   to its bound SHA-256 — else `BINDING_MISMATCH`.
5. **Blobs:** every blob exists, byte length matches, and re-hashes to
   its name — else `BLOB_MISSING` / `BLOB_CORRUPT`.
6. **Tree equivalence (when verifying against a checkout):** every
   indexed path exists with matching bytes; report (do not fail on)
   in-scope paths absent from the index as `UNINDEXED_PATH` warnings —
   new evidence is additive by design.

**Equivalence property.** `materialize(index)` writes each entry path
with its blob's bytes. Equivalence holds iff for every entry,
`bytes(materialized path) == blob bytes` (true by construction) **and**
the materialized tree's per-path hashes equal the generation-time
hashes (checked by re-running steps 5–6 against a fresh directory).
The prototype gate (§8) must demonstrate this round-trip on isolated
fixtures, including a byte-flipped blob (TN-1) failing step 5.

## 5. Additive-only invariant

Generation reads the tree; it never writes into `evidence/` or
`fixtures/` paths. Publication writes only new files under the blob
store + index directory + pointer. Duplicate paths (e.g. the firewall
pair) both remain at their paths forever unless a *separate* operator
decision authorizes otherwise — the index makes dedup *possible to
reason about*, it does not perform it. Frozen anchors (Session B, r46,
`docs/CHECKPOINT-0.2B-r20.md` hash pin) are indexed like everything
else and are never moved.

## 6. Negative controls (prototype must demonstrate)

| ID | Tamper | Expected result |
|---|---|---|
| TN-1 | Flip one byte in a blob | `BLOB_CORRUPT` (rehash ≠ name) |
| TN-2 | Delete a blob | `BLOB_MISSING` |
| TN-3 | Point an entry at a different (valid) blob | Tree equivalence fails at step 6 (`INDEX_INCONSISTENT` or path-hash mismatch) |
| TN-4 | Edit a bound run manifest after generation | `BINDING_MISMATCH` |
| TN-5 | Re-serialize index non-canonically (key order/spacing) | `INDEX_NONCANONICAL` / digest mismatch |
| TN-6 | Two distinct contents forced to one name (collision stub) | Detected: byte-length + rehash + step-6 byte comparison never trust the name alone |

Atomic publication (prototype protocol): stage blobs and index under
temp names in the target directory, rename into content-addressed names
(blobs first, index second), rename the pointer last. A crash before
the pointer rename leaves the previous index current; orphan blobs are
harmless and collectable. The pointer rename is the single commit point.

## 7. Storage accounting (measurement rules)

- `pathBytes` = sum of indexed path sizes (6,364,391 at base).
- `uniqueBytes` = sum of distinct blob sizes (5,849,356 at base).
- `repeatedBytes = pathBytes − uniqueBytes` (515,035 at base) is the
  *content duplication*, reported for information. It is **not** a Git
  storage saving: Git already stores one copy of each unique blob.
  Any future claim must measure checkout/materialization time and
  actual storage separately (C-082 acceptance), and must not present
  repeated paths as savings.
- Index overhead is measured at prototype (one canonical JSON over
  ~408 entries; expected tens of KB) and reported alongside.

## 8. Phased rollout and gates

- **P0 — this design + inventory. Done 2027-01-02 (design only).**
- **P1 — prototype on isolated fixtures only. DONE 2027-01-02**
  (`scripts/iso/evidence-index.js`, `test/evidence-index.test.js`):
  §4 verification, §6 TN-1…TN-6, and round-trip materialization
  equivalence all demonstrated on fixture trees; measured overhead
  in §9. The CLI refuses real evidence roots without an explicit
  `--allow-real-root` (the P2 decision), so the prototype cannot
  publish over `evidence/` by accident.
- **P2 — read-only index generation over `evidence/` + verify mode in
  CI.** Gate: P1 report accepted. Publication still additive-only.
- **P3 — any dedup/materialization behavior change.** Gate: separate
  explicit operator decision; default is never. Repeated paths are
  preserved unless that decision says otherwise.

Open decisions for the operator at the P1 gate: (a) blob store location
(in-repo `evidence/blobs/` vs external/object store), (b) scope —
`evidence/` only, or `evidence/` + reusable `fixtures/` (inventory
above covers both; fixtures tracked count is small), (c) whether the
pointer lives beside the store or in `evidence/` root.

## 9. Equivalence report (design argument + P1 measured results)

The design's equivalence claim is constructive: entries are generated
from the tree by hashing, blobs are the tree's exact bytes, and §4
step 6 re-derives path hashes from the materialized tree. The only
assumed primitives are SHA-256 collision resistance (guarded by
TN-6's never-trust-the-name rule) and `canonical()` determinism
(already the runtime's ledger-hash function).

**P1 measured results (2027-01-02, isolated fixtures +
read-only measurement):**

- Round-trip: materialized fixture tree byte-identical to the indexed
  root; re-verification against the materialized tree passes.
- TN-1 (flipped blob byte) → `BLOB_CORRUPT`; TN-2 (deleted blob) →
  `BLOB_MISSING`; TN-3 (entry repointed at another valid blob) →
  passes store-only checks by design, fails tree equivalence with
  `ENTRY_MISMATCH` — the demonstration that step 6 is load-bearing;
  TN-4 (tampered bound manifest) → `BINDING_MISMATCH`; TN-5
  (pretty-printed index) → `INDEX_NONCANONICAL`; TN-6 (misnamed blob
  content) → `BLOB_CORRUPT` at verify and refusal at materialize.
- Determinism: regenerating an unchanged tree reproduces the identical
  index digest.
- Overhead measurement (read-only `buildIndexDoc` over the working
  `evidence/` walk — 376 files including untracked test scratch, vs
  374 tracked in §2): 350 unique blobs, canonical index **102,552 B**,
  scan+hash ~38 ms. Index overhead is thus ~1.6% of the 6.36 MB indexed
  corpus, one file, published atomically. (No store was published over
  real evidence for this measurement; P2 remains gated.)
- **P2 scratch (operator PC, 2027-01-02):** generate + verify run
  read-only against `evidence/` at `c47e6d0c` with the store in
  `%TEMP%\evidence-index-p2` (outside the repo): digest
  `fca8bedaff3b44b1b1f266ea5fa13727e4b584f16ae59b70b09e445079ce791e`,
  386 entries / 360 blobs / 105,730 index bytes, verify `ok:true`
  with no failures or warnings. Entry count exceeds the §2 tracked
  inventory because the walk includes untracked working-tree files
  (e.g. the config-check canary output the checker itself wrote);
  nothing was published into `evidence/`. Publication (P2) remains
  gated on a separate operator decision.

- **P2 publication (2027-01-02, Step 6 GO):** store published in-repo at
  `evidence/index/` — decisions: (a) in-repo store, (b) scope `evidence/`
  only, (c) store-root `CURRENT` pointer (pointer-last: blobs → index →
  `CURRENT`). Generated read-only over the tracked tree (store excluded
  from scan) bound to source commit `38f2c3d5…` / tree `3a62b990…`:
  digest `493b4386612e2681e2b246f5abab8a6307b590da949c3886992c4e864295d509`,
  378 entries / 352 blobs / 103,206 index bytes; verify (with tree
  equivalence) `ok:true`, exit 0. Store is byte-pinned in git
  (`evidence/index/** -text` in `.gitattributes` — no EOL normalization can
  corrupt blob bytes). CI verify mode: regression workflow `syntax` job
  runs `verify --root evidence --store evidence/index` on clean checkouts,
  so evidence changes without republication fail CI tree equivalence.
  Republication = re-run `generate` (additive: new index file, pointer
  flip; old indexes/blobs retained). P3 remains gated separately.

- **P2 correction (2027-01-02):** archive verification of the first
  publication caught two indexed paths absent from git
  (`qa-gates-test/qa-gates-3.jsonl{,.head}` — ignored worktree scratch the
  fat-tree walk had included; a clean checkout/CI could never reproduce
  them). Fixed mechanically with `--tracked-only` (git ls-files scope,
  fail-closed) and regenerated bound to `a2860f78…` / tree `efc8a647…`:
  digest `873b68416f70f93ae80e7f90e5f432f82a530275c01dea01fdd676537111411f`,
  376 entries / 350 blobs / 102,686 index bytes (exactly the two scratch
  entries fewer); verify + archive round-trip green. Lesson: published
  indexes must be generated tracked-only — CI verify uses the same flag.
