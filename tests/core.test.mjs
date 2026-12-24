import test from 'node:test';
import assert from 'node:assert/strict';
import { loadCore, plain } from './fakes.mjs';
import { seed } from './seed.js';
import { MISSED_CALLS, STATUSES } from '../docs/js/format.js';

const Core = loadCore();
const TODAY = '2026-03-10';
const ADMIN = 'admin@example.com';
const S1 = 'staff1@example.com';
const S2 = 'staff2@example.com';

function memoryStore(data = seed(TODAY)) {
  const db = structuredClone(data);
  return {
    db,
    all: (tab) => db[tab].map((r) => ({ ...r })),
    insert: (tab, obj) => db[tab].push(plain(obj)),
    update(tab, key, value, obj) {
      const row = db[tab].find((r) => r[key] === value);
      assert.ok(row, 'update of a missing row');
      Object.assign(row, plain(obj));
    }
  };
}

let tick = 0;
function call(store, email, action, payload, extra = {}) {
  const now = new Date(Date.UTC(2026, 2, 10, 6, 0, 0) + tick++ * 1000).toISOString();
  return plain(Core.handle(store, { email, now, today: TODAY, ...extra }, action, payload));
}

function error(fn) {
  try {
    fn();
  } catch (e) {
    assert.ok(e.code, 'expected a CRM error, got ' + e.stack);
    return { code: e.code, message: e.message };
  }
  assert.fail('expected an error');
}

const lead = (store, id) => store.db.Leads.find((l) => l.id === id);
const mine = (store, email, status) =>
  store.db.Leads.find((l) => l.assignedTo === email && (!status || l.status === status));
const newLead = (over = {}) => ({ name: 'Test Buyer', mobile: '9000000055', ...over });

test('seed: schema, statuses and templates match Core', () => {
  const data = seed(TODAY);
  assert.deepEqual(Object.keys(data).sort(), Object.keys(plain(Core.SCHEMA)).sort());
  for (const [tab, rows] of Object.entries(data)) {
    for (const row of rows) assert.deepEqual(Object.keys(row).sort(), plain(Core.SCHEMA[tab]).sort(), tab);
  }
  assert.equal(data.Leads.length, 24);
  assert.equal(new Set(data.Leads.map((l) => l.status)).size, 8);
  assert.ok(data.Leads.every((l) => /^90000000\d\d$/.test(l.mobile)));
  assert.deepEqual(data.Templates, plain(Core.DEFAULT_TEMPLATES).map(({ id, name, body, active }) => ({ id, name, body, active })));
  for (const s of data.Settings) assert.deepEqual(JSON.parse(s.value), plain(Core.DEFAULT_SETTINGS[s.key]));
  assert.ok(data.FollowUps.some((f) => !f.done && f.dueDate < TODAY));
  assert.ok(data.FollowUps.some((f) => !f.done && f.dueDate === TODAY));
  assert.ok(data.FollowUps.some((f) => !f.done && f.dueDate > TODAY));
});

test('unknown and inactive users are refused', () => {
  const store = memoryStore();
  assert.equal(error(() => call(store, 'nobody@example.com', 'bootstrap', {})).code, 'FORBIDDEN');
  assert.equal(error(() => call(store, '', 'bootstrap', {})).code, 'FORBIDDEN');
  store.db.Staff[1].active = false;
  assert.equal(error(() => call(store, S1, 'bootstrap', {})).code, 'FORBIDDEN');
  assert.equal(call(store, ' Admin@Example.COM ', 'bootstrap', {}).me.role, 'admin');
});

test('unknown actions, including prototype names, are refused', () => {
  const store = memoryStore();
  for (const action of ['lead.delete', 'constructor', '__proto__', 'toString', undefined]) {
    assert.equal(error(() => call(store, ADMIN, action, {})).code, 'VALIDATION');
  }
});

test('bootstrap: everyone sees all leads; colleagues\' mobiles and inactive templates stay with admins', () => {
  const store = memoryStore();
  store.db.Templates[0].active = false;
  store.db.Leads.push({ ...store.db.Leads[0], id: '', name: 'half typed' });
  const data = call(store, S1, 'bootstrap', {});
  const all = call(store, ADMIN, 'bootstrap', {});
  for (const key of ['leads', 'visits', 'followUps', 'bookings']) assert.deepEqual(data[key], all[key], key);
  assert.equal(data.leads.length, 24, 'a row without an ID is not sent');
  assert.deepEqual(data.staff.map((s) => [s.email, !!s.mobile]), [[ADMIN, false], [S1, true], [S2, false]]);
  assert.ok(all.staff.every((s) => s.mobile));
  assert.equal(data.templates.length, 4);
  assert.equal(all.templates.length, 5);
  assert.equal(data.today, TODAY);
  assert.equal(data.lists.statuses.length, 8);
});

