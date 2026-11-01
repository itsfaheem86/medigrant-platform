// Starts the whole application for the e2e run, against databases that are separate from development data:
//   medigrant_e2e                (API)
//   medigrant_payments_e2e       (payments service)
//   medigrant_notifications_e2e  (notifications worker)
// Stripe is never reached: the payments service runs with no Stripe key, so every Stripe-dependent path fails closed.
import { ChildProcess, execSync, spawn } from 'node:child_process';
import { createWriteStream, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { Client } from 'pg';

export const REPO = path.resolve(__dirname, '../..');
export const RUN_DIR = path.resolve(__dirname, '../.run');
const STATE_FILE = path.join(RUN_DIR, 'state.json');

export const URLS = {
  api: 'http://localhost:3001/api',
  payments: 'http://localhost:3003',
  admin: 'http://localhost:5173',
  patient: 'http://localhost:4000',
  fakeModel: 'http://localhost:4555',
  sqs: 'http://localhost:9324',
};

const SUPERUSER_URL = process.env.E2E_PG_SUPERUSER_URL ?? 'postgresql://medigrant:medigrant_dev@localhost:5432/postgres';

// Reads a service's .env without printing it. Values are only used to build the e2e environment.
export function readEnvFile(file: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!existsSync(file)) return out;
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) out[m[1]] = m[2];
  }
  return out;
}

// The same server, a different database. The e2e databases are named with an _e2e suffix.
export function withDatabase(url: string, name: string): string {
  return url.replace(/\/[^/?]+(\?|$)/, `/${name}$1`);
}

export async function ensureDatabase(name: string, owner: string | null): Promise<void> {
  const client = new Client({ connectionString: SUPERUSER_URL });
  await client.connect();
  try {
    const exists = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [name]);
    if (exists.rowCount === 0) {
      const ownerClause = owner ? ` OWNER ${owner}` : '';
      await client.query(
        `CREATE DATABASE ${name}${ownerClause} TEMPLATE template0 ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE 'C'`,
      );
    }
  } finally {
    await client.end();
  }
}

export function run(label: string, command: string, cwd: string, env: Record<string, string>): void {
  mkdirSync(RUN_DIR, { recursive: true });
  const out = execSync(command, { cwd, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  writeFileSync(path.join(RUN_DIR, `${label}.log`), out);
}

// Starts a long-running process and writes its output to a log file. Returns the process.
export function start(label: string, command: string, cwd: string, env: Record<string, string>): ChildProcess {
  mkdirSync(RUN_DIR, { recursive: true });
  const log = createWriteStream(path.join(RUN_DIR, `${label}.log`));
  const child = spawn(command, { cwd, env: { ...process.env, ...env }, shell: true, stdio: ['ignore', 'pipe', 'pipe'] });
  child.stdout?.pipe(log);
  child.stderr?.pipe(log);
  record(label, child.pid!);
  return child;
}

function record(label: string, pid: number): void {
  const state = existsSync(STATE_FILE) ? JSON.parse(readFileSync(STATE_FILE, 'utf8')) : {};
  state[label] = pid;
  writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
}

export async function waitForHttp(url: string, timeoutMs = 240_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let last = '';
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(5_000) });
      if (res.status < 500) return;
      last = `HTTP ${res.status}`;
    } catch (err) {
      last = (err as Error).message;
    }
    await new Promise((r) => setTimeout(r, 2_000));
  }
  throw new Error(`${url} did not become ready: ${last}`);
}

export async function waitForLog(label: string, pattern: RegExp, timeoutMs = 240_000): Promise<void> {
  const file = path.join(RUN_DIR, `${label}.log`);
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (existsSync(file) && pattern.test(readFileSync(file, 'utf8'))) return;
    await new Promise((r) => setTimeout(r, 2_000));
  }
  throw new Error(`${label} did not log ${pattern}`);
}

// Stops everything the setup started. Windows needs the whole process tree stopped, because the dev servers spawn children.
export function stopAll(): void {
  if (!existsSync(STATE_FILE)) return;
  const state = JSON.parse(readFileSync(STATE_FILE, 'utf8')) as Record<string, number>;
  for (const pid of Object.values(state)) {
    try {
      if (process.platform === 'win32') execSync(`taskkill /PID ${pid} /T /F`, { stdio: 'ignore' });
      else process.kill(-pid, 'SIGTERM');
    } catch {
      // Already gone.
    }
  }
  writeFileSync(STATE_FILE, '{}');
}

export function pgClient(url: string): Client {
  return new Client({ connectionString: url });
}
