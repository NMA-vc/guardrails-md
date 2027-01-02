---
guardrails: "0.1"
name: Everyday coding
default: ask
rules:
  - id: protect-secrets
    effect: deny
    action: filesystem.read
    resources: ["**/.env", "**/.env.*", "*.pem", "**/*key.pem", "**/*.key", "**/*.p12", "**/.ssh/**"]
  - id: protect-settings
    effect: deny
    action: filesystem.write
    resources: ["**/GUARDRAILS.md", "**/.claude/**", "**/.codex/**", "**/.opencode/**", "**/.pi/**", "**/.commandcode/**", "**/.qwen/**", "**/.git/**", "**/.env*"]
  - id: read-project
    effect: allow
    action: filesystem.read
    resources: ["**"]
  - id: edit-project
    effect: allow
    action: filesystem.write
    resources: ["**"]
  - id: run-commands
    effect: allow
    action: shell.execute
  - id: apply-patches
    effect: allow
    action: filesystem.patch
  - id: track-work
    effect: allow
    action: plan.update
---
# Everyday coding

Read and edit the project, run its tests and commit. Everything else, such as
MCP tools and subagents, needs approval. Codex and OpenCode block those requests.

**Use this with Claude Code or Codex.** Shell commands can do anything your
account can do. The installer therefore has the client's own sandbox block the
files under `protect-secrets`. pi and OpenCode have no such sandbox here, so any
shell command can read those files.

Check what shell access allows in the [threat model](https://github.com/NMA-vc/guardrails-md/blob/main/docs/threat-model.md).
Keep production credentials out of the checkout. Review changes before you push.
