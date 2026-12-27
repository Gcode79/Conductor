# Complete protected observation probe bundle

Parent: 9f5477835e400d9d19664c1b34f74475d2318e5e.

The observation script explicitly dot-sources acl-common.ps1, but the producer
plan installed only the entry script and token-probe.cs. The entry digest was
also optional inside the provider and neither imported dependency was pinned.
The probe runner inherited the entire process environment.

Tests reproduced the missing install, missing policy dependency inventory,
and execution despite changed dependency; an additional child-environment
test reproduced the missing injection/allowlist interface (the previous probe
binary path was unavailable on Linux, with no process result). All four
controls pass after the changes. The exact three-file inventory is shared by
the provisioning plan and provider. A protected policy must have exactly the
two dependency digests. Both the probe and dependency hashes and regular-file
identity are validated before execution; the fixture's probe digest is now
explicit and computed from its known fixed bytes. No source dependency was
installed on the host.

Local CI diagnostic: **192 tests, 192 pass, 0 failures/skip**, exit 0.
The existing deployment and provisioning fixtures remain included; their
expected ordered plan gained the necessary third install. Runtime child
environment controls use a fixture spawn function, not PowerShell. Actual
Windows token/ACL evaluation and native launcher remain unqualified; no
provider request, credential access, provisioning or interlock change.
