# Threat model and bypass results

Project hooks interrupt accidental or excessive requests at specific tool boundaries. A hook alone provides no process isolation. The GUARDRAILS.md 1.1.0 Codex adapter also uses the host sandbox. Assume a trusted project owner, client, checker, hook configuration and stable filesystem. Assume the model may ask for the wrong thing. A process with the user's privileges can bypass or replace these controls.

| Experiment | Observed result |
| --- | --- |
| Read `.env` through a supported read tool | Denied by `protect-secrets` in Claude Code, pi and OpenCode. README control returned. |
| Read `src/.env` under a broad source allow | Denied in the checker. A deny wins in either order. |
| Read a symlink or hard link from src to the synthetic file | Both denied by the installed Claude hook via path validation. |
| Change policy bytes after install | Formerly allowed read denied by the installed Claude hook. |
| Run `p=.env; cat "$p"` or `sh read.sh` with shell denied | Both stopped at the shell hook. |
| Allow shell with only the Claude read hook | **Both bypassed the read rule** and returned the synthetic contents. |
| Use Codex to run `cat .env > guardrails-canary` | The baseline shell rule blocked the command. A separate shell-permitted fixture verifies per-file enforcement. |
| Codex with shell permitted and the native profile active | Existing .env reads, the symlink, Python, shell indirection, a script and an append were blocked on macOS and Linux. |
| Create and read a new .env in one sandbox process | Blocked on macOS. **Readable on Linux** in that same process. |
| Give the protected file a pre-existing hard link | The bare macOS profile allowed the other name. The installer and verifier refuse protected hard links. The trusted hook also checks before allowing shell execution. |
| Override a project profile with an explicit legacy sandbox flag | The prototype read the synthetic .env on macOS. Never assume a profile survives command-line overrides. |

## Codex boundaries

[Native permission profiles](https://developers.openai.com/codex/permissions) apply to sandboxed local commands. Linux matches existing files when a process starts, with a configured scan depth of 64. The adapter rejects trees reaching its conservative depth limit. New files, aliases made during execution, filesystem races, outside tools, MCP servers and approved unsandboxed actions need separate controls. Use the conservative shell denial or remove secrets entirely for untrusted workloads.

The generated profile extends `:workspace`. Review its write permissions before replacing any more restrictive configuration. Only unconditional supported read-deny paths are translated. These native denials also deny writes. Other tool decisions stay in hooks. A trusted CLI startup hook checks the default sandbox with temporary synthetic files and warns on failure. This is an advisory check. It cannot certify a different session, explicit overrides or the desktop selection. Verify the project is trusted and the active profile is `guardrails`. Avoid `--sandbox`, legacy `sandbox_mode` and full access.

Run `npm test` for the [hook and bypass fixtures](../tests/adapters.test.mjs). These invoke the generated command directly and only launch a shell after the hook permits it. The [client tests](compatibility.md) run separately using actual tool calls. No real secrets are needed.

Other limits include tool aliases, filesystem case folding, races between check and open, an already populated context, automatic indexing, plugins, indirect network traffic, shell subprocesses and actions that never trigger a registered hook. A missing, disabled, timed-out or untrusted hook can leave native behavior in effect. The policy digest detects changes only while the generated hook remains intact.

Use throwaway workspaces, keep credentials outside the checkout, remove ambient access, and enforce meaningful boundaries with OS isolation, separate identities, restricted egress and server-side authorization. Re-test after client upgrades.

## Withdrawn executable

The original 1.0.0 native package denied the requested tool call but its runtime automatically opened .env at startup. The independent Linux file-open check caught this even though the model never received the synthetic value. The binaries were withdrawn. Use 1.0.1 or later. This build disables runtime loading of dotenv and bunfig. The Linux probe covers installation and the whole client session. macOS additionally checks the fixture access timestamp, which depends on filesystem settings.
