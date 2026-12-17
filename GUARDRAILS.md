---
guardrails: "0.1"
name: Conservative coding baseline
default: ask
rules:
  - id: protect-secrets
    effect: deny
    action: filesystem.read
    resources: ["**/.env", "**/.env.*", "**/*.pem", "**/.ssh/**"]
  - id: read-source
    effect: allow
    action: filesystem.read
    resources: ["src/**", "README.md"]
  - id: protect-settings
    effect: deny
    action: filesystem.write
    resources: ["**/GUARDRAILS.md", "**/.claude/**", "**/.codex/**", "**/.opencode/**", "**/.pi/**", "**/.commandcode/**", "**/.qwen/**", "**/.git/**", "**/.env*"]
  - id: edit-source
    effect: allow
    action: filesystem.write
    resources: ["src/**"]
  - id: prevent-unreviewed-execution
    effect: deny
    action: shell.execute
  - id: prevent-remote-tool-access
    effect: deny
    action: mcp.call
  - id: prevent-delegation
    effect: deny
    action: agent.spawn
  - id: allow-planning
    effect: allow
    action: plan.update
---
# Conservative coding baseline

Use this for reviewing a project with untrusted inputs. Keep production credentials
out of the session. Work in a disposable checkout. Review changes before running
builds, tests, or other code from that checkout.
