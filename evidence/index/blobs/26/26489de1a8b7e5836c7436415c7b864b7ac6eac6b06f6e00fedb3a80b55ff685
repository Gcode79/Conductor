# Raw Test Traces

Every file here is raw output of `scripts/run-tests.js` (or the benchmark/demo scripts). Names are honest about their content:

- `FINAL-green.txt` — the final full-suite run against the final candidate (exit 0, 0 failures). Source hashes for the candidate: `source-hashes-final.json`; fingerprint: `candidate-fingerprint.txt`.
- `historical-9-failures.txt` — early run with 9 failing runtime tests (superseded; kept for the record).
- `historical-2-failures-not-green.txt` — mid-run snapshot with 2 failures (the file was originally misnamed "green"; renamed to reflect reality).
- `test-run-postfix.txt`, `test-run-postfix2.txt`, `test-run-batch3.txt`, `test-run-batch4.txt`, `test-run-batch4b.txt`, `test-run-full.txt`, `test-run-regressions.txt`, `runtime-only.txt` — intermediate runs during correction cycles; later ones supersede earlier ones. The authoritative final result is `FINAL-green.txt`.
- `inference-run-2.jsonl` / `inference-run-2.sanitized.jsonl` — the OmniRoute inference trace (infrastructure acceptance, not Conductor tests).

Note: traces captured through PowerShell redirection may contain mojibake for Unicode check marks (UTF-8 decoded via the console code page). Counts should be read from the raw text with that in mind; exit codes and assertion messages are ASCII and reliable.
