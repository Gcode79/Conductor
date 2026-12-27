# Kilo VS Code extension static inspection — development evidence

Parent: `4c5cf29cc4aa12d75ee21c5cf6aba4401224cd33`.

## Scope

The sole authorized host is the existing Kilo Code VS Code extension inside
Abacus. There is no requirement for a standalone Kilo CLI; do not install,
invoke or discover one. Official sources identify the VS Code Marketplace
extension and document the server-plugin mechanism in the extension:

- https://marketplace.visualstudio.com/items?itemName=KiloCode.kilo-code
- https://kilo.ai/docs/automate/extending/plugins

These are current documentation, not proof of the locally installed version's
SDK or plugin loader. The recorded target version 7.11.2 is an inspection
candidate, not an accepted runtime. A different installed version must be
evaluated explicitly rather than silently widening the supported window.

## Read-only host procedure

From a checkout containing this checkpoint, use Node (not Kilo CLI), select
the actual installed extension directory identified by the VS Code host, and
supply its absolute local path. Do not select a stale cached version or a
directory inferred solely from its name. Do not download or install anything.

In PowerShell, substitute the absolute directory containing the selected
extension's package.json for the placeholder:

    $extensionRoot = '<actual installed Kilo extension directory>'
    node --permission "--allow-fs-read=$PWD" "--allow-fs-read=$extensionRoot" scripts/inspect-kilo-extension.js --extension-root "$extensionRoot"

The inspector reads only the selected manifest and its declared JavaScript
entry point. It validates the extension ID, exact candidate version, VS Code
engine declaration, relative entry path, file type, bounds and link checks,
then emits SHA-256 digests of the manifest and entry bytes. No path, raw
manifest, arbitrary exception, configuration, credential, or file content is
printed. It creates no files, changes no config, imports no extension/SDK,
launches no child processes and makes no provider calls. It refuses unknown
versions, missing files, invalid identity, linked paths and extra arguments.

A successful `EXTENSION_CANDIDATE_IDENTIFIED` result identifies static files.
It does NOT verify extension activation, which version the running extension
host has loaded, the installed plugin SDK, extension-native discovery,
lifecycle, plugin/ECC coexistence, or integrity against an independently
trusted reference. File digests are observations, not a signature or authority.
The read checks detect ordinary drift; they are not a trusted OS observation
and cannot defend against a hostile concurrent filesystem controller.
The report always states native qualification NOT_VERIFIED, execution DISABLED
and authorization NONE. Never use it to enable the operational interlock.

## Development tests

Linux Node v24.24.0, partial checkout checked against the parent Git blob
identities. The first permission-mode run was 6/7: the link-fixture setup
failed with ERR_ACCESS_DENIED because Node requires unrestricted filesystem
permissions to create a link. The production test permission grants were not
relaxed. The test now uses controlled lstat fixtures for the link refusals
inside permission mode and real directory links in a separate offline test.

- Restricted inspection tests: 7/7, exit 0.
- Separate regular Node inspection tests: 7/7, exit 0, actual directory links.
- Restricted combined preview, rehearsal and inspection: 22/22, exit 0.
- Restricted inspector command smoke: candidate exit 0, install argument refusal exit 1.
- Local CI control tests: 8/8, exit 0.
- Updated dependency-free local diagnostic CI with 13 selected suites:
  199 tests, 199 pass, 0 fail, 0 cancelled, 0 skipped, 0 TODO; child exit 0,
  CI_DIAGNOSTIC_PASS. No repository-integrity or operational qualification
  is claimed by diagnostic mode.

Reproduction:

    node scripts/ci/local-quality.js --plan
    node scripts/ci/local-quality.js --diagnostic

The canonical Windows Node >=26 gate, actual installed extension inspection,
native SDK/loader verification, independent acceptance and trusted OS boundary
remain outstanding. No existing provider configuration, frozen manifest,
authorization, or operational gate was changed. No hosted runner or model
dispatch was invoked. No fixture or ledger outputs are committed.
