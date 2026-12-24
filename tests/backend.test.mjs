import test from 'node:test';
import assert from 'node:assert/strict';
import { FakeSpreadsheet, loadAppsScript, plain, read } from './fakes.mjs';

const CLIENT_ID = 'test-client.apps.googleusercontent.com';
const soon = () => Math.floor(Date.now() / 1000) + 3600;
const claims = (over = {}) => ({
  aud: CLIENT_ID, iss: 'https://accounts.google.com', exp: String(soon()),
  email: 'admin@example.com', email_verified: 'true', ...over
});

function setUp(options) {
  const env = loadAppsScript({ spreadsheet: new FakeSpreadsheet([], options) });
  env.gas.setup();
  env.gas.Store.create(env.spreadsheet ?? env.gas.SpreadsheetApp.getActiveSpreadsheet()).insert('Staff',
    { email: 'admin@example.com', name: 'admin', role: 'admin', mobile: '', active: true });
  env.properties.CLIENT_ID = CLIENT_ID;
  env.state.tokeninfo = () => ({ code: 200, body: claims() });
  env.post = (action, payload, idToken = 'good-token') =>
    JSON.parse(env.gas.doPost({ postData: { contents: JSON.stringify({ action, idToken, payload }) } }).content);
  return env;
}

test('manifest is valid and narrow', () => {
  const manifest = JSON.parse(read('apps-script/appsscript.json'));
  assert.equal(manifest.timeZone, 'Asia/Kolkata');
  assert.equal(manifest.runtimeVersion, 'V8');
  assert.deepEqual(manifest.webapp, { executeAs: 'USER_DEPLOYING', access: 'ANYONE_ANONYMOUS' });
  assert.equal(manifest.oauthScopes.length, 4);
});

test('token verification', () => {
  const env = setUp();
  assert.equal(env.post('bootstrap', {}).ok, true);
  const rejected = [
    claims({ aud: 'someone-else.apps.googleusercontent.com' }),
    claims({ exp: String(Math.floor(Date.now() / 1000) - 10) }),
    claims({ email_verified: 'false' }),
    claims({ iss: 'https://evil.example.com' }),
    claims({ email: undefined })
  ];
  rejected.forEach((body, i) => {
    env.state.tokeninfo = () => ({ code: 200, body });
    assert.equal(env.post('bootstrap', {}, 'bad-' + i).error.code, 'UNAUTHENTICATED', 'case ' + i);
  });
  env.state.tokeninfo = () => ({ code: 400, body: { error: 'invalid_token' } });
  assert.equal(env.post('bootstrap', {}, 'garbage').error.code, 'UNAUTHENTICATED');
  assert.equal(env.post('bootstrap', {}, '').error.code, 'UNAUTHENTICATED');
  env.state.tokeninfo = () => ({ code: 500, body: {} });
  assert.equal(env.post('bootstrap', {}, 'other').error.code, 'SERVER');
});

test('a verified token is cached under its hash, never longer than it lives', () => {
  const env = setUp();
  env.post('bootstrap', {});
  env.post('bootstrap', {});
  assert.equal(env.state.fetches.length, 1);
  const [[key, entry]] = [...env.cache];
  assert.ok(!key.includes('good-token'));
  assert.equal(entry.ttl, 300);
  env.state.tokeninfo = () => ({ code: 200, body: claims({ exp: String(Math.floor(Date.now() / 1000) + 60) }) });
  env.post('bootstrap', {}, 'short-lived');
  assert.ok([...env.cache.values()][1].ttl <= 60);
});

test('doPost: errors, lock and no leaked internals', () => {
  const env = setUp();
  assert.equal(JSON.parse(env.gas.doPost({ postData: { contents: 'not json' } }).content).error.code, 'VALIDATION');
  env.state.locked = true;
  assert.equal(env.post('lead.save', { lead: { name: 'A', remark: 'r' } }).error.code, 'BUSY');
  assert.equal(env.post('bootstrap', {}).ok, true, 'reads do not need the lock');
  env.state.locked = false;
  env.spreadsheet.sheets = env.spreadsheet.sheets.filter((s) => s.name !== 'Leads');
  const reply = env.post('bootstrap', {});
  assert.deepEqual(reply.error, { code: 'SERVER', message: 'Something went wrong. Please try again.' });
  assert.equal(env.state.errors.length, 1);
});

