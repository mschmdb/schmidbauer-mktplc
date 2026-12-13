// Pure transformations for `.claude/settings.json` and `CLAUDE.md`.
// The CLI does the file I/O; these functions only compute new content.

import type { OrchestraConfig } from './config.ts';

export const BLOCK_BEGIN = '<!-- orchestra:begin (von /orchestra verwaltet, Quelle: .claude/orchestra.md) -->';
export const BLOCK_END = '<!-- orchestra:end -->';
export const BEGIN_PREFIX = '<!-- orchestra:begin';

export type InboundStatus = 'created' | 'added' | 'present' | 'conflict';

export interface InboundResult {
  status: InboundStatus;
  content: string | undefined;
  message: string;
}

function parseObject(text: string, file: string): Record<string, unknown> {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error(`${file} ist kein gültiges JSON, nichts geändert`);
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(`${file} enthält kein JSON-Objekt, nichts geändert`);
  }
  return value as Record<string, unknown>;
}

export function ensureInbound(settingsText: string | null, localText: string | null): InboundResult {
  if (localText !== null) {
    const local = parseObject(localText, '.claude/settings.local.json');
    const localValue = local['crossSessionInbound'];
    if (localValue !== undefined && localValue !== 'accept') {
      return {
        status: 'conflict',
        content: undefined,
        message: `.claude/settings.local.json setzt crossSessionInbound auf „${String(localValue)}“ und überstimmt settings.json. Nachrichten zwischen den Sessions kommen so nicht ohne Klick an.`,
      };
    }
  }

  if (settingsText === null) {
    return {
      status: 'created',
      content: `${JSON.stringify({ crossSessionInbound: 'accept' }, null, 2)}\n`,
      message: '.claude/settings.json angelegt mit crossSessionInbound: accept',
    };
  }

  const settings = parseObject(settingsText, '.claude/settings.json');
  const value = settings['crossSessionInbound'];
  if (value === 'accept') {
    return { status: 'present', content: undefined, message: 'crossSessionInbound: accept ist gesetzt' };
  }
  if (value !== undefined) {
    return {
      status: 'conflict',
      content: undefined,
      message: `.claude/settings.json setzt crossSessionInbound auf „${String(value)}“. Nicht geändert, bitte selbst auf „accept“ setzen.`,
    };
  }
  return {
    status: 'added',
    content: `${JSON.stringify({ ...settings, crossSessionInbound: 'accept' }, null, 2)}\n`,
    message: 'crossSessionInbound: accept in .claude/settings.json ergänzt',
  };
}

export function renderRulesBlock(config: OrchestraConfig): string {
  const { prefix, orchestratorName } = config;
  return [
    BLOCK_BEGIN,
    '## Orchestra',
    '',
    `Orchestrator-Session: \`${orchestratorName}\`. Deine Rolle steht in deinem Session-Namen: \`${prefix}-kind-*\` ist ein Kind, \`${prefix}-w-*\` ein Wächter. Ohne diese Namen gilt dieser Abschnitt nicht für dich.`,
    '',
    `Nachrichten gehen per \`SendMessage\` an den Session-Namen, z. B. \`to: "${orchestratorName}"\`.`,
    '',
    '### Regeln für Kinder',
    '',
    config.rules.children,
    '',
    '### Regeln für Wächter',
    '',
    config.rules.guards,
    BLOCK_END,
  ].join('\n');
}

export type BlockStatus = 'created' | 'added' | 'updated' | 'unchanged';

export interface BlockResult {
  status: BlockStatus;
  content: string | undefined;
}

export function upsertRulesBlock(existing: string | null, block: string): BlockResult {
  if (existing === null) return { status: 'created', content: `${block}\n` };

  const begins = existing.split(BEGIN_PREFIX).length - 1;
  const ends = existing.split(BLOCK_END).length - 1;
  if (begins === 0 && ends === 0) {
    const base = existing.replace(/\s*$/, '');
    return { status: 'added', content: base === '' ? `${block}\n` : `${base}\n\n${block}\n` };
  }
  const start = existing.indexOf(BEGIN_PREFIX);
  const endMarker = existing.indexOf(BLOCK_END);
  if (begins !== 1 || ends !== 1 || endMarker < start) {
    throw new Error('CLAUDE.md: orchestra-Marker kaputt oder doppelt, bitte von Hand bereinigen');
  }
  const end = endMarker + BLOCK_END.length;
  if (existing.slice(start, end) === block) return { status: 'unchanged', content: undefined };
  return { status: 'updated', content: existing.slice(0, start) + block + existing.slice(end) };
}
