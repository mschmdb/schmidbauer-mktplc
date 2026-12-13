import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseAgents, statusRows, renderStatusTable } from './status.ts';

const AGENTS = JSON.stringify([
  { id: 'a1', cwd: '/r', kind: 'background', sessionId: 's1', name: 'demo-kind-alt', state: 'done' },
  { pid: 1, cwd: '/r', kind: 'interactive', sessionId: 's2', name: 'demo-orchestrator', status: 'busy' },
  { pid: 2, cwd: '/r', kind: 'interactive', sessionId: 's3', name: 'demo-w-quality', status: 'idle' },
  { pid: 3, cwd: '/r/.claude/worktrees/x', kind: 'interactive', sessionId: 's4', name: 'demo-kind-bmi-1', status: 'idle' },
  { pid: 4, cwd: '/other', kind: 'interactive', sessionId: 's5', name: 'other-kind-x', status: 'idle' },
  { pid: 5, cwd: '/r', kind: 'interactive', sessionId: 's6', status: 'idle' },
]);

test('parseAgents rejects anything that is not an array of sessions', () => {
  assert.throws(() => parseAgents('nope'), /JSON/);
  assert.throws(() => parseAgents('{}'), /Liste/);
  assert.throws(() => parseAgents('[{"name": 1}]'), /Eintrag 0/);
});

test('statusRows keeps only sessions with the prefix and assigns roles', () => {
  const rows = statusRows('demo', parseAgents(AGENTS), ['demo-w-quality', 'demo-orchestrator'], ['demo-w-quality']);
  assert.deepEqual(
    rows.map((row) => [row.name, row.role]),
    [
      ['demo-orchestrator', 'Orchestrator'],
      ['demo-w-quality', 'Wächter'],
      ['demo-kind-bmi-1', 'Kind'],
      ['demo-kind-alt', 'Kind'],
    ],
  );
});

test('statusRows shows state, kind and ListAgents reachability', () => {
  const rows = statusRows('demo', parseAgents(AGENTS), ['demo-w-quality'], []);
  const guard = rows.find((row) => row.name === 'demo-w-quality');
  const oldChild = rows.find((row) => row.name === 'demo-kind-alt');
  assert.equal(guard?.state, 'idle');
  assert.equal(guard?.kind, 'interactive');
  assert.equal(guard?.reachable, true);
  assert.equal(oldChild?.state, 'done');
  assert.equal(oldChild?.reachable, false);
});

test('statusRows adds expected guards that run nowhere', () => {
  const rows = statusRows('demo', parseAgents(AGENTS), [], ['demo-w-quality', 'demo-w-zeit']);
  const missing = rows.find((row) => row.name === 'demo-w-zeit');
  assert.deepEqual(missing, { name: 'demo-w-zeit', role: 'Wächter', kind: '–', state: 'fehlt', reachable: false });
});

test('a name listed only by ListAgents still appears', () => {
  const rows = statusRows('demo', [], ['demo-kind-neu'], []);
  assert.deepEqual(rows, [{ name: 'demo-kind-neu', role: 'Kind', kind: '–', state: 'unbekannt', reachable: true }]);
});

test('renderStatusTable prints a markdown table', () => {
  const table = renderStatusTable(statusRows('demo', parseAgents(AGENTS), ['demo-orchestrator'], []));
  const lines = table.split('\n');
  assert.equal(lines[0], '| Session | Rolle | Art | Zustand | ListAgents |');
  assert.equal(lines[2], '| demo-orchestrator | Orchestrator | interactive | busy | ja |');
});
