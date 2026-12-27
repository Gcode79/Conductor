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