for (const stripsApostrophe of [true, false]) {
  test(`text that looks like a formula round-trips (Sheets strips the apostrophe: ${stripsApostrophe})`, () => {
    const env = setUp({ stripsApostrophe });
    const values = {
      name: '=HYPERLINK("http://example.com","x")', remark: '-5 floors', location: '@home',
      budget: '+50 lakh', nextAction: "'quoted'", mobile: '+971500000001'
    };
    const saved = env.post('lead.save', { lead: values }).data.lead;
    const sheet = env.spreadsheet.getSheetByName('Leads');
    const back = env.post('bootstrap', {}).data.leads[0];
    for (const [field, value] of Object.entries(values)) {
      assert.equal(saved[field], value, field);
      assert.equal(back[field], value, field);
    }
    assert.deepEqual(sheet.formulas, [], 'nothing reached a cell as a formula');
    const edited = env.post('lead.save', { lead: { id: back.id, updatedAt: back.updatedAt, remark: '=1+1' } });
    assert.equal(edited.data.lead.remark, '=1+1');
    assert.equal(env.post('bootstrap', {}).data.leads[0].remark, '=1+1');
  });
}

test('Store reads by header name, keeps extra columns and converts Date cells', () => {
  const env = setUp();
  env.post('lead.save', { lead: { name: 'A Buyer', remark: 'r' } });
  const sheet = env.spreadsheet.getSheetByName('Leads');
  /* Someone reorders two columns, adds their own, and types real dates. */
  const data = sheet.getDataRange().getValues();
  const nameAt = data[0].indexOf('name');
  data.forEach((line, i) => {
    [line[0], line[nameAt]] = [line[nameAt], line[0]];
    line.push(i ? 'keep me' : 'My column');
  });
  data[1][data[0].indexOf('date')] = new Date('2026-03-09T18:30:00Z');
  data[1][data[0].indexOf('budget')] = 5000000;
  sheet.data = data;
  const lead = env.post('bootstrap', {}).data.leads[0];
  assert.equal(lead.date, '2026-03-10');
  assert.equal(lead.budget, '5000000');
  assert.equal(lead.name, 'A Buyer');
  assert.equal(env.post('lead.save', { lead: { id: lead.id, updatedAt: lead.updatedAt, location: 'East' } }).ok, true);
  assert.equal(sheet.objects()[0]['My column'], 'keep me');
  assert.equal(sheet.objects()[0].location, 'East');
  assert.equal(sheet.objects()[0].id, 'SRP-001');
});

test('booleans survive the sheet', () => {
  const env = setUp();
  env.post('lead.save', { lead: { name: 'A', remark: 'r' } });
  const made = env.post('followUp.save', { followUp: { leadId: 'SRP-001', dueDate: '2026-03-10' } }).data.followUp;
  env.post('followUp.save', { followUp: { id: made.id, updatedAt: made.updatedAt, done: true } });
  const data = plain(env.post('bootstrap', {}).data);
  assert.equal(data.followUps[0].done, true);
  assert.equal(data.me.active, true);
  assert.equal(data.templates[0].active, true);
});

test('numbers typed into the Leads tab become leads on the next load', () => {
  const env = setUp();
  const store = () => env.gas.Store.create(env.spreadsheet);
  store().insert('Staff', { email: 's@example.com', name: 'Sam Demo', role: 'staff', mobile: '', active: true });
  store().insert('Leads', { id: 'SRP-007', name: 'Old', mobile: '9000000001', status: 'WIP', updatedAt: 'x' });
  const sheet = env.spreadsheet.getSheetByName('Leads');
  const columns = plain(env.gas.CRMCore.SCHEMA.Leads);
  const typed = (values) => sheet.data.push(columns.map((c) => values[c] ?? ''));
  typed({ mobile: 9000000002 });
  typed({ mobile: '+91 90000 00001', name: 'Twin', assignedTo: 'sam demo', date: '05.01.2026', status: 'wip' });
  typed({});
  typed({ mobile: 'ask at gate', assignedTo: 'Nobody', date: 'soon' });
  typed({ remark: 'only a note' });

  const { data } = env.post('bootstrap', {});
  const [, a, b, c] = data.leads;
  assert.equal(data.leads.length, 4);
  assert.deepEqual([a.id, a.name, a.mobile, a.status, a.assignedTo, a.date], ['SRP-008', 'No name', '9000000002', 'New', '', data.today]);
  assert.deepEqual([b.id, b.name, b.mobile, b.status, b.assignedTo, b.date], ['SRP-009', 'Twin', '9000000001', 'WIP', 's@example.com', '2026-01-05']);
  assert.deepEqual([c.id, c.mobile, c.date], ['SRP-010', 'ask at gate', data.today]);
  const detail = (id) => store().all('Activity').find((x) => x.leadId === id).detail;
  assert.match(detail('SRP-009'), /Same number as SRP-007/);
  assert.match(detail('SRP-010'), /soon.*Nobody/);
  assert.equal(sheet.data.at(-1)[columns.indexOf('id')], '', 'a note alone is left alone');

  const writes = sheet.writes;
  assert.equal(env.post('bootstrap', {}).data.leads.length, 4);
  assert.equal(sheet.writes, writes, 'nothing is written twice');
  const saved = env.post('lead.save', { lead: { id: a.id, updatedAt: a.updatedAt, status: 'Called' } });
  assert.equal(saved.data.lead.status, 'Called');
});

