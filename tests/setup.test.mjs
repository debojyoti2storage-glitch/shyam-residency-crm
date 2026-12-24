import test from 'node:test';
import assert from 'node:assert/strict';
import { FakeSheet, FakeSpreadsheet, loadAppsScript, plain } from './fakes.mjs';

const HEADERS = ['Date', 'Lead ID', 'Lead Source', 'Location', 'Customer Name', 'Mobile Number', 'Email',
  'Requirement', 'Budget', 'Assigned To', 'Status', 'Dead Reason', 'Remark', 'Follow-Up Date',
  'Fup Remarks Before Site-Visit', 'Visit Date', 'Visit Type', 'Attendees', 'Flat Shown', 'Customer feedback',
  'Main objection', 'Interest level', 'Next Action', 'Status', 'Dead Reason', 'Next follow date',
  'Nxt Fup till booking Remarks'];
const KEYS = ['date', 'leadId', 'source', 'location', 'name', 'mobile', 'email', 'requirement', 'budget',
  'assignedTo', 'status', 'deadReason', 'remark', 'followUpDate', 'followUpRemarks', 'visitDate', 'visitType',
  'attendees', 'flatShown', 'feedback', 'objection', 'interest', 'nextAction', 'status2', 'deadReason2',
  'nextFollowDate', 'bookingRemarks'];
const row = (values) => KEYS.map((k) => values[k] ?? '');

const LEGACY_ROWS = [
  row({
    date: '05.01.2025', leadId: 'SRP-004', source: 'Expo stall', name: 'Asha Demo', mobile: 9000000011,
    requirement: '2 BHK', budget: 5500000, assignedTo: 'Ravi Demo', status: 'WIP', remark: 'first note',
    followUpDate: '07.01.2025', followUpRemarks: 'call back', visitDate: '10.01.2025\n20.01.2025',
    visitType: 'First visit\nRevisit', attendees: 'Self\nFamily', flatShown: 'A-101, A-102',
    feedback: 'liked it\nwants discount', objection: 'price', interest: 'Hot', nextAction: 'Negotiate',
    status2: 'Booking done', nextFollowDate: '01.02.2025', bookingRemarks: 'bring cheque'
  }),
  row({
    date: new Date('2025-02-14T18:30:00Z'), name: 'Bala Demo', mobile: '90000 00012 / 90000 00013',
    email: 'NA', assignedTo: 'Ghost Person', status: 'Dead', deadReason: 'Budget', remark: 'NA',
    visitDate: 'NA', visitType: 'NA', attendees: 'NA', feedback: 'NA', bookingRemarks: 'may return'
  }),
  row({ leadId: 'SRP-004', name: 'Chitra Demo', remark: '=danger()', date: 'next week',
    followUpDate: 'soon', followUpRemarks: 'ring', visitDate: new Date('2025-03-01T18:30:00Z'),
    visitType: 'First visit', nextFollowDate: '31.02.2025' }),
  row({ mobile: '9000000099', remark: 'no name on this one' }),
  row({})
];

function legacySpreadsheet() {
  const group = HEADERS.map((_, i) => (i === 0 ? 'Lead details' : ''));
  return new FakeSpreadsheet([new FakeSheet('Sales Tracking', [group, HEADERS, ...LEGACY_ROWS])]);
}

function run(prepare) {
  const spreadsheet = legacySpreadsheet();
  const env = loadAppsScript({ spreadsheet });
  (prepare ?? withAdmin)(spreadsheet, env);
  env.summary = plain(env.gas.setup());
  env.rows = (tab) => env.gas.Store.create(spreadsheet).all(tab).map(plain);
  return env;
}

const withStaff = (...people) => (spreadsheet) => spreadsheet.sheets.push(new FakeSheet('Staff', [
  ['email', 'name', 'role', 'mobile', 'active'], ...people
]));
const ADMIN = ['admin@example.com', 'admin', 'admin', '', 'TRUE'];
const RAVI = ['ravi@example.com', 'Ravi Demo', 'staff', '', 'TRUE'];
const withAdmin = withStaff(ADMIN);
const withRavi = withStaff(RAVI, ADMIN);

