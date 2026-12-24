// Google Identity Services sign-in. The ID token lives in memory only (never in storage).
import { CONFIG, demoMode } from './config.js';

const GIS_SRC = 'https://accounts.google.com/gsi/client';
const DEMO_USER_KEY = 'srp-demo-user';
const WARN_BEFORE_MS = 5 * 60 * 1000;
const GIS_WAIT_MS = 10000;

let token = null;
let expiresAt = 0;
let email = '';
let demoEmail = '';
let gisPromise = null;
let initialised = false;
let warnTimer = null;
let expiryTimer = null;
const listeners = new Set();

/** fn({signedIn, email, reason}) with reason: 'signin' | 'signout' | 'expiring' | 'expired' | 'demo'. Returns unsubscribe. */
export function onChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function emit(reason) {
  const state = { signedIn: getToken() !== null, email: currentEmail(), reason };
  for (const fn of [...listeners]) {
    try { fn(state); } catch (err) { console.error(err); }
  }
}

export function decodeJwt(jwt) {
  try {
    const part = String(jwt).split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const binary = atob(part + '='.repeat((4 - (part.length % 4)) % 4));
    const claims = JSON.parse(new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0))));
    return claims && typeof claims === 'object' ? claims : null;
  } catch {
    return null;
  }
}

function clearTimers() {
  clearTimeout(warnTimer);
  clearTimeout(expiryTimer);
}

function clearToken() {
  clearTimers();
  token = null;
  expiresAt = 0;
}

/** Accepts a fresh ID token from Google. Returns false if it cannot be used. */
export function acceptCredential(jwt) {
  const claims = decodeJwt(jwt);
  if (!claims || !Number.isFinite(claims.exp)) return false;
  const now = Date.now();
  let until = claims.exp * 1000;
  // A device clock that runs ahead must not make a brand-new token look expired; the server still checks exp.
  if (until <= now + 60000 && Number.isFinite(claims.iat)) until = now + (claims.exp - claims.iat) * 1000;
  if (until <= now) return false;
  clearTimers();
  token = jwt;
  expiresAt = until;
  email = String(claims.email || '').toLowerCase();
  const left = until - now;
  if (left > WARN_BEFORE_MS) {
    warnTimer = setTimeout(warnExpiry, left - WARN_BEFORE_MS);
    warnTimer.unref?.();
  }
  expiryTimer = setTimeout(() => { clearToken(); emit('expired'); reprompt(); }, left);
  expiryTimer.unref?.();
  emit('signin');
  return true;
}

function warnExpiry() {
  emit('expiring');
  import('./ui.js')
    .then((ui) => ui.toast('Your sign-in ends in a few minutes. Confirm the Google prompt to stay signed in.', 'warn'))
    .catch(() => {});
  reprompt();
}

function reprompt() {
  if (initialised) {
    try { globalThis.google.accounts.id.prompt(); } catch { /* the sign-in button still works */ }
  }
}

export function getToken() {
  if (demoMode()) return 'demo';
  return token && Date.now() < expiresAt ? token : null;
}

export function currentEmail() {
  return demoMode() ? currentDemoEmail() : email;
}

/** Drop a token the server rejected. Passing the rejected token avoids discarding a newer one. */
export function invalidate(rejected) {
  if (demoMode() || !token || (rejected && rejected !== token)) return;
  clearToken();
  emit('expired');
  reprompt();
}

export function signOut() {
  clearToken();
  email = '';
  try { globalThis.google?.accounts.id.disableAutoSelect(); } catch { /* library not loaded */ }
  emit('signout');
}

export function currentDemoEmail() {
  if (!demoEmail) {
    try { demoEmail = sessionStorage.getItem(DEMO_USER_KEY) || ''; } catch { /* storage blocked */ }
  }
  return demoEmail || 'admin@example.com';
}

export function setDemoUser(value) {
  demoEmail = value;
  try { sessionStorage.setItem(DEMO_USER_KEY, value); } catch { /* storage blocked */ }
  emit('demo');
}

/* ---------- Google library ---------- */

function loadGis() {
  if (gisPromise) return gisPromise;
  gisPromise = new Promise((resolve, reject) => {
    const ready = () => globalThis.google?.accounts?.id;
    if (ready()) return resolve();
    let script = document.querySelector(`script[src^="${GIS_SRC}"]`);
    if (!script) {
      script = document.createElement('script');
      script.src = GIS_SRC;
      script.async = true;
      document.head.appendChild(script);
    }
    const started = Date.now();
    // Polling also covers a tag from index.html that loaded or failed before we looked.
    const poll = setInterval(() => {
      if (ready()) { clearInterval(poll); resolve(); }
      else if (Date.now() - started > GIS_WAIT_MS) fail();
    }, 100);
    function fail() {
      clearInterval(poll);
      script.remove();
      gisPromise = null;
      reject(new Error('Google sign-in could not load. Check your internet connection, turn off any ad or script blocker for this site, then try again.'));
    }
    script.addEventListener('error', fail, { once: true });
  });
  return gisPromise;
}

async function setup() {
  if (!CONFIG.CLIENT_ID) throw new Error('Google sign-in is not set up yet: CLIENT_ID is missing in js/config.js (see SETUP.md).');
  await loadGis();
  if (initialised) return;
  // initialize() must be called only once per page.
  globalThis.google.accounts.id.initialize({
    client_id: CONFIG.CLIENT_ID,
    callback: (response) => acceptCredential(response.credential),
    auto_select: true,
  });
  initialised = true;
}

/** Prepare sign-in. Never rejects: renderButton() shows any problem to the user. */
export async function init() {
  if (demoMode()) return;
  try {
    await setup();
    if (!getToken()) reprompt();
  } catch { /* reported by renderButton */ }
}

export async function renderButton(el) {
  if (demoMode()) return;
  const note = (text) => {
    const p = document.createElement('p');
    p.className = 'muted';
    p.setAttribute('role', 'status');
    p.textContent = text;
    el.replaceChildren(p);
  };
  note('Loading Google sign-in...');
  try {
    await setup();
    el.replaceChildren();
    globalThis.google.accounts.id.renderButton(el, {
      type: 'standard', theme: 'outline', size: 'large', text: 'signin_with', width: 280,
    });
  } catch (err) {
    note(err.message);
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'btn';
    retry.textContent = 'Try again';
    retry.onclick = () => renderButton(el);
    el.appendChild(retry);
  }
}