test('typed numbers wait while someone saves, and until the old sheet is imported', () => {
  const env = setUp();
  const sheet = env.spreadsheet.getSheetByName('Leads');
  const columns = plain(env.gas.CRMCore.SCHEMA.Leads);
  sheet.data.push(columns.map((c) => (c === 'mobile' ? '9000000002' : '')));
  env.state.locked = true;
  assert.equal(env.post('bootstrap', {}).data.leads.length, 0);
  env.state.locked = false;
  const legacy = env.spreadsheet.insertSheet('Sales Tracking');
  assert.equal(env.post('bootstrap', {}).data.leads.length, 0);
  legacy.name = 'Other';
  assert.equal(env.post('bootstrap', {}).data.leads.length, 1);
});

test('any Google account may enter while the switch is on; blocked people stay out', () => {
  const env = setUp();
  const store = () => env.gas.Store.create(env.spreadsheet);
  const staff = () => store().all('Staff').map((s) => [s.email, s.role, s.active]);
  let n = 0;
  const as = (email, action = 'bootstrap') => {
    env.state.tokeninfo = () => ({ code: 200, body: claims({ email }) });
    return env.post(action, {}, 'token-' + n++);
  };
  assert.equal(as('Friend@example.com').data.me.email, 'friend@example.com');
  assert.equal(as('friend@example.com').ok, true);
  assert.deepEqual(plain(staff().slice(1)), [['friend@example.com', 'staff', true]], 'added once, never as admin');
  assert.equal(as('friend@example.com', 'activity.list').error.code, 'FORBIDDEN');

  store().update('Staff', 'email', 'friend@example.com', { active: false });
  assert.equal(as('friend@example.com').error.code, 'FORBIDDEN');
  assert.equal(staff()[1][2], false);

  store().update('Settings', 'key', 'anyGoogleAccount', { value: 'FALSE' });
  assert.equal(as('stranger@example.com').error.code, 'FORBIDDEN');
  assert.equal(staff().length, 2);
  env.gas.setup();
  assert.equal(as('stranger@example.com').error.code, 'FORBIDDEN', 'running setup again keeps the switch off');

  store().update('Settings', 'key', 'anyGoogleAccount', { value: 'TRUE' });
  env.state.locked = true;
  assert.equal(as('stranger@example.com').error.code, 'BUSY');
  env.state.locked = false;
  assert.equal(as('stranger@example.com').ok, true);
});

test('everyone who gets in is listed once on the Logins tab', () => {
  const env = setUp();
  const store = () => env.gas.Store.create(env.gas.SpreadsheetApp.getActiveSpreadsheet());
  const as = (email) => {
    env.state.tokeninfo = () => ({ code: 200, body: claims({ email }) });
    return env.post('bootstrap', {}, 'token-' + email);
  };
  assert.equal(store().all('Logins').length, 0);
  assert.equal(as('Friend@example.com').ok, true);
  assert.equal(as('friend@example.com').ok, true);
  assert.equal(as('admin@example.com').ok, true);
  const list = store().all('Logins').map(plain);
  assert.deepEqual(list.map((x) => x.email), ['friend@example.com', 'admin@example.com']);
  assert.match(list[0].firstLogin, /^\d{4}-\d\d-\d\d \d\d:\d\d$/);
  assert.equal(list[0].lastLogin, list[0].firstLogin);

  store().update('Logins', 'email', 'friend@example.com', { firstLogin: '2026-01-02 09:00', lastLogin: '2026-01-02 09:00' });
  as('friend@example.com');
  const again = store().all('Logins')[0];
  assert.equal(again.firstLogin, '2026-01-02 09:00', 'first login is kept');
  assert.notEqual(again.lastLogin, '2026-01-02 09:00', 'last login moves on');

  store().update('Staff', 'email', 'friend@example.com', { active: false });
  store().update('Logins', 'email', 'friend@example.com', { lastLogin: '2026-01-02 09:00' });
  assert.equal(as('friend@example.com').error.code, 'FORBIDDEN');
  assert.equal(store().all('Logins')[0].lastLogin, '2026-01-02 09:00', 'a blocked person is not logged in');
});

test('login still works when the Logins tab is missing or busy', () => {
  const env = setUp();
  env.state.locked = true;
  assert.equal(env.post('bootstrap', {}).ok, true);
  env.state.locked = false;
  const ss = env.gas.SpreadsheetApp.getActiveSpreadsheet();
  ss.sheets.splice(ss.sheets.findIndex((x) => x.getName() === 'Logins'), 1);
  assert.equal(env.post('bootstrap', {}).ok, true);
});
