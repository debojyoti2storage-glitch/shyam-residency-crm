// One entry point for data: call(action, payload) talks to the Apps Script web app.
import { CONFIG } from './config.js';
import { getToken, invalidate } from './auth.js';

export class ApiError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
  }
}

const TIMEOUT_MS = 30000;
const READS = new Set(['bootstrap', 'lead.history', 'activity.list']);

export async function call(action, payload = {}) {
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
