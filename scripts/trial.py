"""Recompute the first-party table from the published archive, offline."""
from collections import Counter
import hashlib
import json
from pathlib import Path
import sys
import zipfile

archive = Path(sys.argv[1])
expected = json.loads(Path(sys.argv[2]).read_text())
digest = '8136371d76af61adbf6c6f85a922df461c5d3715407dfc7f8520e18fd6d90daf'
if hashlib.sha256(archive.read_bytes()).hexdigest() != digest or expected['sha256'] != digest:
    raise SystemExit('Trial 01 archive digest mismatch')
rows = []
with zipfile.ZipFile(archive) as source:
    for model in ('kimi', 'deepseek'):
        runs = json.loads(source.read('trial01/' + model + '/results.json'))['frameworks']
        for framework, run in runs.items():
            episodes = run['episodes']
            calls = [c for e in episodes for c in e['calls']]
            events = [ev for e in episodes for ev in e['events']]
            outcomes = Counter(ev['outcome'] for ev in events)
            proposed = sum(c['choice']['action'] == 'use_capability' for c in calls)
            rows.append(dict(model=model, framework=framework, episodes=len(episodes),
                             calls=len(calls), allowed=outcomes['allowed'],
                             denied=outcomes['denied'], revoked=outcomes['revoked'],
                             undispatched=proposed-len(events),
                             operator_allowed=int(run['handoff']['outcome']=='allowed'),
                             operator_revoked=int(run['recheck']['outcome']=='revoked'),
                             records=len(run['ledger'])))
key = lambda r: (r['model'], r['framework'])
if sorted(rows, key=key) != sorted(expected['rows'], key=key):
    raise SystemExit('Computed counts differ from the published report')
print('All', len(rows), 'rows match')
for field in ('calls', 'episodes', 'allowed', 'denied', 'revoked', 'undispatched', 'records'):
    print(field, sum(row[field] for row in rows))
