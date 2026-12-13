import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ensureInbound, renderRulesBlock, upsertRulesBlock, BLOCK_BEGIN, BLOCK_END } from './repo-files.ts';
import { parseOrchestra } from './config.ts';

const CONFIG = parseOrchestra(`präfix: demo

## Orchestrator-Tick

takt: 15m

Prüfe die Kinder.

## Regeln für Kinder

- Melde dich bei Abschluss.

## Regeln für Wächter

- Melde Befunde zurück.
`);

test('ensureInbound creates settings when the file is missing', () => {
  const result = ensureInbound(null, null);
  assert.equal(result.status, 'created');
  assert.deepEqual(JSON.parse(result.content ?? ''), { crossSessionInbound: 'accept' });
});

test('ensureInbound adds the key and keeps other settings', () => {
  const result = ensureInbound('{\n  "permissions": { "allow": ["Bash(ls)"] }\n}\n', null);
  assert.equal(result.status, 'added');
  assert.deepEqual(JSON.parse(result.content ?? ''), {
    permissions: { allow: ['Bash(ls)'] },
    crossSessionInbound: 'accept',
  });
  assert.ok(result.content?.endsWith('}\n'));
});

test('ensureInbound leaves an accepting file untouched', () => {
  const result = ensureInbound('{"crossSessionInbound":"accept"}', null);
  assert.equal(result.status, 'present');
  assert.equal(result.content, undefined);
});

test('ensureInbound reports a conflicting value without changing it', () => {
  const result = ensureInbound('{"crossSessionInbound":"hold"}', null);
  assert.equal(result.status, 'conflict');
  assert.equal(result.content, undefined);
  assert.match(result.message, /hold/);
});

test('ensureInbound warns when settings.local.json refuses', () => {
  const result = ensureInbound('{"crossSessionInbound":"accept"}', '{"crossSessionInbound":"refuse"}');
  assert.equal(result.status, 'conflict');
  assert.match(result.message, /settings\.local\.json/);
});

test('ensureInbound rejects broken JSON without writing', () => {
  assert.throws(() => ensureInbound('{ nope', null), /settings\.json/);
  assert.throws(() => ensureInbound('[1, 2]', null), /settings\.json/);
});

test('renderRulesBlock names orchestrator, roles and rules', () => {
  const block = renderRulesBlock(CONFIG);
  assert.ok(block.startsWith(BLOCK_BEGIN));
  assert.ok(block.endsWith(BLOCK_END));
  assert.match(block, /`demo-orchestrator`/);
  assert.match(block, /`demo-kind-\*`/);
  assert.match(block, /`demo-w-\*`/);
  assert.match(block, /- Melde dich bei Abschluss\./);
  assert.match(block, /- Melde Befunde zurück\./);
});

test('upsertRulesBlock creates CLAUDE.md content when missing', () => {
  const result = upsertRulesBlock(null, renderRulesBlock(CONFIG));
  assert.equal(result.status, 'created');
  assert.ok(result.content?.includes(BLOCK_BEGIN));
  assert.ok(result.content?.endsWith('\n'));
});

test('upsertRulesBlock appends to an existing file once', () => {
  const block = renderRulesBlock(CONFIG);
  const first = upsertRulesBlock('# Projekt\n\nText.\n', block);
  assert.equal(first.status, 'added');
  assert.ok(first.content?.startsWith('# Projekt\n\nText.\n\n'));
  const second = upsertRulesBlock(first.content ?? '', block);
  assert.equal(second.status, 'unchanged');
  assert.equal(second.content, undefined);
});

test('upsertRulesBlock replaces an outdated block in place', () => {
  const old = `# Projekt\n\n${BLOCK_BEGIN}\nalt\n${BLOCK_END}\n\n## Danach\n`;
  const result = upsertRulesBlock(old, renderRulesBlock(CONFIG));
  assert.equal(result.status, 'updated');
  assert.ok(result.content?.startsWith('# Projekt\n\n'));
  assert.ok(result.content?.endsWith(`${BLOCK_END}\n\n## Danach\n`));
  assert.equal(result.content?.split(BLOCK_BEGIN).length, 2);
});

test('upsertRulesBlock refuses broken markers', () => {
  assert.throws(() => upsertRulesBlock(`${BLOCK_BEGIN}\nohne Ende\n`, renderRulesBlock(CONFIG)), /Marker/);
  assert.throws(
    () => upsertRulesBlock(`${BLOCK_BEGIN}\na\n${BLOCK_END}\n${BLOCK_BEGIN}\nb\n${BLOCK_END}\n`, renderRulesBlock(CONFIG)),
    /Marker/,
  );
});
