/*
 * tests/e2e/serve-test-db.mjs
 * Imports the data fresh into a separate test database and starts Courtline on
 * it (port 3100), so the end-to-end test never touches the demo data. Works the
 * same in PowerShell, CMD, macOS and Linux, because nothing depends on how a
 * shell sets environment variables:
 *     node tests/e2e/serve-test-db.mjs
 */
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const uri = process.env.E2E_MONGODB_URI || 'mongodb://127.0.0.1:27017/courtline_e2e';
if (/\/courtline(\?|$)/.test(uri)) {
  console.error('Refusing to use the demo database. Pick another database name.');
  process.exit(1);
}
const env = { ...process.env, MONGODB_URI: uri, PORT: process.env.E2E_PORT || '3100' };

function run(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { cwd: root, env, stdio: 'inherit' });
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`node ${args.join(' ')} stopped with code ${code}`))));
  });
}

console.log(`Test database: ${uri}`);
await run(['scripts/import-data.js', '--fresh']);
console.log(`Starting the test server on http://localhost:${env.PORT} (press Ctrl+C to stop).`);
await run(['server/index.js']);
