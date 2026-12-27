# Kilo native catalog delta qualification — no inference

Parent development commit: `f9c6f31d7550f1083a95ead850e2d6f928e60718`.

## Correction to the reported blocker

The latest local handoff again reports that lack of the plugin SDK makes
native loading impossible. That conclusion is not established: the exact
reviewed release registries support SDK-free JSON Schema tool definitions,
as documented in [the source reconciliation](kilo-sdk-free-reconciliation.md).
The current development plugin uses those definitions. The local
`a4aa7f8` and `90cf791` commits have not yet been source-reviewed; their
actual files have not been transferred. Neither commit should be attributed
the published SDK-free implementation. The native extension test and the
trusted OS boundary are separate unresolved concerns.

## Source-supported non-inference catalog surface

The v7.11.3 [experimental route group](https://github.com/Kilo-Org/kilocode/blob/aa27ed15d30ed35ef30056381b4cb3090ad472f3/packages/opencode/src/server/routes/instance/httpapi/groups/experimental.ts)
declares `GET /experimental/tool/ids`, with a workspace routing query and
array-of-string response. Its
[handler](https://github.com/Kilo-Org/kilocode/blob/aa27ed15d30ed35ef30056381b4cb3090ad472f3/packages/opencode/src/server/routes/instance/httpapi/handlers/experimental.ts)
returns `registry.ids()`. Both files are byte-identical to v7.11.2:
`77bf29ba44d4649b2919dfa9cd0894b9f3d61c93` and
`09b3b981422584309216f64767fc8c58f22aaae1`, respectively.
This route does not take a model or prompt and its handler does not invoke
inference. Registry initialization can load plugins and start other host
services, so this is not proof of network isolation or absence of host writes.
The separate `GET /experimental/tool` route depends on a provider/model
lookup and is not required for this check.

Only if the operator separately authorizes a disposable native host fixture,
establish external network isolation before startup, keep existing profiles
and config/cache/data/credentials untouched, and use the existing extension's
supported authenticated local client or diagnostic surface. Do not extract
credentials, expose the listener, disable authentication, start a standalone
CLI, or send an inference request. If no approved route to the actual
extension-managed client exists, report that concrete refusal; do not infer
that an SDK module is needed. No provider or package-manager contact is
authorized. Do not proceed if the host attempts dependency installation.

For the same fixture and effective baseline (including intended ECC tools):

1. Record the exact checkout SHA/tree, installed extension version and static
   inspection result. Snapshot existing protected configuration, provider and
   ECC inventories through approved digest-only procedures.
2. Capture the tool-ID array from the isolated native catalog with Conductor
   absent. Verify the response is from that extension-managed process and
   workspace, not a simulated server.
3. Discover the published SDK-free Conductor server using an approved
   disposable configuration route. Capture a second catalog from the same
   effective baseline; expect exactly the three Conductor tool IDs added.
4. Remove the candidate from the disposable fixture and exercise native
   lifecycle shutdown/reload. Capture a third catalog after removal. Preserve
   real host lifecycle evidence separately; the catalog alone cannot prove
   the disposal hook ran.
5. Verify protected configuration and inventory digests and zero install,
   network, inference or operational dispatch activity, then compare the
   catalog snapshots. Do not send raw host logs, secrets or credentials.

## Offline comparison

`scripts/verify-kilo-tool-catalog.js --stdin` receives one JSON object with
exactly three array-valued fields: `baseline`, `loaded`, and `removed`.
Each contains the array of tool IDs from the corresponding route response.
Use an existing evidence pipeline to supply only those arrays to stdin;
the comparator does not connect to the host, read configuration or write
files. An independently collected input must be retained for review with its
provenance and actual fixture evidence. The script's result contains only
counts and SHA-256 of the UTF-8 JSON encoding of each sorted ID array.

A result of `CATALOG_DELTA_VERIFIED` requires a nonempty unique baseline
without a Conductor tool collision, exactly the expected three tool IDs
added (no baseline tool lost and no other additions), and restoration of
the original baseline after removal. Invalid, duplicate, oversized or
unrelated evidence refuses. Nonzero exit is a refusal. A zero exit compares
the supplied content only; it does not authenticate its provenance, prove ECC
behavior, establish configuration preservation or prove native lifecycle.
No verdict from this comparator authorizes operational execution.

## Local verification

Linux Node v24.24.0, partial checkout; six focused catalog-comparison tests
passed within the restricted diagnostic runner. Diagnostic: 210/210 passed,
zero failures, cancellations, skips or TODOs, exit 0.
Separate stdin command smoke under Node permission mode: synthetic exact
delta exit 0; synthetic missing-tool delta exit 1. No native host process,
real catalog, network connection, hosted CI, provider contact, configuration
mutation or operational authorization was involved. The canonical Windows
regression and actual host qualification remain pending.

## Fixture-only witness for an otherwise inaccessible extension client

Development addition after `6eb60fdfe79ac2ec8797dc70762bd6a8f8bf6d6d`.
The exact release
[generated client](https://github.com/Kilo-Org/kilocode/blob/aa27ed15d30ed35ef30056381b4cb3090ad472f3/packages/sdk/js/src/v2/gen/sdk.gen.ts)
exposes `client.tool.ids(parameters, options)`. Its Tool class is identical
in v7.11.2 and v7.11.3, although other generated API members differ. The
[plugin service](https://github.com/Kilo-Org/kilocode/blob/aa27ed15d30ed35ef30056381b4cb3090ad472f3/packages/opencode/src/plugin/index.ts)
injects an authenticated client for the current workspace and delivers
session events. The generated event types include `session.created`.
No extraction of server authentication material is necessary.

The new `scripts/qualification/kilo-catalog-witness.mjs` is a separate
**test-only** plugin, not part of the normal Conductor entry. If the operator
has explicitly authorized a disposable, externally network-isolated VS Code
extension fixture, this provides a native catalog observation even when
there is no exposed editor UI for the experimental tool catalog route.

- Establish an independent disposable workspace under the candidate
  checkout: `evidence/reconciliation/kilo-native-<fixtureId>/workspace`.
  It must be the extension's actual directory **and** worktree, not the
  production checkout. Verify the effective host's config/data/cache/profile
  and workspace discovery cannot reach existing configuration or credentials.
  No existing worktree, profile, firewall or trust boundary may be modified.
- Supply the witness as an inline-only local plugin in each of the three
  authorized disposable sessions, with options
  `{"fixtureId":"<fixtureId>","phase":"baseline"}` (or `loaded` / `removed`).
  Activate the witness only with process-local
  `CONDUCTOR_NATIVE_WITNESS=1`; do not set any persistent environment variable.
  The witness requires an exact project-local regular directory, local server
  URL, host-provided client and unused phase output. It refuses otherwise.
  The option and flag are not authorization or proof of isolation.
- Baseline: witness and the approved unchanged fixture baseline only.
  Loaded: same baseline plus the exact published Conductor entry. Removed:
  same baseline without Conductor. The witness itself registers no tools.
  Use the source-reviewed inline-only config route only within this disposable
  session, after authorization and independent isolation. Do not allow any
  dependency installation or provider contact. If ECC's actual safe offline
  fixture is not available, report ECC coexistence as unverified.
- Start the existing editor/Kilo extension normally within that fixture,
  never its bundled binary as a standalone CLI. Create one empty session
  via the editor; do not send a message or select or call a model. The witness
  reacts only once to `session.created`, calls the host-injected
  `client.tool.ids({ directory }, { signal, throwOnError: true })`, and writes
  only `witness-<phase>.json` in the fixture parent with exclusive creation.
  The local client call is limited by a five-second abort deadline. It
  does not prove the session was empty; that remains an operator check.
  A code of `WITNESS_CATALOG_CAPTURED` includes the actual IDs; other codes
  are refusals, not success. Shutdown aborts pending witness work.
- After each phase, shut down the disposable extension and verify its host
  lifecycle using real host evidence. The witness itself does not attest to
  Conductor's disposal hook, native origin, external isolation or host write
  boundaries. Gather actual process/configuration evidence separately.
  Review the three JSON files and feed their `ids` arrays as baseline, loaded,
  and removed to the existing offline comparator. Retain raw phase evidence
  and reviewed hashes in the project-local ignored reconciliation directory.
  Do not transmit credentials or raw host logs.

Stop before activation if isolation, supported editor startup, or operator
authorization is unavailable. A copied SDK package or CLI is not a substitute.
Do not claim native acceptance based on the witness's local unit tests.

### Development verification of the witness

Five focused fixture tests exercise opt-in and path/loopback refusals,
one catalog call using a synthetic client, invalid and failed responses,
exclusive output and cancellation. The real host, client or network was
not exercised. Node v24.24.0 restricted diagnostic: 220/220 passing, zero
failures/cancellations/skips/TODOs, exit 0. Native qualification and canonical
Windows full regression remain pending.

## Authorized Windows handoff: editor launch, not standalone CLI

The local qualification report for checkpoint `52908059` executed the five
witness unit tests and three synthetic comparison cases, but did not start
the editor or capture a native catalog. Its claimed GUI launch impossibility
was not accompanied by a failed process-creation result. VS Code documents
[separate instance environments and extension directories](https://code.visualstudio.com/docs/configure/command-line#_isolating-vs-code-instances).
The exact Kilo 7.11.3
[server manager](https://github.com/Kilo-Org/kilocode/blob/aa27ed15d30ed35ef30056381b4cb3090ad472f3/packages/kilo-vscode/src/services/cli-backend/server-manager.ts#L105-L184)
uses the opened workspace as its server working directory and inherits
process environment values when starting its own bundled server. The
[plugin spec schema](https://github.com/Kilo-Org/kilocode/blob/aa27ed15d30ed35ef30056381b4cb3090ad472f3/packages/core/src/v1/config/plugin.ts)
accepts a tuple of local file specifier and options. The
[global paths](https://github.com/Kilo-Org/kilocode/blob/aa27ed15d30ed35ef30056381b4cb3090ad472f3/packages/core/src/global.ts)
and [flags](https://github.com/Kilo-Org/kilocode/blob/aa27ed15d30ed35ef30056381b4cb3090ad472f3/packages/core/src/flag/flag.ts)
support redirected XDG paths and disabling default plugins, model fetching,
updates and project config. These controls reduce accidental discovery and
network access; they do not constitute a sandbox or prove the effective
environment. The operator has authorized only the isolated qualification.

### Project-local preparation

- From the existing project, verify and materialize the current published
  development commit as a separate disposable checkout inside the project's
  ignored reconciliation area; do not switch the active checkout or change
  any existing worktree. Verify the commit/tree and ignore status. The
  previously extracted scripts under `C:\tmp\checkpoint-5290805` must be
  relocated into the project-local evidence area after byte/hash checks;
  remove only the verified redundant originals, never the parent temp
  directory. Do not execute the witness from the temp extraction.
- Run `node scripts/qualification/kilo-native-launch-plan.js --plan native-01 baseline`
  from that candidate checkout. It is a read-only plan generator. Its
  `workspace` and `output` paths match the witness module's own source root.
  Repeat with `loaded` and `removed` only after each prior phase is closed.
  Each phase has a distinct profile, home, XDG roots, tmp and extensions
  directory. Use a fresh fixture ID if any output exists.
- Initialize the empty workspace as an independent local Git repository
  with a single inert empty commit, using fixture-only Git identity,
  empty global config, no system config, no templates, signing, hooks,
  remotes or network. Confirm `git rev-parse --show-toplevel` and
  `--show-prefix` identify that exact workspace root without an ancestor
  checkout. Kilo's [project resolution](https://github.com/Kilo-Org/kilocode/blob/aa27ed15d30ed35ef30056381b4cb3090ad472f3/packages/opencode/src/project/project.ts#L215-L240)
  derives its worktree from detected repository identity; an ordinary
  nested empty directory is insufficient. Verify all fixture paths are
  exact local directories, not junctions, reparse points or symlinks.
- Prepare only fresh phase directories named in the plan. Copy the already
  installed exact-version Kilo extension to that phase's extensions
  directory (verify source and copy file/tree digests, no installer or
  package manager). Write only the plan's settings to the disposable
  `vscode-data/User/settings.json`. Do not copy user profiles, tokens, auth
  databases, extension caches, ECC configuration or provider settings.
  This plan deliberately establishes a clean Kilo baseline without ECC;
  ECC coexistence requires its own separately reviewed offline fixture.

### Launch and witness

First independently establish and document an already-available externally
network-isolated environment that also prevents access to real credentials,
configuration and non-fixture application writes. Verify any system-managed
configuration and background services cannot escape the fixture. Do not
weaken the OS trust boundary, modify a firewall or elevate privileges.
If isolation cannot be established, stop before process launch. The plan
does not check or attest this requirement.

From an interactive Windows desktop PowerShell 7 session, after the
preflight above, create a child process using the plan. For example (the
operator must supply the verified existing Code.exe absolute path and a
minimal verified PATH containing only required system/Git executable
directories; no ambient user PATH or environment copy):

```powershell
# $plan is the parsed JSON result of the command above.
# $codeExe and $verifiedMinimalPath were independently verified.
$start = [System.Diagnostics.ProcessStartInfo]::new($codeExe)
$start.UseShellExecute = $false
$start.WorkingDirectory = $plan.workspace
$start.Environment.Clear()
foreach ($key in @('SystemRoot','WINDIR','ComSpec','PATHEXT')) {
    $value = [Environment]::GetEnvironmentVariable($key)
    if ($value) { $start.Environment[$key] = $value }
}
$start.Environment['PATH'] = $verifiedMinimalPath
foreach ($entry in $plan.env.PSObject.Properties) {
    $start.Environment[$entry.Name] = [string]$entry.Value
}
foreach ($arg in $plan.args) { $start.ArgumentList.Add([string]$arg) }
$editor = [System.Diagnostics.Process]::Start($start)
$editor.Id
```

Record the actual result, window/workspace identity and attributable
extension host/server process IDs (without raw command-line secrets).
A successful process creation is not proof of native activation. If the
terminal runs outside the interactive desktop, the operator may run this
same prepared launch from their interactive terminal. Never change
persistent environment variables or reuse the normal editor window.

Confirm the local extension actually activates with the expected version
and fixture configuration, including the exclusive witness output path.
In the isolated window create one empty Kilo session, with no message,
model selection, sign-in, inference, MCP request or tool execution. If
editor interaction isn't automatable, request only this operator click.
Wait for the witness output and inspect its code. Stop immediately on any
install attempt, forbidden access or outbound activity (including a blocked
attempt); keep only sanitized project-local evidence. Close only the
fixture window, verify attributable processes stop, and inspect write
scope before advancing. Never stop unrelated VS Code/Kilo processes.

Run the identical procedure for loaded and removed. Compare only the
actual three witness arrays. Confirm native origin and shutdown evidence
independently; verify original configuration inventories and zero-cost
restrictions. The clean fixture cannot establish ECC coexistence.
A catalog delta or a successful plan cannot establish operational readiness,
authorization, native disposal-hook execution or independent acceptance.

### Verification of the launch planner

Five new dependency-free tests plus the prior diagnostic suites passed:
225/225, zero failures/skips/cancellations/TODOs, exit 0 (Linux,
Node v24.24.0, partial checkout). No editor process was launched in this
environment; no Windows execution, real catalog capture, isolation,
canonical regression, ECC coexistence or operational readiness is claimed.

## Windows Sandbox option — no host provisioning

The operator confirmed that `WindowsSandbox.exe` is already present on
their Windows machine. Presence is only a capability signal: startup and
effective isolation still require observation. Do not enable optional
features, elevate, install a VM/editor/CLI/dependency, or start the default
network-enabled Sandbox. Use only the existing Windows Sandbox feature
if the protected, network-disabled smoke session succeeds.

Microsoft documents [Windows Sandbox configuration and mapped-folder
semantics](https://learn.microsoft.com/en-us/windows/security/application-security/application-isolation/windows-sandbox/windows-sandbox-configure-using-wsb-file).
The separate `scripts/qualification/kilo-windows-sandbox.js` produces a
configuration with networking, clipboard, GPU, microphone, camera and
printer sharing disabled, Protected Client enabled, and exactly two
dedicated project-local mappings. There is no logon command. The payload
mapping is read-only; the candidate mapping is writable and disposable.
Never map the project root, a profile, a production repository/worktree,
an installation parent directory, or a credential/configuration directory.

### Host preparation

1. Verify the published checkpoint (commit and tree). Use an already
   fetched exact local object, or fetch only the authorized development
   ref before isolation. Do not switch or repair the existing checkout,
   remove Git lock files, or create a linked worktree. The earlier partial
   clone is not qualification evidence.
2. In the verified project root's ignored `evidence/reconciliation`
   directory create one *fresh* `kilo-sandbox-native-01` directory with
   two new subdirectories `candidate` and `payload`. Refuse existing
   destinations, aliases, links, junctions, unexpected reparse points, or
   an unverified storage scope. All persistent artifacts, including the
   .wsb file, remain in this directory.
3. Materialize only the necessary tracked source from the exact commit in
   the candidate directory using local `git archive` and existing
   `tar.exe`, not a checkout. The source archive has no Git history,
   remote configuration, local modifications, production evidence or keys.
   Example PowerShell commands (run separately; check every exit code):
   
   ```powershell
   # $project, $commit and $base were verified in steps 1 and 2.
   # $base/candidate is a new empty directory, $base is ignored.
   $archive = Join-Path $base 'native-source.tar'
   git -C $project archive --format=tar "--output=$archive" $commit src plugins/kilo skills scripts/qualification/kilo-catalog-witness.mjs scripts/qualification/kilo-native-launch-plan.js scripts/qualification/kilo-windows-sandbox.js scripts/verify-kilo-tool-catalog.js
   if ($LASTEXITCODE -ne 0) { throw 'Source archive refused' }
   tar.exe -xf $archive -C (Join-Path $base 'candidate')
   if ($LASTEXITCODE -ne 0) { throw 'Source extraction refused' }
   ```

   Before extraction verify the selected Git tree has only safe regular
   file paths (no links, gitlinks, traversal, alternate streams, reserved
   Windows paths or case-folding collisions). After extraction verify
   every file and its Git blob ID against that exact commit, and retain
   digest-only evidence. A source subset is **not** a complete repository
   checkout or an executed canonical regression. The canonical Windows
   runner still needs a separate complete verified disposable checkout.
4. Place verified copies of only existing executable distributions in
   the read-only payload:
   - `payload/vscode/Code.exe` and its required VS Code installation files;
     never copy a portable `data` folder, user-data directory, profiles,
     user extensions, global storage or credentials.
   - `payload/kilocode.kilo-code-7.11.3-win32-x64/`: the exact installed
     extension package including its bundled server. No package manager.
   - `payload/node/node.exe`: existing Windows Node v26+ executable.
   - `payload/git/cmd/git.exe`: existing Git for Windows with required
     runtime files (`cmd` and `mingw64/bin` are required;
     `mingw64/libexec/git-core` and `usr/bin` are copied only if installed). Do not copy host Git configuration,
     credential stores, config-bearing home directories, SSH material,
     or helper state. A Git executable copy that fails its local check
     is a refusal, not permission to install Git.
   
   Check space, exact executable provenance, package version, source
   inventory and per-file hashes; reject links/reparse points and any
   unreviewed profile/secret material. Only application distribution
   files may be copied. No download, installer, signing, elevation or
   production app modification is permitted.
5. Generate the configuration with:
   
   ```powershell
   $script = Join-Path $base 'candidate/scripts/qualification/kilo-windows-sandbox.js'
   $plan = node $script --plan $project native-01 | ConvertFrom-Json
   if ($LASTEXITCODE -ne 0 -or $plan.code -ne 'SANDBOX_PLAN_ONLY') { throw 'Sandbox plan refused' }
   if (Test-Path -LiteralPath $plan.configurationPath) { throw 'Configuration already exists' }
   $plan.configuration | Set-Content -LiteralPath $plan.configurationPath -Encoding utf8
   ```

   Verify the exact two mappings and their real host paths, the
   configuration digest, source/payload inventories, and the protected
   host configuration/provider/ECC digests before starting. Verify the
   protected offline smoke session can boot. Double-click only this
   generated `.wsb` (or start its path from the interactive desktop).
   If Sandbox refuses or needs elevation, stop. Do not relax isolation.

### Guest execution

In the Sandbox window, check that no real host profile/credential
directory is mapped, only the dedicated fixture is writable, protected
client is active and networking is actually disabled. Record observed
adapter/default-route state and verify isolation independently; do not
make external connection tests. Verify the precise payload and candidate
paths. Open guest PowerShell and execute the following **inside the
Sandbox**, after external isolation is established:

```powershell
& 'C:\ConductorQualification\payload\node\node.exe' 'C:\ConductorQualification\candidate\scripts\qualification\kilo-windows-sandbox.js' --guest-launch native-01 baseline --confirm-isolated
```

The script refuses outside its designated Windows guest/source/runtime
identity, or if a usable network adapter, default route or running
Code/Kilo process is observed. These checks and the assertion are not
attestation of containment. It creates a fresh phase profile, initializes
a standalone empty Git workspace on baseline, copies the verified Kilo
extension to the phase-specific extensions directory, writes only
disposable VS Code settings, and starts the existing editor with the
previously reviewed launch plan. It passes only guest system variables,
a minimal runtime PATH and redirected fixture paths. It never invokes
Kilo as a standalone CLI. The host editor and Kilo sessions remain
untouched. The editor process-created result is not native activation.

In the isolated editor open Kilo and create an empty session, without
sending a message, choosing a model, signing in, or invoking a tool.
Inspect the actual witness file in the candidate's
`evidence/reconciliation/kilo-native-native-01/` directory. Close only
the fixture editor and confirm its attributable processes exited.
Verify bounded write scope and the absence of installation, forbidden
access, outbound attempts and inference from actual reviewed evidence;
a disconnected network alone establishes no external connectivity, not
absence of attempted activity. If prohibited activity is observed or
evidence is missing, refuse qualification. Repeat the same guest command
with `loaded` then `removed` in place of `baseline`. Prior phase
catalog files are required; reruns require a new fixture ID. The
workspace must remain empty apart from its own Git metadata.

Compare the three actual arrays using the existing comparator. Preserve
native origin, exact delta and lifecycle evidence; separately compare
all host protected configuration and payload/source digests after
Sandbox disposal. No acceptance or operational authorization changes
follow from this test. A clean Kilo fixture cannot qualify ECC
coexistence, and the catalog cannot prove the dispose hook ran.

### Sandbox helper validation

Seven new local diagnostic tests passed (plan, restricted mapping,
malformed inputs, guest identity, network/process checks, environment
allowlist, explicit launch opt-in). Total diagnostic: 232/232, zero
failures/cancellations/skips/TODOs, exit 0 on Linux Node v24.24.0;
an attempted launch outside Windows refused before any process or
fixture creation. Windows Sandbox startup, guest executable behavior,
native catalog, containment evidence, canonical regression and ECC
coexistence remain unverified at this checkpoint.

## One-pass host preparation (after successful offline Sandbox smoke test)

The operator observed an actual protected Windows Sandbox desktop
startup. Subsequent Kilo reports did not create a verified qualification
.wsb or copy the required payload; a terminal GUI limitation is not a
reason to skip non-GUI preparation. The new
`scripts/qualification/prepare-kilo-sandbox.js` is a non-launching
host preparer. Run it from the actual host's PowerShell 7, not from
Kilo chat or inside the Sandbox. It uses only the existing Node, Git,
tar, editor and Kilo distributions; no package manager, network call,
repository fetch, process launch of an editor, installation, elevation,
configuration repair or deletion is performed.

Use a new fixture ID (`native-02` after the earlier partial
`native-01` preparation). Verify the original repository root and
exact fetched commit/tree first. Extract the standalone preparer from
that exact Git object into a **new** ignored project-local bootstrap
directory, verify its Git blob, and run:

```powershell
# $project, $commit, $tree and $bootstrap are exact verified paths/IDs.
# $bootstrap is the preparer file materialized under evidence/reconciliation.
$git = (Get-Command git.exe -ErrorAction Stop).Source
$tar = Join-Path $env:SystemRoot 'System32/tar.exe'
$code = 'C:\Users\josho\AppData\Local\Programs\Microsoft VS Code\Code.exe'
$extension = 'C:\Users\josho\.vscode\extensions\kilocode.kilo-code-7.11.3-win32-x64'
& (Get-Command node.exe -ErrorAction Stop).Source $bootstrap --prepare $project native-02 $commit $tree $git $tar $code $extension
```

Use the actual verified installation paths if they differ. The script
refuses an incomplete/existing output directory rather than overwriting
it. It creates a fixture-local ignore file (no change to an existing
ignore file or Git configuration), verifies ignore status, archives the
limited exact source tree, verifies every archived blob, checks space
and copies only distribution files. It refuses unsafe paths, links,
profile/credential-like paths, an unexpected extension version, source
or payload digest mismatch, and non-Windows execution. It explicitly
excludes recognized non-distribution/profile material from the editor
and Git copies, records exclusions, and refuses such material in the
extension package rather than reading/copying it. File-name screening
is not a proof that arbitrary installed distributions contain no
secrets: only verified application distribution roots may be supplied.
Do not point it at a user profile, credentials, custom portable runtime
state or an unreviewed directory.

Review the generated `preparation.json` digest manifest and actual
mapping configuration. The `qualification.wsb` file is written last,
only after preparation checks pass. The output
`HOST_FIXTURE_PREPARED` is preparation evidence, not actual isolation or
native qualification. If preparation refuses, retain the sanitized
error and partial fixture; do not delete lock files or reuse the fixture.
Report the specific refusal rather than another simulated test result.

The operator can then start the verified .wsb from the desktop, subject
to the prior isolation prerequisites. Follow the existing guest procedure
using `native-02` consistently instead of `native-01`. No change to
the three-phase evidence requirements, ECC verification or operational
trust interlock is implied.

Six new host-preparation tests passed using the restricted diagnostic
runner: 238/238 total, zero failures/skips/cancellations/TODOs, exit 0
(Linux Node v24.24.0). A local temporary Git archive smoke verified the
archive argument form. Host file copying and actual Windows execution
have not been performed by this environment. No native acceptance or
operational authorization is asserted.


### Observed Windows Git layout correction

The operator's verified preparer execution refused before fixture
creation, with `ENOENT` on
`C:\Program Files\Git\mingw64\libexec\git-core` during a
read-only `lstat`. The actual Git installation has a verified
`cmd/git.exe` path. This is a host layout assumption in the preparer,
not a Kilo loading or authorization failure. The preparer now copies
optional helper directories if present, and records absent optional
directories in its output and digest manifest. Missing mandatory
directories, access-denied errors, and links still refuse; no missing
component is downloaded, installed or reconstructed. The guest must
still execute the bundled Git's real local init, empty commit, and
rev-parse commands successfully before editor launch. OS failure
results now include the actual sanitized path and syscall instead of
only the error code.

Two additional focused negative/positive tests passed with the
restricted diagnostic runner: 240/240 total, zero failures/skips/
cancellations/TODOs, exit 0 (Linux Node v24.24.0). Actual subsequent
Windows preparation and the three native catalog phases remain pending.

### UCRT64 Git runtime and bounded guest preflight recovery

The operator actually prepared the native-02 fixture at 51652f6:
102 source blobs, 5,223 payload files, and configuration SHA-256
070f4cb2fc8093294bdae52ba48ae507d4891fe7d1308e213933b2940d7746ad.
The wsb command interface started a Sandbox, and a direct guest
PowerShell probe returned 0 (guest account, no active network adapter
or default route, no host user directory, and both expected mappings).
The baseline launcher refused before creating its workspace. The
nested PowerShell diagnostic timed out after 30 seconds with both
the sanitized and normal guest environments; the copied Git wrapper
returned an error locating its native executable.

The host operator supplied Git 2.56.1.windows.2's actual exec path
(C:/Program Files/Git/ucrt64/libexec/git-core) and native executable
inventory (ucrt64/bin/git.exe, ucrt64/libexec/git-core/git.exe).
The earlier preparer assumed the legacy mingw64 layout, which is
present as a directory but lacks the required native binary. Native
Git is now selected from the actual UCRT64 or legacy MinGW64 binary,
not merely a directory name; the guest runs that native binary
directly and checks its version before initialization. A missing
native binary, denied access or link refuses preparation.
The nested preflight retains all original network and process checks
but uses the guest's local System32 working directory, the built-in
PowerShell module path, an encoded command and a bounded 180-second
deadline. That timeout correction is a hypothesis, not confirmed
Windows behavior. Local subprocess refusals now report stage, exit
status, error and bounded stderr.

To avoid copying the editor and extension again, the standalone
preparer supports an explicit --resume-stopped mode. The operator
must stop the exact earlier Sandbox and confirm no active Sandbox
before proceeding. Check the previous manifest's known checkpoint,
tree, payload count and configuration digest. Every previous payload
file is verified against its original digest manifest, and the
current Git wrapper must match the prior copy. Only missing UCRT64
runtime components are added; existing files, archive, candidate,
manifest and .wsb are never overwritten. A fresh revision directory
named from the new commit contains its own verified source archive,
candidate, manifest and configuration. The two mappings keep their
same guest paths and read-only payload; the writable mapping moves
only to the fresh disposable candidate. The revised manifest lists
both existing and supplemental file hashes. No network, package
installation, production config changes or editor launch occur in
the preparer. Progress is printed during payload verification and
copying; partial revisions remain evidence, not launch candidates.
Only the new configuration may be used after successful preparation.

Restricted diagnostic gate: 243/243 passed on Linux Node v24.24.0,
zero failures, skips, cancellations or TODOs, exit 0. The actual
revised Windows preparation, nested preflight, native catalog
captures, disposal, canonical Windows regression and ECC coexistence
are not yet verified. Operational trust and acceptance flags remain
unchanged.

### Exact mapped-fixture Git ownership handling

At checkpoint 062d323 the operator reverified all 5,223 original
payload files and copied 211 UCRT64 files (5,434 total). The revised
Sandbox configuration digest was
990eb9acab8d35819e22a1b789b3edcbc4b9d6782df74c013776bd443838f911.
After connecting the guest desktop, the launcher passed the guest
network/process preflight and native Git version check, then Git
returned exit 128 for the fresh mapped workspace because its owner
SID belongs to the host rather than WDAGUtilityAccount.

Git's documented command-scope runtime configuration permits an
explicit safe.directory entry for an intentionally shared repository.
The launcher now constructs precisely one such entry using the
validated fixture ID and exact expected disposable workspace path.
It is passed only in the sanitized child-process environment,
including the VS Code process, never in host or global configuration.
No wildcard, ancestor directory, production repo, ownership change,
extra mapping or SYSTEM execution is allowed. The existing empty
fixture-only global config and system config exclusion remain.
Git failure stages now distinguish init, empty commit, root, prefix
and HEAD verification. See the Git 2.56 documentation:
https://git-scm.com/docs/git-config/2.56.0.html (SCOPES, ENVIRONMENT,
safe.directory).

To preserve the partial native-02 evidence without rebuilding its
verified payload, a later operator run may materialize the revised
launcher from its exact development commit into a new versioned
filename in the existing candidate's scripts/qualification directory.
Verify the new Git blob, the original launcher's Git blob, the
original preparation configuration digest, and that the development
delta changes only the launcher, its tests and this documentation.
Do not replace any original source or prior evidence; record the
launcher overlay commit and blob with the new phase evidence. This
is a disclosed launcher-only overlay on the prior verified source
snapshot, not a claim that the whole candidate is a new pristine
checkout. The plugin, witness and launch plan remain byte-identical.
Use a fresh fixture ID (native-03), run all previous isolation checks,
and use the same exact active Sandbox ID with ExistingLogin.
The prior failed attempt remains intact.

Restricted Linux diagnostic gate: 244/244 passed, zero failures,
skips, cancellations or TODOs, exit 0 (Node v24.24.0).
A real local Git 2.56.1 command with only the scoped environment
reported safe.directory at command scope. The Windows retry, native
catalog phases, disposal, canonical Windows regression and ECC
coexistence are still unverified. Trust interlock and authorization
remain unchanged.