test('setup creates tabs and defaults, and reports what it did', () => {
  const env = run();
  for (const tab of Object.keys(plain(env.gas.CRMCore.SCHEMA))) {
    const sheet = env.spreadsheet.getSheetByName(tab);
    assert.deepEqual(sheet.data[0], plain(env.gas.CRMCore.SCHEMA[tab]), tab);
  }
  assert.deepEqual(env.rows('Staff'), [
    { email: 'admin@example.com', name: 'admin', role: 'admin', mobile: '', active: true }
  ]);
  assert.equal(env.rows('Settings').length, 7);
  assert.equal(env.rows('Templates').length, 5);
  assert.equal(env.properties.SPREADSHEET_ID, 'fake-sheet-id');
  assert.equal(env.summary.leads, 3);
  assert.equal(env.summary.skipped, 1);
  assert.deepEqual(env.summary.skippedRows, [6]);
  assert.deepEqual(env.summary.unknownAssignees, ['Ravi Demo', 'Ghost Person']);
  assert.equal(env.summary.unparsedDates, 3);
});

test('a staff list made before setup maps names', () => {
  const env = run(withRavi);
  assert.deepEqual(env.rows('Staff').map((s) => [s.email, s.role]),
    [['ravi@example.com', 'staff'], ['admin@example.com', 'admin']]);
  assert.equal(env.rows('Leads').find((l) => l.name === 'Asha Demo').assignedTo, 'ravi@example.com');
  assert.deepEqual(env.summary.unknownAssignees, ['Ghost Person']);
});

test('a booked lead with several visits', () => {
  const env = run();
  const lead = env.rows('Leads').find((l) => l.name === 'Asha Demo');
  assert.equal(lead.id, 'SRP-004');
  assert.equal(lead.date, '2025-01-05');
  assert.equal(lead.mobile, '9000000011');
  assert.equal(lead.budget, '5500000');
  assert.equal(lead.status, 'Booked');
  assert.equal(lead.interest, 'Hot');
  assert.equal(lead.nextAction, 'Negotiate');
  assert.equal(lead.remark, 'first note');
  const visits = env.rows('Visits').filter((v) => v.leadId === lead.id);
  assert.deepEqual(visits.map((v) => [v.date, v.visitType, v.attendees]),
    [['2025-01-10', 'First visit', 'Self'], ['2025-01-20', 'Revisit', 'Family']]);
  assert.equal(visits[0].feedback, '');
  assert.equal(visits[1].feedback, 'liked it\nwants discount');
  assert.equal(visits[1].objection, 'price');
  assert.equal(visits[1].flatShown, 'A-101, A-102');
  const [booking] = env.rows('Bookings');
  assert.deepEqual([booking.leadId, booking.flatNo, booking.status, booking.notes],
    ['SRP-004', '', 'Token received', 'Booking done\nbring cheque']);
  const followUps = env.rows('FollowUps').filter((f) => f.leadId === lead.id);
  assert.deepEqual(followUps.map((f) => [f.dueDate, f.done, f.remark]),
    [['2025-01-07', true, 'call back'], ['2025-02-01', false, 'bring cheque']]);
});

test('NA values, Date cells, unknown assignees and nothing lost', () => {
  const env = run();
  const [bala, chitra] = ['Bala Demo', 'Chitra Demo'].map((n) => env.rows('Leads').find((l) => l.name === n));
  assert.equal(bala.date, '2025-02-15');
  assert.equal(bala.email, '');
  assert.equal(bala.status, 'Dead');
  assert.equal(bala.deadReason, 'Budget');
  assert.equal(bala.assignedTo, 'admin@example.com');
  assert.equal(bala.mobile, '9000000012');
  assert.match(bala.remark, /Mobile as entered: 90000 00012 \/ 90000 00013/);
  assert.match(bala.remark, /may return/);
  assert.equal(env.rows('Visits').filter((v) => v.leadId === bala.id).length, 0);
  assert.match(env.rows('Activity').find((a) => a.leadId === bala.id).detail, /Assigned to: Ghost Person/);

  assert.equal(chitra.id, 'SRP-006', 'a repeated old ID gets a new one after the highest');
  assert.equal(bala.id, 'SRP-005');
  assert.match(env.rows('Activity').find((a) => a.leadId === chitra.id).detail, /Old lead ID: SRP-004/);
  assert.equal(chitra.date, '');
  for (const kept of ['=danger()', 'next week', 'soon', 'ring', '31.02.2025']) {
    assert.ok(chitra.remark.includes(kept), kept);
  }
  assert.equal(env.rows('Visits').find((v) => v.leadId === chitra.id).date, '2025-03-02');
  assert.equal(chitra.status, 'Site Visit Done');
  assert.deepEqual(env.spreadsheet.getSheetByName('Leads').formulas, []);
  const ids = env.rows('Activity').map((a) => a.id);
  assert.deepEqual(ids, ['A-0001', 'A-0002', 'A-0003']);
  assert.ok(env.rows('Settings').find((s) => s.key === 'sources').value.includes('Expo stall'));
});

