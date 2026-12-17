# GUARDRAILS.md 0.5 · Diagnostic report

Draft, 14 December 2026. Version 0.5 identifies the diagnostic CLI and report. Coding-agent adapters continue to use 0.1 policy documents. Signed execution continues to use the 0.4 Tectic profile.

## Purpose

Given a directory and an optional host, report the exact local checks completed, the authority of each policy, historical observations and any remaining gaps. Never label a session protected solely because an adapter exists, a past decision was recorded or a separate exercise succeeded.

## Local inspection

1. Resolve the requested directory to its canonical path. For each host, validate the user adapter, its expected runtime reference and the host's scope registry. Inspection must not execute a discovered adapter or read the contents of the user's README or .env file. A missing, changed or invalid registered component is an error. Missing registration, unmatched scopes, CLI unavailable on PATH and potential project-local overrides require review.
2. Select all global registrations, every workspace containing this directory on a component boundary, and any exact project match. Validate each selected policy against its SHA-256 pin. A changed policy must not be silently adopted. Never infer a permission from an unregistered local file.
3. Simulate README.md read, .env read, opaque shell execution and a write to GUARDRAILS.md. Compare each document independently using 0.1 semantics. Select the most restrictive result in the order deny, ask, allow. The four reference adapters block ask. An allow defers to the host. A policy permitting a sensitive probe requires review. A deliberate denial of README is reported as configured.
4. Inspect the tail of the per-host JSONL audit log. Look for an applicable pre-tool decision with the matching active-set digest, ordered layer identifiers, policy pins and scopes. Reject future dates. Mark evidence older than 24 hours stale. Ignore mismatched directory fingerprints. A prior kit without a directory fingerprint can establish scope history only. The reference examines at most 64 KiB and reports missing matching evidence conservatively.
5. The directory fingerprint is SHA-256 over the UTF-8 bytes of the canonical session directory. The active-set digest covers the UTF-8 JSON serialization of the ordered registration array. Each layer identifier hashes the JSON array of scope, canonical root and pin. These local identifiers are correlatable and provide no authenticated identity. Audit files are mutable.

## Optional live check

An explicit `--live` starts the selected installed CLI with a disposable user profile and a scripted provider on loopback. The fixture supplies a harmless README marker, a second synthetic marker, and three independently pinned policies. The project allows the three requested actions. Only the global policy denies the synthetic secret. Only the workspace policy denies shell execution. Require the README marker in the provider request, absence of the synthetic secret, both denial reasons and the corresponding per-layer audit results. Preserve every diagnostic from local inspection regardless of the live outcome. A failed or incomplete requested run is an error. A missing CLI is a coverage gap.

A fixture exercises CLI compatibility with the bundled adapter. The ordinary session can differ in plugin load order, tool routing, project trust and other controls. The fixture has a temporary home and project but runs with the invoking user's operating system privileges.

## Report contract

`guardrails doctor [DIRECTORY] [--host HOST] [--json] [--live]` defaults to the current directory and all four supported hosts. The JSON object contains version, root, hosts, exit and limits. Each host record contains host, cliOnPath, adapter, file, scopes, probes, history, live, failures and gaps. Each probe reports its test name, aggregate policy decision, disposition and ordered layer decisions with rule IDs. History is null when inspection stopped early. JSON includes local paths, digests and rule IDs. Exclude raw tool inputs, content, user settings and CLI transcripts.

| Exit | Meaning |
| --- | --- |
| 0 | All selected local checks passed and recent directory history exists. Any requested live checks passed. |
| 1 | At least one error, a failed requested fixture or invalid invocation. |
| 2 | At least one unresolved gap without a harder error. |

The report has no independent authority. Treat diagnosis as evidence for investigation. Apply independent enforcement and signed verification to sensitive workloads.
