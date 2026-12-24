// Shell: sign-in gate, hash router, navigation, theme and load states.
import { h, clear, icon, toast, openDialog, emptyState } from './ui.js';
import { state, load, reset, subscribe } from './store.js';
import { isDemo } from './api.js';
import * as auth from './auth.js';
import { CONFIG } from './config.js';
import * as dashboard from './views/dashboard.js';
import * as calls from './views/calls.js';
import * as today from './views/today.js';
import * as leads from './views/leads.js';
import * as pipeline from './views/pipeline.js';
import * as leadView from './views/lead.js';
import * as visits from './views/visits.js';
import * as bookings from './views/bookings.js';
import * as signin from './views/signin.js';
import * as admin from './views/admin.js';

const ROUTES = {
  '': { view: dashboard, title: 'Dashboard', icon: 'home' },
  calls: { view: calls, title: 'Calls', icon: 'phone' },
  today: { view: today, title: 'Today', icon: 'today' },
  leads: { view: leads, title: 'Leads', icon: 'leads' },
  pipeline: { view: pipeline, title: 'Pipeline', icon: 'pipeline' },
  lead: { view: leadView, title: 'Lead', parent: 'leads' },
  visits: { view: visits, title: 'Visits', icon: 'visits' },
  bookings: { view: bookings, title: 'Bookings', icon: 'bookings' },
  admin: { view: admin, title: 'Admin', icon: 'admin', adminOnly: true }
};
const SIDEBAR = ['', 'calls', 'today', 'leads', 'pipeline', 'visits', 'bookings', 'admin'];
const BOTTOM = ['calls', 'today', 'leads', 'pipeline'];
const DEMO_USERS = ['admin@example.com', 'staff1@example.com', 'staff2@example.com'];
const PROJECT = CONFIG.PROJECT_NAME || 'Sales CRM';

const root = document.getElementById('app');
const demoNames = new Map();

let main = null;
let cleanup = null;
let viewToken = 0;
let loadToken = 0;
let loading = false;
let refreshButton = null;
let authOverlay = null;
let overlayCleanup = null;
let lastRoute = '';

const isAdmin = () => !!state.me && state.me.role === 'admin';
const signedIn = () => isDemo || !!auth.getToken();

/* ---------- theme ---------- */

const systemDark = window.matchMedia('(prefers-color-scheme: dark)');
function storedTheme() {
  try { return localStorage.getItem('crm-theme'); } catch { return null; }
}
function effectiveTheme() {
  return document.documentElement.dataset.theme || (systemDark.matches ? 'dark' : 'light');
}
if (['light', 'dark'].includes(storedTheme())) document.documentElement.dataset.theme = storedTheme();

function themeButton() {
  const button = h('button', { type: 'button', class: 'btn btn-quiet btn-icon' });
  const paint = () => {
    const dark = effectiveTheme() === 'dark';
    button.replaceChildren(icon(dark ? 'sun' : 'moon'));
    button.setAttribute('aria-label', dark ? 'Use light theme' : 'Use dark theme');
    button.title = button.getAttribute('aria-label');
  };
  button.addEventListener('click', () => {
    const next = effectiveTheme() === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem('crm-theme', next); } catch { /* storage blocked: lasts until reload */ }
    paint();
  });
  paint();
  return button;
}

/* ---------- shell ---------- */

function runCleanup() {
  viewToken += 1;
  const fn = cleanup;
  cleanup = null;
  if (fn) {
    try { fn(); } catch (err) { console.error(err); }
  }
}

function closeDialogs() {
  for (const dialog of document.querySelectorAll('dialog[open]')) {
    if (dialog !== authOverlay) dialog.close();
  }
}

function teardownShell() {
  runCleanup();
  main = null;
  refreshButton = null;
  lastRoute = '';
}

const navLink = (key) => h('a', { href: `#/${key}`, dataset: { route: key } }, icon(ROUTES[key].icon), h('span', null, ROUTES[key].title));
const navKeys = () => SIDEBAR.filter((key) => !ROUTES[key].adminOnly || isAdmin());

function openMore() {
  const dialog = openDialog({
    title: 'More',
    body: h('nav', { class: 'stack', 'aria-label': 'More pages' }, navKeys().filter((k) => !BOTTOM.includes(k))
      .map((key) => h('a', { class: 'btn', href: `#/${key}`, onclick: () => dialog.close() }, icon(ROUTES[key].icon), ROUTES[key].title)))
  });
}