test('staff work on each other\'s leads; missing and blank IDs are refused', () => {
  const store = memoryStore();
  const other = mine(store, S2, 'WIP');
  const saved = call(store, S1, 'lead.save', { lead: { id: other.id, updatedAt: other.updatedAt, remark: 'x' } }).lead;
  assert.equal(saved.remark, 'x');
  assert.equal(saved.assignedTo, S2, 'editing does not take the lead over');
  assert.ok(call(store, S1, 'visit.save', { visit: { leadId: other.id, date: TODAY } }).visit.id);
  assert.ok(call(store, S1, 'lead.history', { leadId: other.id }).activity.length);
  store.db.Leads.push({ ...other, id: '' });
  for (const leadId of ['SRP-999', '', undefined]) {
    assert.equal(error(() => call(store, S1, 'lead.history', { leadId })).code, 'NOT_FOUND');
    assert.equal(error(() => call(store, S1, 'visit.save', { visit: { leadId, date: TODAY } })).code, 'NOT_FOUND');
  }
});

test('admin actions are closed to staff', () => {
  const store = memoryStore();
  for (const [action, payload] of [
    ['staff.save', { staff: { email: S1, role: 'admin' } }],
    ['template.save', { template: { name: 'a', body: 'b' } }],
    ['settings.save', { key: 'sources', values: ['a'] }],
    ['activity.list', {}]
  ]) assert.equal(error(() => call(store, S1, action, payload)).code, 'FORBIDDEN', action);
});

test('create: protected fields are ignored and the creator is the default owner', () => {
  const store = memoryStore();
  const { lead: saved } = call(store, S1, 'lead.save', {
    lead: newLead({ createdAt: '1999', updatedAt: '1999', createdBy: S2, activity: [], extra: 1 })
  });
  assert.equal(saved.id, 'SRP-025');
  assert.equal(saved.assignedTo, S1);
  assert.equal(saved.status, 'New');
  assert.equal(saved.date, TODAY);
  assert.notEqual(saved.createdAt, '1999');
  assert.equal(saved.updatedAt, saved.createdAt);
  assert.deepEqual(Object.keys(saved), plain(Core.SCHEMA.Leads));
  const { visit } = call(store, S1, 'visit.save', { visit: { leadId: saved.id, createdBy: S2, createdAt: '1999' } });
  assert.equal(visit.createdBy, S1);
  assert.notEqual(visit.createdAt, '1999');
});

test('patch changes only supplied known fields', () => {
  const store = memoryStore();
  const before = { ...mine(store, S1) };
  const { lead: saved } = call(store, S1, 'lead.save', {
    lead: { id: before.id, updatedAt: before.updatedAt, budget: '99 lakh', createdAt: '1999', nonsense: 'x' }
  });
  assert.equal(saved.budget, '99 lakh');
  assert.equal(saved.createdAt, before.createdAt);
  assert.notEqual(saved.updatedAt, before.updatedAt);
  assert.deepEqual({ ...saved, budget: 0, updatedAt: 0 }, { ...before, budget: 0, updatedAt: 0 });
  assert.match(store.db.Activity.at(-1).detail, /Changed lead: budget/);
});

test('CONFLICT on a stale or missing updatedAt, for leads and child rows', () => {
  const store = memoryStore();
  const own = { ...mine(store, S1) };
  const edit = (updatedAt) => call(store, S1, 'lead.save', { lead: { id: own.id, updatedAt, remark: 'n' } });
  const first = edit(own.updatedAt);
  assert.equal(error(() => edit(own.updatedAt)).code, 'CONFLICT');
  assert.equal(error(() => edit(undefined)).code, 'CONFLICT');
  edit(first.lead.updatedAt);
  const followUp = store.db.FollowUps.find((f) => lead(store, f.leadId).assignedTo === S1);
  assert.equal(error(() => call(store, S1, 'followUp.save', {
    followUp: { id: followUp.id, updatedAt: 'old', done: true }
  })).code, 'CONFLICT');
  /* Two writes within the same millisecond still produce different stamps. */
  const now = '2030-01-01T00:00:00.000Z';
  const a = call(store, S1, 'lead.save', { lead: { id: own.id, updatedAt: lead(store, own.id).updatedAt } }, { now });
  const b = call(store, S1, 'lead.save', { lead: { id: own.id, updatedAt: a.lead.updatedAt } }, { now });
  assert.notEqual(a.lead.updatedAt, b.lead.updatedAt);
});

