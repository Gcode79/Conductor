# Checkpoint 0.2B-r29 — controlled production provisioning outcome

Date: 2026-12-24. Predecessor: r28, accepted as the provisioning-only
implementation. Status: one authorized elevated invocation executed, exit 0, all
steps passed. Stopped at independent review of the provisioning outcome.

Commercial positioning, unchanged: **"Intelligence is supplied by the model.
Reliability is engineered into Conductor."**

---

## 1. Preflight

| Check | Required | Observed | Result |
| --- | --- | --- | --- |
| Script SHA-256 | `ddf183b4d6f7b6596ec64ff926bd48b8e8197a6cdbd932abfa475addc4054c89` | identical | pass |
| Pin `verifier-registry.anchor.json` | `4e587d78…` | identical | pass |
| Pin `r10-evidence-chain.head` | `2fba73b6…` | identical | pass |
| Pin `r10-evidence-chain.json` | `eb393538…` | identical | pass |
| Pin `r10-successor-immutable.sha256` | `be6ae3f3…` | identical | pass |
| `C:\ProgramData\Conductor` absent | absent | absent | pass |
| `C:\ProgramData\provision-journal.json` absent | absent | absent | pass |
| `…journal.json.tmp` absent | absent | absent | pass |
| `…journal.json.bak` absent | absent | absent | pass |

