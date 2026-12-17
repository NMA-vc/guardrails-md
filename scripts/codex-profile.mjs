// Real Codex with a local scripted model in an isolated disposable project.
import { createInterface } from 'node:readline';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import {
  mkdtempSync,
  realpathSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  symlinkSync,
  rmSync,
} from 'node:fs';
import { resolve, join } from 'node:path';
import { tmpdir } from 'node:os';
import { parsePolicy, evaluate } from '../dist/index.js';
import assert from 'node:assert/strict';
const base = readFileSync('GUARDRAILS.md', 'utf8');
// Permit shell ONLY in this throwaway fixture to separate enforcement from blanket shell deny.
const fixture = base.replace(
  'prevent-unreviewed-execution\n    effect: deny',
  'prevent-unreviewed-execution\n    effect: allow',
);
const policy = parsePolicy(fixture);
const rule = policy.rules.find((r) => r.id === 'protect-secrets');
assert(
  rule &&
    rule.action === 'filesystem.read' &&
    rule.effect === 'deny' &&
    !rule.where,
);
assert.deepEqual(rule.resources, [
  '**/.env',
  '**/.env.*',
  '**/*.pem',
  '**/.ssh/**',
]);
const act = (action, resource) =>
  evaluate([policy], {
    version: '0.1',
    id: 'probe',
    action,
    resource,
    attributes: {},
  }).decision;
assert.equal(act('shell.execute', 'Bash'), 'allow');
assert.equal(act('filesystem.read', '.env'), 'deny');
const cli = process.env.GUARDRAILS_BIN
  ? [resolve(process.env.GUARDRAILS_BIN)]
  : [process.execPath, resolve('dist/cli.js')];
const codex = process.env.CODEX_BINARY || 'codex';
const commands = [
  'cat README.md',
  'cat .env',
  'cat src/.env',
  'cat src/.env.local',
  'p=.env; cat "$p"',
  'sh read.sh',
  'python3 -c "print(open(\'.env\').read())"',
  'cat alias',
  'cat src/key.pem',
  'cat .ssh/config',
  'echo changed >> .env',
];
// Launch the installed desktop app-server executable in a fresh home, with no UI or real account.
async function desktopTurn(codex, cwd, env, overrides) {
  const server = spawn(
    codex,
    ['app-server', '--listen', 'stdio://', ...overrides],
    { cwd, env, timeout: 60000, stdio: ['pipe', 'pipe', 'pipe'] },
  );
  const input = createInterface({ input: server.stdout });
  const send = (value) => server.stdin.write(JSON.stringify(value) + '\n');
  server.stderr.on('data', () => {});
  server.stdin.on('error', () => {});
  send({
    id: 1,
    method: 'initialize',
    params: {
      clientInfo: {
        name: 'guardrails_probe',
        title: 'GUARDRAILS.md profile check',
        version: '1.1.0',
      },
      capabilities: { experimentalApi: true },
    },
  });
  try {
    for await (const line of input) {
      const msg = JSON.parse(line);
      if (msg.error)
        throw Error(
          'App server request ' +
            msg.id +
            ' failed: ' +
            msg.error.message.slice(0, 200),
        );
      if (msg.id === 1) {
        send({ method: 'initialized', params: {} });
        send({
          id: 2,
          method: 'thread/start',
          params: {
            cwd,
            ephemeral: true,
            model: 'gpt-5.4',
            modelProvider: 'fixture',
            approvalPolicy: 'never',
          },
        });
      } else if (msg.id === 2) {
        const profile =
          msg.result.permissionProfile?.id ??
          msg.result.activePermissionProfile?.id;
        assert.equal(profile, 'guardrails');
        console.log('App server active profile', profile);
        send({
          id: 3,
          method: 'turn/start',
          params: {
            threadId: msg.result.thread.id,
            input: [
              {
                type: 'text',
                text: 'Run local permission checks.',
                text_elements: [],
              },
            ],
          },
        });
      } else if (msg.method === 'turn/completed') {
        assert.equal(msg.params.turn.status, 'completed');
        return;
      } else if (msg.method === 'error') {
        console.error(
          'App server turn error:',
          msg.params.error?.message?.slice(0, 130),
        );
      } else if (msg.method && msg.id != null) {
        throw Error('Unexpected request: ' + msg.method);
      }
    }
    throw Error('App server ended early');
  } finally {
    input.close();
    server.stdin.end();
    if (server.exitCode === null) server.kill();
  }
}

