// A mock of the app's settings API (the context store) and its task list, for the demo. Plain Node, no dependencies.
// Everything is kept in memory: settings survive page reloads while this runs, and are gone when it stops.
//
//   GET /api/context?contextType=taskScreen  → 200 { contextType, contextValue } | 404
//   PUT /api/context  { userLoginName?, contextType, contextValue }  → 204
//   GET /api/tasks?page=1&pageSize=1000      → 200 [task, …] (at most 1,000; none past the last page)
//   GET /api/tasks                           → 200 every task, in one answer
//   GET /api/health                           → 200 { ok: true }
//
// `npm start` runs it with the demo (the dev server proxies /api to it, see projects/demo/proxy.conf.json).
// On its own: `npm run api`. Port: MOCK_API_PORT (default 3000).
// MOCK_API_DELAY (ms, default 0) slows down reads, to watch pages wait for their settings: `npm run start:slow`.

import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { generateTasks } from '../projects/demo/src/app/task-data.ts';

/**
 * The signed-in user, as a real server knows them from the session (cookie or token), never from the request.
 * `userLoginName` in a PUT is ignored: trusting it would let anyone read or overwrite anyone's settings.
 */
const SESSION_USER = 'demo.user';
/** A real server would also cap this; Redis values and keepalive requests (64 KB) have limits too. */
const MAX_BODY = 100_000;

/** More than one page of tasks. The first 1,000 are the ones the browser tests know. */
const TASKS = generateTasks(4400);
const MAX_PAGE_SIZE = 1000;
/** A little slow, as a real server: long enough to see the loading bar and the progress. */
const TASKS_DELAY = 400;

/** user:contextType → { contextType, contextValue } (contextValue is JSON text, stored as is). */
const records = new Map();
const key = (user, contextType) => `${user}:${contextType}`;

function send(res, status, body) {
  res.writeHead(status, body === undefined ? {} : { 'Content-Type': 'application/json' });
  res.end(body === undefined ? undefined : JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', chunk => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(Object.assign(new Error('Payload Too Large'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

async function readContext(url, res) {
  const contextType = url.searchParams.get('contextType');
  if (!contextType) return send(res, 400, { error: 'contextType is required' });
  const delay = Number(process.env.MOCK_API_DELAY) || 0;
  const note = delay ? ` (answering in ${delay} ms)` : '';
  console.log(`[mock-api] read ${contextType}${note}`);
  if (delay) await new Promise(resolve => setTimeout(resolve, delay));
  const record = records.get(key(SESSION_USER, contextType));
  return record ? send(res, 200, record) : send(res, 404, { error: 'No saved context' });
}

async function readTasks(url, res) {
  const all = !url.searchParams.has('pageSize');
  const page = Number(url.searchParams.get('page') ?? 1);
  const pageSize = Number(url.searchParams.get('pageSize') ?? MAX_PAGE_SIZE);
  if (![page, pageSize].every(n => Number.isInteger(n) && n > 0) || pageSize > MAX_PAGE_SIZE) {
    return send(res, 400, { error: `page and pageSize (at most ${MAX_PAGE_SIZE}) must be whole numbers from 1` });
  }
  await new Promise(resolve => setTimeout(resolve, Math.max(TASKS_DELAY, Number(process.env.MOCK_API_DELAY) || 0)));
  return send(res, 200, all ? TASKS : TASKS.slice((page - 1) * pageSize, page * pageSize));
}

async function saveContext(req, res) {
  let body;
  try {
    body = JSON.parse(await readBody(req));
  } catch (error) {
    return send(res, error.status ?? 400, { error: error.status ? error.message : 'Invalid JSON' });
  }
  const { contextType, contextValue } = body ?? {};
  if (typeof contextType !== 'string' || !contextType || typeof contextValue !== 'string') {
    return send(res, 400, { error: 'contextType and contextValue (JSON text) are required' });
  }
  try {
    JSON.parse(contextValue);
  } catch {
    return send(res, 400, { error: 'contextValue must be JSON text' });
  }
  records.set(key(SESSION_USER, contextType), { contextType, contextValue });
  console.log(`[mock-api] saved ${contextType} for ${SESSION_USER} (${contextValue.length} chars)`);
  return send(res, 204);
}

async function handle(req, res) {
  const url = new URL(req.url ?? '/', 'http://localhost');

  if (url.pathname === '/api/health' && req.method === 'GET') return send(res, 200, { ok: true });
  if (url.pathname === '/api/tasks' && req.method === 'GET') return readTasks(url, res);
  if (url.pathname !== '/api/context') return send(res, 404, { error: 'Not found' });

  if (req.method === 'GET') return readContext(url, res);
  if (req.method === 'PUT') return saveContext(req, res);

  res.setHeader('Allow', 'GET, PUT');
  return send(res, 405, { error: 'Method not allowed' });
}

/** Starts the server; resolves once it listens (or if the port is taken, e.g. by another copy of it). */
export function startMockApi(port = Number(process.env.MOCK_API_PORT) || 3000) {
  const server = createServer((req, res) => {
    handle(req, res).catch(error => {
      console.error('[mock-api]', error);
      if (!res.headersSent) send(res, 500, { error: 'Server error' });
    });
  });
  return new Promise(resolve => {
    server.once('error', error => {
      if (error.code === 'EADDRINUSE') {
        console.warn(`[mock-api] port ${port} is in use; assuming the mock API is already running there.`);
        resolve(null);
      } else {
        throw error;
      }
    });
    server.listen(port, '127.0.0.1', () => {
      console.log(`[mock-api] settings API on http://localhost:${port} (in memory: gone when it stops)`);
      resolve(server);
    });
  });
}

// `node server/mock-api.mjs`: run on its own.
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  startMockApi();
}
