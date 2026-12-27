# Kilo SDK-free server entry and Windows source reconciliation

Parent development commit: `903c3078d4daa3e0b6153b230126dc732bd7dcea`.

## Verified source contract

The Windows Kilo handoff reports extension 7.11.3 and no installed SDK
package in its extension node_modules. That is an observation of those
directories, not proof of module resolution everywhere in the bundled host
or its separate config/cache directories. No native loading occurred.

The exact upstream tool registries for
[v7.11.3](https://github.com/Kilo-Org/kilocode/blob/aa27ed15d30ed35ef30056381b4cb3090ad472f3/packages/opencode/src/tool/registry.ts)
and
[v7.11.2](https://github.com/Kilo-Org/kilocode/blob/162fb5f87d7eae6a20ab92a45e65e8c0d4420633/packages/opencode/src/tool/registry.ts)
have identical Git blob `f641632ebe4ac6cc88ac4ca8f6863e2ae4fefb20`.
The registry's `fromPlugin` recognizes a Zod-shaped argument map or a
plain JSON Schema property map through its `legacyJsonSchema` branch.
In the latter case the registry uses `Schema.Unknown` for validation.
The official [tool helper](https://github.com/Kilo-Org/kilocode/blob/aa27ed15d30ed35ef30056381b4cb3090ad472f3/packages/plugin/src/tool.ts)
returns its input and attaches Zod as a helper property.

Consequently the server now supplies plain tool definition objects directly:
an empty argument map for status and one required string property for preview
and rehearsal. This is a source-supported registry path, not a fake SDK or
a vendor dependency. No SDK import or dependency installation is required by
the Conductor code. The JSON Schema metadata is not a security control:
the existing strict request validators reject missing, invalid, oversized,
inherited, accessor and unexpected fields. Mode, abort, lifetime, simulated
call/deadline bounds and operational refusals remain unchanged. No model,
transport, authorization or host configuration can be supplied through these
tools. The actual extension registry has not been exercised.

## Windows handoff lineage

Kilo reports that remote origin matches Gcode79/Conductor and that the
published development parent above was fetched without changing its local
review branch from `90cf79139035102e92bf678e2485f48233499111`. The local
candidate worktree is reported untouched. These are local-agent observations,
not independently observed Windows state.

Independently compared every one of the reported 37 added/modified entries
in commit `a4aa7f83cbd93182034b6c58b24fb849d697cda4` with the recorded 33-path
Abacus checkpoint overlay. All 33 match the exact reported Git blob IDs and
modes, leaving exactly four extra plugin files. Using the GitHub checkpoint
root tree and the real scripts/test subtree entries, independently calculated
the Git tree IDs from directory entries (Git tree sorting, mode, filename,
20-byte blob/tree object identifiers, and SHA-1 Git object framing):

| State | Tree |
| --- | --- |
| Published Abacus checkpoint recomputed | `3b69d7123e6ff571bb3659ef5d0e923c445b617b` |
| Overlay four reported plugin blob IDs | `81f158bf08d212211d5a0547061ff5bab2b94c98` |
| Replace reported index/test blobs at successor | `1c34af9ed0ad9bc17d054f827112095959779625` |

Both predicted trees exactly match the reported local trees. This establishes
structural consistency of the supplied Git identifiers, not possession of
or review of the unpublished blob contents. The six required blobs are:

| Path | First commit | Second commit |
| --- | --- | --- |
| `plugin/conductor-plugin.json` | `cd2d59a7d9693771d041ca35d53248d1eab597d5` | unchanged |
| `plugin/index.js` | `27f78e2e8968c5f3e25e0946823e38a341364cdb` | `6ec3580253adf96ebd4068cec16ca730598a69d4` |
| `scripts/install-plugin.js` | `aebe1867c9c49bb013780e5d4169d2704476c946` | unchanged |
| `test/plugin-contract.test.js` | `670fa4dab2293c78f3218cc76cfe78ae500a4f36` | `5365aa3dfeb5bce7a173e82b1bb6ad61f16be183` |

All six GitHub blob lookups were unavailable. The handoff text contains
identifiers, not actual source bytes. Six nonblank purported SHA-256 values
have lengths 61, 55, 65, 56, 66, and 55, rather than the required 64 hexadecimal
characters. They cannot serve as SHA-256 verification. Request a source-only
archive of the four files at the first commit and two modified files at the
second; verify the raw bytes against the Git blob IDs and independently
recompute SHA-256. Do not import or run the installer before review. The prior
33-file checkpoint remains preserved, and the development branch deliberately
retains its subsequent security corrections rather than restoring old code.
No merge or source equivalence claim is made.

## Native host qualification remains pending

Removing the SDK import does not remove Kilo's own automatic dependency
installation behavior. The exact
[config loader](https://github.com/Kilo-Org/kilocode/blob/aa27ed15d30ed35ef30056381b4cb3090ad472f3/packages/opencode/src/config/config.ts)
scans config directories and can initiate the
[dependency handler](https://github.com/Kilo-Org/kilocode/blob/aa27ed15d30ed35ef30056381b4cb3090ad472f3/packages/opencode/src/kilocode/config/plugin-deps.ts)
for local file plugins. In the pinned source, the loader merges
`KILO_CONFIG_CONTENT` after that directory scan. An inline-only plugin spec
in a completely isolated disposable extension session is therefore a
candidate for qualification, not a proven no-install or no-network route.
Do not set the variable in the existing user environment or change current
config, launch a standalone CLI, install packages, or run live inference.
A separately authorized fixture using the existing extension must establish
external network isolation, empty disposable configuration/data/cache, test
actual discovery and registration, verify no install attempts or writes
outside that fixture, and confirm disposal and ECC coexistence. Refuse the
host test if isolation or authorization cannot be established. Inspect
the installed host's supported no-inference diagnostic facilities rather
than substituting a CLI or model request.

## Verification

Partial Linux checkout under Node v24.24.0. Actual server entry invoked by
the unit tests without an injected SDK or host client: 19/19 focused plugin
tests passed, no failures or skips. Dependency-free diagnostic quality gate:
204/204 passed, zero failures, cancellations, skips or TODOs, exit 0.
The Windows handoff's 1,571-test regression is a reported result for its
local lineage, not this change. Canonical Windows Node >=26 full regression,
native loading, operational execution and independent acceptance remain
unverified. No existing configuration, provider credential, protected store,
frozen manifest or operational interlock changed.