Ancestor integrity: `C:\ProgramData` exists, is a directory, is not a reparse
point, owner `NT AUTHORITY\SYSTEM`, `protected=True`, and no reparse point exists
anywhere in the chain (`C:\ProgramData`, `C:\`).

Host-side agents: no Windows Sandbox, no `vmwp`, no broker. Two `node.exe`
processes are the OmniRoute server (`omniroute.mjs serve`, `server-ws.mjs`) and one
`kilo.exe` is the Kilo Code extension host (`serve --port 0`). Both are production
services under preservation constraint and neither held a handle on the absent
target, so neither was stopped. Ports 11434 and 18099 were not listening.

---

## 2. Execution

One elevated invocation, exactly as authorized:

```powershell
powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "C:\Users\josho\Conductor\Beta-0.2A\scripts\iso\provision-anchor-store-prod.ps1" -Apply -AuthorizeProduction -EmitJson
```

Exit code **0**. 23 steps, 23 pass, 0 fail. No failed steps. No rollback, no retry.

---

## 3. Destination hashes

Independently recomputed in a separate elevated read, not taken from the script's
own report:

| File | SHA-256 | Matches pin |
| --- | --- | --- |
| `verifier-registry.anchor.json` | `4e587d78daadfa62bc5b8fce67dcfe5ca436f89d05e75d095ffae48b6ffd2b1a` | yes |
| `r10-evidence-chain.head` | `2fba73b6a25c28d6295c76ec39f141724bf1e6ef92cc91625eea0940eaba9525` | yes |
| `r10-evidence-chain.json` | `eb39353869720ff5131407a271c0c7407a8d3831cdb05b56a4f77dae88b62593` | yes |
| `r10-successor-immutable.sha256` | `be6ae3f3ca2b452391be99730306801ee62eac0cb7a98dc1942108b68ce33301` | yes |

---

## 4. Ownership and ACL

| Object | Owner | Inheritance removed |
| --- | --- | --- |
| `C:\ProgramData\Conductor` | `BUILTIN\Administrators` | yes |
| `C:\ProgramData\Conductor\anchor` | `BUILTIN\Administrators` | yes |
| `C:\ProgramData\provision-journal.json` | `BUILTIN\Administrators` | yes |
| `…\verifier-registry.anchor.json` | `BUILTIN\Administrators` | yes |
| `…\r10-evidence-chain.head` | `BUILTIN\Administrators` | yes |
| `…\r10-evidence-chain.json` | `BUILTIN\Administrators` | yes |
| `…\r10-successor-immutable.sha256` | `BUILTIN\Administrators` | yes |

SDDL as observed:

```
C:\ProgramData\Conductor
  O:BAG:S-1-5-21-1217730253-1453791920-2689643377-1001D:P(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)

C:\ProgramData\Conductor\anchor
  O:BAG:S-1-5-21-1217730253-1453791920-2689643377-1001D:P(A;OICI;FA;;;SY)(A;;0x1000a0;;;LS)(A;OICI;FA;;;BA)

C:\ProgramData\provision-journal.json
  O:BAG:S-1-5-21-1217730253-1453791920-2689643377-1001D:PAI(A;;FA;;;SY)(A;;FA;;;BA)

…\verifier-registry.anchor.json
  O:BAG:S-1-5-21-1217730253-1453791920-2689643377-1001D:P(A;;FA;;;SY)(A;;FR;;;LS)(A;;FA;;;BA)
```

`O:BA` is `BUILTIN\Administrators` as required. `G:` is the operator SID, which is
the default primary group and grants nothing. `LS` receives `0x1000a0` on the
anchor directory (traverse plus read-attributes) and `FR` on the trust file.

Observed protection: the non-elevated operator token cannot read the store at all
(`Permission denied` on `sha256sum` and `ls`), because the `BA` ACE does not apply
to a filtered token. Reading it required elevation.

---

## 5. Journal

`C:\ProgramData\provision-journal.json`, owner `BUILTIN\Administrators`,
`protected=True`, `mode=PRODUCTION`, `created_count=6`. Backup
`provision-journal.json.bak` exists; the temporary `provision-journal.json.tmp`
does not, which is the expected post-`File.Replace` state.

Recorded identities:

| seq | type | path | file id |
| --- | --- | --- | --- |
| 1 | dir | `C:\ProgramData\Conductor` | `461ab6fb1ab6e759:…000600000015ecff` |
| 2 | dir | `…\anchor` | `461ab6fb1ab6e759:…000400000015ed01` |
| 3 | file | `…\verifier-registry.anchor.json` | `461ab6fb1ab6e759:…000900000015ecfe` |
| 4 | file | `…\r10-evidence-chain.head` | `461ab6fb1ab6e759:…000600000015ed00` |
| 5 | file | `…\r10-evidence-chain.json` | `461ab6fb1ab6e759:…000500000015ed02` |
| 6 | file | `…\r10-successor-immutable.sha256` | `461ab6fb1ab6e759:…000500000015ed03` |

---

## 6. Operational gate — not verified

The LOCAL SERVICE operational gate is **not** verified. Only descriptor-access
simulation ran, and it is reported as such:

| Step | Result |
| --- | --- |
| SIM1 | traverse granted `0x00000020` |
| SIM2 | read granted `0x00000001` |
| SIM3 | delete granted `0x00000000` |
| SIM4 | write-DAC granted `0x00000000` |
| OPS | not verified; reserved for the separately authorized post-provisioning step |

`operationalGateVerified` is `false` in the emitted JSON. No process running as
`LOCAL SERVICE` has opened the store, and nothing here demonstrates that one
could.

---

## 7. Preservation

| Check | Result |
| --- | --- |
| `npm test` | 546 tests, 545 pass, 0 fail, 1 skipped, 56 suites, exit 0 |
| Frozen manifest | exit 1, 9867 OK, 3 FAILED (pre-existing: `file-broker.js`, `benchmarks.test.js`, `mechanical-limits.test.js`) |
| `evidence/qualification-authorization.key` | absent |
| `evidence/kilo-anonymous-pricing.json` | absent |
| `evidence/qualification-consumption/` | absent |
| `sandbox/generated/` | absent |
| Scheduled task `ConductorAnchorStoreVerify` | count 0, none registered |

No HMAC key, no catalog refresh, no live inference, no production activation, no
scheduled-task registration, no additional development.

---

## 8. Not authorized by this revision

HMAC key provisioning; catalog refresh; live or paid inference; production
activation; scheduled-task registration; operational LOCAL SERVICE verification;
rollback; any further development phase.
