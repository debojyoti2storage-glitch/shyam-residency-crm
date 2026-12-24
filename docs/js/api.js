// One entry point for data: call(action, payload). Real mode talks to Apps Script; demo mode runs CRMCore locally.
import { CONFIG, demoMode } from './config.js';
import { getToken, currentDemoEmail, invalidate } from './auth.js';

export class ApiError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
  }
}

export const isDemo = demoMode();

const TIMEOUT_MS = 30000;
const DEMO_KEY = 'srp-demo-db';
const READS = new Set(['bootstrap', 'lead.history', 'activity.list']);

export async function call(action, payload = {}) {
  return isDemo ? demoCall(action, payload) : liveCall(action, payload);
}

/* ---------- live ---------- */

async function liveCall(action, payload) {
  const idToken = getToken();
  if (!idToken) {
    invalidate();
    throw new ApiError('UNAUTHENTICATED', 'Your sign-in has expired. Please sign in again.');
  }
  const unsure = READS.has(action) ? '' : ' Your change may or may not have been saved. Refresh and check before trying again.';
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
  let response;
  let text;
  try {
    // text/plain keeps this a "simple" request (no CORS preflight). Apps Script answers with a
    // redirect to script.googleusercontent.com, which must be followed. Never retried here.
    response = await fetch(CONFIG.API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action, idToken, payload }),
      redirect: 'follow',
      credentials: 'omit',
      signal: abort.signal,
    });
    text = await response.text();
  } catch {
    throw new ApiError('NETWORK', (abort.signal.aborted
      ? 'The server took too long to answer.'
      : 'Could not reach the server. Check your internet connection.') + unsure);
  } finally {
    clearTimeout(timer);
  }

  let reply;
  try {
    reply = JSON.parse(text);
  } catch {
    const html = /^\s*</.test(text);
    throw new ApiError('SERVER', (html
      ? `The server sent a web page instead of data (HTTP ${response.status}). Ask your admin to check that the Apps Script web app is deployed with access "Anyone" and that API_URL is the /exec address.`
      : `The server sent a reply the app could not read (HTTP ${response.status}).`) + unsure);
  }
  if (reply && reply.ok === true) return reply.data;
  if (reply && reply.ok === false && reply.error) {
    const code = reply.error.code || 'SERVER';
    if (code === 'UNAUTHENTICATED') invalidate(idToken);
    throw new ApiError(code, reply.error.message || 'Something went wrong on the server.');
  }
  throw new ApiError('SERVER', 'The server sent an unexpected reply.' + unsure);
}

/* ---------- demo ---------- */

let demoReady = null;
let tables = null;

function loadCore() {
  if (globalThis.CRMCore) return Promise.resolve(globalThis.CRMCore);
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = new URL('../demo/core.js', import.meta.url).href;
    const fail = () => { script.remove(); reject(new ApiError('NETWORK', 'Could not load the demo data. Reload the page.')); };
    script.onload = () => (globalThis.CRMCore ? resolve(globalThis.CRMCore) : fail());
    script.onerror = fail;
    document.head.appendChild(script);
  });
}

function todayIST(date) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

function readSaved() {
  try {
    return JSON.parse(sessionStorage.getItem(DEMO_KEY));
  } catch {
    return null;
  }
}

function persist() {
  try {
    sessionStorage.setItem(DEMO_KEY, JSON.stringify(tables));
  } catch { /* storage blocked or full: the demo keeps working in memory */ }
}

async function initDemo() {
  const core = await loadCore();
  tables = readSaved();
  if (!tables) {
    const { seed } = await import(new URL('../demo/seed.js', import.meta.url).href);
    tables = seed(todayIST(new Date()));
    persist();
  }
  return core;
}

const copy = (value) => (value === undefined ? value : JSON.parse(JSON.stringify(value)));

const memoryStore = {
  all: (tab) => copy(tables[tab] || []),
  insert(tab, obj) {
    (tables[tab] ||= []).push(copy(obj));
    return obj;
  },
  update(tab, keyField, keyValue, obj) {
    const row = (tables[tab] || []).find((r) => r[keyField] === keyValue);
    if (row) Object.assign(row, copy(obj));
    return row ? copy(row) : null;
  },
};

async function demoCall(action, payload) {
  demoReady ||= initDemo().catch((err) => { demoReady = null; throw err; });
  const core = await demoReady;
  const before = JSON.stringify(tables);
  const now = new Date();
  const ctx = { email: currentDemoEmail(), now: now.toISOString(), today: todayIST(now) };
  try {
    const data = core.handle(memoryStore, ctx, action, copy(payload));
    if (!READS.has(action)) persist();
    return copy(data);
  } catch (err) {
    tables = JSON.parse(before);
    throw new ApiError(err.code || 'SERVER', err.code ? err.message : 'Something went wrong in the demo.');
  }
}
