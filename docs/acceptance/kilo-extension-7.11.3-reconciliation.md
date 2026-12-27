# Kilo 7.11.3: source reconciliation and local history preservation

Parent: `a262c8805760c4f696194867a3d7c6c4326335dc`.

## Inputs and scope

The supplied Kilo host qualification report identifies installed extension
kilocode.kilo-code 7.11.3, and reports a local review-branch HEAD
`90cf79139035102e92bf678e2485f48233499111` with Abacus ancestor
`a4aa7f83cbd93182034b6c58b24fb849d697cda4`. The Windows observations were
reported by the local operator's agent, not repeated in this Linux workspace.

The authenticated GitHub connector independently confirmed that
Gcode79/Conductor has development/beta-0.2b at the above parent,
review/independent-github-findings at
`6a03d44d290181cc5dc1f228140558bfeef69051`, and main at
`30f19e7886feed44ab7f7cef12f04c4f0d7e59c1`. GitHub returned no commit found
for either reported unpublished local SHA. Thus the local and remote
histories remain separate. No local work was replaced, and no merge is
authorized by this reconciliation checkpoint. Confirm the local remote
identity and fetch the published branch without changing the active checkout
before determining what needs reconciliation.

The reported local plugin uses hooks named status, resolveRole,
matchCapabilities, beforeDispatch, config and event. The official Kilo Hooks
type includes config and event, but does not declare status, resolveRole,
matchCapabilities or beforeDispatch as host hooks. Their presence in a
factory return object does not establish that the host invokes them or that
a dispatch is intercepted. Do not accept the local plugin based on those
names alone. The actual unpublished source must be reviewed before making a
definitive finding or integrating it. Do not discard either implementation.

## Exact release source review

The [v7.11.3 tag](https://github.com/Kilo-Org/kilocode/tree/v7.11.3) resolves to
`aa27ed15d30ed35ef30056381b4cb3090ad472f3`. The release
[extension manifest](https://github.com/Kilo-Org/kilocode/blob/aa27ed15d30ed35ef30056381b4cb3090ad472f3/packages/kilo-vscode/package.json)
declares publisher kilocode, name kilo-code, version 7.11.3, VS Code
engine ^1.105.1, and main ./dist/extension.js. The
[plugin SDK package](https://github.com/Kilo-Org/kilocode/blob/aa27ed15d30ed35ef30056381b4cb3090ad472f3/packages/plugin/package.json)
declares version 7.11.3 and retains the ./tool export.

Compared Git blob identities against v7.11.2
(`162fb5f87d7eae6a20ab92a45e65e8c0d4420633`). These exact source files are
byte-identical across both versions:

| Source path | Identical Git blob |
| --- | --- |
| packages/plugin/src/index.ts | 06b9fa5f5ea645fa4c8d960253d6610983fbf366 |
| packages/plugin/src/tool.ts | 9c6daa34d04ab61dd206360c1f187cfd694e668a |
| packages/opencode/src/plugin/index.ts | 46a1ee488ac821f66a9eb047062af8a89639341c |
| packages/opencode/src/plugin/loader.ts | 1bbda514999e1cce6d89e8e19ac5c1f92944312e |
| packages/opencode/src/plugin/shared.ts | 4b8d5d594d9dee09f52e075d34e8b43eb2d3998f |
| packages/opencode/src/config/config.ts | c32ab36dae2bc5e743ed264aa041bc40a6f6b071 |
| packages/opencode/src/kilocode/config/plugin-deps.ts | df5ed81755a792332bdd3620041378ce2331a700 |

The earlier [v7.11.2 source contract and lifecycle evidence](kilo-extension-source-contract-20261226.md)
therefore remains relevant to these interfaces and the known dependency-install
risk. This does not establish that the installed package bytes match the
release, that the SDK is installed, or that the extension can load a plugin
without mutation or network access.

The static inspector and package candidate metadata now enumerate 7.11.2
and 7.11.3, not a semver interval. The inspector also returns the reviewed
upstream source commit for the selected manifest version. This is a source
reference, not a claim that the installed files match that commit. Other
versions, including snapshots and 7.11.4, are refused. Native host
qualification remains NOT_VERIFIED, authorization NONE and execution DISABLED.
The package engine field does not enforce a local-path plugin's compatibility;
it is metadata, not a security gate.

## Verification

Linux Node v24.24.0, partial checkout matched to the GitHub parent source
blobs before editing. Static inspector tests: 8/8 under Node permission
mode and 8/8 in a separate regular Node invocation. Updated local diagnostic
CI: 203 tests, 203 pass, 0 fail, 0 cancelled, 0 skipped, 0 TODO, child exit 0,
CI_DIAGNOSTIC_PASS. The canonical Windows Node >=26 regression, actual
installed extension inspection and native plugin loading are not yet verified.

No existing configuration, operational interlock, frozen manifest, credential,
ECC resource, or provider mapping was modified. No standalone CLI, provider
inference, host dependency installation, elevation or independent-acceptance
claim. The separately reported local commits are still awaiting reconciliation.
