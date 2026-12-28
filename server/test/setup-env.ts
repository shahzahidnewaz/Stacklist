import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Loads server/.env into process.env before the Nest app is created, so PrismaClient
 * and ConfigService see the same values they would in a normal run.
 */
const envPath = join(__dirname, '..', '.env');

for (const line of readFileSync(envPath, 'utf8').split('\n')) {
  const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
  if (!match || match[1].startsWith('#')) continue;
  process.env[match[1]] ??= match[2].replace(/^["']|["']$/g, '');
}
