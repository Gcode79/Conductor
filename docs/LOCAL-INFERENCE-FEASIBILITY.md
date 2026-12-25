# Local Inference Feasibility and Benchmark Integrity (Conductor Beta 0.2A)

**Date:** 2026-12-22 · **Status:** Ollama 0.40.25 installed and service active (owner-authorized); bounded local capability checks performed. Raw record: `evidence/local-qualification/qualification.json` (packaged as `evidence/traces/local-qualification.json`).

## 1. Corrected benchmark-integrity defect (independently reproduced)

`runTrial`'s A/B branch returned harness code 0 whenever the run was not killed, ignoring a failed exit. **Corrected:** `unsuccessful = killed || exitCode !== 0` (a missing exit status fails closed). Regression tests cover non-zero exit, missing exit status and legitimate success for both A and B (`test/bench-entry.test.js`). C was already outcome-mapped (`accepted → 0`, otherwise `1`).

## 2. Ollama discovery (non-mutating)

| Item | Finding |
|---|---|
| Executable | Installed at `%LOCALAPPDATA%\Programs\Ollama\ollama.exe` (v0.40.25, official free distribution) |
| Service | Running; reachable at 127.0.0.1:11434 |
| Model store | Present: `C:\Users\josho\.ollama\models` with **llama3.2:3b, qwen2.5-coder:7b, qwen3:4b** already downloaded |
| CPU / RAM | AMD Ryzen 7 4800H, 16 logical cores / 15.4 GB RAM |
| GPU / VRAM | NVIDIA GeForce RTX 2060, **6 GB VRAM** (nvidia-smi authoritative; WMI under-reports) |
| Context limits (measured) | qwen3:4b 262144; llama3.2:3b 131072; qwen2.5-coder:7b 32768 (all Q4_K_M, GPU 4.0/6.1 GB VRAM) |
| Existing OpenCode local provider | `ollama-local` at `http://127.0.0.1:11434/v1` is configured in `opencode.json` |
| Adapter compatibility | Compatible by design: the OpenCode adapter is transport-injected and model-agnostic; no code change needed to point it at a local model |

**Model selection (provisional):** `llama3.2:3b` - exact instruction compliance (~12.7 s cold), 131k context, smallest footprint. `qwen2.5-coder:7b` retained as coding-specialist fallback (32k context, slower, tight VRAM). `qwen3:4b` rejected: leaked reasoning text despite 262k context. Actual OpenCode tool execution was demonstrated with `llama3.2:3b` at a 32k effective context window (one shell tool call, exit 0), but its multi-step reasoning quality is weak and coding correctness against acceptance tests is UNVERIFIED. Selection is per-role open: the Builder may favor the coder model; the Reviewer needs reliable structured text.

## 3. Smallest local-only benchmark change (documented, not yet applied)

1. Point A, B and C at the SAME local model id (`ollama-local/qwen3:4b`) - one shared model satisfies the equivalence condition.
2. Add a **distinct** local provenance: `zeroCostProvenance.source = "local-route:http://127.0.0.1:11434"`. The adapter must verify (a) the source is marked local and (b) the provider base URL is loopback before dispatch. The remote allowlist is **not** extended with local models - local and remote zero-cost remain separate evidence classes.
3. No fallback/`auto/*`; the transport keeps the non-zero-cost kill as defense in depth.

**Distinction:** *verified local execution* involves no remote provider at all (route provably loopback). *Historical zero-cost remote* is a snapshot of past provider behavior and carries residual billing risk. Only the former provides preventive financial protection.

## 4. Real process verification (Windows, harmless subprocesses)

- Single process: started, confirmed running, `Stop-Process -Force`, confirmed exited (`evidence/process-verification/single-process.json`).
- Process tree: `cmd.exe` → `node.exe`, terminated with `taskkill /PID <cmd> /T /F`, child node process confirmed gone (`evidence/process-verification/process-tree.json`).
- This exercises the operating system, not an injected fake spawn. The transport now terminates the trial's process tree with pid-scoped `taskkill /PID <pid> /T /F` on Windows (with a single-process `child.kill()` fallback on error or non-Windows), so the v8 "tree termination gap" is closed in the actual kill path.

## 5. Remaining limitations

- Local models are weak reasoners: actual tool execution is demonstrated, multi-step structured evidence is not.
- Context limits, tool-call compatibility of local models: unverified.
- The transport's O(n²) event fold and unterminated-line handling remain tracked LOW items.
- All competitive claims remain pending the three genuine, financially protected preflights.
