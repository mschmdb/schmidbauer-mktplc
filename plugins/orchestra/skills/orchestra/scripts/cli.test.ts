import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const CLI = join(HERE, 'cli.ts');
const TEMPLATE = join(HERE, '..', 'references', 'orchestra-template.md');

function repoWithTemplate(): string {
  const repo = mkdtempSync(join(tmpdir(), 'orchestra-test-'));
  mkdirSync(join(repo, '.claude'));
  copyFileSync(TEMPLATE, join(repo, '.claude', 'orchestra.md'));
  return repo;
}

function cli(repo: string, args: string[], input = ''): { code: number | null; out: string; err: string } {
  const result = spawnSync(process.execPath, [CLI, args[0] ?? '', '--repo', repo, ...args.slice(1)], {
    input,
    encoding: 'utf8',
  });
  return { code: result.status, out: result.stdout, err: result.stderr };
}

test('the shipped template is a valid orchestra.md', () => {
  const { code, out, err } = cli(repoWithTemplate(), ['config']);
  assert.equal(code, 0, err);
  const config = JSON.parse(out) as {
    prefix: string;
    modelChildren?: string;
    modelGuards?: string;
    guards: { sessionName: string }[];
    usesCodex: boolean;
  };
  assert.equal(config.prefix, 'mein-repo');
  assert.equal(config.modelChildren, 'claude-sonnet-5-5');
  assert.equal(config.modelGuards, 'claude-sonnet-5-5');
  assert.deepEqual(config.guards.map((guard) => guard.sessionName), ['mein-repo-w-quality']);
  assert.equal(config.usesCodex, true);
});

test('config exits 3 without orchestra.md', () => {
  const repo = mkdtempSync(join(tmpdir(), 'orchestra-test-'));
  assert.equal(cli(repo, ['config']).code, 3);
});

test('config exits 1 and lists problems for an invalid file', () => {
  const repo = repoWithTemplate();
  writeFileSync(join(repo, '.claude', 'orchestra.md'), '# Orchestra\n');
  const { code, err } = cli(repo, ['config']);
  assert.equal(code, 1);
  assert.match(err, /präfix fehlt/);
});

test('settings is idempotent', () => {
  const repo = repoWithTemplate();
  assert.equal(JSON.parse(cli(repo, ['settings']).out).status, 'created');
  assert.equal(JSON.parse(cli(repo, ['settings']).out).status, 'present');
  assert.deepEqual(JSON.parse(readFileSync(join(repo, '.claude', 'settings.json'), 'utf8')), {
    crossSessionInbound: 'accept',
  });
});

test('rules writes the block once and reports old rule lines', () => {
  const repo = repoWithTemplate();
  writeFileSync(join(repo, 'CLAUDE.md'), '# Repo\n\n- Kinder melden sich per SendMessage beim orchestrator.\n');
  const first = JSON.parse(cli(repo, ['rules']).out) as { status: string; possibleDuplicates: string[] };
  assert.equal(first.status, 'added');
  assert.deepEqual(first.possibleDuplicates, ['- Kinder melden sich per SendMessage beim orchestrator.']);
  const second = JSON.parse(cli(repo, ['rules']).out) as { status: string };
  assert.equal(second.status, 'unchanged');
  assert.equal(readFileSync(join(repo, 'CLAUDE.md'), 'utf8').split('orchestra:begin').length, 2);
});

test('guards lists only guards missing from --have', () => {
  const repo = repoWithTemplate();
  const missing = JSON.parse(cli(repo, ['guards', '--have', 'x,y']).out) as { loopCommand: string }[];
  assert.equal(missing.length, 1);
  assert.match(missing[0]?.loopCommand ?? '', /^\/loop 30m \[orchestra:mein-repo-w-quality\] /);
  assert.deepEqual(JSON.parse(cli(repo, ['guards', '--have', 'mein-repo-w-quality']).out), []);
});

test('children names each task', () => {
  const repo = repoWithTemplate();
  const { code, out, err } = cli(repo, ['children', '--have', 'mein-repo-kind-bmi-12', '--', 'BMI-12', 'Login fixen']);
  assert.equal(code, 0, err);
  assert.deepEqual(
    (JSON.parse(out) as { name: string; duplicate: boolean }[]).map((child) => [child.name, child.duplicate]),
    [
      ['mein-repo-kind-bmi-12', true],
      ['mein-repo-kind-login', false],
    ],
  );
});

test('status reads claude agents JSON from stdin', () => {
  const repo = repoWithTemplate();
  const agents = JSON.stringify([{ kind: 'interactive', name: 'mein-repo-orchestrator', status: 'busy' }]);
  const { code, out } = cli(repo, ['status', '--have', 'mein-repo-orchestrator'], agents);
  assert.equal(code, 0);
  assert.match(out, /\| mein-repo-orchestrator \| Orchestrator \| interactive \| busy \| ja \|/);
  assert.match(out, /\| mein-repo-w-quality \| Wächter \| – \| fehlt \| nein \|/);
});

test('an empty --have value means no sessions', () => {
  const repo = repoWithTemplate();
  const { code, out } = cli(repo, ['guards', '--have', '']);
  assert.equal(code, 0);
  assert.equal((JSON.parse(out) as unknown[]).length, 1);
});

test('unknown commands and arguments exit 2', () => {
  const repo = repoWithTemplate();
  assert.equal(cli(repo, ['nope']).code, 2);
  assert.equal(cli(repo, ['config', '--wat']).code, 2);
});