function demoBanner() {
  for (const s of state.staff) demoNames.set(String(s.email).toLowerCase(), s.name);
  const current = auth.currentDemoEmail();
  const users = DEMO_USERS.includes(current) ? DEMO_USERS : [...DEMO_USERS, current];
  const select = h('select', { id: 'demo-user', value: current }, users.map((email) =>
    h('option', { value: email }, demoNames.has(email) ? `${demoNames.get(email)} (${email.split('@')[0]})` : email.split('@')[0])));
  select.addEventListener('change', () => auth.setDemoUser(select.value));
  return h('div', { class: 'demo-banner' },
    h('strong', null, 'Demo mode'),
    h('span', { class: 'demo-note' }, 'Invented data, kept only in this browser tab.'),
    h('label', { for: 'demo-user' }, 'View as'),
    select);
}

function buildShell() {
  main = h('main', { id: 'main', tabindex: '-1' });
  refreshButton = h('button', { type: 'button', class: 'btn btn-quiet btn-icon', 'aria-label': 'Refresh data', title: 'Refresh data', onclick: refreshData }, icon('refresh'));
  const skip = h('a', { class: 'skip', href: '#main', onclick: (e) => { e.preventDefault(); main.focus(); } }, 'Skip to content');
  clear(root).append(
    skip,
    h('div', { class: 'shell' },
      h('nav', { class: 'sidebar', 'aria-label': 'Main' }, h('p', { class: 'brand' }, PROJECT), navKeys().map(navLink)),
      h('div', { class: 'main-col' },
        isDemo ? demoBanner() : null,
        h('header', { class: 'topbar' },
          h('span', { class: 'who' }, `${state.me.name || state.me.email}, ${isAdmin() ? 'admin' : 'staff'}`),
          refreshButton,
          themeButton(),
          isDemo ? null : h('button', { type: 'button', class: 'btn btn-quiet btn-icon', 'aria-label': 'Sign out', title: 'Sign out', onclick: () => auth.signOut() }, icon('signout'))),
        main)),
    h('nav', { class: 'bottom-nav', 'aria-label': 'Main' }, BOTTOM.map(navLink),
      h('button', { type: 'button', dataset: { route: 'more' }, onclick: openMore }, icon('more'), h('span', null, 'More'))));
}

/* ---------- router ---------- */

