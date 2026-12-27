# Repository reconciliation — 2026-12-26

## Source checkpoint and development lineage

- Canonical repository: Gcode79/Conductor.
- Common base: `6a03d44d290181cc5dc1f228140558bfeef69051`.
- Earlier Abacus source-only checkpoint: `accfce3fc8f0d714238d591a6cc2fca628b99b45`, tree `3b69d7123e6ff571bb3659ef5d0e923c445b617b`.
- Development snapshot inspected: `213b157b750f3bb1ef111159297068045d315bcf`, tree `8eceaf51e3a8e4eb8d45bec9f280ececc22fadff`.
- GitHub comparison: checkpoint and development diverged from the common base; development has 17 commits, checkpoint has one. All 33 checkpoint paths occur in the 68-path development delta. No checkpoint path is missing. Fifteen exact Git blob IDs match; eighteen differ. The exact checkpoint is preserved by its own branch, and the existing [handoff reconciliation](abacus-handoff-reconciliation-20261226.json) records the original overlay identities.

This is a source comparison, not a merge or equivalence attestation. For the revised files the summary describes observable changes in the two versions; it does not independently accept the implementation or prove that all historical behavior is preserved. In particular, deliberate operational refusals must not be replaced by the older implementations to obtain byte parity.

| Path | Earlier checkpoint blob | Development blob | Observed disposition |
| --- | --- | --- | --- |
| `docs/trusted-os-boundary-provisioning.md` | `58e788b5565768a95a5a78474205f8ab3f412977` | `0baf11b5d802e43f21792730ffc00c58d049a15c` | Adds explicit historical/operational refusal and remediation documentation. |
| `scripts/contained-agent-launch.js` | `faf95a93bbd0914a1e8a2794196a9239f1b84d57` | `ec3b2198e32d9f7b46180e5f2f470179ffc3a68e` | Removes unrestricted spawn fallback; refuses pending qualified native launcher. |
| `scripts/controller-issuer.js` | `11fe024547f21535cd8164f51b7380a1bc46878a` | `11fe024547f21535cd8164f51b7380a1bc46878a` | Identical |
| `scripts/controller-operational.js` | `c63c36882059345315b2da833726710129398297` | `5698863a2c26ccdb988f91564238429994c3305e` | Fixes request, decision, replay and key locations to protected scope. |
| `scripts/iso/acl-common.ps1` | `e24b5186c679da98985ca1b9597e96f686bff6f4` | `e24b5186c679da98985ca1b9597e96f686bff6f4` | Identical |
| `scripts/iso/canonical-json.ps1` | `0404b26b40643d8cd93d70f0f7810e92f61984b0` | `0404b26b40643d8cd93d70f0f7810e92f61984b0` | Identical |
| `scripts/iso/token-probe.cs` | `3e13fc06ebdab316e8dcc0f693c0bfaa084d45f4` | `3e13fc06ebdab316e8dcc0f693c0bfaa084d45f4` | Identical |
| `scripts/iso/trust-root-canonical-selftest.ps1` | `b5bbd1e5551789bd5cc8764dd838cc4d5a583920` | `b5bbd1e5551789bd5cc8764dd838cc4d5a583920` | Identical |
| `scripts/iso/trust-root-identity-fixture-test.ps1` | `6e31b9f9d519f5ebc1c2a4ee7a42f42e9581498b` | `6e31b9f9d519f5ebc1c2a4ee7a42f42e9581498b` | Identical |
| `scripts/iso/trust-root-observation-probe.ps1` | `5c93fa61bc7fef2fde260500577e27ac73cf6946` | `5c93fa61bc7fef2fde260500577e27ac73cf6946` | Identical |
| `scripts/iso/trust-root-os-probe.ps1` | `80c3bbf02c7577011a3dab37aade841860d03a5e` | `80c3bbf02c7577011a3dab37aade841860d03a5e` | Identical |
| `scripts/probe-runner.js` | `db4b9085477447b350f6b34da05804bfe183a80e` | `26968d6f4d3f2fb5a774f0c1d02abc3df7e88a34` | Bounds timeout/output and allowlists child environment. |
| `scripts/provision-controller.js` | `bf62009d7556a5f1523d0a9a801fee8754fd6fe3` | `2d17bedb4ad1ac5667eeb141c64000a13fcbb2c9` | Pins probe dependencies; exclusive report creation; offline transaction only. |
| `scripts/rollback-controller.js` | `055341cc4d53deafd509f6ea07094d9739debd29` | `0f09b7da7fced6ffd138b3cafead3c070d8037ce` | Requires ownership evidence and refuses unauthorized mutation. |
| `src/harness/contained-agent.js` | `0687e24a7a6738668cd1662bc58b6e70c3262c57` | `0687e24a7a6738668cd1662bc58b6e70c3262c57` | Identical |
| `src/harness/containment-verification.js` | `b7314b030995947ca18724adaa1bd48a0fe5615e` | `b7314b030995947ca18724adaa1bd48a0fe5615e` | Identical |
| `src/harness/controller-issuer.js` | `c1c7d250110f16007c0f53f75b29658630a98458` | `0e4945498183631db71ba8df69e2f57c0499d43a` | Binds v2 decision, authorization, process identity and dispatch limit. |
| `src/harness/controller-policy.js` | `abae85dd5aa4f2daac6f54207ae89e1222db0f5b` | `1090ef05b5421d0c0489c4b8a1c7c3a430f163aa` | Requires exact probe dependency digest inventory. |
| `src/harness/dispatch-accounting.js` | `919470b71710fc01c43a4f723c50f4fcc578b5ea` | `919470b71710fc01c43a4f723c50f4fcc578b5ea` | Identical |
| `src/harness/operator-authority.js` | `f99b61df90eb550bfceb4c285a70ea556cc2109d` | `5c0602d817c48fe6127e5b654748e79d3561a5ad` | Requires Ed25519 public verification key and rejects private material. |
| `src/harness/production-runner.js` | `815e8c8999aa90cb6a8d8143390bfa48ecc46fb2` | `f1840cce0a14b212b5fbe91729a3d58e9936f2e3` | Binds decision to authorization and process identity. |
| `src/harness/provisioning-authorization.js` | `11299c9d74f15e361f8aa60c70390b343e21b903` | `b81301b15d7473c51c52b0b32bd279593b256a49` | Version 2 signs full change records; signature alone is not authority. |
| `src/harness/replay-store.js` | `94e2c2046e69145b0395329022edc5b022f7d680` | `89823fd38bfe5e8a0be2e5c3683a9b8971074738` | Version 2 durable bound replay/dispatch accounting and fail-closed migration. |
| `src/harness/trust-root-inventory.js` | `e586ffa7a8229a1682bcc45e16d19121ac4577bf` | `e586ffa7a8229a1682bcc45e16d19121ac4577bf` | Identical |
| `src/harness/trust-root-os-evidence.js` | `bf875aa9ae404c4c85e4fceb30ca7429f7a8ce7d` | `bf875aa9ae404c4c85e4fceb30ca7429f7a8ce7d` | Identical |
| `src/harness/trust-roots.js` | `1f11be4222040ffab23eb4feb1a263176347bcdd` | `2b738a5f2d94753df888391cbe79516c40cb200a` | Checks protected public key/channel paths; binds operational process identity. |
| `src/harness/trusted-controller.js` | `97bb2c8c6afc2e0f16110131062a8747c08ce6ab` | `c15d326d20c362b1125257be7ba1d69eeb283a30` | Adds v2 signed descriptor/decision binding; retains historical synthetic format. |
| `src/harness/windows-observation-provider.js` | `a59b95d3602a8787cc51b204e1808b7919e635b9` | `685622bcf53637124d995c251887eaf38f967e5e` | Requires pinned probe/dependencies and bound observation identity. |
| `test/controller-issuer.test.js` | `a31c140ca561aae2fbd7deca771cbccb90583f5f` | `940f90ed0c600f516ace99e80aa5b6d0114185c9` | Adds v2 and dispatch-ceiling regressions. |
| `test/deployment-composition.test.js` | `a6ef6fe0b9b58c93834b72cbe8e6d71a7e4691be` | `aa642f650456a5422bb9eb7b144ed81827539cfa` | Adds dependency digest and pre-state assertions. |
| `test/production-runner.test.js` | `47c8fb553d785ff83788fc38f4fdd223e0bebfca` | `47c8fb553d785ff83788fc38f4fdd223e0bebfca` | Identical |
| `test/provisioning-transaction.test.js` | `c7085993ae7f9d10d16962d0e3a8ee85ff2b9109` | `8f93615556eadec420699dec2d9a4b9a57f7bcaf` | Tests refusal, recovery and deferred steps instead of claiming operational authority. |
| `test/trust-boundary.test.js` | `183dd802e8833bb2638bca7c122075e4829fe23a` | `183dd802e8833bb2638bca7c122075e4829fe23a` | Identical |

## Separate Windows-only lineage

The local host handoff reported `a4aa7f83cbd93182034b6c58b24fb849d697cda4` and its successor `90cf79139035102e92bf678e2485f48233499111` on the local review branch. Both commit lookups were unavailable from the connected GitHub repository at inspection time. This is not proof of deletion. The reported local review HEAD cannot be treated as the remote review HEAD; the local plugin in `plugin/` cannot be assumed equivalent to the source-reviewed server plugin in `plugins/kilo/`.

Retain both local commits and the candidate worktree. Verify remote identity and refs without a checkout/reset. Export only reviewed changed source and a hash manifest from those commits; exclude protected configuration, credentials, authorization material, runtime evidence, and unrelated files. Independently compare the resulting bytes with the development branch before integration. Until then, no claim of reconciliation of the newer local commits or authorization to install either version is made.

## Current authority

The existing Kilo VS Code extension, not a standalone CLI, remains the sole target. The offline checkpoint is not native-qualified. No provider dispatch, paid inference, configuration mutation, OS provisioning, force push, merge into main/review, or independent acceptance is represented by this comparison. The trusted OS boundary remains disabled.
