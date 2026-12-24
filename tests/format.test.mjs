import test from 'node:test';
import assert from 'node:assert/strict';
import {
  fmtDate, fmtDateTime, addDays, daysBetween, relativeDay, bucketFollowUps, telHref, fmtMobile, fmtAmount,
  filterLeads, NONE, csvCell, toCSV, statusKey, countBy
} from '../docs/js/format.js';

test('dates display as 24 Dec 2026', () => {
  assert.equal(fmtDate('2026-12-24'), '24 Dec 2026');
  assert.equal(fmtDate('2027-01-05'), '5 Jan 2027');
  assert.equal(fmtDate(''), '');
  assert.equal(fmtDate('next week'), 'next week');
  assert.equal(fmtDate('2026-02-30'), '2026-02-30');
});

test('timestamps display in India time', () => {
  assert.equal(fmtDateTime('2026-12-24T09:35:00.000Z'), '24 Dec 2026, 3:05 pm');
  assert.equal(fmtDateTime('2026-12-31T19:00:00.000Z'), '1 Jan 2027, 12:30 am');
  assert.equal(fmtDateTime(''), '');
});

test('date arithmetic crosses month and year ends', () => {
  assert.equal(addDays('2026-12-28', 7), '2027-01-04');
  assert.equal(daysBetween('2026-12-24', '2026-12-20'), -4);
  assert.equal(relativeDay('2026-12-24', '2026-12-24'), 'Today');
  assert.equal(relativeDay('2026-12-20', '2026-12-24'), '4 days overdue');
  assert.equal(relativeDay('2026-12-25', '2026-12-24'), 'Tomorrow');
});

test('follow-ups are bucketed against the server date', () => {
  const f = (dueDate, done = false) => ({ dueDate, done });
  const out = bucketFollowUps([f('2027-01-01'), f('2026-12-31'), f('2026-12-24'), f('2026-12-23'), f('2026-12-01', true), f('2026-12-02', 'TRUE'), f('')], '2026-12-24');
  assert.deepEqual(out.overdue.map((x) => x.dueDate), ['2026-12-23']);
  assert.deepEqual(out.today.map((x) => x.dueDate), ['2026-12-24']);
  assert.deepEqual(out.upcoming.map((x) => x.dueDate), ['2026-12-31']);
});

test('phone and amount formatting', () => {
  assert.equal(telHref('9000000001'), 'tel:+919000000001');
  assert.equal(telHref('+4412345678'), 'tel:+4412345678');
  assert.equal(telHref(''), '');
  assert.equal(telHref('NA'), '');
  assert.equal(fmtMobile('9000000001'), '90000 00001');
  assert.equal(fmtAmount('150000'), '1,50,000');
  assert.equal(fmtAmount('1.5 lakh'), '1.5 lakh');
});

const leads = [
  { id: 'SRP-001', name: 'Asha Test', mobile: '9000000001', status: 'New', source: 'Website', assignedTo: 'staff1@example.com', interest: 'Hot' },
  { id: 'SRP-002', name: 'Vikram Demo', mobile: '9000000022', status: 'Booked', source: '', assignedTo: 'staff2@example.com', interest: '' }
];
const ids = (filters) => filterLeads(leads, filters).map((l) => l.id);

test('search by name, mobile or id, and filters', () => {
  assert.deepEqual(ids({}), ['SRP-001', 'SRP-002']);
  assert.deepEqual(ids({ q: 'asha' }), ['SRP-001']);
  assert.deepEqual(ids({ q: 'srp-002' }), ['SRP-002']);
  assert.deepEqual(ids({ q: '90000 00022' }), ['SRP-002']);
  assert.deepEqual(ids({ q: 'zzz' }), []);
  assert.deepEqual(ids({ status: 'open' }), ['SRP-001']);
  assert.deepEqual(ids({ status: 'Booked' }), ['SRP-002']);
  assert.deepEqual(ids({ source: NONE }), ['SRP-002']);
  assert.deepEqual(ids({ assignee: 'STAFF1@example.com', interest: 'Hot' }), ['SRP-001']);
});

test('CSV cells cannot start a spreadsheet formula', () => {
  for (const bad of ['=1+1', '+91 90000', '-2', '@SUM(A1)', ' =x', '\tx', '\rx', '＝x']) {
    assert.match(csvCell(bad), /^"?'/, JSON.stringify(bad));
  }
  assert.equal(csvCell('Asha'), 'Asha');
  assert.equal(csvCell('a,b'), '"a,b"');
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(csvCell('=HYPERLINK("x")'), `"'=HYPERLINK(""x"")"`);
  assert.equal(csvCell(undefined), '');
});

test('CSV has a heading row and CRLF line ends', () => {
  assert.equal(toCSV([{ n: 'A' }], [['Name', (r) => r.n]]), 'Name\r\nA\r\n');
});

test('status keys and counting', () => {
  assert.equal(statusKey('Site Visit Planned'), 'planned');
  assert.equal(statusKey('unknown'), 'new');
  assert.deepEqual([...countBy([{ s: 'a' }, { s: 'a' }, { s: '' }], 's')], [['a', 2], ['', 1]]);
});
