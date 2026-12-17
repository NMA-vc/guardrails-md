# GUARDRAILS.md 0.7 · CLI distribution

This release defines a reference installation contract. The 0.1 client policy, 0.4 signed Tectic records and 0.6 permission semantics remain unchanged. The words MUST, SHOULD and MAY have their RFC 2119 meanings.

## Discovery and scope

1. An installer MUST distinguish an existing user registration from an executable found on PATH. It MUST NOT launch a discovered executable during setup.
2. With no existing registrations, the reference CLI checks absolute PATH entries for executable files named `opencode`, `pi`, `cmd` and `qwen`. Presence is a hint. It cannot establish the binary's identity. A user MAY select a specific host or all four. An empty selection MUST fail without silently enabling other hosts.
3. A fresh install defaults to global coverage of the selected hosts. An explicit workspace covers descendants. An explicit project covers one exact session root. The installer MUST report its selection. A dry run MUST leave runtime, policies, adapters and registrations untouched. Package managers may populate their own caches.
4. Existing user registrations take precedence. An upgrade MUST retain scope roots, profile generations and exact policy pins. It MUST reject missing or changed policies and unknown adapter templates. It MUST NOT extend coverage to newly discovered hosts, silently adopt changed policy bytes or switch profiles. Operators explicitly use the scoped install or repin commands for those changes.
5. The installer MUST preserve unrelated Qwen preferences and hooks. Operators MUST separately review project-only legacy installations and manually configured Claude Code and Codex hooks.

## Package and activation

The npm package exposes one executable and contains runtime JavaScript, policy profiles, schema files, the disposable test fixture, license notices and a SHA-256 manifest. It has no install scripts, dynamic runtime dependency downloads or automatic network updater. Its manifest maps each payload path to the lowercase hexadecimal SHA-256 of that file. The manifest excludes itself.

The reference installer MUST preflight registrations before activation. It stages a release outside the temporary npm cache and the target project. Release directories are named by version and manifest digest. The installer verifies payload bytes before activation, rejects unexpected links, mismatched versions and downgrades, and locks concurrent setup. It activates the release by renaming a symlink over the previous pointer. Generated adapters MUST reference the stable path with absolute Node and runtime paths. Upgrades MUST leave unrelated launcher files intact.

The pointer switch is atomic. Host configuration files have separate writes. On an adapter update error the installer attempts to restore an existing previous pointer. A crash or I/O error can leave partial host configuration or an installation lock. Stop clients, inspect the files and run diagnostics before trusting the installation. Retain the previous release for recovery. No installer may treat a successful write as evidence that a running session has loaded its hooks.

## Evidence and limits

A local activity report MUST use only bounded audit history. It MUST distinguish deferred decisions, observed actions, denials, and evaluator errors. It MUST NOT print raw tool arguments or read pending authorization requests. The reference report processes up to 65,536 bytes per host, excluding after-events, incomplete JSON and unknown actions. It summarizes user-scope logs across sessions. A host may still refuse deferred operations.

A trusted distribution channel is required. SHA-256 allows an operator to compare copies and detect corruption. It cannot authenticate the publisher by itself. A process with write access to the user's files can replace a launcher, policies or logs. For independent isolation and receipt verification, see the [Tectic contract](SPEC-0.4.md).