test('running setup twice imports once and never touches the old tab', () => {
  const env = run();
  const original = JSON.stringify(env.spreadsheet.getSheetByName('Sales Tracking').data);
  const snapshot = () => JSON.stringify(env.spreadsheet.sheets.map((s) => s.data));
  const before = snapshot();
  const again = plain(env.gas.setup());
  assert.equal(again.leads, 0);
  assert.equal(snapshot(), before);
  assert.equal(env.spreadsheet.getSheetByName('Sales Tracking').writes, 0);
  assert.equal(JSON.stringify(env.spreadsheet.getSheetByName('Sales Tracking').data), original);
});

test('an interrupted import is not repeated', () => {
  const env = run((spreadsheet, e) => { e.properties.IMPORT_STATE = 'started'; });
  assert.equal(env.rows('Leads').length, 0);
  assert.match(env.summary.note, /interrupted/);
});

test('setup repairs missing columns and refuses to alter an unrelated tab', () => {
  const env = run();
  const leads = env.spreadsheet.getSheetByName('Leads');
  const at = leads.data[0].indexOf('nextAction');
  leads.data.forEach((line) => line.splice(at, 1));
  env.gas.setup();
  assert.ok(leads.data[0].includes('nextAction'));

  const spreadsheet = legacySpreadsheet();
  spreadsheet.sheets.push(new FakeSheet('Bookings', [['Flat', 'Buyer'], ['1', 'x']]));
  const other = loadAppsScript({ spreadsheet });
  assert.throws(() => other.gas.setup(), /already exists/);
  assert.equal(spreadsheet.sheets.length, 2);
  assert.equal(spreadsheet.sheets[1].writes, 0);
});

test('imported data works through the API rules', () => {
  const env = run(withRavi);
  const data = plain(env.gas.CRMCore.handle(env.gas.Store.create(env.spreadsheet),
    { email: 'ravi@example.com', now: new Date().toISOString(), today: '2026-03-10' }, 'bootstrap', {}));
  assert.deepEqual(data.leads.map((l) => l.name), ['Asha Demo', 'Bala Demo', 'Chitra Demo']);
});

test('without an admin nobody is promoted, and the import waits until every lead has an owner', () => {
  const env = run(withStaff(RAVI));
  assert.deepEqual(env.rows('Staff').map((s) => [s.email, s.role]), [['ravi@example.com', 'staff']]);
  assert.equal(env.summary.leads, 0);
  assert.equal(env.rows('Leads').length, 0);
  assert.equal(env.properties.IMPORT_STATE, undefined);
  assert.match(env.summary.note, /Ghost Person/);
  assert.match(env.summary.note, /rows 5/);

  env.spreadsheet.getSheetByName('Staff').data.push(['ghost@example.com', 'Ghost Person', 'staff', '', 'TRUE']);
  env.spreadsheet.getSheetByName('Sales Tracking').data[4][9] = 'Ravi Demo';
  const again = plain(env.gas.setup());
  assert.equal(again.leads, 3);
  assert.deepEqual(env.rows('Leads').map((l) => l.assignedTo).sort(),
    ['ghost@example.com', 'ravi@example.com', 'ravi@example.com']);
  assert.ok(env.rows('Staff').every((s) => s.role === 'staff'));
});
