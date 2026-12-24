/*
 * scripts/dev.js  (`npm run dev`)
 * Development only: runs the API (restarting on change) and the Vite dev
 * server with hot reload at http://localhost:5173.
 */
import { spawn } from 'node:child_process';

const run = (cmd, args) => spawn(cmd, args, { stdio: 'inherit', shell: process.platform === 'win32' });
const api = run(process.execPath, ['--watch', 'server/index.js']);
const web = run(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['vite']);
const stop = () => { api.kill(); web.kill(); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
