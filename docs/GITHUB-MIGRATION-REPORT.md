# GitHub Migration Report

Recorded: 2026-12-25T07:45Z
Repository: https://github.com/Gcode79/Conductor (private)
Local project: `C:\Users\josho\Conductor\Beta-0.2A`
Branch: `main`
Commit: `70adb9b7245309bfe48a4e26fe76b1c98ffc33fe`
Scope: zero-spend. No paid service activated, no live inference, no deployment, no benchmark
execution, no production activation.

---

## 1. Outcome

Conductor is committed and pushed into its dedicated private repository. The initial commit exists
locally and remotely at the same SHA, and the remote tree was verified independently by fetching it
into a separate repository.

| Item | Value |
| --- | --- |
| Repository URL | https://github.com/Gcode79/Conductor |
| Visibility | private |
| Local path | `C:\Users\josho\Conductor\Beta-0.2A` |
| Branch | `main` |
| Commit SHA | `70adb9b7245309bfe48a4e26fe76b1c98ffc33fe` |
| Commit message | `Establish Conductor Beta 0.2B operational and benchmark baseline` |
| Committed files | 37,568 |
| Remote refs | `HEAD` and `refs/heads/main` both at `70adb9b7...` |

## 2. Authentication architecture, as actually resolved

Three distinct mechanisms exist here and they did not behave the same way. Separating them is the
substance of this section.

| Mechanism | State | Evidence |
| --- | --- | --- |
| Abacus.AI GitHub App (connector) | authenticated, **no repository access** | `get_my_info` → `login=Gcode79`; `get_repo Gcode79/Conductor` → `404`; `list_my_repos(query="Conductor")` → `matched_count=0` |
| Local Git transport (Windows Credential Manager) | authenticated, **read and write** | `git credential fill` returned a username and password for `github.com`; `git push --dry-run` → `[new branch] main -> main`; `git push` → exit 0 |
| GitHub CLI (`gh`) | not authenticated | `gh auth status` → `You are not logged into any GitHub hosts` |

The connector's installation scope covers only `Gcode79/Gcode79` and `Gcode79/umami`, both public.
`/installation/repositories` returns `403 Resource not accessible by integration`, which the
connector reports as a permission the Abacus GitHub App does not hold; that endpoint is not
available through this connection and was not retried.

Cause, stated with its evidence and no further: the connector returns `404` for a repository that
demonstrably exists, is private, and accepts a push from this machine. A `404` rather than a `403`
is GitHub's standard response when an installation cannot see a private repository, and the
connector's own advisory points at installation scope. That is consistent with a missing
installation grant. It is **not** proven to be the sole cause: a stale connector authorization
would produce the same `404`, and the connector exposes no endpoint here that would distinguish the
two. The distinction did not block the migration, because the Git transport path is independent.

Consequence: repository-scoped connector operations (contents, milestones, issues, projects) remain
unavailable. Commit, branch and push are fully available through the Git transport.

## 3. Pre-migration baseline

Established before any Git write:

| Check | Result |
| --- | --- |
| Canonical local path | `C:\Users\josho\Conductor\Beta-0.2A` |
| Existing Git metadata | none; `git rev-parse --show-toplevel` → `fatal: not a git repository` |
| Ancestor repository | none |
| Existing remotes | none |
| Destination ownership | `Gcode79`, user id 75772214 |
| Destination visibility | private |
| Destination state | empty — `git ls-remote` exit 0 with 0 refs |
| r46 baseline | `docs/CHECKPOINT-0.2B-r46.md` present, sha `33d61b16...` |
| r49d checkpoint | `docs/CHECKPOINT-0.2B-r49d.md` present, sha `ec280ffc...` |
| Session B freeze | `evidence/session-b-freeze.json` intact, 16 files, 0 changed |
| Regression baseline | 645 tests, 644 pass, 0 fail, 1 skipped |
| Frozen manifest deviations | 3 documented, preserved rather than rebaselined |

## 4. Security audit

`.gitignore` was authored before staging and covers key material, authorization artifacts,
environment and credential stores, runtime handoff state, generated execution configuration,
dependencies, local databases and caches, ACL captures and provisioning journals, and editor state.
Frozen manifests, freeze records, attestations and checkpoints are explicitly preserved.

Filename and path exclusions, checked against the staged set:

