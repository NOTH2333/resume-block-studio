import { spawn, execSync } from 'node:child_process';
import http from 'node:http';

execSync('node scripts/generate-icon.mjs', { stdio: 'inherit' });
execSync('npx tsc -p tsconfig.electron.json', { stdio: 'inherit' });

const vite = spawn(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['vite', '--port', '5173'], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
});

function waitForVite(url, retries = 40) {
  return new Promise((resolve, reject) => {
    const attempt = (n) => {
      http
        .get(url, (res) => {
          res.resume();
          resolve();
        })
        .on('error', () => {
          if (n <= 0) reject(new Error('Vite dev server timed out'));
          else setTimeout(() => attempt(n - 1), 250);
        });
    };
    attempt(retries);
  });
}

await waitForVite('http://127.0.0.1:5173/');

const electronProc = spawn(
  process.platform === 'win32' ? 'npx.cmd' : 'npx',
  ['electron', '.'],
  {
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: {
      ...process.env,
      VITE_DEV_SERVER_URL: 'http://127.0.0.1:5173/',
    },
  }
);

electronProc.on('close', () => {
  vite.kill();
  process.exit(0);
});
