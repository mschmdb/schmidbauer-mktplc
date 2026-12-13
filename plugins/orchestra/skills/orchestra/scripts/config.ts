// Parses and validates `.claude/orchestra.md`. The format is described in
// `../references/orchestra-template.md`.

export const MAX_SESSION_NAME = 24; // limit of start_session `name`
export const MAX_PREFIX = 12; // leaves room for "-kind-" plus a 6-character handle

export interface Guard {
  name: string;
  sessionName: string;
  interval: string;
  model: string | undefined;
  prompt: string;
  marker: string;
  loopCommand: string;
  usesCodex: boolean;
}

export interface OrchestraConfig {
  prefix: string;
  orchestratorName: string;
  modelChildren: string | undefined;
  modelGuards: string | undefined;
  tick: { interval: string; prompt: string; marker: string };
  guards: Guard[];
  rules: { children: string; guards: string };
  usesCodex: boolean;
}

export class OrchestraConfigError extends Error {
  readonly problems: string[];
  constructor(problems: string[]) {
    super(`orchestra.md ist ungültig:\n- ${problems.join('\n- ')}`);
    this.name = 'OrchestraConfigError';
    this.problems = problems;
  }
}

interface Section {
  title: string;
  keys: Map<string, string>;
  body: string;
}

const NAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const INTERVAL_PATTERN = /^([1-9]\d*)(m|h|d)$/;
const KEY_LINE = /^([a-zäöü-]+):\s*(.*)$/i;
const GUARD_TITLE = /^w(?:ä|ae)chter\s+(.+)$/i;

const KEY_ALIASES: Record<string, string> = {
  präfix: 'präfix',
  praefix: 'präfix',
  'modell-kinder': 'modell-kinder',
  'modell-wächter': 'modell-wächter',
  'modell-waechter': 'modell-wächter',
  takt: 'takt',
  modell: 'modell',
};

const ALLOWED_KEYS: Record<'general' | 'tick' | 'guard' | 'rules', readonly string[]> = {
  general: ['präfix', 'modell-kinder', 'modell-wächter'],
  tick: ['takt'],
  guard: ['takt', 'modell'],
  rules: [],
};

export function markerFor(sessionName: string): string {
  return `[orchestra:${sessionName}]`;
}

// Lines that hold only a comment disappear completely, so a comment between
// two keys does not leave a blank line that would end the key block.
function stripComments(text: string): string {
  return text.replace(/^[ \t]*<!--[\s\S]*?-->[ \t]*(?:\n|$)/gm, '').replace(/<!--[\s\S]*?-->/g, '');
}