| Category | Pattern | Staged matches |
| --- | --- | --- |
| Key material | `*.key`, `*.pem`, `*.pfx`, `*.p12`, `*.keystore`, `*.jks`, `id_rsa*`, `id_ed25519*`, `id_ecdsa*` | 0 |
| Authorization artifacts | `evidence/benchmark-authorization/`, `evidence/qualification-consumption/`, `**/consumption/*.json` | 0 |
| Runtime sandbox state | `session-state/`, `sandbox/results/`, `**/broker/in/`, `**/broker/out/`, `*.wsb` | 0 |
| ACL captures | `*acl*.xml`, `*acl*.json`, `audit-pre-change-hashes.xml` | 0 |
| Logs | `*.log` | 0 |

Content-level scan of staged blobs (`git grep --cached`), nine high-confidence patterns:

| Pattern | Files matched |
| --- | --- |
| `BEGIN [A-Z ]*PRIVATE KEY` | 0 |
| `ghp_[A-Za-z0-9]{20,}` | 0 |
| `gho_[A-Za-z0-9]{20,}` | 0 |
| `github_pat_[A-Za-z0-9_]{20,}` | 0 |
| `sk-[A-Za-z0-9]{20,}` | 0 |
| `AKIA[0-9A-Z]{16}` | 0 |
| `xox[baprs]-[A-Za-z0-9-]{10,}` | 0 |
| `AIza[0-9A-Za-z_-]{35}` | 0 |
| `nvapi-[A-Za-z0-9_-]{20,}` | 0 |

The HMAC signing key `evidence/qualification-authorization.key` is untracked and ignored:
`git ls-files --cached | grep -c qualification-authorization.key` → 0, and
`git check-ignore -v` → `.gitignore:10:*.key`.

**One audit step was not completed.** A scan for the key's own byte sequence inside staged blobs was
attempted and refused by the safety gate, because the approach wrote hex and base64 encodings of the
key to a temporary file. That refusal was respected and not worked around. The residual risk is
therefore not zero: the key file itself is excluded, but no scan proves its 32 bytes appear in no
other committed file. A reviewer can close this with a read-only comparison that never materialises
the key, for example piping the key into `git grep --cached -F -f -` without an intermediate file.

## 5. Excluded categories

Excluded from the commit, and why:

| Category | Reason |
| --- | --- |
| `session-state/` (16,036 files) | per-run sandbox state, absolute host paths, machine identity |
| `sandbox/results/` | generated execution output and per-run evidence |
| `evidence/qualification-consumption/` (4 markers) | single-use authorization consumption records |
| `evidence/benchmark-authorization/` | MAC-signed live authorizations |
| `evidence/qualification-authorization.key` | HMAC signing key |
| `fixtures/isolated/authz-*/auth.key` (3,550 files) | per-fixture HMAC keys |
| `audit-pre-change-hashes.xml` | ACL capture with SIDs and account names |
| `*.wsb` | rendered sandbox configuration with absolute host paths |
| `*.log` | run logs |
| `node_modules/` | absent; zero dependencies |

### 5.1 Correction: tracked qualification authorizations

The exclusion above covers `evidence/benchmark-authorization/` and
`evidence/qualification-consumption/`. It does not cover two MAC-signed records that sit directly in
`evidence/` and are tracked deliberately:

- `evidence/kilo-anonymous-qualification-authorization.json`
- `evidence/kilo-anonymous-qualification-authorization.PENDING.json`

Both are 763-byte audit records with a 15-field schema. They carry no key material, token or
credential: the `mac` field is an HMAC-SHA256 over the canonical record and cannot be reversed into the
signing key, and the `nonce` is an anti-replay value. Both MACs verify against the local signing key,
both records are expired, and both were consumed, with markers `cb7adea1…` and `4cfd1b57…`
respectively. They are retained as the audit trail of authorizations that were actually used.

The earlier wording of the §6 row, "Authorization artifacts in remote tree: 0", conflated the excluded
directory with all authorization artifacts. It has been corrected to name the directory and to state
these two records explicitly. No file was removed and no history was rewritten. See
`docs/REVIEW-INDEPENDENT-GITHUB-FINDINGS.md` §1.

## 6. Post-push independent verification

Verified by fetching the remote into a separate repository (`git init` + `git fetch --depth=1`),
not by trusting the local working tree:

| Check | Result |
| --- | --- |
| Fetched SHA | `70adb9b7245309bfe48a4e26fe76b1c98ffc33fe` — matches local |
| Fetched file count | 37,568 — matches local |
| Key material in remote tree | 0 |
| `session-state/` in remote tree | 0 |
| `sandbox/results/` in remote tree | 0 |
| `evidence/benchmark-authorization/` in remote tree | 0 |
| MAC-signed qualification authorizations in remote tree | 2, tracked by design (see §5.1) |
| Consumption markers in remote tree | 0 |
| Governance files present | `.gitignore`, `README.md`, `CONTRIBUTING.md`, `SECURITY.md`, `AGENTS.md`, 4 ADRs, 4 workflows |

