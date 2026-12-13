import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseOrchestra, OrchestraConfigError } from './config.ts';

const VALID = `<!-- Kommentar, zählt nicht -->
# Orchestra

präfix: orch-test
modell-kinder: claude-sonnet-5-5
modell-wächter: claude-haiku-5-5

## Orchestrator-Tick

takt: 15m

Prüfe, ob die Kinder noch arbeiten.
<!-- noch ein Kommentar -->
Frag hängende Kinder nach ihrem Stand.

## Wächter quality

takt: 30m
modell: claude-sonnet-5-5

Prüfe neue Commits mit dem Skill codex-review.

## Waechter zeit

takt: 5m

Hänge die Uhrzeit an zeit.log an.

## Regeln für Kinder

- Melde dich bei Abschluss.

## Regeln für Wächter

- Bearbeite Aufträge zwischen deinen Loop-Läufen.
`;

function errorsOf(text: string): string[] {
  try {
    parseOrchestra(text);
  } catch (error) {
    if (error instanceof OrchestraConfigError) return error.problems;
    throw error;
  }
  assert.fail('expected OrchestraConfigError');
}

test('parses a complete file', () => {
  const config = parseOrchestra(VALID);
  assert.equal(config.prefix, 'orch-test');
  assert.equal(config.orchestratorName, 'orch-test-orchestrator');
  assert.equal(config.modelChildren, 'claude-sonnet-5-5');
  assert.equal(config.modelGuards, 'claude-haiku-5-5');
  assert.equal(config.tick.interval, '15m');
  assert.equal(config.tick.prompt, 'Prüfe, ob die Kinder noch arbeiten.\nFrag hängende Kinder nach ihrem Stand.');
  assert.equal(config.tick.marker, '[orchestra:orch-test-orchestrator]');
  assert.equal(config.guards.length, 2);
  assert.deepEqual(config.rules.children, '- Melde dich bei Abschluss.');
  assert.deepEqual(config.rules.guards, '- Bearbeite Aufträge zwischen deinen Loop-Läufen.');
});

test('builds guard session names, markers and loop commands', () => {
  const [quality, zeit] = parseOrchestra(VALID).guards;
  assert.ok(quality && zeit);
  assert.equal(quality.sessionName, 'orch-test-w-quality');
  assert.equal(quality.marker, '[orchestra:orch-test-w-quality]');
  assert.equal(
    quality.loopCommand,
    '/loop 30m [orchestra:orch-test-w-quality] Prüfe neue Commits mit dem Skill codex-review.',
  );
  assert.equal(quality.model, 'claude-sonnet-5-5');
  assert.equal(zeit.model, 'claude-haiku-5-5', 'falls back to modell-wächter');
});

test('flags codex usage per guard and overall', () => {
  const config = parseOrchestra(VALID);
  assert.equal(config.guards[0]?.usesCodex, true);
  assert.equal(config.guards[1]?.usesCodex, false);
  assert.equal(config.usesCodex, true);
});

test('models are optional', () => {
  const config = parseOrchestra(
    VALID.replace('modell-kinder: claude-sonnet-5-5\n', '')
      .replace('modell-wächter: claude-haiku-5-5\n', '')
      .replace('modell: claude-sonnet-5-5\n', ''),
  );
  assert.equal(config.modelChildren, undefined);
  assert.equal(config.modelGuards, undefined);
  assert.equal(config.guards[0]?.model, undefined);
});

test('accepts ascii spellings of keys', () => {
  const config = parseOrchestra(VALID.replace('präfix:', 'praefix:').replace('modell-wächter:', 'modell-waechter:'));
  assert.equal(config.prefix, 'orch-test');
  assert.equal(config.modelGuards, 'claude-haiku-5-5');
});

test('a file without guards is valid', () => {
  const text = VALID.slice(0, VALID.indexOf('## Wächter quality')) + VALID.slice(VALID.indexOf('## Regeln für Kinder'));
  assert.deepEqual(parseOrchestra(text).guards, []);
});