function collapseBlankLines(lines: string[]): string {
  return lines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function readSection(title: string, lines: string[]): Section {
  const keys = new Map<string, string>();
  let index = 0;
  while (index < lines.length && lines[index]?.trim() === '') index++;
  while (index < lines.length) {
    const match = KEY_LINE.exec(lines[index]?.trim() ?? '');
    if (!match) break;
    const rawKey = (match[1] ?? '').toLowerCase();
    keys.set(KEY_ALIASES[rawKey] ?? rawKey, (match[2] ?? '').trim());
    index++;
  }
  return { title, keys, body: collapseBlankLines(lines.slice(index)) };
}

function splitSections(text: string): { general: Section; sections: Section[] } {
  const lines = stripComments(text.normalize('NFC').replace(/\r\n/g, '\n')).split('\n');
  const generalLines: string[] = [];
  const sections: Section[] = [];
  let currentTitle: string | undefined;
  let currentLines: string[] = [];
  for (const line of lines) {
    const heading = /^##\s+(.+?)\s*$/.exec(line);
    if (heading) {
      if (currentTitle !== undefined) sections.push(readSection(currentTitle, currentLines));
      currentTitle = heading[1] ?? '';
      currentLines = [];
    } else if (currentTitle === undefined) {
      if (!/^#\s/.test(line)) generalLines.push(line);
    } else {
      currentLines.push(line);
    }
  }
  if (currentTitle !== undefined) sections.push(readSection(currentTitle, currentLines));
  return { general: readSection('Allgemein', generalLines), sections };
}

function checkKeys(section: Section, kind: keyof typeof ALLOWED_KEYS, problems: string[]): void {
  for (const key of section.keys.keys()) {
    if (!ALLOWED_KEYS[kind].includes(key)) {
      problems.push(`Abschnitt „${section.title}“: unbekannter Schlüssel „${key}“`);
    }
  }
}

function readInterval(section: Section, problems: string[]): string {
  const value = section.keys.get('takt');
  if (value === undefined || value === '') {
    problems.push(`Abschnitt „${section.title}“: takt fehlt (z. B. „takt: 30m“)`);
    return '';
  }
  if (!isEvenInterval(value)) {
    problems.push(
      `Abschnitt „${section.title}“: takt „${value}“ ungültig. Erlaubt: Minuten, die 60 teilen (5m, 15m, 30m), Stunden, die 24 teilen (2h, 12h), oder 1d`,
    );
  }
  return value;
}

// Cron repeats evenly only for these steps, so /loop keeps the stated rhythm.
export function isEvenInterval(value: string): boolean {
  const match = INTERVAL_PATTERN.exec(value);
  if (!match) return false;
  const amount = Number(match[1]);
  if (match[2] === 'm') return 60 % amount === 0;
  if (match[2] === 'h') return 24 % amount === 0;
  return amount === 1;
}

function optional(value: string | undefined): string | undefined {
  return value === undefined || value === '' ? undefined : value;
}

function sectionKind(title: string): 'tick' | 'guard' | 'rules-children' | 'rules-guards' | undefined {
  const normalized = title.toLowerCase().replaceAll('ä', 'ae').replaceAll('ü', 'ue').replace(/\s+/g, ' ');
  if (normalized === 'orchestrator-tick') return 'tick';
  if (normalized === 'regeln fuer kinder') return 'rules-children';
  if (normalized === 'regeln fuer waechter') return 'rules-guards';
  if (GUARD_TITLE.test(title)) return 'guard';
  return undefined;
}

export function parseOrchestra(text: string): OrchestraConfig {
  const problems: string[] = [];
  const { general, sections } = splitSections(text);

  checkKeys(general, 'general', problems);
  if (general.body !== '') {
    problems.push(`Text vor dem ersten Abschnitt, der kein Schlüssel ist: „${general.body.split('\n')[0] ?? ''}“ (Schlüssel ohne Leerzeile dazwischen schreiben)`);
  }
  const prefix = general.keys.get('präfix') ?? '';
  if (prefix === '') {
    problems.push('präfix fehlt (z. B. „präfix: mein-projekt“ unter der Überschrift)');
  } else if (!NAME_PATTERN.test(prefix)) {
    problems.push(`präfix „${prefix}“ ungültig: nur a-z, 0-9 und einzelne Bindestriche`);
  } else if (prefix.length > MAX_PREFIX) {
    problems.push(`präfix „${prefix}“ zu lang: höchstens ${MAX_PREFIX} Zeichen`);
  }
  const modelChildren = optional(general.keys.get('modell-kinder'));
  const modelGuards = optional(general.keys.get('modell-wächter'));
  const orchestratorName = `${prefix}-orchestrator`;

  let tick: OrchestraConfig['tick'] | undefined;
  const guards: Guard[] = [];
  const rules: { children?: string; guards?: string } = {};
  const seen = new Set<string>();

  for (const section of sections) {
    const kind = sectionKind(section.title);
    if (kind === undefined) {
      problems.push(`unbekannter Abschnitt „## ${section.title}“`);
      continue;
    }
    const identity = kind === 'guard' ? `guard:${(GUARD_TITLE.exec(section.title)?.[1] ?? '').trim()}` : kind;
    if (seen.has(identity)) {
      problems.push(`Abschnitt „${section.title}“ steht doppelt`);
      continue;
    }
    seen.add(identity);

    if (kind === 'tick') {
      checkKeys(section, 'tick', problems);
      const interval = readInterval(section, problems);
      if (section.body === '') problems.push('Abschnitt „Orchestrator-Tick“: Prompt fehlt');
      tick = { interval, prompt: section.body, marker: markerFor(orchestratorName) };
    } else if (kind === 'guard') {
      checkKeys(section, 'guard', problems);
      const name = (GUARD_TITLE.exec(section.title)?.[1] ?? '').trim();
      const label = `Wächter ${name}`;
      if (!NAME_PATTERN.test(name)) {
        problems.push(`Abschnitt „${section.title}“: Name „${name}“ ungültig, nur a-z, 0-9 und Bindestriche`);
      }
      const sessionName = `${prefix}-w-${name}`;
      if (sessionName.length > MAX_SESSION_NAME) {
        problems.push(`${label}: Session-Name „${sessionName}“ ist länger als ${MAX_SESSION_NAME} Zeichen`);
      }
      const interval = readInterval({ ...section, title: label }, problems);
      if (section.body === '') problems.push(`${label}: Prompt fehlt`);
      const marker = markerFor(sessionName);
      guards.push({
        name,
        sessionName,
        interval,
        model: optional(section.keys.get('modell')) ?? modelGuards,
        prompt: section.body,
        marker,
        loopCommand: `/loop ${interval} ${marker} ${section.body}`,
        usesCodex: /codex/i.test(section.body),
      });
    } else {
      checkKeys(section, 'rules', problems);
      if (section.body === '') problems.push(`Abschnitt „${section.title}“ ist leer`);
      if (kind === 'rules-children') rules.children = section.body;
      else rules.guards = section.body;
    }
  }

  if (tick === undefined) problems.push('Abschnitt „## Orchestrator-Tick“ fehlt');
  if (rules.children === undefined) problems.push('Abschnitt „## Regeln für Kinder“ fehlt');
  if (rules.guards === undefined) problems.push('Abschnitt „## Regeln für Wächter“ fehlt');

  if (problems.length > 0 || tick === undefined || rules.children === undefined || rules.guards === undefined) {
    throw new OrchestraConfigError(problems);
  }

  return {
    prefix,
    orchestratorName,
    modelChildren,
    modelGuards,
    tick,
    guards,
    rules: { children: rules.children, guards: rules.guards },
    usesCodex: guards.some((guard) => guard.usesCodex),
  };
}