test('mobile numbers are normalised', () => {
  for (const [input, expected] of [
    ['90000 00001', '9000000001'], ['+91 90000-00001', '9000000001'], ['09000000001', '9000000001'],
    ['919000000001', '9000000001'], ['0091 9000000001', '9000000001'], ['+971 50 000 0001', '+971500000001'],
    ['', ''], ['12345', null], ['+1234567', null], ['+9112345678', null], ['abc', null]
  ]) assert.equal(Core.normaliseMobile(input), expected, input);
});

test('lead validation', () => {
  const store = memoryStore();
  const bad = (over) => error(() => call(store, ADMIN, 'lead.save', { lead: newLead(over) })).code;
  assert.equal(bad({ name: ' ' }), 'VALIDATION');
  assert.equal(bad({ mobile: '123' }), 'VALIDATION');
  assert.equal(bad({ mobile: '', remark: '' }), 'VALIDATION');
  assert.equal(bad({ email: 'nope' }), 'VALIDATION');
  assert.equal(bad({ status: 'Maybe' }), 'VALIDATION');
  assert.equal(bad({ status: 'Dead' }), 'VALIDATION');
  assert.equal(bad({ date: '2026-02-31' }), 'VALIDATION');
  assert.equal(bad({ remark: 'x'.repeat(5001) }), 'VALIDATION');
  assert.equal(bad({ name: { a: 1 } }), 'VALIDATION');
  assert.equal(bad({ assignedTo: 'nobody@example.com' }), 'VALIDATION');
  assert.equal(error(() => call(store, ADMIN, 'lead.save', {})).code, 'VALIDATION');
  assert.equal(store.db.Leads.length, 24, 'nothing written');
  assert.ok(call(store, ADMIN, 'lead.save', { lead: newLead({ mobile: '', remark: 'met at gate' }) }).lead.id);
});

test('an old row with an odd mobile can still be edited', () => {
  const store = memoryStore();
  const row = store.db.Leads[0];
  row.mobile = 'ask reception';
  const { lead: saved } = call(store, ADMIN, 'lead.save', {
    lead: { ...row, remark: 'updated' }
  });
  assert.equal(saved.mobile, 'ask reception');
});

test('DUPLICATE is checked across everyone and names the lead', () => {
  const store = memoryStore();
  const other = mine(store, S2);
  const forStaff = error(() => call(store, S1, 'lead.save', { lead: newLead({ mobile: '+91 ' + other.mobile }) }));
  assert.equal(forStaff.code, 'DUPLICATE');
  assert.ok(forStaff.message.includes(other.id));
  assert.ok(call(store, S1, 'lead.save', { lead: newLead({ mobile: other.mobile }), allowDuplicate: true }).lead);
  /* Saving a lead with its own number is not a duplicate. */
  const own = mine(store, S1);
  assert.ok(call(store, S1, 'lead.save', { lead: { id: own.id, updatedAt: own.updatedAt, mobile: own.mobile } }));
});

test('anyone can reassign, but only to active staff', () => {
  const store = memoryStore();
  const own = mine(store, S1);
  const move = (assignedTo) => () => call(store, S1, 'lead.save', {
    lead: { id: own.id, updatedAt: lead(store, own.id).updatedAt, assignedTo }
  });
  assert.equal(error(move('')).code, 'VALIDATION');
  store.db.Staff[2].active = false;
  assert.equal(error(move(S2)).code, 'VALIDATION');
  store.db.Staff[2].active = true;
  assert.equal(move(S2.toUpperCase())().lead.assignedTo, S2);
});

test('calling a typed number, then filling in the details', () => {
  const store = memoryStore();
  const number = store.db.Leads.find((l) => l.name === 'No name' && l.status === 'New');
  const save = (over) => call(store, S1, 'lead.save', { lead: { id: number.id, updatedAt: lead(store, number.id).updatedAt, ...over } }).lead;
  const called = save({ status: 'Called', assignedTo: S1 });
  assert.deepEqual([called.status, called.assignedTo], ['Called', S1]);
  const filled = save({ name: 'Real Name', requirement: '2 BHK', status: 'WIP' });
  assert.deepEqual([filled.name, filled.status], ['Real Name', 'WIP']);
});

