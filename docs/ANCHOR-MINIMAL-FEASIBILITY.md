# Trust-Anchor Protection — Minimal Feasibility Assessment

Date: 2026-12-23. Read-only. r17 preserved, 435 tests untouched.
No ACL applied, no elevation, no production change.

---

## 1. Why the recursive procedure is abandoned

Independent review rejected it twice. The fixture shipped with r17 carries the
defects named in the rejection, confirmed by inspection:

| Defect | Evidence |
|---|---|
| Skips ownership changes | `-SkipOwnership` passed on every wrapper call: lines 113, 131, 142, 170 of `acl-fixture-test.ps1` |
| Duplicate target path | F2 constructs its own pair at lines 80–81 using `.\` to force the collision rather than exercising the real contract |
| Omits the mandatory Boundary parameter | `harden-anchor-acl.ps1` exposes no `-Boundary` parameter at all; it derives the boundary from `-BasePath`, so the fixture cannot supply one |
| Obsolete targets and result fields | fixture asserts against the r16 field set |

Patching further is not authorized and would not fix the underlying problem: the
procedure recursively rewrites ACLs across `baseline\`, which is far more surface
than the trust anchors require.

---

## 2. The essential anchor set

Only four files carry trust. Everything else in `baseline\` is derived.

| File | Bytes | Role |
|---|---|---|
| `baseline\accountability\verifier-registry.anchor.json` | 492 | verifier registry anchor, digest `4e587d78daadfa62…` |
| `baseline\freeze\r10-evidence-chain.head` | 758 | evidence-chain head |
| `baseline\freeze\r10-evidence-chain.json` | 42,905 | chain body |
| `baseline\freeze\r10-successor-immutable.sha256` | 1,518,832 | immutable manifest |

Total ≈ 1.57 MB. A non-recursive protection of these four files plus their two
containing directories is sufficient; no descendant walk is needed.

---

## 3. The blocking fact: the execution identity is a local administrator

| Property | Value |
|---|---|
| Identity | `ASUSTUFLAPTOP\josho` |
| SID | `S-1-5-21-1217730253-1453791920-2689643377-1001` |
| Elevated now | False (filtered token) |
| Member of Administrators | **Yes** |
| `C:\Users\josho\Conductor` owner | `ASUSTUFLAPTOP\josho` |
| Inheritance blocked on Conductor root | False |

Because `josho` is a member of `BUILTIN\Administrators`, any deny ACE written
against `josho` is defeatable by `josho` elevating and taking ownership. An ACL
boundary inside a tree that `josho` owns cannot be independent of `josho`. This
is not a defect in the procedure; it is a property of the identity model.

So the two requirements are in direct tension:

- "Conductor artifacts remain inside `C:\Users\josho\Conductor\`"
- "independently established trust boundary"

Inside that tree, independence is achievable only against the *non-elevated*
token. That is a real but partial boundary, and it must be labelled as such.

---

## 4. Simplest viable proposal — Option A (stays inside Conductor)

One new directory, no recursion, no change to `baseline\`:

```
C:\Users\josho\Conductor\Beta-0.2A\anchor\
    verifier-registry.anchor.json      (copy, digest 4e587d78daadfa62…)
    r10-evidence-chain.head
    r10-evidence-chain.json
    r10-successor-immutable.sha256
```

Applied once, elevated, to that directory and its four files only:

1. `takeown /A` on the directory and each file → owner `NT AUTHORITY\SYSTEM`.
2. `icacls <dir> /inheritance:r /grant:r "SYSTEM:(OI)(CI)F" "Administrators:(OI)(CI)F" "josho:(OI)(CI)RX"`.
3. Deny `josho` the write family on the directory and each file, in a single
   `Set-Acl` call: `Write`, `Delete`, `ChangePermissions`, `TakeOwnership`.
4. Verify with `GetEffectiveRightsFromAclW` against the real token SID.

Properties: non-recursive, touches nothing outside `anchor\`, preserves every
existing artifact, uses the actual execution identity, and leaves `baseline\`
byte-identical.

**Residual risk, stated plainly:** `josho` can still elevate and take ownership.
Option A therefore protects against accidental or non-elevated tampering and
against any process running as `josho` without elevation. It does not protect
against a deliberate elevated actor, and it must not be described as an
independent trust boundary.

---

## 5. Option B — the smallest exception requiring approval

If genuine independence is required, the anchor must leave the Conductor tree:

```
C:\ProgramData\Conductor\anchor\
```

`C:\ProgramData` is already owned by `NT AUTHORITY\SYSTEM`, so a directory created
there elevated and owned by SYSTEM sits under a parent `josho` does not own.
`BUILTIN\Users` currently holds `Write` on `C:\ProgramData` itself, so the
`anchor\` directory must block inheritance and deny `josho` the write family, and
`C:\ProgramData` must not be modified.

This is the smallest exception: one directory, four files, outside the Conductor
root, no change to any existing host permission. It still does not defeat an
elevated administrator, but it removes the "owner of the whole tree" weakness and
gives a boundary that survives a `josho`-owned-parent compromise.

**Approval required:** creating `C:\ProgramData\Conductor\anchor` and applying
ACLs there, elevated. Not applied.

---

## 6. Recommendation

Option A now, Option B only if the operator requires independence from the
non-elevated token to be strengthened. Neither is applied.

Both options are strictly smaller than the rejected procedure: two directories
and four files, no recursion, no descendant inventory, no rollback machinery
beyond restoring four captured descriptors.

---

## 7. Preservation

| Item | Value |
|---|---|
| Test suite | 435 tests, unchanged, not re-run for this assessment |
| Anchor digest | `4e587d78daadfa62…` unchanged |
| `baseline\` | unmodified |
| Conductor root owner | `ASUSTUFLAPTOP\josho`, unchanged |
| `C:\ProgramData` | unmodified, `C:\ProgramData\Conductor` absent |

No ACL applied, no elevation, no installation, no live inference, no production
activation, no Graphify, no OpenCode/Ollama restoration.