test('requires prefix, tick and rules', () => {
  const problems = errorsOf('# Orchestra\n');
  assert.ok(problems.some((p) => p.includes('präfix')));
  assert.ok(problems.some((p) => p.includes('Orchestrator-Tick')));
  assert.ok(problems.some((p) => p.includes('Regeln für Kinder')));
  assert.ok(problems.some((p) => p.includes('Regeln für Wächter')));
});

test('rejects an invalid prefix', () => {
  assert.ok(errorsOf(VALID.replace('präfix: orch-test', 'präfix: Orch Test')).some((p) => p.includes('präfix')));
  assert.ok(
    errorsOf(VALID.replace('präfix: orch-test', 'präfix: dreizehn-zeic')).some((p) =>
      p.includes('höchstens'),
    ),
  );
});

test('rejects invalid intervals', () => {
  for (const bad of ['15', '15 min', '0m', '30s', 'abc']) {
    const problems = errorsOf(VALID.replace('takt: 15m', `takt: ${bad}`));
    assert.ok(problems.some((p) => p.includes('takt')), `takt ${bad}`);
  }
});

test('rejects a guard without prompt or interval', () => {
  const noPrompt = VALID.replace('Hänge die Uhrzeit an zeit.log an.\n', '');
  assert.ok(errorsOf(noPrompt).some((p) => p.includes('Wächter zeit') && p.includes('Prompt')));
  const noInterval = VALID.replace('takt: 5m\n', '');
  assert.ok(errorsOf(noInterval).some((p) => p.includes('Wächter zeit') && p.includes('takt')));
});

test('rejects bad and duplicate guard names', () => {
  assert.ok(errorsOf(VALID.replace('## Waechter zeit', '## Wächter Zeit!')).some((p) => p.includes('Name')));
  assert.ok(errorsOf(VALID.replace('## Waechter zeit', '## Wächter quality')).some((p) => p.includes('doppelt')));
});

test('rejects guard names that make the session name longer than 24 characters', () => {
  const problems = errorsOf(VALID.replace('## Waechter zeit', '## Wächter sehr-langer-name'));
  assert.ok(problems.some((p) => p.includes('24')));
});

test('rejects unknown sections and keys', () => {
  assert.ok(errorsOf(VALID + '\n## Sonstiges\n\nText\n').some((p) => p.includes('Sonstiges')));
  assert.ok(errorsOf(VALID.replace('takt: 30m', 'takt: 30m\nfarbe: blau')).some((p) => p.includes('farbe')));
});

test('rejects a section that appears twice', () => {
  assert.ok(errorsOf(VALID + '\n## Regeln für Kinder\n\n- noch mal\n').some((p) => p.includes('doppelt')));
});

test('keeps text after the key block even if it contains a colon', () => {
  const config = parseOrchestra(VALID.replace('Prüfe, ob die Kinder', 'Hinweis: prüfe, ob die Kinder'));
  assert.ok(config.tick.prompt.startsWith('Hinweis: prüfe'));
});

test('comment lines between keys do not end the key block', () => {
  const config = parseOrchestra(VALID.replace('modell-kinder:', '<!-- Modelle:\n     zwei Zeilen -->\nmodell-kinder:'));
  assert.equal(config.modelChildren, 'claude-sonnet-5-5');
  assert.equal(config.modelGuards, 'claude-haiku-5-5');
});

test('rejects loose text before the first section', () => {
  const problems = errorsOf(VALID.replace('modell-kinder:', '\nmodell-kinder:'));
  assert.ok(problems.some((p) => p.includes('vor dem ersten Abschnitt')));
});

test('accepts decomposed umlauts', () => {
  assert.equal(parseOrchestra(VALID.normalize('NFD')).guards.length, 2);
});

test('rejects intervals cron cannot repeat evenly', () => {
  for (const bad of ['7m', '45m', '90m', '5h', '2d']) {
    assert.ok(errorsOf(VALID.replace('takt: 15m', `takt: ${bad}`)).some((p) => p.includes('takt')), bad);
  }
  for (const good of ['1m', '5m', '30m', '2h', '12h', '1d']) {
    assert.equal(parseOrchestra(VALID.replace('takt: 15m', `takt: ${good}`)).tick.interval, good);
  }
});

test('handles CRLF line endings', () => {
  assert.equal(parseOrchestra(VALID.replaceAll('\n', '\r\n')).guards.length, 2);
});
