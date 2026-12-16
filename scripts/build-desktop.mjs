import { execSync } from 'node:child_process';

const run = (cmd, envExtra = {}) => {
  execSync(cmd, {
    stdio: 'inherit',
    env: { ...process.env, ...envExtra },
  });
};

run('node scripts/generate-icon.mjs');
run('npx tsc --noEmit');
run('npx vite build', { ELECTRON_BUILD: '1' });
run('npx tsc -p tsconfig.electron.json');
console.log('Desktop bundle ready in dist/ and dist-electron/.');
