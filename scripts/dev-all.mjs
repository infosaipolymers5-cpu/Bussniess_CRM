/**
 * Starts both the Neon DB Backend Server (server.mjs) and Vite Frontend (vite)
 * in a single command with prefixed logs and clean Ctrl+C shutdown.
 */

import { spawn } from 'child_process';

const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';

function launch(name, args) {
  const child = spawn(npmCmd, args, {
    stdio: ['inherit', 'pipe', 'pipe'],
    shell: isWin,
  });

  child.stdout?.on('data', (data) => {
    for (const line of data.toString().split(/\r?\n/)) {
      if (line) console.log(`[${name}] ${line}`);
    }
  });

  child.stderr?.on('data', (data) => {
    for (const line of data.toString().split(/\r?\n/)) {
      if (line) console.error(`[${name}] ${line}`);
    }
  });

  child.on('exit', (code) => {
    if (code !== null && code !== 0) {
      console.error(`[${name}] exited with code ${code}`);
    }
  });

  return child;
}

console.log('Starting Rushi CRM Backend (port 54321) + Frontend (port 5173)...');
const backend = launch('BACKEND', ['run', 'server']);
const frontend = launch('FRONTEND', ['run', 'dev']);

function shutdown() {
  console.log('\nStopping Backend and Frontend...');
  backend.kill();
  frontend.kill();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
