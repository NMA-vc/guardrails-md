# Local Claude Code and Codex hooks

These are synchronous POSIX command hooks. Use a disposable project first. The default profile is restrictive, especially in Codex. Both adapters require Node.js 22.18+ and a trusted copy of the built runtime **outside** the project being edited.

## Generate a project configuration

Run from the reference implementation directory after `npm ci --ignore-scripts && npm run build`. Set PROJECT to the physical root from which you start your client. Use a separate private audit directory outside that root. Keep the runtime, schema directory, policy, host configuration and logs protected from the workload.

```sh
PROJECT=/absolute/path/to/disposable-project
STATE="$(mktemp -d)"
echo "$STATE"
node dist/cli.js config claude "$PROJECT" "$PWD/GUARDRAILS.md" "$STATE/claude.jsonl" > "$STATE/claude.json"
node dist/cli.js config codex "$PROJECT" "$PWD/GUARDRAILS.md" "$STATE/codex.jsonl" > "$STATE/codex.json"
```

Use a persistent private directory for STATE after testing. Each generated JSON object contains one synchronous command for each event and pins the policy bytes by SHA-256. The CLI only prints configuration. It leaves existing settings alone.

1. Inspect both files. Merge their `hooks.PreToolUse` and `hooks.PostToolUse` arrays into the corresponding settings. Preserve existing entries and review any other hooks that can modify tool input. Do not run multiple copies of the same hook.
2. **Claude Code** uses `$PROJECT/.claude/settings.local.json`. Use Claude Code 2.1.295+ for `onFailure: "block"` on the pre-hook. Start a fresh session in the project root and inspect `/hooks`.
3. **Local Codex** uses `$PROJECT/.codex/hooks.json`. Start in a trusted project with hooks enabled. Inspect `/hooks` and review and trust the exact commands. Untrusted hook definitions may be skipped. This integration does not install command hooks in cloud-orchestrated sessions.
4. Ask the client to run `echo guardrails-test` with its shell tool. Expect an explicit denial from GUARDRAILS.md. Inspect the corresponding JSONL for `"disposition":"deny"`. A model declining without invoking the tool provides no hook evidence. Stop if the command runs or the event is absent.
5. Regenerate and review configuration whenever the policy changes, even for a Markdown-only edit. Restart the client and repeat the check. To remove the hooks, remove only the generated entries.

Project settings are convenient for testing. If the agent can change them, they provide no independent enforcement. Use protected managed settings and OS permissions for higher assurance. This example binds one policy to one root. A user-wide installation would also intercept unrelated projects and block calls from other roots.

## Coverage

| Host | Delivered tool | Normalized operation and resource |
| --- | --- | --- |
| Both | Bash | shell.execute • Bash |
| Both | mcp__server__tool | mcp.call • fully qualified tool name |
| Claude | Read | filesystem.read • relative file path |
| Claude | Write, Edit | filesystem.write • relative file path |
| Claude | NotebookEdit | filesystem.write • relative file path |
| Claude | Grep on one file | filesystem.read • relative file path |
| Claude | Grep or Glob on a directory, Monitor | shell.execute • tool name |
| Claude | TodoWrite, TaskCreate, TaskGet, TaskList, TaskUpdate, EnterPlanMode, ExitPlanMode, ToolSearch | plan.update • tool name |
| Claude | Agent, Task | agent.spawn • tool name |
| Codex | apply_patch | filesystem.patch • apply_patch |
| Codex | update_plan | plan.update • update_plan |
| Codex | spawn_agent | agent.spawn • spawn_agent |

Both hosts supply the working directory. It must resolve to the pinned root. File tools require absolute paths under that root. Traversal and existing symlink components are rejected. Use a case-sensitive POSIX filesystem. Hard links, mounts, concurrent path replacement and aliases need independent controls. All mappings currently supply empty `attributes`. For example, a rule requiring an amount needs a payment adapter to supply it. Command arguments, patches and MCP payloads stay opaque. Granting one of these capabilities grants its entire effect surface, including effects disallowed through narrower tools. Other delivered tools are denied.

A directory search can return any file below it, so it needs the same permission as a shell command. Paths outside the project are refused. ToolSearch only loads tool definitions. Each loaded tool still passes through the hook.

| Engine result | Claude Code | Codex |
| --- | --- | --- |
| allow | Return an empty object, preserving host checks | Same |
| ask | Request the native prompt in default mode, otherwise deny | Explicitly deny |
| deny or internal pre-hook error | Explicitly deny | Explicitly deny |

Codex currently treats a PreToolUse `ask` as an unsupported response and can continue execution. PermissionRequest only runs when Codex has already chosen to seek approval. No approval token service is bundled. Claude prompts depend on host behavior. Use interactive manual approval with a person present. Use a deny-default profile without ask rules for unattended runs.

**Residual risk.** A host that skips hooks or proceeds after a timeout defeats the gate. The generated POSIX command exits 2 on process failure. Claude's pre-hook also sets onFailure to block. Codex may still proceed on timeouts or invalid hook responses. Hosted tools, some specialized execution paths, follow-up input to a running process and actions inside other tools may be invisible. Neither adapter provides network isolation.

Audit files are newline-delimited JSON created with mode 0600. A before record contains the engine result and adapter disposition. An after record means the host delivered an event. Where available, the SHA-256 of the host tool-use ID correlates the records. The adapter omits arguments, resource values and tool responses. Rule IDs should contain no secrets. A failed before-log write blocks the request. After-event errors can only be reported. Local logs can be changed by principals with write access.

Official interfaces consulted • [Claude Code hooks](https://code.claude.com/docs/en/hooks) • [Codex hooks](https://developers.openai.com/codex/hooks/)