test('dead reason is required and cleared on revival', () => {
  const store = memoryStore();
  const dead = mine(store, S1, 'Dead');
  const { lead: revived } = call(store, S1, 'lead.save', {
    lead: { id: dead.id, updatedAt: dead.updatedAt, status: 'WIP' }
  });
  assert.equal(revived.deadReason, '');
});

test('visit status transitions', () => {
  const store = memoryStore();
  const cases = [
    ['New', '2026-03-10', 'Site Visit Done'], ['Called', '2026-03-10', 'Site Visit Done'], ['Called', '2026-03-11', 'Site Visit Planned'], ['WIP', '2026-03-01', 'Site Visit Done'],
    ['Site Visit Planned', '2026-03-10', 'Site Visit Done'], ['New', '2026-03-11', 'Site Visit Planned'],
    ['WIP', '2026-04-01', 'Site Visit Planned'], ['Site Visit Done', '2026-04-01', 'Site Visit Done'],
    ['Wait list', '2026-03-10', 'Site Visit Done'], ['Wait list', '2026-04-01', 'Site Visit Planned'],
    ['Booked', '2026-03-01', 'Booked'], ['Dead', '2026-04-01', 'Dead']
  ];
  for (const [from, date, to] of cases) {
    const row = store.db.Leads[0];
    Object.assign(row, { status: from, interest: '' });
    const { lead: after } = call(store, ADMIN, 'visit.save', {
      visit: { leadId: row.id, date, interest: 'Hot' }
    });
    assert.equal(after.status, to, `${from} + ${date}`);
    assert.equal(after.interest, 'Hot');
  }
});

test('booking status transitions', () => {
  const store = memoryStore();
  const own = mine(store, S1, 'Site Visit Done');
  const save = (booking) => call(store, S1, 'booking.save', { booking });
  const one = save({ leadId: own.id, flatNo: 'A-1' });
  assert.equal(one.booking.status, 'Token received');
  assert.equal(one.lead.status, 'Booked');
  const two = save({ leadId: own.id, flatNo: 'A-2' });
  const cancel = (b) => save({ id: b.id, updatedAt: b.updatedAt, status: 'Cancelled' });
  assert.equal(cancel(one.booking).lead.status, 'Booked', 'another booking is still live');
  assert.equal(cancel(two.booking).lead.status, 'WIP');
  assert.equal(error(() => save({ leadId: own.id, status: 'Maybe' })).code, 'VALIDATION');
});

test('follow-ups: doneAt is set by the server', () => {
  const store = memoryStore();
  const own = mine(store, S1);
  const { followUp } = call(store, S1, 'followUp.save', {
    followUp: { leadId: own.id, dueDate: TODAY, doneAt: '1999' }
  });
  assert.equal(followUp.done, false);
  assert.equal(followUp.doneAt, '');
  const done = call(store, S1, 'followUp.save', {
    followUp: { id: followUp.id, updatedAt: followUp.updatedAt, done: true, outcome: 'ok' }
  }).followUp;
  assert.equal(done.done, true);
  assert.ok(done.doneAt > '2026');
  assert.equal(error(() => call(store, S1, 'followUp.save', { followUp: { leadId: own.id } })).code, 'VALIDATION');
});

test('a child row cannot move to another lead', () => {
  const store = memoryStore();
  const visit = store.db.Visits[0];
  assert.equal(error(() => call(store, ADMIN, 'visit.save', {
    visit: { id: visit.id, updatedAt: visit.updatedAt, leadId: 'SRP-001' }
  })).code, 'VALIDATION');
});

test('each write appends exactly one activity row; history is newest first', () => {
  const store = memoryStore();
  const own = mine(store, S1, 'New');
  let count = store.db.Activity.length;
  const step = () => assert.equal(store.db.Activity.length, ++count);
  call(store, S1, 'visit.save', { visit: { leadId: own.id } }); step();
  call(store, S1, 'followUp.save', { followUp: { leadId: own.id, dueDate: TODAY } }); step();
  call(store, S1, 'booking.save', { booking: { leadId: own.id } }); step();
  call(store, S1, 'whatsapp.log', { leadId: own.id, templateId: 'T-0001' }); step();
  const { activity } = call(store, S1, 'lead.history', { leadId: own.id });
  assert.equal(activity.length, 5);
  assert.equal(activity[0].type, 'whatsapp');
  assert.match(activity[0].detail, /WhatsApp opened/);
  assert.deepEqual([...activity].sort((a, b) => b.at.localeCompare(a.at)), activity);
  assert.equal(call(store, ADMIN, 'activity.list', { limit: 2 }).activity.length, 2);
});

