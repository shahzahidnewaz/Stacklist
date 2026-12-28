import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

/**
 * API tests run against a real PostgreSQL 16, never a mock: the SRS relies on
 * database-enforced rules (BR-01, BR-11, BR-12) that a mock cannot represent.
 *
 * Starts the local cluster and applies migrations before the suite runs.
 */
export default async function globalSetup(): Promise<void> {
  const serverDir = join(__dirname, '..');
  const script = join(serverDir, 'scripts', 'postgres.mjs');

  execFileSync(process.execPath, [script, 'start'], { cwd: serverDir, stdio: 'inherit' });

  // prisma is hoisted to the workspace root by npm, so resolve it rather than guess.
  const prismaCli = require.resolve('prisma/build/index.js');

  execFileSync(process.execPath, [prismaCli, 'migrate', 'deploy'], {
    cwd: serverDir,
    stdio: 'inherit',
    env: {
      ...process.env,
      DIRECT_DATABASE_URL: process.env.DIRECT_DATABASE_URL ?? readEnv('DIRECT_DATABASE_URL'),
    },
  });
}

function readEnv(key: string): string {
  const path = join(dirname(__dirname), '.env');
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    const match = new RegExp(`^\\s*${key}\\s*=\\s*(.*)\\s*$`).exec(line);
    if (match) return match[1].replace(/^["']|["']$/g, '');
  }
  throw new Error(`${key} not found in server/.env`);
}
