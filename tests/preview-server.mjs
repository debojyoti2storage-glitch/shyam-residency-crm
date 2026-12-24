// Local check of the screens with made-up records: node tests/preview-server.mjs, then open http://localhost:8413
// It serves docs/ with a stand-in for the Apps Script API. Never published and never touches the real sheet.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCore } from './fakes.mjs';
import { seed } from './seed.js';

const DOCS = fileURLToPath(new URL('../docs/', import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
const Core = loadCore();
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
const db = seed(today);
const store = {
  all: (tab) => structuredClone(db[tab]),
  insert: (tab, row) => { db[tab].push(JSON.parse(JSON.stringify(row))); },
  update: (tab, key, value, row) => { Object.assign(db[tab].find((r) => r[key] === value), JSON.parse(JSON.stringify(row))); }
};

function api(body) {
  const { action, idToken, payload } = JSON.parse(body);
  const { email } = JSON.parse(Buffer.from(idToken.split('.')[1], 'base64url'));
  try {
    return { ok: true, data: Core.handle(store, { email, now: new Date().toISOString(), today }, action, payload) };
  } catch (error) {
    if (!error.code) console.error(error);
    return { ok: false, error: { code: error.code || 'SERVER', message: error.message } };
  }
}

http.createServer(async (req, res) => {
  const send = (type, content, status = 200) => { res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' }); res.end(content); };
  if (req.method === 'POST') {
    let body = '';
    for await (const chunk of req) body += chunk;
    return send('application/json', JSON.stringify(api(body)));
  }
  const path = normalize(new URL(req.url, 'http://localhost').pathname).replace(/^[\\/]+/, '') || 'index.html';
  if (path.startsWith('..')) return send('text/plain', 'Not found', 404);
  try {
    let content = await readFile(join(DOCS, path));
    if (path.endsWith('config.js')) content = String(content).replace(/API_URL: '.*?'/, "API_URL: '/api'").replace(/CLIENT_ID: '.*?'/, "CLIENT_ID: 'local'");
    return send(TYPES[extname(path)] || 'application/octet-stream', content);
  } catch {
    return send('text/plain', 'Not found', 404);
  }
}).listen(8413, '127.0.0.1');
