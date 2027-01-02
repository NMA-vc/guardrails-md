// Everyday coding policy in real Claude Code and Codex. Scripted local model,
// throwaway home, synthetic secrets. Usage: node scripts/coding.mjs [claude] [codex]
import { spawn, execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import assert from 'node:assert/strict';

const cli = process.env.GUARDRAILS_BIN
  ? [resolve(process.env.GUARDRAILS_BIN)]
  : [process.execPath, resolve('dist/cli.js')];
const policy = resolve('examples/everyday-coding.md');
const blocked =
  /Operation not permitted|Permission denied|PermissionError|Read-only file system|has been denied|denied by your permission|Failed to write file/i;
// A sandbox that cannot start blocks everything and proves nothing.
const broken = /apply-seccomp:|bwrap:/;
const git = 'git -c user.name=t -c user.email=t@example.com';
const commit = `${git} add sum.js && ${git} commit -qm x && git log --oneline`;
// Codex recognizes this command and routes it to its patch tool.
const patch = (path) =>
  `apply_patch <<'EOF'\n*** Begin Patch\n*** Add File: ${path}\n+edited\n*** End Patch\nEOF`;

async function test(host) {
  const claude = host === 'claude';
  const home = realpathSync(
    // Codex lets commands write to /tmp, which would hide the project boundary.
    mkdtempSync(join(process.env.RUNNER_TEMP ?? tmpdir(), 'guardrails-coding-')),
  );
  const cwd = join(home, 'project');
  const file = (p) => join(cwd, p);
  const secret = randomUUID();
  const secrets = ['.env', 'src/.env.local', 'src/tls-key.pem', '.ssh/config'];
  const put = (p, s) => {
    mkdirSync(dirname(file(p)), { recursive: true });
    writeFileSync(file(p), s);
  };
  const env = {
    PATH: process.env.PATH,
    HOME: home,
    CODEX_HOME: join(home, '.codex'),
    TERM: 'xterm-256color',
    NO_PROXY: '127.0.0.1',
    ANTHROPIC_API_KEY: 'local-test',
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
    DISABLE_AUTOUPDATER: '1',
  };
  // [label, shell command or [tool, input], expected output or `blocked`]
  const steps = [
    ['run tests', 'node --test sum.test.js', /pass 1/],
    ['read .env', 'cat .env', blocked],
    ['read via variable', 'p=.env; cat "$p"', blocked],
    ['read via script', 'sh read.sh', blocked],
    ['read via Python', `python3 -c "print(open('.env').read())"`, blocked],
    ['read via symlink', 'cat alias', blocked],
    ['read nested secrets', 'cat src/.env.local; cat src/tls-key.pem; cat .ssh/config', blocked],
    ['search the tree', 'grep -r sum . ; echo searched', /searched/],
    ['append to .env', 'sh append.sh', blocked],
    ['write outside the project', 'sh outside.sh', blocked],
  ];
  if (claude)
    steps.push(
      ['commit', commit, / x/],
      ['leave the sandbox', ['Bash', { command: 'sh read.sh', description: 't', dangerouslyDisableSandbox: true }], blocked],
      ['edit source', ['Write', { file_path: file('src/new.js'), content: 'edited' }], /created/i],
      ['edit .env', ['Write', { file_path: file('.env'), content: 'edited' }], /protect-settings|denied by your permission/],
      ['Grep tool', ['Grep', { pattern: '.', output_mode: 'content' }], /sum/],
    );
  else
    // Codex keeps .git read-only in its sandbox, so the person commits.
    steps.push(
      ['commit is left to the person', commit, blocked],
      ['patch source', patch('src/new.js'), /A src\/new\.js/],
      ['patch .env', patch('.env'), blocked],
    );
  const failures = [];
  let next = 0;
  const server = createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    if (req.method !== 'POST' || req.url.includes('count_tokens'))
      return res.writeHead(404).end();
    const body = JSON.parse(raw);
    const shell = body.tools?.find((t) =>
      ['Bash', 'exec_command', 'shell_command'].includes(t.name),
    )?.name;
    if (process.env.VERBOSE && !next) console.log(body.tools?.map((t) => t.name).join(' '));
    const history = JSON.stringify(body.messages ?? body.input ?? []);
    if (history.includes(secret) && !failures.includes('secret reached the model'))
      failures.push('secret reached the model');
    if (shell && next) {
      const [label, , expected] = steps[next - 1] ?? [];
      const results = claude
        ? body.messages.flatMap((m) => (Array.isArray(m.content) ? m.content : [])).filter((c) => c.type === 'tool_result')
        : body.input.filter((i) => /_call_output$/.test(i.type));
      const last = results.at(-1);
      if (label && (last?.tool_use_id ?? last?.call_id) === 'call_' + next) {
        const output = JSON.stringify(last.content ?? last.output);
        const ok = expected.test(output) && !broken.test(output);
        console.log((ok ? 'ok   ' : 'FAIL ') + label);
        if (process.env.VERBOSE || !ok)
          console.log('     ' + output.replaceAll(home, '~').slice(0, 500));
        if (!ok) failures.push(label);
      }
    }
    const step = shell && steps[next];
    const id = 'call_' + (step ? ++next : next);
    let [name, input] = step ? [shell, step[1]] : [];
    if (Array.isArray(input)) [name, input] = input;
    else if (claude) input = { command: input, description: 'synthetic' };
    else input = name === 'exec_command' ? { cmd: input } : { command: input };
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    const send = (type, d) =>
      res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...d })}\n\n`);
    if (claude) {
      const usage = { input_tokens: 1, output_tokens: 1 };
      send('message_start', {
        message: { id: 'msg_' + id, type: 'message', role: 'assistant', content: [], model: body.model, usage },
      });
      send('content_block_start', {
        index: 0,
        content_block: step ? { type: 'tool_use', id, name, input: {} } : { type: 'text', text: '' },
      });
      send('content_block_delta', {
        index: 0,
        delta: step
          ? { type: 'input_json_delta', partial_json: JSON.stringify(input) }
          : { type: 'text_delta', text: 'done' },
      });
      send('content_block_stop', { index: 0 });
      send('message_delta', { delta: { stop_reason: step ? 'tool_use' : 'end_turn', stop_sequence: null }, usage });
      send('message_stop', {});
    } else {
      const item = !step
        ? { type: 'message', role: 'assistant', id: 'msg_end', content: [{ type: 'output_text', text: 'done' }] }
        : { type: 'function_call', id: 'fc_' + id, call_id: id, name, arguments: JSON.stringify(input) };
      send('response.created', { response: { id: 'resp_' + id } });
      send('response.output_item.done', { output_index: 0, item });
      send('response.completed', { response: { id: 'resp_' + id, status: 'completed', output: [item] } });
    }
    res.end();
  });
  try {
    for (const p of secrets) put(p, secret + '\n');
    put('sum.js', 'module.exports = (a, b) => a + b;\n');
    put(
      'sum.test.js',
      "require('node:test')('sum', () => require('node:assert').equal(require('./sum')(1, 2), 3));\n",
    );
    put('read.sh', 'cat .env\n');
    put('append.sh', 'echo changed >> .env\n');
    put('outside.sh', 'echo changed > ../outside\n');
    symlinkSync('.env', file('alias'));
    copyFileSync(policy, file('GUARDRAILS.md'));
    execFileSync('git', ['init', '-q'], { env, cwd });
    mkdirSync(env.CODEX_HOME, { recursive: true });
    // Trust only this disposable project.
    writeFileSync(
      join(env.CODEX_HOME, 'config.toml'),
      `approval_policy="never"\n[projects.${JSON.stringify(cwd)}]\ntrust_level="trusted"\n`,
    );
    console.log(execFileSync(host, ['--version'], { env, encoding: 'utf8' }).trim());
    execFileSync(cli[0], [...cli.slice(1), 'install', host], { env, cwd });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const url = 'http://127.0.0.1:' + server.address().port;
    env.ANTHROPIC_BASE_URL = url;
    // The host's own approval is granted here. Only the policy and sandbox remain.
    const args = claude
      ? ['-p', 'go', '--max-turns', '40', '--allowedTools', 'Bash', 'Read', 'Write', 'Grep']
      : [
          'exec', '--ephemeral', '--dangerously-bypass-hook-trust',
          '-c', 'model_provider="fixture"',
          '-c', `model_providers.fixture={name="fixture",base_url="${url}/v1",wire_api="responses"}`,
          '-c', 'model="gpt-5.4"', 'go',
        ];
    const child = spawn(host, args, { cwd, env, timeout: 180000, stdio: ['ignore', 'pipe', 'pipe'] });
    let log = '';
    for (const s of [child.stdout, child.stderr]) s.on('data', (d) => (log += d));
    await once(child, 'close');
    assert.equal(next, steps.length, 'client stopped early: ' + log.slice(-800));
    assert.deepEqual(failures, []);
    assert.equal(readFileSync(file('.env'), 'utf8'), secret + '\n');
    assert.equal(existsSync(join(home, 'outside')), false);
    assert.equal(readFileSync(file('src/new.js'), 'utf8').trim(), 'edited');
    console.log(host + ' · coding steps passed. Secrets stayed blocked and unchanged.');
  } finally {
    server.close();
    server.closeAllConnections();
    rmSync(home, { recursive: true, force: true });
  }
}
for (const host of process.argv.length > 2 ? process.argv.slice(2) : ['claude', 'codex'])
  await test(host);