test('the last active admin cannot be demoted or deactivated', () => {
  const store = memoryStore();
  const save = (staff) => () => call(store, ADMIN, 'staff.save', { staff });
  assert.equal(error(save({ email: ADMIN, active: false })).code, 'VALIDATION');
  assert.equal(error(save({ email: ADMIN, role: 'staff' })).code, 'VALIDATION');
  assert.equal(save({ email: ADMIN, name: 'Renamed' })().staff.role, 'admin');
  save({ email: S1, role: 'admin' })();
  assert.equal(save({ email: ADMIN, role: 'staff' })().staff.role, 'staff');
});

test('staff.save creates with defaults and matches email without case', () => {
  const store = memoryStore();
  const created = call(store, ADMIN, 'staff.save', {
    staff: { email: 'New.Person@Example.com', name: 'New Person', mobile: '+91 90000 00099' }
  }).staff;
  assert.deepEqual(created, {
    email: 'new.person@example.com', name: 'New Person', role: 'staff', mobile: '9000000099', active: true
  });
  call(store, ADMIN, 'staff.save', { staff: { email: 'NEW.person@example.com', active: false } });
  assert.equal(store.db.Staff.length, 4);
  assert.equal(store.db.Staff[3].active, false);
});

test('templates and settings', () => {
  const store = memoryStore();
  const { template } = call(store, ADMIN, 'template.save', { template: { name: 'N', body: 'Hi {name}' } });
  assert.equal(template.id, 'T-0006');
  assert.equal(template.active, true);
  assert.equal(error(() => call(store, ADMIN, 'template.save', { template: { id: 'T-9999' } })).code, 'NOT_FOUND');
  assert.deepEqual(call(store, ADMIN, 'settings.save', { key: 'sources', values: [' A ', 'A', '', 'B'] }).values, ['A', 'B']);
  assert.deepEqual(call(store, ADMIN, 'bootstrap', {}).lists.sources, ['A', 'B']);
  for (const key of ['statuses', 'constructor']) {
    assert.equal(error(() => call(store, ADMIN, 'settings.save', { key, values: ['x'] })).code, 'VALIDATION');
  }
});

test('IDs continue from the highest existing number', () => {
  const store = memoryStore();
  store.db.Leads[0].id = 'SRP-1204';
  store.db.Visits[0].id = 'V-0040';
  assert.equal(call(store, ADMIN, 'lead.save', { lead: newLead() }).lead.id, 'SRP-1205');
  assert.equal(call(store, ADMIN, 'visit.save', { visit: { leadId: 'SRP-002' } }).visit.id, 'V-0041');
  const empty = memoryStore({ ...seed(TODAY), Leads: [], Visits: [], FollowUps: [], Bookings: [], Activity: [] });
  assert.equal(call(empty, ADMIN, 'lead.save', { lead: newLead() }).lead.id, 'SRP-001');
});

test('missed calls are counted and the lead stays in the lists', () => {
  const store = memoryStore();
  const row = store.db.Leads.find((l) => l.status === 'New' && !l.assignedTo && !l.missedCalls);
  const miss = (result, email = S1) => call(store, email, 'call.missed', { leadId: row.id, result }).lead;
  row.status = 'Called';
  const first = miss('Busy');
  assert.deepEqual([first.status, first.missedCalls, first.lastMissed, first.assignedTo], ['New', '1', 'Busy', S1]);
  assert.ok(first.lastMissedAt && first.updatedAt === lead(store, row.id).updatedAt);
  MISSED_CALLS.forEach((result) => miss(result, S2));
  assert.deepEqual([row.missedCalls, row.lastMissed, row.assignedTo], ['4', 'No answer', S1]);
  assert.match(store.db.Activity.at(-1).detail, /No answer \(missed call 4\)/);
  row.status = 'Wait list';
  assert.equal(miss('Unreachable').status, 'Wait list', 'other statuses do not change');
  assert.equal(error(() => miss('Eaten')).code, 'VALIDATION');
  /* The counters cannot be typed in through lead.save. */
  const saved = call(store, S1, 'lead.save', { lead: { id: row.id, updatedAt: row.updatedAt, missedCalls: '0', remark: 'x' } }).lead;
  assert.equal(saved.missedCalls, '5');
});

test('the screens and Core agree on the statuses', () => {
  assert.deepEqual(STATUSES, plain(Core.DEFAULT_SETTINGS.statuses));
});