function parseHash() {
  const [path, query = ''] = location.hash.replace(/^#\/?/, '').split('?');
  const [name = '', ...rest] = path.split('/');
  let id = rest.join('/');
  try { id = decodeURIComponent(id); } catch { /* keep the raw text */ }
  return { name, id, query: new URLSearchParams(query) };
}

function markNav(name) {
  const route = ROUTES[name];
  const active = route ? route.parent ?? name : null;
  for (const el of root.querySelectorAll('[data-route]')) {
    const key = el.dataset.route;
    const current = key === active || (key === 'more' && el.closest('.bottom-nav') && route && !BOTTOM.includes(active));
    if (current) el.setAttribute('aria-current', 'page');
    else el.removeAttribute('aria-current');
  }
}

function renderRoute() {
  if (!main || !state.me) return;
  const params = parseHash();
  const route = Object.hasOwn(ROUTES, params.name) ? ROUTES[params.name] : null;
  if (route && route.adminOnly && !isAdmin()) {
    history.replaceState(null, '', '#/');
    renderRoute();
    return;
  }
  const key = `${params.name}/${params.id}`;
  const moved = key !== lastRoute;
  lastRoute = key;
  const focusId = !moved && main.contains(document.activeElement) ? document.activeElement.id : '';

  runCleanup();
  const token = viewToken;
  // A fresh box per render, so late async work from an old view cannot touch the new one.
  const box = h('div');
  clear(main).append(box);
  markNav(params.name);
  document.title = `${route ? route.title : 'Not found'} - ${PROJECT}`;

  const keep = (result) => {
    if (typeof result !== 'function') return;
    if (token === viewToken) cleanup = result;
    else result();
  };
  const broken = (err) => {
    console.error(err);
    if (token !== viewToken) return;
    clear(box).append(emptyState('This screen could not be shown', 'Refresh the data, or open another page.',
      h('button', { type: 'button', class: 'btn', onclick: refreshData }, 'Refresh data')));
  };
  if (!route) {
    box.append(emptyState('Page not found', 'That link does not lead anywhere.', h('a', { class: 'btn', href: '#/' }, 'Go to the dashboard')));
  } else {
    try {
      const result = route.view.render(box, params);
      if (result && typeof result.then === 'function') result.then(keep, broken);
      else keep(result);
    } catch (err) {
      broken(err);
    }
  }

  if (moved) {
    window.scrollTo(0, 0);
    main.focus({ preventScroll: true });
  } else if (focusId) document.getElementById(focusId)?.focus({ preventScroll: true });
}

/* ---------- loading ---------- */

function fullPage(...content) {
  teardownShell();
  clear(root).append(h('main', { class: 'center-page stack' }, ...content));
}

function showSignIn(error) {
  teardownShell();
  clear(root);
  const box = h('main', { id: 'main', class: 'center-page' });
  root.append(box);
  document.title = `Sign in - ${PROJECT}`;
  cleanup = signin.render(box, error ? { error } : {}) || null;
}

function showLoadError(err) {
  const forbidden = err.code === 'FORBIDDEN';
  fullPage(
    h('h1', null, forbidden ? 'No access' : 'Could not load the CRM'),
    h('p', { role: 'alert' }, err.message || 'Something went wrong.'),
    h('div', { class: 'actions' },
      h('button', { type: 'button', class: 'btn btn-primary', onclick: start }, 'Try again'),
      !isDemo ? h('button', { type: 'button', class: 'btn', onclick: () => auth.signOut() }, 'Use another account') : null,
      isDemo && forbidden ? h('button', { type: 'button', class: 'btn', onclick: () => auth.setDemoUser(DEMO_USERS[0]) }, 'View as admin') : null));
}

async function start() {
  const mine = ++loadToken;
  loading = true;
  fullPage(h('p', { class: 'loading', role: 'status' }, 'Loading leads…'));
  try {
    await load();
    if (mine !== loadToken) return;
    loading = false;
    if (!state.me) throw new Error('The server did not say who you are. Try again.');
    buildShell();
    renderRoute();
  } catch (err) {
    if (mine !== loadToken) return;
    loading = false;
    console.error(err);
    // The demo has no sign-in to go back to, so it uses the plain error page.
    if (!isDemo && (err.code === 'UNAUTHENTICATED' || err.code === 'FORBIDDEN')) showSignIn(err);
    else showLoadError(err);
  }
}

async function refreshData() {
  if (loading || !main) return;
  loading = true;
  refreshButton.disabled = true;
  const mine = ++loadToken;
  try {
    await load();
    if (mine !== loadToken) return;
    loading = false;
    const roleChanged = document.querySelector('[data-route="admin"]') === null ? isAdmin() : !isAdmin();
    if (roleChanged) buildShell();
    // The admin screen redraws itself; rebuilding it would lose unsaved text.
    if (roleChanged || parseHash().name !== 'admin') renderRoute();
    toast('Data refreshed', 'ok');
  } catch (err) {
    if (mine !== loadToken) return;
    loading = false;
    // What is on screen stays; only the refresh failed.
    toast(err.message || 'Could not refresh. Try again.', 'error');
  } finally {
    if (refreshButton) refreshButton.disabled = false;
  }
}

/* ---------- sign-in changes ---------- */

// Shown on top of whatever is open, so half-typed forms survive signing in again.
function showAuthOverlay() {
  if (authOverlay) return;
  const box = h('div', { class: 'dialog-body stack' });
  const dialog = h('dialog', { class: 'dialog', 'aria-label': 'Sign in again' },
    box,
    h('footer', { class: 'dialog-foot' }, h('button', { type: 'button', class: 'btn btn-quiet', onclick: () => auth.signOut() }, 'Sign out')));
  dialog.addEventListener('cancel', (e) => e.preventDefault());
  dialog.addEventListener('close', () => {
    // Browsers may close it on a second Escape; put it back while still signed out.
    if (authOverlay === dialog) {
      authOverlay = null;
      if (overlayCleanup) overlayCleanup();
      overlayCleanup = null;
      dialog.remove();
      showAuthOverlay();
    }
  });
  authOverlay = dialog;
  document.body.append(dialog);
  overlayCleanup = signin.render(box, {}) || null;
  dialog.showModal();
}

function hideAuthOverlay() {
  const dialog = authOverlay;
  authOverlay = null;
  if (overlayCleanup) overlayCleanup();
  overlayCleanup = null;
  if (dialog) {
    dialog.close();
    dialog.remove();
  }
}

function dropData() {
  loadToken += 1;
  loading = false;
  closeDialogs();
  reset();
}

function onAuthChange({ reason, email }) {
  if (reason === 'demo') {
    dropData();
    start();
  } else if (reason === 'expired') {
    if (state.me) showAuthOverlay();
    else if (!loading) showSignIn();
  } else if (reason === 'signin') {
    hideAuthOverlay();
    if (!state.me) start();
    else if (email && email.toLowerCase() !== state.me.email.toLowerCase()) {
      // A different person: nothing of the previous one may stay on screen.
      dropData();
      start();
    }
  } else if (reason === 'signout') {
    hideAuthOverlay();
    dropData();
    showSignIn();
  }
}

/* ---------- boot ---------- */

subscribe(() => {
  // The admin screen keeps its own state and redraws itself.
  if (!loading && parseHash().name !== 'admin') renderRoute();
});
window.addEventListener('hashchange', () => {
  if (!main) return;
  closeDialogs();
  renderRoute();
});

async function boot() {
  auth.onChange(onAuthChange);
  if (!isDemo) await auth.init();
  if (loading || state.me) return;
  if (signedIn()) start();
  else showSignIn();
}

boot();
