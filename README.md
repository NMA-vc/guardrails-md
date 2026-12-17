# GUARDRAILS.md

One file for agent permissions. Claude Code, pi and OpenCode can refuse the same `.env` read before their read tool runs. Codex exposes a shell here, so its test blocks the entire command under a different rule.

[Compatibility](docs/compatibility.md) · [Threat model and bypass tests](docs/threat-model.md) · [Inventory](docs/inventory.md) · [Releases](https://github.com/NMA-vc/guardrails-md/releases) · [Conformance](https://github.com/NMA-vc/guardrails-md/actions/workflows/conformance.yml)

[Watch the 30-second test recording](https://github.com/NMA-vc/guardrails-md/releases/download/v1.0.1/guardrails-demo.mp4) · Real CLI clients, scripted local model and synthetic files.

## Try two agents

Install once on macOS Apple Silicon or Linux x86-64. [Review the installer](install.sh) first. It checks a pinned SHA-256 digest and leaves existing commands intact. Binaries are unsigned. The checksums verify integrity against the installer, not publisher identity.

```sh
curl -fsSL https://raw.githubusercontent.com/NMA-vc/guardrails-md/v1.0.1/install.sh | sh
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

`check` and `explain` accept an optional JSON object of action attributes after the resource. Use normalized, repository-relative resources. Exit codes are 0 for allow or command success, 1 for invalid input, 2 for ask, 3 for deny. The checker evaluates facts supplied by the caller. Only a connected pre-action hook can enforce a result.

| Install from the repo root | Generated project file |
| --- | --- |
| `guardrails install claude` | `.claude/settings.local.json` |
| `guardrails install codex` | `.codex/hooks.json` |
| `guardrails install pi` | `.pi/extensions/guardrails.ts` |
| `guardrails install opencode` | `.opencode/plugins/guardrails.js` |

Restart the client in the same physical directory. No global installation of hooks. Generated files contain machine-local paths and a policy digest. Never trust a hook solely because it came from a repo. A conflicting file is preserved and installation stops. To change the policy or relocate the checkout, review the diff, remove only the unmodified generated file, reinstall and recheck. To uninstall, remove only that file. Keep native permission settings and sandboxing in place.

## Choose a starter

Copy one file to `GUARDRAILS.md`. [Solo developer](examples/solo-developer.md) · [Team repository](examples/team-repo.md) · [Unattended CI](examples/unattended-ci.md) · [Read-only review](examples/read-only-review.md) · [Production operations](examples/production-operations.md).

## Build and test

Use Node 22.18+ and npm. Run `npm ci --ignore-scripts && npm test`. Use `node dist/cli.js` in place of `guardrails` or run `npm run native` with Bun 1.4.5. For Linux x64 use `bun build --compile --no-compile-autoload-dotenv --no-compile-autoload-bunfig --target=bun-linux-x64-baseline src/cli.ts --outfile dist/guardrails`. Review [third-party notices](THIRD-PARTY.md).

With the clients installed, run `node scripts/harness.mjs claude pi` or omit names for all four. Set `GUARDRAILS_BIN=dist/guardrails` to test the compiled executable. The harness uses temporary homes, synthetic files and a scripted local model. The Codex fixture trusts only its throwaway configuration. Never disable trust checks on a real project.

## Protocol

[Core](SPEC.md) · [0.2](SPEC-0.2.md) · [0.3](SPEC-0.3.md) · [0.4](SPEC-0.4.md) · [0.5](SPEC-0.5.md) · [0.6](SPEC-0.6.md) · [0.7](SPEC-0.7.md) · [0.8](SPEC-0.8.md) · [0.9](SPEC-0.9.md) · [0.10](SPEC-0.10.md) · [0.11](SPEC-0.11.md) · [0.12](SPEC-0.12.md) · [0.13](SPEC-0.13.md) · [0.14 candidate](SPEC-0.14.md).

These texts are frozen. The coding-agent profile uses `guardrails: "0.1"`. The 0.14 candidate covers observer attestation. This CLI implements the policy evaluator and coding hooks only. Historical links inside the specifications can refer to files in the original distributions. See the [archive inventory](docs/inventory.md).

Maintained by **Nico Lumma (NMA.vc)** · [Apache-2.0](LICENSE) · [guardrails.md](https://guardrails.md/)
