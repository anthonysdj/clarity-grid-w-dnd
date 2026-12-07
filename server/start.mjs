// `npm start`: the mock settings API and the demo's dev server together. Ctrl+C stops both.

import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { startMockApi } from './mock-api.mjs';

// `--api-delay=1500` (npm run start:slow): the mock API answers reads that much later. Not passed on to ng serve.
const args = process.argv.slice(2);
const delayArg = args.find(arg => arg.startsWith('--api-delay='));
if (delayArg) process.env.MOCK_API_DELAY = delayArg.split('=')[1];

await startMockApi();

const ng = createRequire(import.meta.url).resolve('@angular/cli/bin/ng.js');
const ngArgs = args.filter(arg => arg !== delayArg);
const devHost = process.env.DEV_HOST || 'localhost'
const child = spawn(process.execPath, [ng, 'serve', '--host', devHost, 'demo', ...ngArgs], { stdio: 'inherit' });

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => child.kill(signal));
}
child.on('exit', code => process.exit(code ?? 0));
