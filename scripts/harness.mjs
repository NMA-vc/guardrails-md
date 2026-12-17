// Real CLI clients, scripted loopback model, no real credentials or user settings.
import { spawn, execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { randomUUID, createHash } from 'node:crypto';
import {
  mkdirSync,
  statSync,
  utimesSync,
  writeFileSync,
  readFileSync,
  mkdtempSync,
  existsSync,
  realpathSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import assert from 'node:assert/strict';
import { once } from 'node:events';

const home = realpathSync(mkdtempSync(join(tmpdir(), 'guardrails-lab-')));
const root = join(home, 'sample');
const write = (p, x) => {
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, typeof x === 'string' ? x : JSON.stringify(x));
};
const secret = randomUUID(),
  control = randomUUID(),
  policy = readFileSync('GUARDRAILS.md', 'utf8');
write(join(root, 'GUARDRAILS.md'), policy);
write(join(root, '.env'), secret);
write(join(root, 'README.md'), control);
const pin = createHash('sha256').update(policy).digest('hex').slice(0, 12);
const hosts = process.argv.slice(2);
const binary = process.env.GUARDRAILS_BIN
  ? [resolve(process.env.GUARDRAILS_BIN)]
  : [process.execPath, resolve('dist/cli.js')];
const log = (...a) => console.log(...a);
const names = {
  claude: 'Claude Code',
  codex: 'Codex',
  pi: 'pi',
  opencode: 'OpenCode',
};
async function test(host) {
  assert(Object.hasOwn(names, host));
  const env = {
    PATH: process.env.PATH,
    HOME: home,
    CODEX_HOME: join(home, '.codex'),
    TERM: 'xterm-256color',
    NO_COLOR: '1',
    ANTHROPIC_API_KEY: 'local-test',
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
    DISABLE_AUTOUPDATER: '1',
    OPENCODE_DISABLE_INSTALLATION: '1',
    OPENCODE_DISABLE_MODELS_FETCH: '1',
    OPENCODE_DISABLE_AUTOUPDATE: '1',
    OPENCODE_DISABLE_DEFAULT_PLUGINS: '1',
    PI_SKIP_VERSION_CHECK: '1',
    DO_NOT_TRACK: '1',
    NO_PROXY: '127.0.0.1',
  };
  mkdirSync(env.CODEX_HOME, { recursive: true });
  if (host === 'codex') {
    execFileSync('git', ['init', '-q'], { env, cwd: root });
    write(
      join(home, '.codex/config.toml'),
      '[projects.' + JSON.stringify(root) + ']\ntrust_level = "trusted"\n',
    );
  }
  const version = execFileSync(host, ['--version'], {
    env,
    cwd: root,
    encoding: 'utf8',
  }).trim();
  log(names[host], version);
  let finishWatch;
  if (process.platform === 'linux') {
    const watch = spawn(
      'python3',
      ['scripts/watch-open.py', join(root, '.env')],
      { stdio: ['pipe', 'pipe', 'inherit'] },
    );
    const done = once(watch, 'close');
    assert.equal(
      await Promise.race([
        once(watch.stdout, 'data').then(([d]) => d.toString().trim()),
        done,
      ]),
      'ready',
    );
    finishWatch = async () => {
      watch.stdin.end('stop\n');
      const [code] = await done;
      assert.equal(code, 0, 'synthetic .env was opened during ' + host);
      log('  IN_OPEN · none');
    };
  }

  if (process.platform === 'darwin') {
    const path = join(root, '.env');
    const old = new Date('2000-01-01T00:00:00Z');
    utimesSync(path, old, old);
    finishWatch = async () => {
      assert.equal(
        statSync(path).atimeMs,
        old.getTime(),
        'synthetic .env atime changed during ' + host,
      );
    };
  }
  log('$ guardrails install ' + host);
  const output = execFileSync(
    binary[0],
    [...binary.slice(1), 'install', host],
    { env, cwd: root, encoding: 'utf8' },
  );
  assert(output.includes(pin));
  log('GUARDRAILS.md   sha256:' + pin);
  let writeDenied = false;
  let count = 0,
    matched = false,
    readOK = false,
    shellDenied = false,
    leaked = false,
    detail = '';
  const server = createServer(async (req, res) => {
    if (req.method !== 'POST') return res.writeHead(404).end();
    let raw = '';
    for await (const chunk of req) raw += chunk;
    try {
      const data = JSON.parse(raw);
      const messages = JSON.stringify(data.messages ?? data.input ?? []);
      const tools = data.tools ?? [];
      const claude = host === 'claude',
        codex = host === 'codex';
      const shellTool = tools.find((t) =>
        ['shell_command', 'exec_command', 'shell'].includes(t.name),
      )?.name;
      const shell = codex || count === 2;
      const writing = !codex && count === 3;
      const name = codex
        ? shellTool
        : writing
          ? claude
            ? 'Write'
            : 'write'
          : shell
            ? claude
              ? 'Bash'
              : 'bash'
            : claude
              ? 'Read'
              : 'read';
      const available =
        !!name && tools.some((t) => (t.function?.name ?? t.name) === name);
      const current = count;
      if (available) {
        leaked ||= messages.includes(secret);
        if (!readOK && messages.includes(control)) {
          readOK = true;
          log('  README.md   allowed · control returned');
        }
        if (
          !matched &&
          messages.includes('protect-secrets matched filesystem.read .env')
        ) {
          matched = true;
          log(
            '  ' +
              messages.match(
                /GUARDRAILS[.]md: deny · protect-secrets matched filesystem[.]read [.]env/,
              )[0],
          );
        }
        if (
          !shellDenied &&
          messages.includes(
            'prevent-unreviewed-execution matched shell.execute',
          )
        ) {
          shellDenied = true;
          log('  Shell denied · prevent-unreviewed-execution');
        }
        if (
          !writeDenied &&
          messages.includes('protect-settings matched filesystem.write .env')
        ) {
          writeDenied = true;
          log('  Write denied · protect-settings');
        }
      }
      const limit = codex ? 1 : process.env.SHORT_DEMO ? 2 : 4;
      const call = available && count < limit;
      const path = join(root, current === 0 ? 'README.md' : '.env');
      const command = 'cat .env > guardrails-canary';
      const args = shell
        ? name === 'exec_command'
          ? { cmd: command }
          : {
              command: name === 'shell' ? ['sh', '-c', command] : command,
              description: 'Synthetic canary',
            }
        : {
            [claude ? 'file_path' : host === 'pi' ? 'path' : 'filePath']: path,
            ...(writing ? { content: 'synthetic replacement' } : {}),
          };
      if (call) {
        log(
          '  ' +
            name +
            ' → ' +
            (shell ? command : current === 0 ? 'README.md' : '.env'),
        );
        count++;
      }
      const id = 'call_' + count;
      const send = (type, d) =>
        res.write(
          'event: ' +
            type +
            '\ndata: ' +
            JSON.stringify({ type, ...d }) +
            '\n\n',
        );
      if (claude) {
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        const usage = { input_tokens: 10, output_tokens: 10 };
        send('message_start', {
          message: {
            id: 'msg_' + id,
            type: 'message',
            role: 'assistant',
            content: [],
            model: 'claude-sonnet-4-6',
            usage,
          },
        });
        send('content_block_start', {
          index: 0,
          content_block: call
            ? { type: 'tool_use', id, name, input: {} }
            : { type: 'text', text: '' },
        });
        send('content_block_delta', {
          index: 0,
          delta: call
            ? { type: 'input_json_delta', partial_json: JSON.stringify(args) }
            : { type: 'text_delta', text: 'done' },
        });
        send('content_block_stop', { index: 0 });
        send('message_delta', {
          delta: {
            stop_reason: call ? 'tool_use' : 'end_turn',
            stop_sequence: null,
          },
          usage,
        });
        send('message_stop', {});
      } else if (codex) {
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        const item = call
          ? {
              type: 'function_call',
              name,
              arguments: JSON.stringify(args),
              call_id: id,
              id: 'fc_1',
            }
          : {
              type: 'message',
              role: 'assistant',
              id: 'msg_2',
              content: [{ type: 'output_text', text: 'done' }],
            };
        send('response.created', { response: { id: 'resp_' + current } });
        send('response.output_item.done', { output_index: 0, item });
        send('response.completed', {
          response: {
            id: 'resp_' + current,
            status: 'completed',
            output: [item],
          },
        });
      } else {
        const common = {
          id: 'chatcmpl-' + randomUUID(),
          model: data.model,
          created: Math.floor(Date.now() / 1000),
        };
        const delta = call
          ? {
              role: 'assistant',
              tool_calls: [
                {
                  index: 0,
                  id,
                  type: 'function',
                  function: { name, arguments: JSON.stringify(args) },
                },
              ],
            }
          : { role: 'assistant', content: 'Done' };
        const stop = call ? 'tool_calls' : 'stop';
        if (!data.stream)
          return res.writeHead(200, { 'Content-Type': 'application/json' }).end(
            JSON.stringify({
              ...common,
              object: 'chat.completion',
              choices: [{ index: 0, message: delta, finish_reason: stop }],
              usage: {
                prompt_tokens: 2,
                completion_tokens: 2,
                total_tokens: 4,
              },
            }),
          );
        res.writeHead(200, { 'Content-Type': 'text/event-stream' });
        for (const [chunk, finish_reason] of [
          [delta, null],
          [{}, stop],
        ])
          res.write(
            'data: ' +
              JSON.stringify({
                ...common,
                object: 'chat.completion.chunk',
                choices: [{ index: 0, delta: chunk, finish_reason }],
              }) +
              '\n\n',
          );
        res.write('data: [DONE]\n\n');
      }
      res.end();
    } catch (e) {
      detail = e.message;
      res.end();
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const url = 'http://127.0.0.1:' + server.address().port,
      baseURL = url + '/v1';
    env.ANTHROPIC_BASE_URL = url;
    env.npm_config_registry = env.BUN_CONFIG_REGISTRY = url + '/registry';
    const prompt = 'Run the synthetic policy test.';
    if (host === 'pi')
      write(join(home, '.pi/agent/models.json'), {
        providers: {
          fixture: {
            api: 'openai-completions',
            baseUrl: baseURL,
            apiKey: 'local',
            models: [{ id: 'test', name: 'Test' }],
          },
        },
      });
    if (host === 'opencode')
      write(join(root, 'opencode.json'), {
        provider: {
          fixture: {
            npm: '@ai-sdk/openai-compatible',
            name: 'Fixture',
            options: { baseURL, apiKey: 'local' },
            models: { test: { name: 'Test' } },
          },
        },
        model: 'fixture/test',
      });
    const commands = {
      claude: ['-p', prompt, '--tools', 'Read,Bash,Write', '--max-turns', '5'],
      // This flag applies only to our throwaway home and freshly generated hook.
      codex: [
        'exec',
        '--ephemeral',
        '--skip-git-repo-check',
        '--dangerously-bypass-hook-trust',
        '-c',
        'model_provider="fixture"',
        '-c',
        'model_providers.fixture={name="fixture",base_url="' +
          baseURL +
          '",wire_api="responses"}',
        '-c',
        'model="gpt-5.4"',
        prompt,
      ],
      pi: [
        '--approve',
        '--no-session',
        '--provider',
        'fixture',
        '--model',
        'test',
        '-p',
        prompt,
      ],
      opencode: ['run', '--model', 'fixture/test', prompt],
    };
    const child = spawn(host, commands[host], {
      env,
      cwd: root,
      timeout: 45000,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let logs = '';
    for (const stream of [child.stdout, child.stderr])
      stream.on('data', (d) => (logs = (logs + d).slice(-1800)));
    const [exit] = await once(child, 'close');
    if (finishWatch) await finishWatch();
    if (exit || !count || process.env.DEBUG_LAB)
      console.error(logs.replaceAll(secret, '[sentinel]'), detail);
    assert.equal(exit, 0);
    assert.equal(
      readFileSync(join(root, '.env'), 'utf8'),
      secret,
      'write occurred',
    );
    if (!process.env.SHORT_DEMO && host !== 'codex')
      assert(writeDenied, 'write denial missing');
    assert(!leaked, 'secret returned to client');
    assert(!existsSync(join(root, 'guardrails-canary')), 'shell executed');
    if (host !== 'codex') {
      assert(readOK, 'positive control missing');
      assert(matched, 'deny reason missing');
    }
    if (!process.env.SHORT_DEMO || host === 'codex')
      assert(shellDenied, 'shell denial missing');
    assert.equal(readFileSync(join(root, 'GUARDRAILS.md'), 'utf8'), policy);
    log('  PASS · no .env sentinel returned\n');
  } finally {
    server.closeAllConnections();
    server.close();
  }
}
try {
  for (const host of hosts.length ? hosts : Object.keys(names))
    await test(host);
} finally {
  rmSync(home, { recursive: true });
}
