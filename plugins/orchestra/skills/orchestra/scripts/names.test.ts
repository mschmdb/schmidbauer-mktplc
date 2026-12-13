import { test } from 'node:test';
import assert from 'node:assert/strict';
import { childSessions, missingGuards } from './names.ts';
import { parseOrchestra, MAX_SESSION_NAME } from './config.ts';

test('a Jira key becomes the lower-case handle', () => {
  const [child] = childSessions('demo', ['BMI-1234'], []);
  assert.deepEqual(child, { task: 'BMI-1234', name: 'demo-kind-bmi-1234', jiraKey: 'BMI-1234', duplicate: false });
});

test('short text becomes a slug with German letters transliterated', () => {
  const [child] = childSessions('demo', ['Maß prüfen'], []);
  assert.equal(child?.name, 'demo-kind-mass-pruefen');
  assert.equal(child?.jiraKey, undefined);
});

test('long text is cut at a word boundary within 24 characters', () => {
  const [child] = childSessions('orch-test', ['Login-Formular barrierefrei machen'], []);
  assert.ok(child);
  assert.ok(child.name.length <= MAX_SESSION_NAME, child.name);
  assert.equal(child.name, 'orch-test-kind-login');
});

test('a long Jira key keeps its number', () => {
  const [child] = childSessions('mein-projekt', ['BMI-1234'], []);
  assert.deepEqual(child, { task: 'BMI-1234', name: 'mein-projekt-kind-1234', jiraKey: 'BMI-1234', duplicate: false });
});

test('a single long word is cut hard', () => {
  const [child] = childSessions('orch-test', ['Donaudampfschifffahrt'], []);
  assert.equal(child?.name, 'orch-test-kind-donaudamp');
});

test('text without letters falls back to "auftrag"', () => {
  const [child] = childSessions('demo', ['!!!'], []);
  assert.equal(child?.name, 'demo-kind-auftrag');
});

test('names stay unique against existing sessions and each other', () => {
  const children = childSessions('demo', ['Fix A', 'fix a', 'Fix-A'], ['demo-kind-fix-a']);
  assert.deepEqual(
    children.map((child) => child.name),
    ['demo-kind-fix-a-2', 'demo-kind-fix-a-3', 'demo-kind-fix-a-4'],
  );
});

test('a numbered name still fits into 24 characters', () => {
  const children = childSessions('orch-test', ['Donaudampfschifffahrt', 'Donaudampfschifffahrt'], []);
  assert.deepEqual(
    children.map((child) => child.name),
    ['orch-test-kind-donaudamp', 'orch-test-kind-donauda-2'],
  );
});

test('a Jira key that already runs or repeats is marked as duplicate', () => {
  const children = childSessions('demo', ['BMI-1', 'bmi-1', 'BMI-2'], ['demo-kind-bmi-2']);
  assert.deepEqual(
    children.map((child) => [child.name, child.duplicate]),
    [
      ['demo-kind-bmi-1', false],
      ['demo-kind-bmi-1', true],
      ['demo-kind-bmi-2', true],
    ],
  );
});

test('rejects empty task lists', () => {
  assert.throws(() => childSessions('demo', [], []), /Auftrag/);
  assert.throws(() => childSessions('demo', ['  '], []), /leer/);
});

const CONFIG = parseOrchestra(`präfix: demo

## Orchestrator-Tick

takt: 15m

Tick.

## Wächter quality

takt: 30m

Prüfe.

## Wächter zeit

takt: 5m

Zeit.

## Regeln für Kinder

- a

## Regeln für Wächter

- b
`);

test('missingGuards returns guards whose session is not listed', () => {
  assert.deepEqual(
    missingGuards(CONFIG, ['demo-w-quality', 'other-w-zeit']).map((guard) => guard.sessionName),
    ['demo-w-zeit'],
  );
  assert.deepEqual(missingGuards(CONFIG, ['demo-w-quality', 'demo-w-zeit']), []);
});
