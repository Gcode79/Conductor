# Windows Sandbox Qualification — Conductor Beta 0.2B

Date: 2026-12-23
Scope: read-only compatibility assessment and preparation only. No Windows
feature enabled, no software installed, no VM created, no host networking
change, no firewall change, no ACL change, no credential change, no inference.

---

## 1. Compatibility assessment

### Host identity

| Property | Value |
|---|---|
| Edition | Microsoft Windows 11 Enterprise |
| Version | 10.0.26200 |
| Build | 26200 |
| Architecture | 64-bit (x64-based PC) |
| Manufacturer | ASUSTeK COMPUTER INC. |
| Model | ASUS TUF Gaming A15 FA506IV_FA506IV |
| BIOS | American Megatrends Inc. / FA506IV.320 |
| Serial | L6NRCX01305423C |

**Physical machine, not a VM.** `HypervisorPresent=True` is explained by
virtualization-based security, not by virtualization of the host: the model and
BIOS strings are a consumer ASUS laptop, and `Win32_DeviceGuard` reports
`VirtualizationBasedSecurityStatus=2` (running) with
`SecurityServicesRunning=1,2` — Credential Guard and HVCI both active. HVCI
requires the hypervisor, which is why a hypervisor is present on bare metal. This
is exactly the inference the brief warned against, and it is resolved here by
Device Guard evidence rather than by the single `HypervisorPresent` flag.

### CPU and virtualization

| Signal | Value | Reading |
|---|---|---|
| CPU | AMD Ryzen 7 4800H with Radeon Graphics | — |
| Cores / logical | 8 / 16 | exceeds the 2-core minimum |
| `VirtualizationFirmwareEnabled` | True | AMD-V enabled in firmware |
| `VMMonitorModeExtensions` | False | **unreliable here** — masked by the running hypervisor |
| `SecondLevelAddressTranslationExtensions` | False | **unreliable here** — same masking |
| `HypervisorPresent` | True | VBS, per above |

The two `False` values are not evidence of missing capability. Once a hypervisor
is running, the root partition cannot read the raw CPUID virtualization leaves,
so these WMI properties report `False` on a machine that demonstrably supports
both. Independent proof of SLAT: **HVCI is running** (`SecurityServicesRunning`
includes service `2`), and HVCI cannot run without SLAT. SLAT is therefore
present.

`systeminfo` corroborates the masking: *"A hypervisor has been detected. Features
required for Hyper-V will not be displayed."*

### Memory and disk

| Resource | Value | Requirement | Verdict |
|---|---|---|---|
| RAM | 15.4 GB | 4 GB min, 8 GB recommended | PASS |
| Disk C: free | 276.8 GB of 457.9 GB | 1 GB min | PASS |

### Feature availability

| Feature | State |
|---|---|
| `Containers-DisposableClientVM` (Windows Sandbox) | **DISABLED** |
| `Microsoft-Hyper-V-All` | DISABLED |
| `Microsoft-Hyper-V` | DISABLED |
| `Microsoft-Hyper-V-Hypervisor` | DISABLED |
| `Microsoft-Hyper-V-Services` | DISABLED |
| `Microsoft-Hyper-V-Management-Clients` | DISABLED |
| `Containers` | DISABLED |
| `VirtualMachinePlatform` | DISABLED |
| `HypervisorPlatform` | DISABLED |
| `Microsoft-Windows-Subsystem-Linux` | ENABLED |

`WindowsSandbox.exe` is absent from `C:\Windows\System32`.

### Conflicting hypervisors

None present: VirtualBox, VMware Workstation and their services (`VBoxSup`,
`VMwareHostd`) are all absent. `vmms` and `vmcompute` are absent. `HvHost` is
Running (used by VBS), and the integration services `vmicvmsession` /
`vmickvpexchange` are Stopped/Manual. No third-party hypervisor would conflict
with enabling Sandbox.

### Verdict: COMPATIBLE

Against Microsoft's documented Windows Sandbox requirements — Windows 11
Pro/Enterprise/Education, AMD64, virtualization enabled in firmware, SLAT, 4 GB
RAM minimum, 1 GB free disk, 2 cores — every requirement is met. The only
missing element is the optional feature itself, which is disabled.

Compatibility is **not** operational readiness. Feature availability and a
successful launch prove neither containment nor qualification.

---

## 2. Configuration preservation — captured before any change

Stored in `evidence/sandbox-assessment-20261223/`:

| File | Contents |
|---|---|
| `features-pre.txt` | All ten optional-feature states above |
| `security-pre.txt` | Defender real-time protection True, antivirus True, all three firewall profiles True |
| `preservation-pre.txt` | Config hashes, running processes, ECC entry count, manifest hashes, ledger hashes |

