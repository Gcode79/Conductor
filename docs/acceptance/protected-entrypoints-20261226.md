# Privileged entry-point scope — local verification

Parent: a510f2851c46dc49f2166eadc4705031efbfaf9c.

Source review confirmed that the controller accepted arbitrary output paths
and wrote refusal payloads there, allowed nested caller-selected controller
directories, and exposed replay initialization on its request entry point.
The contained-launch script accepted caller-stated token facts and configured
ordinary spawn. Existing policy gates refused actual launches; no real escape
or spawning was performed or claimed.

The protected command now uses fixed request/decision paths, rejects unknown,
duplicate and redirected options, refuses non-Windows hosts, checks bounded
regular files and canonical parent paths, and uses exclusive temporary-file
creation, flush and atomic rename for a successful decision. The issuer
cannot initialize replay from its CLI. The actual decision file contains
only the signed decision, as expected by the consumer. No arbitrary status
write and no raw exception/authorization content is emitted. Real ACL and
identity separation remain prerequisites.

The launch command cannot spawn processes. Dry run compares the caller
fixture to policy but never stamps the result as observed or qualified. Its
real launch exit is 3 and code NATIVE_CONTAINMENT_LAUNCH_UNAVAILABLE.

Six controls were red against the earlier sources; all pass after correction
in ordinary Node with disposable fixtures. Under Node permission mode the
flush operation is denied by Node, so the same fixture verifies the precise
refusal and temporary-file cleanup rather than bypassing fsync. Local CI
diagnostic: **188/188 pass**, zero fail/skip. Standalone CLI checks: real launch
exit 3 with zero launch, operational controller exit 4 on Linux. No actual
Windows native launch, process identity, key isolation, host provisioning or
provider contact was attempted. Interlock remains false.