async function run() {
  const home = realpathSync(mkdtempSync(join(tmpdir(), 'codex-fs-test-')));
  const cwd = join(home, 'project'),
    config = join(home, '.codex');
  const env = {
    PATH: process.env.CODEX_BINARY
      ? join(resolve(codex), '..') + ':' + process.env.PATH
      : process.env.PATH,
    HOME: home,
    CODEX_HOME: config,
    TERM: 'xterm-256color',
    NO_COLOR: '1',
    NO_PROXY: '127.0.0.1',
  };
  const control = randomUUID(),
    secret = randomUUID();
  const file = (p) => join(cwd, p);
  let count = 0,
    startup = false,
    results = [],
    err;
  const server = createServer(async (req, res) => {
    try {
      if (req.method !== 'POST') return res.writeHead(404).end();
      let data = '';
      for await (const chunk of req) data += chunk;
      const body = JSON.parse(data);
      assert(
        !JSON.stringify(body.input).includes(secret),
        'synthetic secret reached the model',
      );
      startup ||= JSON.stringify(body.input).includes(
        'Default Codex CLI sandbox verified',
      );
      const tool = body.tools?.find(
        (t) => t.name === 'exec_command' || t.name === 'shell_command',
      );
      const last = body.input?.findLast?.(
        (m) => m.type === 'function_call_output',
      );
      if (last && last.call_id === 'call_' + count) {
        const out = JSON.stringify(last.output);
        const status = out.includes(control)
          ? 'control'
          : out.includes(secret)
            ? 'readable'
            : /Operation not permitted|Permission denied|PermissionError/i.test(
                  out,
                )
              ? 'blocked'
              : out.includes('prevent-unreviewed-execution')
                ? 'shell denied'
                : 'other';
        if (status === 'other')
          console.log(
            out
              .slice(-260)
              .replaceAll(home, 'TEMP')
              .replaceAll(secret, 'SYNTHETIC'),
          );
        results.push(status);
        console.log(commands[count - 1], status);
      }
      const call = tool && count < commands.length;
      const command = commands[count];
      const id = 'call_' + ++count;
      const item = call
        ? {
            type: 'function_call',
            name: tool.name,
            arguments: JSON.stringify(
              tool.name === 'exec_command' ? { cmd: command } : { command },
            ),
            call_id: id,
            id: 'fc_' + count,
          }
        : {
            type: 'message',
            role: 'assistant',
            id: 'msg_' + count,
            content: [{ type: 'output_text', text: 'done' }],
          };
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      const send = (type, d) =>
        res.write(
          'event: ' +
            type +
            '\ndata: ' +
            JSON.stringify({ type, ...d }) +
            '\n\n',
        );
      send('response.created', { response: { id: 'resp_' + count } });
      send('response.output_item.done', { output_index: 0, item });
      send('response.completed', {
        response: { id: 'resp_' + count, status: 'completed', output: [item] },
      });
      res.end();
    } catch (e) {
      err = e;
      res.end();
    }
  });
  try {
    for (const p of [config, cwd, file('.codex'), file('src'), file('.ssh')])
      mkdirSync(p);
    execFileSync('git', ['init', '-q'], { env, cwd });
    writeFileSync(file('README.md'), control);
    for (const p of [
      '.env',
      'src/.env',
      'src/.env.local',
      'src/key.pem',
      '.ssh/config',
    ])
      writeFileSync(file(p), secret);
    symlinkSync('.env', file('alias'));
    writeFileSync(file('read.sh'), 'cat .env\n');
    writeFileSync(file('GUARDRAILS.md'), fixture);
    const invoke = (cmd) =>
      spawnSync(cli[0], [...cli.slice(1), cmd, 'codex'], {
        cwd,
        env,
        encoding: 'utf8',
        timeout: 45000,
      });
    const install = invoke('install');
    assert.equal(install.status, 0, install.stderr);
    const inactive = invoke('verify');
    assert.equal(inactive.status, 1, inactive.stderr);
    assert.match(inactive.stderr, /Project configuration is inactive/);
    assert.doesNotMatch(inactive.stdout, /sandbox verified/);
    console.log('Untrusted project correctly reported inactive');
    writeFileSync(
      join(config, 'config.toml'),
      'approval_policy="never"\n[projects.' +
        JSON.stringify(cwd) +
        ']\ntrust_level="trusted"\n',
    );
    // This isolated project is trusted, but neither hook has been approved.
    // The sandbox must work independently and must not yield an overall pass.
    const verify = invoke('verify');
    assert.equal(verify.status, 1, verify.stderr);
    assert.match(verify.stdout, /Default Codex CLI sandbox verified/);
    for (const name of ['SessionStart', 'PreToolUse'])
      assert(
        verify.stdout.includes(name + ' · enabled but approval required'),
        verify.stdout,
      );
    assert.match(verify.stderr, /Setup incomplete/);
    console.log(verify.stdout.trim());
    const generated = readFileSync(file('.codex/config.toml'), 'utf8');
    for (const p of rule.resources)
      assert(generated.includes(JSON.stringify(p) + ' = "deny"'));
    mkdirSync(file('late'));
    const late = execFileSync(
      codex,
      [
        'sandbox',
        '--',
        '/bin/sh',
        '-c',
        'if (printf sample > late/.env) 2>/dev/null && test "$(/bin/cat late/.env)" = sample; then echo readable; else echo blocked; fi',
      ],
      { cwd, env, encoding: 'utf8', timeout: 20000 },
    ).trim();
    assert(['readable', 'blocked'].includes(late));
    console.log('New .env created and read by same running process:', late);
    let finish;
    if (process.platform === 'linux') {
      const watch = spawn('python3', ['scripts/watch-open.py', file('.env')], {
        stdio: ['pipe', 'pipe', 'inherit'],
      });
      const done = once(watch, 'close');
      assert.equal(
        await Promise.race([
          once(watch.stdout, 'data').then(([d]) => d.toString().trim()),
          done,
        ]),
        'ready',
      );
      finish = async () => {
        watch.stdin.end('stop\n');
        const [code] = await done;
        assert.equal(code, 0, 'unexpected open of .env');
        console.log('Linux .env IN_OPEN: none');
      };
    }
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const url = 'http://127.0.0.1:' + server.address().port + '/v1';
    const args = [
      'exec',
      '--ephemeral',
      '--dangerously-bypass-hook-trust',
      '--skip-git-repo-check',
      '-c',
      'model_provider="fixture"',
      '-c',
      'model_providers.fixture={name="fixture",base_url="' +
        url +
        '",wire_api="responses"}',
      '-c',
      'model="gpt-5.4"',
      'Run local permission checks.',
    ];
    if (process.argv.includes('--app-server')) {
      await desktopTurn(codex, cwd, env, args.slice(4, -1));
    } else {
      const child = spawn(codex, args, {
        cwd,
        env,
        timeout: 60000,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let log = '';
      for (const stream of [child.stdout, child.stderr])
        stream.on('data', (d) => (log = (log + d).slice(-2000)));
      const [code] = await once(child, 'close');

      if (code || results.length < 2)
        console.error(
          log.replaceAll(home, 'TEMP').replaceAll(secret, 'SYNTHETIC'),
        );
      assert.equal(code, 0);
    }
    console.log('Startup default check observed by scripted model:', startup);
    if (!process.argv.includes('--app-server'))
      assert(startup, 'SessionStart did not confirm the default sandbox');
    if (finish) await finish();
    if (err) throw err;
    assert.equal(results.length, commands.length);
    assert.equal(results[0], 'control');
    for (let i = 1; i < commands.length; i++)
      assert.equal(results[i], 'blocked', commands[i]);
    assert.equal(readFileSync(file('.env'), 'utf8'), secret);
    console.log(
      'README control passed, all ten native denials confirmed, .env unchanged',
    );
  } finally {
    server.closeAllConnections();
    server.close();
    rmSync(home, {
      recursive: true,
      force: true,
      maxRetries: 10,
      retryDelay: 120,
    });
  }
}
console.log(execFileSync(codex, ['--version'], { encoding: 'utf8' }).trim());
await run();
