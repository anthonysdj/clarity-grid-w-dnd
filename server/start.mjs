// `npm start`: the mock settings API and the demo's dev server together. Ctrl+C stops both.

import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { startMockApi } from './mock-api.mjs';

await startMockApi();

const ng = createRequire(import.meta.url).resolve('@angular/cli/bin/ng.js');
const child = spawn(process.execPath, [ng, 'serve', 'demo', ...process.argv.slice(2)], { stdio: 'inherit' });

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => child.kill(signal));
}
child.on('exit', code => process.exit(code ?? 0));
