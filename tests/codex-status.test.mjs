import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  mkdtempSync,
  writeFileSync,
  readFileSync,
  realpathSync,
  rmSync,
  readdirSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
const base = readFileSync('GUARDRAILS.md', 'utf8');
const cli = resolve('dist/cli.js');

// Stand-in for Codex status RPC. Only the two read-only requests are accepted.
const stub = `#!/usr/bin/env node
const {createInterface}=require('node:readline');
const {readFileSync}=require('node:fs');
const cwd=process.cwd(),mode=process.env.CASE;
const sourcePath=cwd+'/.codex/hooks.json';
if(process.argv[2]==='sandbox'){
  if (mode==='fail') process.exit(1);
  console.error('cat: .env: Permission denied');console.log('blocked');process.exit(0);
}
const hooks=Object.entries(JSON.parse(readFileSync(sourcePath,'utf8')).hooks).map(([event,groups])=>({
  eventName:event[0].toLowerCase()+event.slice(1),source:'project',sourcePath,handlerType:'command',
  command:groups[0].hooks[0].command,enabled:true,trustStatus:'trusted',
}));
if(mode==='approval') hooks[0].trustStatus='untrusted';
if(mode==='disabled') hooks[1].enabled=false;
if(mode==='modified') hooks[0].trustStatus='modified';
if(mode==='unrelated') hooks[0].sourcePath='/different/.codex/hooks.json';
if(mode==='wrong') hooks[0].command='echo unrelated';
if(mode==='missing') hooks.pop();
if(mode==='duplicate') hooks.push(hooks[0]);
createInterface({input:process.stdin}).on('line',line=>{
  const {id,method,params}=JSON.parse(line);
  if(method==='initialized') return;
  let result;
  if(method==='initialize')result={};
  else if(method==='config/read'&&params.cwd===cwd)result={
    config:{default_permissions:mode==='override'?'other':'guardrails'},
    layers:[{name:{type:'project',dotCodexFolder:cwd+'/.codex'},disabledReason:mode==='inactive'?'disabled':null}]};
  else if(method==='hooks/list'&&params.cwds[0]===cwd)
    result={data:[{cwd,hooks,errors:mode==='errors'?[{message:'do-not-print'}]:[]}]};
  else process.exit(1);
  console.log(mode==='invalid'?'do-not-print':JSON.stringify({id,result}));
});`;
function fixture(t, policy = base) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'codex status ')));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, 'GUARDRAILS.md'), policy);
  writeFileSync(join(dir, 'codex'), stub, { mode: 0o700 });
  const run = (cmd, mode, status) => {
    const r = spawnSync(process.execPath, [cli, cmd, 'codex'], {
      cwd: dir,
      encoding: 'utf8',
      timeout: 20000,
      env: {
        ...process.env,
        PATH: mode === 'absent' ? '/nonexistent' : dir + ':' + process.env.PATH,
        CASE: mode,
      },
    });
    const output = r.stdout + r.stderr;
    assert.equal(r.status, status, output);
    assert.doesNotMatch(output, /do-not-print/);
    assert.equal(
      readdirSync(dir).some((f) => f.startsWith('.guardrails-probe-')),
      false,
    );
    if (status) assert.doesNotMatch(output, /checks passed/);
    return output;
  };
  return run;
}
test('Codex onboarding separates writing files, project trust, hook approval and sandbox results', (t) => {
  const run = fixture(t);
  assert.match(run('verify', 'ok', 1), /install codex first/);
  const installed = run('install', 'absent', 0);
  for (const text of [
    'Protection is unverified',
    'SessionStart',
    'PreToolUse',
    'Review hooks',
    'guardrails verify codex',
    'without a prompt',
  ])
    assert(installed.includes(text));
  assert.match(
    run('verify', 'inactive', 1),
    /Project configuration is inactive/,
  );
  for (const [mode, pattern] of [
    ['approval', /PreToolUse · enabled but approval required/],
    ['modified', /changed, review again/],
    ['disabled', /SessionStart · disabled/],
    ['wrong', /command not loaded/],
    ['duplicate', /command not loaded/],
    ['unrelated', /command not loaded/],
    ['missing', /SessionStart · expected/],
    ['errors', /hook loading errors/],
    ['override', /default profile/],
    ['fail', /Sandbox test failed/],
    ['invalid', /Setup unverified/],
    ['absent', /Setup unverified/],
  ]) {
    const output = run('verify', mode, 1);
    assert.match(output, pattern);
    if (mode === 'approval') assert.match(output, /synthetic .env denied/);
  }
  const ok = run('verify', 'ok', 0);
  assert.match(ok, /SessionStart · trusted and enabled/);
  assert.match(ok, /PreToolUse · trusted and enabled/);
  assert.match(ok, /Default CLI checks passed/);
  assert.match(ok, /Existing chats and overrides are unverified/);
});
test('Codex hook-only and non-probe policies do not claim .env protection', (t) => {
  const run = fixture(
    t,
    base.replace(/  - id: protect-secrets[\s\S]*?(?=  - id: read-source)/, ''),
  );
  assert.doesNotMatch(run('install', 'ok', 0), /SessionStart/);
  assert.match(run('verify', 'ok', 0), /Hooks only/);
  const other = fixture(t, base.replace('"**/.env", ', ''));
  other('install', 'ok', 0);
  assert.match(other('verify', 'ok', 1), /cannot be verified/);
});
