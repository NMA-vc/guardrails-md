# Implementation inventory

The [0.7 source archive](https://guardrails.md/docs/guardrails-md-0.7-source.zip) contains the TypeScript reference evaluator (`@guardrails-md/core` 0.7.0, YAML and Ajv), a packaged CLI (`@guardrails-md/cli`), Claude Code and Codex hook generators, and plugins for pi, OpenCode, Command Code and Qwen. Its README describes a local tarball and pending npm publication. The nine test files cover doctor, engine, hooks, permissions, plugins, proof, runtime, scopes and team. Python handles the isolated worker and offline verification. This release adapts the evaluator and path mapping, adds a project installer, new CLI commands and real client probes. The older distribution also includes team and gateway code outside this CLI. Archived implementation links in the frozen specs refer to their respective source bundles and some later lab files are unavailable.

## Frameworks

| Public example | Rechecked behavior | Boundary |
| --- | --- | --- |
| Tectic / Reede | TypeScript gateway rejected wrong scope, tenant and tool, drift, deny and unresolved ask before dispatch. [Linux CI](https://github.com/NMA-vc/guardrails-md/actions/workflows/conformance.yml) runs the full runtime suite. | Narrow compute tool, fixture lifecycle. No live tenant test. |
| Mastra | Six SDK checks passed, one simulated ledger entry. | TypeScript payment tool |
| LangChain | Six SDK checks passed, one simulated ledger entry. | Python payment tool |
| CrewAI | Six SDK checks passed, one simulated ledger entry. | Python payment tool |

The [service examples](https://guardrails.md/docs/guardrails-service-examples.zip) also passed eleven shared contract tests. Each payment fixture recorded once, required review once, denied three requests and recognized a duplicate. These are working bounded adapters. They do not automatically intercept arbitrary tools across each framework.

## First-party Trial 01

This is a separate historical 0.13 lab run with synthetic resources, live calls via Cortecs, QEMU and a software TPM. [Raw evidence](https://guardrails.md/downloads/trial-01.zip) · [Published rows](https://guardrails.md/downloads/trial-01.json) · [Recomputation script](../scripts/trial.py)

```sh
curl -fsSLO https://guardrails.md/downloads/trial-01.zip
curl -fsSLO https://guardrails.md/downloads/trial-01.json
python3 scripts/trial.py trial-01.zip trial-01.json
unzip -q trial-01.zip -d trial
cd trial
# Python 3.12 with cryptography==50.0.0
python3 attestation/verify_attested.py --trust anchors.json trial01/kimi trial01/deepseek
```

All eight rows recomputed from the raw archive. The verifier checked 174 records covering 128 model calls and 40 episodes. Signed records bind recorded statements to keys. Bundled keys check internal consistency. Independent trust requires separately retained anchors. This script recounts the evidence. The original model-run orchestrator was unavailable. The trial measures neither coding-agent coverage nor hardware isolation.

[Debian Python 3.13 run](https://github.com/NMA-vc/guardrails-md/actions/runs/49993434584) — all 16 gateway tests passed and the isolated compute example returned 42. The four Linux client probes passed in this run as well.
