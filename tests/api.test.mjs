import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { CONFIG } from '../docs/js/config.js';
import { acceptCredential, getToken, decodeJwt, invalidate, onChange, setDemoUser } from '../docs/js/auth.js';

CONFIG.API_URL = 'https://script.example.test/exec';
const { call, ApiError, isDemo } = await import('../docs/js/api.js');

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (claims) => `${b64({ alg: 'RS256' })}.${b64(claims)}.sig`;
const nowSec = () => Math.floor(Date.now() / 1000);
const signIn = () => {
  const token = jwt({ email: 'Staff1@example.com', iat: nowSec(), exp: nowSec() + 3600 });
  assert.ok(acceptCredential(token));
  return token;
};

function mockFetch(t, impl) {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => { calls.push({ url, options }); return impl(url, options); });
  return calls;
}
const reply = (body, status = 200) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });

const rejects = (promise, code, pattern) => assert.rejects(promise, (err) => {
  assert.ok(err instanceof ApiError);
  assert.equal(err.code, code);
  if (pattern) assert.match(err.message, pattern);
  return true;
});

test('decodeJwt never throws', () => {
  for (const bad of ['', 'abc', 'a.b.c', null, undefined, 'a.!!!.c']) assert.equal(decodeJwt(bad), null);
  assert.equal(decodeJwt(jwt({ name: 'आशा' })).name, 'आशा');
});

test('unusable or expired credentials are refused; a fast device clock is tolerated', () => {
  assert.equal(acceptCredential('nonsense'), false);
  assert.equal(acceptCredential(jwt({ exp: nowSec() - 10 })), false);
  assert.ok(acceptCredential(jwt({ iat: nowSec() - 7200, exp: nowSec() - 3600 })));
  assert.ok(getToken());
  invalidate();
  assert.equal(getToken(), null);
});

test('no token: UNAUTHENTICATED without contacting the server', async (t) => {
  invalidate();
  const calls = mockFetch(t, () => reply({ ok: true, data: {} }));
  assert.equal(isDemo, false);
  await rejects(call('bootstrap'), 'UNAUTHENTICATED');
  assert.equal(calls.length, 0);
});

test('success: simple request that follows the redirect, returns data', async (t) => {
  const token = signIn();
  const calls = mockFetch(t, () => reply({ ok: true, data: { x: 1 } }));
  assert.deepEqual(await call('lead.save', { lead: { name: 'A & B' } }), { x: 1 });
  const { url, options } = calls[0];
  assert.equal(url, CONFIG.API_URL);
  assert.equal(options.method, 'POST');
  assert.equal(options.redirect, 'follow');
  assert.deepEqual(options.headers, { 'Content-Type': 'text/plain;charset=utf-8' });
  assert.deepEqual(JSON.parse(options.body), { action: 'lead.save', idToken: token, payload: { lead: { name: 'A & B' } } });
});

test('server error codes and messages pass through', async (t) => {
  signIn();
  mockFetch(t, () => reply({ ok: false, error: { code: 'CONFLICT', message: 'Someone else changed this.' } }));
  await rejects(call('lead.save'), 'CONFLICT', /Someone else/);
  assert.ok(getToken());
});

test('server UNAUTHENTICATED drops the token and notifies', async (t) => {
  signIn();
  const reasons = [];
  const off = onChange((s) => reasons.push(s.reason));
  mockFetch(t, () => reply({ ok: false, error: { code: 'UNAUTHENTICATED', message: 'Sign in again.' } }));
  await rejects(call('bootstrap'), 'UNAUTHENTICATED');
  off();
  assert.equal(getToken(), null);
  assert.deepEqual(reasons, ['expired']);
});

test('HTML, junk and malformed replies become a clear SERVER error', async (t) => {
  signIn();
  let body = '<!DOCTYPE html><title>Sign in</title>';
  mockFetch(t, () => reply(body));
  await rejects(call('bootstrap'), 'SERVER', /web page instead of data.*Anyone/);
  body = 'Service invoked too many times';
  await rejects(call('bootstrap'), 'SERVER', /could not read/);
  for (body of ['null', '{}', '{"ok":false}', '[1]']) await rejects(call('bootstrap'), 'SERVER', /unexpected/);
});

test('network failure: NETWORK, one attempt, writes are flagged as uncertain', async (t) => {
  signIn();
  const calls = mockFetch(t, () => { throw new TypeError('Failed to fetch'); });
  await rejects(call('lead.save'), 'NETWORK', /may or may not have been saved/);
  assert.equal(calls.length, 1);
  await assert.rejects(call('bootstrap'), (e) => e.code === 'NETWORK' && !/saved/.test(e.message));
});

test('gives up after 30 seconds', async (t) => {
  signIn();
  t.mock.timers.enable({ apis: ['setTimeout'] });
  mockFetch(t, (url, { signal }) => new Promise((_, rejectFetch) => signal.addEventListener('abort', () => rejectFetch(new Error('aborted')))));
  const pending = rejects(call('bootstrap'), 'NETWORK', /too long/);
  t.mock.timers.tick(30000);
  await pending;
});

test('demo mode runs CRMCore locally and never calls the network', async (t) => {
  const core = readFileSync(new URL('../docs/demo/core.js', import.meta.url), 'utf8');
  globalThis.CRMCore = vm.runInThisContext(`${core}\n;CRMCore;`);
  CONFIG.API_URL = '';
  const demo = await import('../docs/js/api.js?demo-instance');
  const calls = mockFetch(t, () => reply({}));
  assert.equal(demo.isDemo, true);
  setDemoUser('admin@example.com');
  const all = await demo.call('bootstrap');
  assert.equal(all.me.role, 'admin');
  const { lead } = await demo.call('lead.save', { lead: { name: 'Test Person', mobile: '9000000077' } });
  assert.ok((await demo.call('bootstrap')).leads.some((l) => l.id === lead.id));
  await assert.rejects(demo.call('lead.save', { lead: { name: '' } }), (e) => e.name === 'ApiError' && e.code === 'VALIDATION');
  setDemoUser('nobody@example.com');
  await assert.rejects(demo.call('bootstrap'), (e) => e.code === 'FORBIDDEN');
  assert.equal(calls.length, 0);
  CONFIG.API_URL = 'https://script.example.test/exec';
});
