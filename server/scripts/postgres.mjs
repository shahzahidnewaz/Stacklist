#!/usr/bin/env node
// Local PostgreSQL 16 for development, from the `embedded-postgres` binaries.
//
// Usage: node scripts/postgres.mjs <start|stop|status>
//
// The cluster lives in server/.pgdata and is git-ignored. The application role is
// deliberately NOT a superuser: FR-ACT-02 requires PostgreSQL to refuse UPDATE and
// DELETE on activities for the application user, and superusers bypass that check.

import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const serverDir = resolve(scriptDir, '..');
const dataDir = join(serverDir, '.pgdata');
const logFile = join(serverDir, '.pglog');

const PORT = Number(process.env.PG_PORT ?? 5432);
const DB_NAME = process.env.PG_DB ?? 'stacklist';
const OWNER_USER = process.env.PG_OWNER ?? 'stacklist_owner';
const OWNER_PASSWORD = process.env.PG_OWNER_PASSWORD ?? 'stacklist_owner';
const DB_USER = process.env.PG_USER ?? 'stacklist_app';
const DB_PASSWORD = process.env.PG_PASSWORD ?? 'stacklist_app';
const SUPERUSER = 'postgres';

const PLATFORM_PACKAGE = {
  win32: '@embedded-postgres/windows-x64',
  darwin: process.arch === 'arm64' ? '@embedded-postgres/darwin-arm64' : '@embedded-postgres/darwin-x64',
  linux: process.arch === 'arm64' ? '@embedded-postgres/linux-arm64' : '@embedded-postgres/linux-x64',
}[process.platform];

function findBinDir() {
  if (!PLATFORM_PACKAGE) {
    throw new Error(`No embedded PostgreSQL binaries for ${process.platform}/${process.arch}.`);
  }

  const roots = [
    join(serverDir, 'node_modules', PLATFORM_PACKAGE, 'native', 'bin'),
    join(serverDir, '..', 'node_modules', PLATFORM_PACKAGE, 'native', 'bin'),
  ];

  for (const bin of roots) {
    if (existsSync(join(bin, exe('postgres')))) return bin;
  }

  // Fall back to scanning a pnpm-style store layout.
  const stores = [join(serverDir, 'node_modules', '.pnpm'), join(serverDir, '..', 'node_modules', '.pnpm')];
  for (const store of stores) {
    if (!existsSync(store)) continue;
    for (const entry of readdirSync(store)) {
      if (!entry.startsWith(PLATFORM_PACKAGE.replace('/', '+'))) continue;
      const bin = join(store, entry, 'node_modules', ...PLATFORM_PACKAGE.split('/'), 'native', 'bin');
      if (existsSync(join(bin, exe('postgres')))) return bin;
    }
  }

  throw new Error(
    `Could not find the embedded PostgreSQL binaries (${PLATFORM_PACKAGE}). Run \`npm install\` first.`,
  );
}

function exe(name) {
  return process.platform === 'win32' ? `${name}.exe` : name;
}

let binDir;
function bin(name) {
  binDir ??= findBinDir();
  return join(binDir, exe(name));
}

