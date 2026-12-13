// Entry point for the orchestra skill. Run with Node 22.18 or later:
//   node cli.ts <command> [--repo <dir>] [--have a,b,c] [-- <task>...]
// Commands: config, settings, rules, guards, children, status. See SKILL.md.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseOrchestra, OrchestraConfigError, type OrchestraConfig } from './config.ts';
import { ensureInbound, renderRulesBlock, upsertRulesBlock, BEGIN_PREFIX, BLOCK_END } from './repo-files.ts';
import { childSessions, missingGuards } from './names.ts';
import { parseAgents, renderStatusTable, statusRows } from './status.ts';

export const EXIT_INVALID = 1;
export const EXIT_USAGE = 2;
export const EXIT_NO_FILE = 3;

interface Args {
  command: string;
  repo: string;
  have: string[];
  rest: string[];
}

class UsageError extends Error {}

function parseArgs(argv: readonly string[]): Args {
  const [command = '', ...tail] = argv;
  let repo = process.cwd();
  let have: string[] = [];
  const rest: string[] = [];
  for (let index = 0; index < tail.length; index++) {
    const arg = tail[index] ?? '';
    if (arg === '--') {
      rest.push(...tail.slice(index + 1));
      break;
    }
    if (arg === '--repo' || arg === '--have') {
      const value = tail[index + 1];
      if (value === undefined) throw new UsageError(`${arg} braucht einen Wert`);
      if (arg === '--repo') repo = value;
      else have = value.split(',').map((name) => name.trim()).filter((name) => name !== '');
      index++;
      continue;
    }
    throw new UsageError(`unbekanntes Argument „${arg}“`);
  }
  return { command, repo, have, rest };
}

function readOptional(path: string): string | null {
  return existsSync(path) ? readFileSync(path, 'utf8') : null;
}

function loadConfig(repo: string): OrchestraConfig {
  const path = join(repo, '.claude', 'orchestra.md');
  const text = readOptional(path);
  if (text === null) {
    process.stderr.write(`Keine .claude/orchestra.md in ${repo}\n`);
    process.exit(EXIT_NO_FILE);
  }
  return parseOrchestra(text);
}

function print(value: unknown): void {
  process.stdout.write(typeof value === 'string' ? `${value}\n` : `${JSON.stringify(value, null, 2)}\n`);
}

function oldRuleHints(content: string): string[] {
  const start = content.indexOf(BEGIN_PREFIX);
  const end = content.indexOf(BLOCK_END);
  const outside = start >= 0 && end > start ? content.slice(0, start) + content.slice(end + BLOCK_END.length) : content;
  return outside
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => /sendmessage|orchestrator|wächter|waechter/i.test(line));
}

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString('utf8');
}

async function run(args: Args): Promise<void> {
  const { command, repo, have, rest } = args;
  switch (command) {
    case 'config': {
      print(loadConfig(repo));
      return;
    }
    case 'settings': {
      const dir = join(repo, '.claude');
      const result = ensureInbound(readOptional(join(dir, 'settings.json')), readOptional(join(dir, 'settings.local.json')));
      if (result.content !== undefined) {
        mkdirSync(dir, { recursive: true });
        writeFileSync(join(dir, 'settings.json'), result.content);
      }
      print({ status: result.status, message: result.message });
      return;
    }
    case 'rules': {
      const config = loadConfig(repo);
      const path = join(repo, 'CLAUDE.md');
      const result = upsertRulesBlock(readOptional(path), renderRulesBlock(config));
      if (result.content !== undefined) writeFileSync(path, result.content);
      print({ status: result.status, possibleDuplicates: oldRuleHints(readFileSync(path, 'utf8')) });
      return;
    }
    case 'guards': {
      print(missingGuards(loadConfig(repo), have));
      return;
    }
    case 'children': {
      const config = loadConfig(repo);
      print(childSessions(config.prefix, rest, have));
      return;
    }
    case 'status': {
      const config = loadConfig(repo);
      const agents = parseAgents(await readStdin());
      const expected = config.guards.map((guard) => guard.sessionName);
      print(renderStatusTable(statusRows(config.prefix, agents, have, expected)));
      return;
    }
    default:
      throw new UsageError(`unbekannter Befehl „${command}“ (config, settings, rules, guards, children, status)`);
  }
}

try {
  await run(parseArgs(process.argv.slice(2)));
} catch (error) {
  if (error instanceof OrchestraConfigError) {
    process.stderr.write(`${error.message}\n`);
    process.exit(EXIT_INVALID);
  }
  if (error instanceof UsageError) {
    process.stderr.write(`Aufruf: ${error.message}\n`);
    process.exit(EXIT_USAGE);
  }
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(EXIT_INVALID);
}
