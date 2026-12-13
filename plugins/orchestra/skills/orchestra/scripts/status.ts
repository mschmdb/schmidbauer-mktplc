// Joins `claude agents --json --all` with the names ListAgents reported.

export interface AgentEntry {
  name: string | undefined;
  kind: string;
  state: string;
}

export type Role = 'Orchestrator' | 'Wächter' | 'Kind';

export interface StatusRow {
  name: string;
  role: Role;
  kind: string;
  state: string;
  reachable: boolean;
}

const ROLE_ORDER: Record<Role, number> = { Orchestrator: 0, Wächter: 1, Kind: 2 };
const ACTIVE_STATES = new Set(['busy', 'working', 'idle', 'running']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function optionalString(entry: Record<string, unknown>, key: string, index: number): string | undefined {
  const value = entry[key];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') throw new Error(`claude agents: Eintrag ${index}, Feld „${key}“ ist kein Text`);
  return value;
}

export function parseAgents(text: string): AgentEntry[] {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error('claude agents: Ausgabe ist kein JSON');
  }
  if (!Array.isArray(value)) throw new Error('claude agents: Ausgabe ist keine Liste');
  return value.map((item: unknown, index) => {
    if (!isRecord(item)) throw new Error(`claude agents: Eintrag ${index} ist kein Objekt`);
    return {
      name: optionalString(item, 'name', index),
      kind: optionalString(item, 'kind', index) ?? 'unbekannt',
      state: optionalString(item, 'status', index) ?? optionalString(item, 'state', index) ?? 'unbekannt',
    };
  });
}

export function roleOf(prefix: string, name: string): Role | undefined {
  if (name === `${prefix}-orchestrator`) return 'Orchestrator';
  if (name.startsWith(`${prefix}-w-`)) return 'Wächter';
  if (name.startsWith(`${prefix}-kind-`)) return 'Kind';
  return undefined;
}

export function statusRows(
  prefix: string,
  agents: readonly AgentEntry[],
  reachable: readonly string[],
  expectedGuards: readonly string[],
): StatusRow[] {
  const reachableSet = new Set(reachable);
  const rows: StatusRow[] = [];
  for (const agent of agents) {
    if (agent.name === undefined) continue;
    const role = roleOf(prefix, agent.name);
    if (role === undefined) continue;
    rows.push({ name: agent.name, role, kind: agent.kind, state: agent.state, reachable: reachableSet.has(agent.name) });
  }
  const known = new Set(rows.map((row) => row.name));
  for (const name of reachable) {
    const role = roleOf(prefix, name);
    if (role !== undefined && !known.has(name)) {
      rows.push({ name, role, kind: '–', state: 'unbekannt', reachable: true });
      known.add(name);
    }
  }
  for (const name of expectedGuards) {
    if (!known.has(name)) rows.push({ name, role: 'Wächter', kind: '–', state: 'fehlt', reachable: false });
  }
  const activeRank = (row: StatusRow): number => (ACTIVE_STATES.has(row.state) ? 0 : 1);
  return rows.sort(
    (a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role] || activeRank(a) - activeRank(b) || a.name.localeCompare(b.name),
  );
}

export function renderStatusTable(rows: readonly StatusRow[]): string {
  const lines = ['| Session | Rolle | Art | Zustand | ListAgents |', '|---|---|---|---|---|'];
  for (const row of rows) {
    lines.push(`| ${row.name} | ${row.role} | ${row.kind} | ${row.state} | ${row.reachable ? 'ja' : 'nein'} |`);
  }
  return lines.join('\n');
}