function run(cmd, args, { quiet = false } = {}) {
  return new Promise((resolvePromise) => {
    binDir ??= findBinDir();
    const child = spawn(cmd, args, {
      env: { ...process.env, PATH: `${binDir}${process.platform === 'win32' ? ';' : ':'}${process.env.PATH}` },
      shell: false,
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => (stdout += d));
    child.stderr.on('data', (d) => (stderr += d));
    child.on('close', (code) => {
      if (!quiet && stderr.trim()) console.error(stderr.trim());
      resolvePromise({ code: code ?? 1, stdout, stderr });
    });
    child.on('error', (error) => resolvePromise({ code: 1, stdout, stderr: String(error) }));
  });
}

async function isRunning() {
  const result = await run(bin('pg_ctl'), ['-D', dataDir, 'status'], { quiet: true });
  return result.code === 0;
}

async function init() {
  if (existsSync(join(dataDir, 'PG_VERSION'))) return;

  mkdirSync(dataDir, { recursive: true });
  console.log('Initialising PostgreSQL 16 cluster...');
  const result = await run(bin('initdb'), ['-D', dataDir, '-U', SUPERUSER, '-A', 'trust', '-E', 'UTF8']);
  if (result.code !== 0) {
    throw new Error(`initdb failed (exit ${result.code}).\n${result.stdout}\n${result.stderr}`);
  }
}

async function start() {
  if (await isRunning()) {
    console.log('PostgreSQL is already running.');
    await ensureRoleAndDatabase();
    return;
  }

  await init();

  console.log('Starting PostgreSQL...');
  const result = await run(bin('pg_ctl'), [
    '-D', dataDir,
    '-l', logFile,
    '-o', `-p ${PORT} -c listen_addresses=localhost`,
    '-w',
    'start',
  ]);

  if (result.code !== 0) {
    throw new Error(`pg_ctl start failed (exit ${result.code}). See ${logFile}`);
  }

  await ensureRoleAndDatabase();
  console.log(
    `PostgreSQL ready on localhost:${PORT}\n` +
      `  owner     ${OWNER_USER} (runs migrations)\n` +
      `  app role  ${DB_USER} (runtime, owns nothing)\n` +
      `  database  ${DB_NAME}\n` +
      `  migrate   postgresql://${OWNER_USER}:${OWNER_PASSWORD}@localhost:${PORT}/${DB_NAME}?schema=public\n` +
      `  runtime   postgresql://${DB_USER}:${DB_PASSWORD}@localhost:${PORT}/${DB_NAME}?schema=public`,
  );
}

async function ensureRoleAndDatabase() {
  const { Client } = await import('pg');
  const client = new Client({ host: 'localhost', port: PORT, user: SUPERUSER, database: 'postgres' });

  try {
    await client.connect();

    // stacklist_owner owns the schema and runs migrations.
    const owner = await client.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [OWNER_USER]);
    if (owner.rowCount === 0) {
      await client.query(
        `CREATE ROLE ${OWNER_USER} LOGIN PASSWORD '${OWNER_PASSWORD}' NOSUPERUSER NOCREATEDB NOCREATEROLE`,
      );
      console.log(`Created role "${OWNER_USER}".`);
    }

    // stacklist_app is the runtime role. It owns nothing, so the REVOKE on activities
    // (FR-ACT-02) cannot be bypassed by ownership.
    const app = await client.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [DB_USER]);
    if (app.rowCount === 0) {
      await client.query(
        `CREATE ROLE ${DB_USER} LOGIN PASSWORD '${DB_PASSWORD}' NOSUPERUSER NOCREATEDB NOCREATEROLE`,
      );
      console.log(`Created role "${DB_USER}".`);
    }

    const db = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [DB_NAME]);
    if (db.rowCount === 0) {
      await client.query(`CREATE DATABASE ${DB_NAME} OWNER ${OWNER_USER}`);
      console.log(`Created database "${DB_NAME}".`);
    }
  } finally {
    await client.end().catch(() => undefined);
  }

  // PostgreSQL 15+ no longer grants CREATE on the public schema to everyone.
  const admin = new Client({ host: 'localhost', port: PORT, user: SUPERUSER, database: DB_NAME });
  try {
    await admin.connect();
    await admin.query(`ALTER SCHEMA public OWNER TO ${OWNER_USER}`);
    await admin.query(`GRANT ALL ON SCHEMA public TO ${OWNER_USER}`);
    await admin.query(`GRANT USAGE ON SCHEMA public TO ${DB_USER}`);
  } finally {
    await admin.end().catch(() => undefined);
  }
}

async function stop() {
  if (!(await isRunning())) {
    console.log('PostgreSQL is not running.');
    return;
  }
  const result = await run(bin('pg_ctl'), ['-D', dataDir, '-m', 'fast', '-w', 'stop']);
  if (result.code !== 0) throw new Error(`pg_ctl stop failed (exit ${result.code}).`);
  console.log('PostgreSQL stopped.');
}

const command = process.argv[2] ?? 'start';

try {
  switch (command) {
    case 'start':
      await start();
      break;
    case 'stop':
      await stop();
      break;
    case 'status':
      console.log((await isRunning()) ? `running on port ${PORT}` : 'stopped');
      break;
    default:
      console.error(`Unknown command "${command}". Use start, stop or status.`);
      process.exit(1);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
