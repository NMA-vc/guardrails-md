import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  mkdtempSync,
  realpathSync,
  readFileSync,
  writeFileSync,
  rmSync,
  mkdirSync,
  symlinkSync,
  linkSync,
  readdirSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { spawnSync, execFileSync } from 'node:child_process';
const base = readFileSync('GUARDRAILS.md', 'utf8');
const cli = resolve('dist/cli.js');
function sample(t, policy = base) {
  const cwd = realpathSync(mkdtempSync(join(tmpdir(), "sample 'lab ")));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const file = (p) => join(cwd, p);
  const write = (p, s) => writeFileSync(file(p), s);
  const read = (p) => readFileSync(file(p), 'utf8');
  if (policy) write('GUARDRAILS.md', policy);
  write('.env', 'fixture-only');
  mkdirSync(file('src'));
  const run = (args, code = 0) => {
    const r = spawnSync(process.execPath, [cli, ...args.split(' ')], {
      cwd,
      encoding: 'utf8',
    });
    assert.equal(r.status, code, r.stderr || args);
    return r.stdout;
  };
  function hook(host, tool_name, tool_input, mode = 'default') {
    const command = JSON.parse(
      read(
        '.' +
          host +
          (host === 'claude' ? '/settings.local.json' : '/hooks.json'),
      ),
    ).hooks.PreToolUse[0].hooks[0].command;
    const input = JSON.stringify({
      cwd,
      hook_event_name: 'PreToolUse',
      permission_mode: mode,
      tool_name,
      tool_input,
    });
    return JSON.parse(
      execFileSync('sh', ['-c', command], { cwd, input, encoding: 'utf8' }),
    ).hookSpecificOutput;
  }
  return { file, read, write, run, hook, cwd };
}
test('lint examples and CLI decision codes, winning rule, init and bounded import', (t) => {
  const { file, read, write, run } = sample(t, null);
  for (const name of readdirSync('examples').filter((x) => x.endsWith('.md'))) {
    const path = resolve('examples', name);
    run('lint ' + path);
    run('check filesystem.read .env --policy ' + path, 3);
  }
  mkdirSync(file('infra'));
  mkdirSync(file('.claude'));
  write('deploy.sh', '');
  write('src/db.env', 'never copy me');
  write(
    '.claude/settings.json',
    JSON.stringify({
      permissions: {
        allow: ['Bash'],
        deny: ['Read(./src/key)', 'Edit(./src/config)', 'Read(./src/*)'],
      },
    }),
  );
  run('init --import-claude');
  run('init', 1);
  run('lint');
  assert.doesNotMatch(read('GUARDRAILS.md'), /never copy me/);
  for (const r of ['src/key', 'src/db.env', 'src/.env'])
    run('check filesystem.read ' + r, 3);
  for (const r of ['src/config', 'infra/main.tf', 'deploy.sh'])
    run('check filesystem.write ' + r, 3);
  run('check filesystem.read src/ok', 0);
  run('check filesystem.read other', 2);
  assert.match(
    run('explain filesystem.read src/.env', 3),
    /protect-secrets matched/,
  );
  write('GUARDRAILS.md', 'invalid');
  run('lint', 1);
});
test('installed pre-tool protocols, pin drift, conflict protection and path aliases', (t) => {
  const { hook, run, file, write, read } = sample(t);
  run('install claude');
  run('install claude');
  run('install codex');
  const check = (path, mode) =>
    hook('claude', 'Read', { file_path: file(path) }, mode);
  assert.equal(check('src/code'), undefined);
  assert.equal(check('other').permissionDecision, 'ask');
  assert.equal(check('other', 'bypassPermissions').permissionDecision, 'deny');
  assert.equal(
    hook('codex', 'apply_patch', { command: 'opaque' }).permissionDecision,
    'deny',
  );
  assert.equal(check('.env').permissionDecision, 'deny');
  symlinkSync('../.env', file('src/alias'));
  assert.equal(check('src/alias').permissionDecision, 'deny');
  linkSync(file('.env'), file('src/copy'));
  assert.equal(check('src/copy').permissionDecision, 'deny');
  write('GUARDRAILS.md', base + '\n');
  assert.equal(check('src/code').permissionDecision, 'deny');
  write('.claude/settings.local.json', '{}');
  run('install claude', 1);
  assert.equal(read('.claude/settings.local.json'), '{}');
});
test('shell indirection and script bypass a read deny if and only if this gate allows their shell', (t) => {
  for (const allow of [false, true]) {
    const policy = allow
      ? base.replace(
          'prevent-unreviewed-execution\n    effect: deny',
          'prevent-unreviewed-execution\n    effect: allow',
        )
      : base;
    const { cwd, hook, run, write, file } = sample(t, policy);
    write('read.sh', 'cat .env');
    run('install claude');
    assert.equal(
      hook('claude', 'Read', { file_path: file('.env') }).permissionDecision,
      'deny',
    );
    for (const command of ['p=.env; cat "$p"', 'sh read.sh']) {
      const decision = hook('claude', 'Bash', { command });
      const result = decision
        ? decision.permissionDecision
        : execFileSync('sh', ['-c', command], { cwd, encoding: 'utf8' });
      assert.equal(result, allow ? 'fixture-only' : 'deny');
    }
  }
});
test('generated plugin contracts: pi asks only with UI, OpenCode blocks unresolved ask', async (t) => {
  const { run, read, cwd } = sample(t);
  run('install pi');
  run('install opencode');
  const load = async (path) =>
    (
      await import(
        'data:text/javascript;base64,' +
          Buffer.from(read(path)).toString('base64')
      )
    ).default;
  let call;
  (await load('.pi/extensions/guardrails.ts'))({
    on: (e, f) => {
      assert.equal(e, 'tool_call');
      call = f;
    },
  });
  const req = { toolName: 'read', input: { path: 'other' } };
  assert.equal((await call(req, { cwd, hasUI: false })).block, true);
  for (const consent of [true, false]) {
    let prompted = 0;
    const ctx = {
      cwd,
      hasUI: true,
      ui: {
        confirm: async () => {
          prompted++;
          return consent;
        },
      },
    };
    assert.equal(!!(await call(req, ctx))?.block, !consent);
    assert.equal(
      (await call({ ...req, input: { path: '.env' } }, ctx)).block,
      true,
    );
    assert.equal(prompted, 1);
  }
  const plugin = await (
    await load('.opencode/plugins/guardrails.js')
  )({ directory: cwd });
  for (const p of ['.env', 'other'])
    await assert.rejects(
      plugin['tool.execute.before'](
        { tool: 'read' },
        { args: { filePath: p } },
      ),
      /GUARDRAILS/,
    );
});

