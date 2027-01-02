# Tested coding agents

CLI 1.1.0 uses one GUARDRAILS.md policy across four coding agents. Codex adds native filesystem restrictions to its tool hooks. These tests cover local commands and synthetic files on macOS arm64 and Linux x86-64.

To reproduce the checks, start with the [installation guide](https://guardrails.md/guide/). Compare the [tested capabilities](https://guardrails.md/compatibility/) with the [threat model](https://guardrails.md/threat-model/) before choosing an adapter.

| Client | File read | File write | Shell | Network |
| --- | --- | --- | --- | --- |
| Claude Code 2.1.340 | README passed, .env denied | .env denied | Denied by baseline | Untested |
| Codex CLI 0.172.0 · macOS | README passed, existing .env denied | .env append denied | Baseline denied, profiled shell tested | Untested |
| Codex CLI 0.172.0 · Linux | README passed, existing .env denied | .env append denied | Baseline denied, profiled shell tested | Untested |
| Codex desktop backends · macOS | README passed, existing .env denied | .env append denied | Profiled shell tested | Untested |
| Codex Desktop local chat · macOS · app-server 0.178.0 | README passed, existing .env denied | Synthetic patch succeeded with both hooks untrusted | Two local reads tested | Untested |
| pi 1.10.0 | README passed, .env denied | .env denied | Denied by baseline | Untested |
| OpenCode 1.19.6 | README passed, .env denied | .env denied | Denied by baseline | Untested |

[Sample policy](../GUARDRAILS.md) · [Client tests](../scripts/harness.mjs) · [Codex tests](../scripts/codex-profile.mjs) · [Linux run](https://github.com/NMA-vc/guardrails-md/actions/runs/49998096945) · [Threat model](threat-model.md)

## Two separate Codex tests

The conservative policy denies every shell command via `prevent-unreviewed-execution`. Blocking `cat .env` this way proves the shell rule works. For the second test, the fixture permits shell execution and keeps the same `protect-secrets` file denials. Codex applies them in its native sandbox. The tool receives an operating-system permission error. Use `guardrails explain filesystem.read .env` to identify the policy rule.

In each profiled run the client returned the random README marker. The OS blocked the existing root and nested .env, .env.local, a shell variable, a script, Python, a symlink, a PEM file, SSH config and an append to .env. The Linux watcher recorded zero opens of the root .env. The model was scripted locally and received no synthetic secret.

**Linux limitation.** A process could create and read a new .env during the same command. Linux expands deny globs before each sandbox starts. On macOS that probe was blocked. Keep shell denied when this distinction matters.

## Everyday coding policy

The [everyday coding policy](../examples/everyday-coding.md) permits shell commands in Claude Code and Codex. We ran it through [real clients](../scripts/coding.mjs) with a scripted local model on macOS and Linux, using a source build after 1.1.0. The Linux run used Claude Code 2.1.340 on an Ubuntu runner.

| Check | Claude Code 2.1.354 | Codex CLI 0.172.0 |
| --- | --- | --- |
| Run tests, edit source | Passed | Passed, edited with a patch |
| Commit | Passed | Blocked, `.git` is read-only |
| Read existing secrets, seven shell routes | Blocked | Blocked |
| Append to or edit .env | Blocked | Blocked |
| Write outside the project | Blocked | Blocked, except the system temp folder |

On the Ubuntu runner, Claude Code's sandbox could not start with the installed bubblewrap AppArmor profile. Every command failed until [CI](../.github/workflows/conformance.yml) replaced that profile and lifted the user namespace restriction.

The host's own approval prompts were granted in advance. Codex hook trust was bypassed for the disposable project only. Real projects need the trust steps in the README.

## Codex desktop

We ran isolated app-server turns through both binaries used by the Mac desktop installation (app 26.1212.42035, bundled 0.178.0-alpha.5 and daemon 0.178.0). Both reported `guardrails` as the active profile and passed the ten denials. These were isolated backend tests. The CLI startup check was observed in the terminal fixture only.

A separate local desktop chat used CLI 1.1.0 with the shell-permitted fixture. The running service selected `guardrails`. The README marker matched and `cat .env` returned `Operation not permitted` (exit 1). Both hooks were enabled but untrusted. A patch subject to the default `ask` created the test file with no prompt. The native file rule worked independently of the hooks. The graphical approval clicks and enforcement after hook trust remain unverified. See [onboarding checks](../README.md#codex-on-macos-and-linux).

## Approval behavior

- [Claude Code](https://code.claude.com/docs/en/hooks) receives a native ask in default mode. Other modes get a denial.
- The trusted [Codex](https://developers.openai.com/codex/hooks/) adapter blocks unresolved asks. Its filesystem profile enforces unconditional read denials. Native deny also blocks writes.
- pi uses `ctx.ui.confirm` when a UI is available. Refusal, missing UI and confirmation errors block.
- [OpenCode](https://opencode.ai/docs/plugins/) blocks unresolved asks at the pre-execution hook.

[Contract tests](../tests/adapters.test.mjs) exercise the returned decisions and simulated pi UI. Interactive prompt acceptance has no end-to-end certification. An allow still leaves native checks in effect.
