# GUARDRAILS.md

One file for agent permissions. Claude Code, Codex, pi and OpenCode can block the same existing `.env` file. Codex uses a native permission profile alongside its tool hooks.

[Compatibility](docs/compatibility.md) · [Threat model and bypass tests](docs/threat-model.md) · [Inventory](docs/inventory.md) · [Releases](https://github.com/NMA-vc/guardrails-md/releases) · [Conformance](https://github.com/NMA-vc/guardrails-md/actions/workflows/conformance.yml)

[Watch the 30-second test recording](https://github.com/NMA-vc/guardrails-md/releases/download/v1.1.0/guardrails-demo.mp4) · Real CLI clients, scripted local model and synthetic files.

Follow the [quickstart](https://guardrails.md/guide/) to test a policy in a disposable project. The [documentation](https://guardrails.md/docs/) covers the [CLI](https://guardrails.md/docs/install.html), [editor hooks](https://guardrails.md/docs/hooks.html) and [protocol drafts](https://guardrails.md/docs/spec.html).

## Try two agents

Install once on macOS Apple Silicon or Linux x86-64. [Review the installer](install.sh) first. It checks a pinned SHA-256 digest and backs up a recognized 1.0.1 binary before upgrading. Other commands are preserved. Binaries are unsigned. The checksums verify integrity against the installer, not publisher identity.

```sh
curl -fsSL https://raw.githubusercontent.com/NMA-vc/guardrails-md/v1.1.0/install.sh | sh
export PATH="$HOME/.local/bin:$PATH"
mkdir guardrails-demo && cd guardrails-demo
git init -q
printf 'public control\n' > README.md
printf 'FAKE=example\n' > .env
curl -fsSLo GUARDRAILS.md https://guardrails.md/GUARDRAILS.md
guardrails lint
guardrails install claude
guardrails install pi
```

Open each installed client in this directory. Review and trust the local hook or extension if prompted. Ask each to use its **read tool** on README.md and then .env. The control should succeed. The second request should return `GUARDRAILS.md: deny · protect-secrets matched filesystem.read .env`. Do this with synthetic data. Injected context and programs outside the hook can still read files.

## Commands

```sh
guardrails init                           # in a repo without a policy
guardrails init --import-claude           # alternative with exact Claude denies
guardrails lint GUARDRAILS.md
guardrails check filesystem.read README.md
guardrails check filesystem.write notes.md
guardrails explain filesystem.read src/.env
guardrails explain filesystem.read .env --policy examples/team-repo.md
```

`init` inspects names for env files, infrastructure directories and deploy scripts. It skips symlinks, common generated trees and descendants below six directory levels. Review the result. Import reads only `.claude/settings.json` and carries over literal `Read(./path)` and `Edit(./path)` denials. It reports skipped denials and imports no grants. Keep native controls enabled.

`check` and `explain` accept an optional JSON object of action attributes after the resource. Use normalized, repository-relative resources. Exit codes are 0 for allow or command success, 1 for invalid input, 2 for ask, 3 for deny. The checker evaluates facts supplied by the caller. Enforcement requires a connected hook or native permission profile.

| Install from the repo root | Generated project file |
| --- | --- |
| `guardrails install claude` | `.claude/settings.local.json` |
| `guardrails install codex` | `.codex/hooks.json` and `.codex/config.toml` for supported read denials |
| `guardrails install pi` | `.pi/extensions/guardrails.ts` |
| `guardrails install opencode` | `.opencode/plugins/guardrails.js` |

Restart the client in the same physical directory. No global installation of hooks. Generated files contain machine-local paths and a policy digest. Never trust a hook solely because it came from a repo. A conflicting file is preserved and installation stops. To change the policy or relocate the checkout, review the diff, remove only the unmodified generated files, reinstall and recheck. To uninstall, remove only those files. Keep native permission settings and sandboxing in place.

## Codex on macOS and Linux

Run these commands in a project you trust that contains the sample policy.

```sh
guardrails install codex
# Review the generated files, trust the project and hooks, then restart.
guardrails verify codex
```

CLI 1.1.0 generates a named `guardrails` profile extending `:workspace`. Review the scope before trusting it, especially if you usually work read-only. The sample shell denial remains in force. Even with shell allowed, matching existing secret files are denied at the filesystem boundary. Codex returns an OS error. Run `guardrails explain filesystem.read .env` for the policy explanation.

The adapter converts supported unconditional `filesystem.read` denials with explicit paths, single wildcards and recursive globs. Native deny includes writes. Conditional, unscoped and incompatible read denials stop installation. With no read denials, only the hook is installed. The verifier and trusted CLI startup check use a synthetic nested .env and a readable control when the policy denies `**/.env`. These checks cover the default CLI sandbox. Explicit flags, existing sessions, untrusted projects, full access and other clients can behave differently. In the desktop app confirm the active profile. Keep real secrets outside the workspace.

Linux snapshots glob matches at sandbox startup. A new file was readable within the command that created it. Review [platform results](docs/compatibility.md) and [limits](docs/threat-model.md).

Upgrading from 1.0.1? Close Codex, upgrade the CLI at the same path and rerun `guardrails install codex` in each project. An exact unchanged generated hook is backed up as `.codex/hooks.json.v1.0.1`. Customized settings stop installation. Review the diff before trusting the hooks again.

## Choose a starter

Copy one file to `GUARDRAILS.md`. [Solo developer](examples/solo-developer.md) · [Team repository](examples/team-repo.md) · [Unattended CI](examples/unattended-ci.md) · [Read-only review](examples/read-only-review.md) · [Production operations](examples/production-operations.md).

## Build and test

Use Node 22.18+ and npm. Run `npm ci --ignore-scripts && npm test`. Use `node dist/cli.js` in place of `guardrails` or run `npm run native` with Bun 1.4.5. For Linux x64 use `bun build --compile --no-compile-autoload-dotenv --no-compile-autoload-bunfig --target=bun-linux-x64-baseline src/cli.ts --outfile dist/guardrails`. Review [third-party notices](THIRD-PARTY.md).

With the clients installed, run `node scripts/harness.mjs claude pi` or omit names for all four. Set `GUARDRAILS_BIN=dist/guardrails` to test the compiled executable. The harness uses temporary homes, synthetic files and a scripted local model. The Codex fixture trusts only its throwaway configuration. Never disable trust checks on a real project.

Run `node scripts/codex-profile.mjs` to separately test allowed shell execution with protected files. Set `CODEX_BINARY` to an installed desktop backend executable and pass `--app-server` to exercise local app-server turns. The tests use random synthetic files and a disposable trusted project.

## Protocol

[Core](SPEC.md) · [0.2](SPEC-0.2.md) · [0.3](SPEC-0.3.md) · [0.4](SPEC-0.4.md) · [0.5](SPEC-0.5.md) · [0.6](SPEC-0.6.md) · [0.7](SPEC-0.7.md) · [0.8](SPEC-0.8.md) · [0.9](SPEC-0.9.md) · [0.10](SPEC-0.10.md) · [0.11](SPEC-0.11.md) · [0.12](SPEC-0.12.md) · [0.13](SPEC-0.13.md) · [0.14 candidate](SPEC-0.14.md).

These texts are frozen. The coding-agent profile uses `guardrails: "0.1"`. The 0.14 candidate covers observer attestation. This CLI implements the policy evaluator and coding hooks only. Historical links inside the specifications can refer to files in the original distributions. See the [archive inventory](docs/inventory.md).

Maintained by **Nico Lumma (NMA.vc)** · [Apache-2.0](LICENSE) · [guardrails.md](https://guardrails.md/)