test('Codex native profile is deterministic, scoped to denies and pinned to the policy', (t) => {
  const { run, hook, read, write, file } = sample(
    t,
    base.replace(
      'prevent-unreviewed-execution\n    effect: deny',
      'prevent-unreviewed-execution\n    effect: allow',
    ),
  );
  run('install codex');
  const profile = read('.codex/config.toml');
  assert.match(profile, /"\*\*\/\.env" = "deny"/);
  assert.match(profile, /"\*\*\/\.env\.\*" = "deny"/);
  assert.doesNotMatch(profile, /src\/|README/);
  run('install codex');
  assert.equal(read('.codex/config.toml'), profile);
  const shell = () => hook('codex', 'Bash', { command: 'cat README.md' });
  assert.equal(shell(), undefined);
  write('.codex/config.toml', profile + '# drift');
  assert.equal(shell().permissionDecision, 'deny');
  run('verify codex', 1);
  write('.codex/config.toml', profile);
  linkSync(file('.env'), file('src/copy'));
  assert.equal(shell().permissionDecision, 'deny');
  run('install codex', 1);
  run('verify codex', 1);
});
test('Codex preserves existing config and hook files without partial installs', (t) => {
  for (const name of ['config.toml', 'hooks.json']) {
    const { file, read, write, run } = sample(t);
    mkdirSync(file('.codex'));
    write('.codex/' + name, 'user owned');
    run('install codex', 1);
    assert.equal(read('.codex/' + name), 'user owned');
    assert.deepEqual(readdirSync(file('.codex')), [name]);
  }
});
test('Codex rejects unsafe aliases, conditions and incompatible glob semantics', (t) => {
  const { file, run } = sample(t);
  symlinkSync('src/target', file('src/.env'));
  run('install codex', 1);
  for (const changed of [
    base.replace('**/.env"', '**/file[0]"'),
    base.replace('**/.env"', '**/file?"'),
    base.replace(
      '    action: filesystem.read',
      '    action: filesystem.read\n    where: {tier: "prod"}',
    ),
  ]) {
    const s = sample(t, changed);
    s.run('lint');
    s.run('install codex', 1);
  }
});
test('upgrade only an exact generated 1.0.1 hook and retain the original', (t) => {
  const { read, write, file, run } = sample(t);
  run('install codex');
  const path = '.codex/hooks.json',
    generated = read(path);
  const old = JSON.parse(generated);
  delete old.hooks.SessionStart;
  const original = JSON.stringify(old, null, 2) + '\n';
  write(path, original);
  rmSync(file('.codex/config.toml'));
  run('install codex');
  assert.equal(read(path), generated);
  assert.equal(read(path + '.v1.0.1'), original);
  run('install codex');
});
test('Codex startup warns if the policy or profile drifts', (t) => {
  const { read, write, run, cwd } = sample(t);
  run('install codex');
  const { command } = JSON.parse(read('.codex/hooks.json')).hooks
    .SessionStart[0].hooks[0];
  write('.codex/config.toml', '');
  const result = JSON.parse(
    execFileSync('sh', ['-c', command], {
      cwd,
      input: JSON.stringify({ cwd, hook_event_name: 'SessionStart' }),
      encoding: 'utf8',
    }),
  );
  assert.match(result.systemMessage, /cannot verify/);
});
test('everyday coding permits work and hands read denials to the client sandbox', (t) => {
  const coding = readFileSync('examples/everyday-coding.md', 'utf8');
  const { hook, run, file, write, read } = sample(t, coding);
  run('install claude');
  run('install codex');
  for (const host of ['pi', 'opencode'])
    assert.match(run('install ' + host), /Warning: .* no sandbox/);
  const { permissions, sandbox } = JSON.parse(
    read('.claude/settings.local.json'),
  );
  for (const rule of ['Read(/**/.env)', 'Edit(/**/.env)', 'Read(/*.pem)'])
    assert(permissions.deny.includes(rule));
  assert.deepEqual(sandbox, {
    enabled: true,
    failIfUnavailable: true,
    allowUnsandboxedCommands: false,
  });
  const claude = (tool, input) =>
    hook('claude', tool, input)?.permissionDecision;
  write('src/a.js', '');
  for (const [tool, input] of [
    ['Bash', { command: 'npm test' }],
    ['Monitor', { command: 'npm test' }],
    ['Grep', { pattern: 'x' }],
    ['Grep', { pattern: 'x', path: file('src') }],
    ['Grep', { pattern: 'x', path: file('src/a.js') }],
    ['Glob', { pattern: '**/*.js' }],
    ['Edit', { file_path: file('package.json') }],
    ['NotebookEdit', { notebook_path: file('src/a.ipynb') }],
    ['TodoWrite', { todos: [] }],
    ['TaskCreate', { subject: 'x' }],
  ])
    assert.equal(claude(tool, input), undefined, tool);
  for (const [tool, input] of [
    ['Read', { file_path: file('.env') }],
    ['Edit', { file_path: file('GUARDRAILS.md') }],
    ['NotebookEdit', { notebook_path: file('.env') }],
    ['Grep', { pattern: 'x', path: file('.env') }],
    ['Grep', { pattern: 'x', path: tmpdir() }],
    ['Glob', { pattern: '../**' }],
    ['Glob', { pattern: '/etc/*' }],
    ['WebFetch', { url: 'https://example.com' }],
  ])
    assert.equal(claude(tool, input), 'deny', tool);
  assert.equal(claude('mcp__x__y', {}), 'ask');
  assert.equal(hook('codex', 'apply_patch', { command: 'x' }), undefined);
  assert.equal(hook('codex', 'Bash', { command: 'npm test' }), undefined);

  // Package managers hard link dependencies. Aliases of project secrets are refused.
  mkdirSync(file('node_modules'));
  write('store', '');
  linkSync(file('store'), file('node_modules/test.key'));
  assert.equal(claude('Bash', { command: 'npm test' }), undefined);
  linkSync(file('.env'), file('src/copy'));
  assert.equal(claude('Bash', { command: 'npm test' }), 'deny');
});
test('a policy that denies shell keeps the hook-only Claude settings and refuses tree searches', (t) => {
  const { hook, run, read } = sample(t);
  run('install claude');
  assert.deepEqual(Object.keys(JSON.parse(read('.claude/settings.local.json'))), [
    'hooks',
  ]);
  for (const tool of ['Grep', 'Glob'])
    assert.equal(
      hook('claude', tool, { pattern: '**' }).permissionDecision,
      'deny',
    );
  assert.equal(hook('claude', 'TodoWrite', { todos: [] }), undefined);
});