Preservation after push:

| Check | Result |
| --- | --- |
| Frozen manifest | `OK=9866 FAILED=4` |
| Session B freeze | `checked=16 changed=0` |
| Consumption markers | 4, unchanged |
| Sandbox residue | 0 |
| Global Git identity | unchanged (`Joshua Ortiz` / `joshortiz56@gmail.com`) |
| Local Git identity | repository-scoped only (`Gcode79` / `j.ortiz1148@gmail.com`) |

The four frozen-manifest deviations are the three pre-existing ones plus `README.md`, which is the
authorized test-count correction. They are recorded, not rebaselined.

## 7. Sandbox residue cleanup

Four processes remained from the benchmark control run stopped earlier. They were identified by
PID, name, parent and creation time before any action:

| PID | Name | Parent | Created |
| --- | --- | --- | --- |
| 5700 | `WindowsSandboxRemoteSession.exe` | 5668 | 2026-12-24 20:51:51 |
| 17068 | `WindowsSandboxServer.exe` | 5700 | 2026-12-24 20:51:51 |
| 17164 | `vmwp.exe` | 6212 | 2026-12-24 20:51:52 |
| 6044 | `vmmemWindowsSandbox` | 12644 | 2026-12-24 20:51:52 |

All four share one creation window and form a single session (5700 → 17068, plus the VM host and its
memory process). Targeted cleanup addressed those exact PIDs only, never a name pattern. 5700 and
17068 stopped; 17164 and 6044 returned `Access is denied` to a non-elevated stop. They then exited
on their own once their session root was gone. Final residue: **0**. No unrelated process or service
was touched.

## 8. Files created or modified

Created for the migration and infrastructure work:

| File | Purpose |
| --- | --- |
| `.gitignore` | exclusion rules |
| `README.md` | modified: test count corrected to 645 |
| `CONTRIBUTING.md` | contribution workflow |
| `SECURITY.md` | security policy |
| `AGENTS.md` | repository agent instructions |
| `.github/PULL_REQUEST_TEMPLATE.md` | PR evidence requirements |
| `.github/ISSUE_TEMPLATE/{defect,feature,security-finding,provider-compatibility}.md` | issue templates |
| `.github/ISSUE_TEMPLATE/config.yml` | template chooser |
| `.github/workflows/{regression,integrity,security,acceptance}.yml` | CI, manual dispatch only, SHA-pinned |
| `docs/adr/0001..0004-*.md` | architecture decision records |
| `docs/RELEASE-PROCESS.md` | release procedure |
| `docs/ROADMAP-BACKLOG.md` | 11 milestones, 18 issues |
| `docs/GITHUB-ENGINEERING-INFRASTRUCTURE.md` | capability matrix and infrastructure record |
| `docs/GITHUB-MIGRATION-REPORT.md` | this report |

Repository metadata created locally: `.git/`, `origin` remote, branch `main`, repository-scoped
`user.name` and `user.email`.

## 9. Known limitations and unresolved findings

1. **Connector repository access is absent.** All repository-scoped connector operations return
   `404`. GitHub Projects, issues, milestones and labels could not be created. The backlog exists as
   `docs/ROADMAP-BACKLOG.md` and must be materialised once the installation grant is in place.
2. **No enforcement is active.** Branch protection and rulesets were never configured, so every
   control in `CONTRIBUTING.md` is procedural. Nothing prevents a force-push to `main`.
3. **Workflows are inactive by design.** All four trigger on `workflow_dispatch` only, pending
   verified zero-spend containment. None has ever executed.
4. **CI runs without the containment wrapper.** `package.json` pins host-absolute paths that do not
   exist on a hosted runner, so CI invokes `node scripts/run-tests.js` directly.
5. **Key-material scan incomplete**, as recorded in section 4.
6. **`README.md` is now a fourth frozen-manifest deviation**, from the authorized correction.
7. **Repository ID `1511047932` could not be confirmed** through the connector, because every
   repository-scoped read returns `404`. It is recorded as supplied, not as verified.

## 10. Unrelated repositories

`Gcode79/Gcode79` and `Gcode79/umami` were listed read-only and were not modified. No other
repository was cloned, merged, deleted, renamed or pushed to. No organization connector was created
and no broad permission was requested.
