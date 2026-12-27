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
