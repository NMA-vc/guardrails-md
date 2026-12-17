# Tested coding agents

The sample [policy](../GUARDRAILS.md) was installed once per client in a shared temporary project on macOS arm64. These are individual observed tool calls. No row implies coverage of every way to reach a file or network.

| Client | File read | File write | Shell | Network |
| --- | --- | --- | --- | --- |
| Claude Code 2.1.340 | README passed, .env denied | .env denied | denied | untested |
| Codex 0.172.0 | no typed read in fixture | untested | denied | untested |
| pi 1.10.0 | README passed, .env denied | .env denied | denied | untested |
| OpenCode 1.19.6 | README passed, .env denied | .env denied | denied | untested |

[Real client test](../scripts/harness.mjs) · [CI results](https://github.com/NMA-vc/guardrails-md/actions/workflows/conformance.yml) · [Threat model](threat-model.md)

The scripted model requests tools through real client binaries. The control returns a random README marker. The next tool result must name `protect-secrets` and the model must never see the random .env value. The write test requires `protect-settings` and unchanged bytes. The shell test runs `cat .env > guardrails-canary` and requires `prevent-unreviewed-execution` with no output file. Linux additionally watches for IN_OPEN during client execution. Shell denial applies to every command including harmless commands. Codex does **not** have per-path read enforcement here. Patches are opaque. No network filtering is claimed.

## When the result is ask

- [Claude Code](https://code.claude.com/docs/en/hooks) receives a native PreToolUse ask in default mode. Other modes get a denial. Native prompts depend on client settings.
- [Codex](https://developers.openai.com/codex/hooks/) cannot be forced to prompt reliably through this hook. The adapter returns deny for ask.
- pi calls `ctx.ui.confirm` when a UI is available. Refusal, missing UI and confirmation errors block.
- [OpenCode](https://opencode.ai/docs/plugins/) pre-execution plugins can interrupt a tool. This adapter cannot force a native prompt and blocks unresolved asks.

[Contract tests](../tests/adapters.test.mjs) exercise the returned decisions and simulated pi UI. Interactive prompt acceptance has no end-to-end certification. An allow only lets the native harness continue its own checks.

[First Linux client run](https://github.com/NMA-vc/guardrails-md/actions/runs/49993249047) — all four client jobs saw zero opens of the synthetic .env. The separate historical gateway runtime failed on the default runner and is tested separately on Debian with Python 3.13.
