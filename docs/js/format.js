// Pure helpers: no DOM, no network, so they can run under `node --test`.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAY_MS = 86400000;

/** Name given to numbers typed into the sheet without one. */
export const NO_NAME = 'No name';
export const STATUSES = ['New', 'Called', 'WIP', 'Site Visit Planned', 'Site Visit Done', 'Booked', 'Wait list', 'Dead'];
/** Results of a call nobody picked up. */
export const MISSED_CALLS = ['Busy', 'Unreachable', 'No answer'];
const STATUS_KEYS = { New: 'new', Called: 'called', WIP: 'wip', 'Site Visit Planned': 'planned', 'Site Visit Done': 'done', Booked: 'booked', 'Wait list': 'waiting', Dead: 'dead' };
export const statusKey = (status) => STATUS_KEYS[status] || 'new';
/** Leads being worked on now. */
export const isOpenStatus = (status) => !['Booked', 'Wait list', 'Dead'].includes(status);

function parts(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null;
  return { y, mo, d, date };
}

/** '2026-12-24' -> '24 Dec 2026'. Anything unrecognised is returned unchanged. */
export function fmtDate(iso) {
  const p = parts(iso);
  return p ? `${p.d} ${MONTHS[p.mo - 1]} ${p.y}` : String(iso || '');
}

/** ISO timestamp -> '24 Dec 2026, 3:05 pm' in India time. */
export function fmtDateTime(ts) {
  const time = Date.parse(ts);
  if (Number.isNaN(time)) return String(ts || '');
  const ist = new Date(time + 330 * 60000);
  const hours = ist.getUTCHours();
  const mins = String(ist.getUTCMinutes()).padStart(2, '0');
  return `${fmtDate(ist.toISOString().slice(0, 10))}, ${hours % 12 || 12}:${mins} ${hours < 12 ? 'am' : 'pm'}`;
}

export function dayParts(iso) {
  const p = parts(iso);
  return p ? { day: String(p.d), month: MONTHS[p.mo - 1], weekday: WEEKDAYS[p.date.getUTCDay()] } : { day: '?', month: '', weekday: '' };
}

export function addDays(iso, n) {
  const p = parts(iso);
  return p ? new Date(p.date.getTime() + n * DAY_MS).toISOString().slice(0, 10) : '';
}

export function daysBetween(from, to) {
  const a = parts(from);
  const b = parts(to);
  return a && b ? Math.round((b.date - a.date) / DAY_MS) : NaN;
}

export function relativeDay(iso, today) {
  const n = daysBetween(today, iso);
  if (Number.isNaN(n)) return '';
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  if (n === -1) return 'Yesterday';
  return n < 0 ? `${-n} days overdue` : `In ${n} days`;
}

/** Open follow-ups split into overdue, due today and the next 7 days, oldest first. */
export function bucketFollowUps(followUps, today) {
  const out = { overdue: [], today: [], upcoming: [] };
  const end = addDays(today, 7);
  const open = followUps.filter((f) => !isTrue(f.done) && parts(f.dueDate))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  for (const f of open) {
    if (f.dueDate < today) out.overdue.push(f);
    else if (f.dueDate === today) out.today.push(f);
    else if (f.dueDate <= end) out.upcoming.push(f);
  }
  return out;
}

export const isTrue = (v) => v === true || v === 'true' || v === 'TRUE';

/** href for a tel: link, or '' when there is nothing dialable. */
export function telHref(mobile) {
  const raw = String(mobile || '').trim();
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 8) return '';
  if (raw.startsWith('+')) return `tel:+${digits}`;
  return digits.length === 10 ? `tel:+91${digits}` : `tel:${digits}`;
}

export function fmtMobile(mobile) {
  const s = String(mobile || '');
  return /^\d{10}$/.test(s) ? `${s.slice(0, 5)} ${s.slice(5)}` : s;
}

/** Indian digit grouping for plain numbers; other text passes through. */
export function fmtAmount(value) {
  const s = String(value ?? '').trim();
  return /^\d+(\.\d+)?$/.test(s) ? Number(s).toLocaleString('en-IN') : s;
}

/** Search by name, mobile or id, then apply the exact-match filters. */
export function filterLeads(leads, { q = '', status = '', source = '', assignee = '', interest = '' } = {}) {
  const needle = q.trim().toLowerCase();
  const digits = /^[\d\s+()-]+$/.test(needle) ? needle.replace(/\D/g, '') : '';
  return leads.filter((l) => {
    if (status === 'open' ? !isOpenStatus(l.status) : status && l.status !== status) return false;
    if (source && (source === NONE ? l.source : l.source !== source)) return false;
    if (assignee && String(l.assignedTo).toLowerCase() !== assignee.toLowerCase()) return false;
    if (interest && l.interest !== interest) return false;
    if (!needle) return true;
    return String(l.name).toLowerCase().includes(needle)
      || String(l.id).toLowerCase().includes(needle)
      || (digits.length >= 3 && String(l.mobile).replace(/\D/g, '').includes(digits));
  });
}

/** Filter value meaning "the field is empty". */
export const NONE = '(none)';

/** One CSV cell. Text a spreadsheet would read as a formula is prefixed with an apostrophe. */
export function csvCell(value) {
  let s = String(value ?? '');
  if (/^[\s]*[=+\-@＝＋－＠]/.test(s) || /^[\t\r\n]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) || /^\s|\s$/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** columns = [[heading, row => value], ...] */
export function toCSV(rows, columns) {
  const lines = [columns.map(([title]) => csvCell(title)).join(',')];
  for (const row of rows) lines.push(columns.map(([, get]) => csvCell(get(row))).join(','));
  return lines.join('\r\n') + '\r\n';
}

export function countBy(rows, key) {
  const out = new Map();
  for (const row of rows) {
    const k = typeof key === 'function' ? key(row) : row[key];
    out.set(k || '', (out.get(k || '') || 0) + 1);
  }
  return out;
}