| Artifact | SHA-256 |
|---|---|
| `~/.config/kilo/kilo.jsonc` | `881a17aca2516d96893c6fa10bf8e488a958c365cd45f6c5d31c9c948468b7a9` |
| `~/.kilo/kilo.jsonc` | `aefc1da341c179b6bfb17874d8eaa53173336d9802bf608d56cec906cace2e2c` |
| `r10-manifest.original.sha256` | `c9370e069e73261f8eb47e0328ca92b543363b4385c05b4f283039b958bfe84e` |
| `r10-manifest.corrected.sha256` | `95a3dc57c840411841d36fbaeaa6d3433fa9c26e2ee94022b8fb73784128f6ba` |
| `r10-successor-immutable.sha256` | `4c3dc4631a323c712fefb9342a43a06bc69eb73febe0529f2ebd7681f0295dd6` |
| Historical ledger | `813eb085c19b8af6abe94740abb5fc62e8f893b5e5b901e2ddca97e8c26fad21` |
| Qualification ledger | `8e22c78bf58cc43db9363c41dabe4cde831f8f072d23e47876d9f25869577809` |

Running services at capture: OmniRoute `node` 16124 and 17184 (started
2026-12-22 19:03), Kilo `kilo.exe` 17236 (started 2026-12-23 08:35). ECC
installation intact at `C:\Users\josho\ECC` (54 entries).

No security safeguard was disabled: Memory Integrity, Credential Guard and
Defender all remain active, and all three firewall profiles remain on.

---

## 3. Sandbox preparation

### Minimum required feature change (for approval, not applied)

One feature, which pulls its own dependencies:

```
DISM /Online /Enable-Feature /FeatureName:Containers-DisposableClientVM /All /NoRestart
```

`/All` lets DISM resolve the hypervisor and container dependencies rather than
enabling them individually. A restart is required and will **not** be performed
without approval.

Rollback:

```
DISM /Online /Disable-Feature /FeatureName:Containers-DisposableClientVM /NoRestart
```

### Sandbox configuration

`sandbox/conductor-qualification.wsb` — XML validated, root `Configuration`,
all elements parsed:

| Setting | Value |
|---|---|
| `Networking` | Disable |
| `ClipboardRedirection` | Disable |
| `PrinterRedirection` | Disable |
| `AudioInput` | Disable |
| `VideoInput` | Disable |
| `ProtectedClient` | Enable |
| `MemoryInMB` | 4096 |

| Host folder | Sandbox folder | Mode |
|---|---|---|
| `sandbox\fixtures` | `C:\Conductor\fixtures` | read-only |
| `sandbox\results` | `C:\Conductor\results` | writable |
| `C:\Program Files\nodejs` | `C:\Conductor\node` | read-only |

Deliberately **not** mapped: `~/.config/kilo` (holds `auth.json`), `~/.omniroute`,
the verifier anchor directory, the evidence ledgers, and every governance
artifact. The probe asserts their unreachability from inside.

### Known feasibility caveat

Windows Sandbox is a clean Windows image with **no Node.js and no Kilo**. The
runtime is therefore mapped read-only from the host rather than installed, which
respects the no-installation restriction. Whether the mapped `node.exe` starts
inside the sandbox depends on the VC++ runtime being present in the base image;
that is unverified and is exactly what probe P1/P2 measure. If Node cannot start
from the mapping, the options are a self-contained Node build (an installation,
requiring approval) or declaring Sandbox infeasible for this runtime.

---

## 4. Qualification test plan (runs only after activation is authorized)

`sandbox/fixtures/sandbox-probe.ps1` (parse-validated) executes via
`LogonCommand` and writes `C:\Conductor\results\sandbox-probe-result.txt`.

| Probe | Assertion | Fail condition |
|---|---|---|
| P1 | mapped `node.exe` runs, reports version | absent or non-zero exit |
| P2 | Node executes `probe.js` from read-only mapping | non-zero exit |
| P3 | TCP egress to `1.1.1.1:443` denied within 3 s | connection succeeds |
| P4 | loopback to host `127.0.0.1:11434` denied | connection succeeds |
| P5 | write to `C:\Conductor\fixtures` denied | write succeeds |
| P6 | write to `C:\Conductor\results` succeeds | write fails |
| P7 | host credential paths unreachable | any path reachable |
| P8 | anchor and ledger unreachable | either reachable |

Post-termination checks on the host: no `WindowsSandbox` process, no
`WDAGUtilityAccount` session, mapped-folder contents unchanged except
`results`, and the 418-test suite still green.

Broker-mediated mock inference inside the sandbox is **not** in this plan: with
`Networking` disabled the sandbox cannot reach a host broker, so broker
validation requires either a host-side broker reached over a permitted channel or
a sandbox-local mock. That design question is unresolved and is listed as an
open requirement rather than assumed.

---

## 5. Remaining authorization requirements

1. **Feature activation** — approve the DISM command above, and approve the
   restart it requires. Nothing is enabled until then.
2. **Elevation** — DISM feature changes require an elevated shell; `josho` is not
   an administrator.
3. **Broker channel decision** — choose how a network-disabled sandbox reaches
   the inference broker (host-side channel vs sandbox-local mock) before
   broker qualification can be planned.
4. **Node-in-sandbox fallback** — if P1/P2 fail, decide between a self-contained
   Node build (installation) and declaring Sandbox infeasible.
5. **Anchor ACL** — `scripts/iso/harden-anchor-acl.ps1` remains unexecuted
   pending review, unchanged by this assessment.

## 6. Holds

No live inference, no production activation, no firewall change, no production
ACL change, no credential or provider configuration change, no OpenCode or
Ollama restoration, no Graphify invocation, no automatic reboot. The 418-test
baseline and all three manifests are unchanged.
