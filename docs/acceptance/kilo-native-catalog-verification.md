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
