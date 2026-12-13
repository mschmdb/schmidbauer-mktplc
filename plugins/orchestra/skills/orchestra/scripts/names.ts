// Session names for children and the guard diff against ListAgents.

import { MAX_SESSION_NAME, type Guard, type OrchestraConfig } from './config.ts';

export interface ChildSession {
  task: string;
  name: string;
  jiraKey?: string;
  duplicate: boolean;
}

const JIRA_KEY = /^[A-Za-z][A-Za-z0-9]+-\d+$/;
const FALLBACK = 'auftrag';

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replaceAll('ä', 'ae')
    .replaceAll('ö', 'oe')
    .replaceAll('ü', 'ue')
    .replaceAll('ß', 'ss')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function fit(slug: string, room: number): string {
  if (slug.length <= room) return slug;
  const cut = slug.slice(0, room);
  const lastHyphen = cut.lastIndexOf('-');
  const atWord = lastHyphen > 0 && slug[room] !== '-' ? cut.slice(0, lastHyphen) : cut;
  return atWord.replace(/-+$/, '');
}

// A full Jira key that does not fit keeps its number: the prefix already names the project.
function jiraHandle(jiraKey: string | undefined, room: number): string | undefined {
  if (jiraKey === undefined) return undefined;
  const full = jiraKey.toLowerCase();
  if (full.length <= room) return full;
  const number = full.slice(full.lastIndexOf('-') + 1);
  return number.length <= room ? number : undefined;
}

export function childSessions(prefix: string, tasks: readonly string[], existing: readonly string[]): ChildSession[] {
  if (tasks.length === 0) throw new Error('Mindestens einen Auftrag angeben');
  const base = `${prefix}-kind-`;
  const room = MAX_SESSION_NAME - base.length;
  const taken = new Set(existing);
  const seenJira = new Set<string>();
  return tasks.map((rawTask) => {
    const task = rawTask.trim();
    if (task === '') throw new Error('Ein Auftrag ist leer');
    const jiraKey = JIRA_KEY.test(task) ? task.toUpperCase() : undefined;
    const handle = jiraHandle(jiraKey, room) ?? (fit(slugify(task), room) || FALLBACK);
    let name = base + handle;
    if (jiraKey !== undefined && (seenJira.has(jiraKey) || taken.has(name))) {
      return { task, name, jiraKey, duplicate: true };
    }
    if (jiraKey !== undefined) seenJira.add(jiraKey);
    for (let counter = 2; taken.has(name); counter++) {
      const suffix = `-${counter}`;
      name = base + fit(handle, room - suffix.length) + suffix;
    }
    taken.add(name);
    return jiraKey === undefined ? { task, name, duplicate: false } : { task, name, jiraKey, duplicate: false };
  });
}

export function missingGuards(config: OrchestraConfig, listed: readonly string[]): Guard[] {
  const present = new Set(listed);
  return config.guards.filter((guard) => !present.has(guard.sessionName));
}
