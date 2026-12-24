import { h, icon, emptyState } from '../ui.js';
import { state, staffName, leadById } from '../store.js';
import { STATUSES, NONE, statusKey, isOpenStatus, isTrue, bucketFollowUps, countBy, addDays } from '../format.js';
import { leadForm } from './lead.js';

const link = (params) => `#/leads?${new URLSearchParams(params)}`;

function count(value, label, href, alert) {
  return h('a', { class: ['count', alert && value > 0 && 'count--alert'], href }, h('b', null, value), h('span', null, label));
}

function barRow(label, value, max, href, tone) {
  return h('li', null, h('a', { class: 'bar-row', href },
    h('span', { class: 'bar-label' }, label),
    h('span', { class: 'bar-track', 'aria-hidden': 'true' },
      h('span', { class: ['bar-fill', tone && `bar-fill--${tone}`], style: { width: `${max ? (value / max) * 100 : 0}%` } })),
    h('span', { class: 'bar-value' }, value)));
}

function staffTable() {
  const overdue = bucketFollowUps(state.followUps, state.today).overdue;
  const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
  const rows = state.staff.map((s) => {
    const leads = state.leads.filter((l) => same(l.assignedTo, s.email));
    const ids = new Set(leads.map((l) => l.id));
    return {
      s,
      total: leads.length,
      open: leads.filter((l) => isOpenStatus(l.status)).length,
      late: overdue.filter((f) => ids.has(f.leadId)).length,
      visits: state.visits.filter((v) => ids.has(v.leadId) && v.date <= state.today).length,
      booked: leads.filter((l) => l.status === 'Booked').length
    };
  }).filter((r) => isTrue(r.s.active) || r.total);
  const num = (label, value) => h('td', { class: 'num', 'data-label': label }, value);
  return h('section', { class: 'card stack' },
    h('h2', null, 'Staff performance'),
    h('table', { class: 'table' },
      h('thead', null, h('tr', null, ['Name', 'Leads', 'Open', 'Overdue', 'Visits', 'Booked']
        .map((t, i) => h('th', { scope: 'col', class: i ? 'num' : null }, t)))),
      h('tbody', null, rows.map((r) => h('tr', null,
        h('td', null, h('a', { class: 'lead-link', href: link({ assignee: String(r.s.email).toLowerCase() }) }, staffName(r.s.email))),
        num('Leads', r.total), num('Open', r.open), num('Overdue follow-ups', r.late), num('Visits done', r.visits), num('Booked', r.booked))))));
}

export function render(container) {
  const leads = state.leads;
  const byStatus = countBy(leads, 'status');
  const bySource = [...countBy(leads, 'source')].sort((a, b) => b[1] - a[1]);
  const due = bucketFollowUps(state.followUps.filter((f) => leadById(f.leadId)), state.today);
  const end = addDays(state.today, 7);
  const planned = state.visits.filter((v) => v.date >= state.today && v.date <= end).length;
  const n = (s) => byStatus.get(s) || 0;
  const maxStatus = Math.max(0, ...byStatus.values());
  const maxSource = bySource.length ? bySource[0][1] : 0;

  container.append(
    h('div', { class: 'page-head' }, h('h1', null, 'Dashboard'),
      h('div', { class: 'actions' },
        h('a', { class: 'btn', href: '#/broadcast' }, icon('broadcast'), 'Broadcast'),
        h('button', { type: 'button', class: 'btn btn-primary', onclick: () => leadForm() }, 'Add lead'))),
    h('div', { class: 'stack-lg' },
      h('div', { class: 'counts' },
        count(due.overdue.length, 'Overdue follow-ups', '#/today', true),
        count(due.today.length, 'Due today', '#/today'),
        count(planned, 'Visits in 7 days', '#/visits'),
        count(leads.filter((l) => isOpenStatus(l.status)).length, 'Open leads', link({ status: 'open' })),
        count(n('New'), 'To call', '#/calls'),
        count(n('Called'), 'Called, details to fill', '#/calls'),
        count(n('Booked'), 'Booked', link({ status: 'Booked' })),
        count(n('Wait list'), 'Wait list', '#/waitlist')),
      leads.length ? h('div', { class: 'panels' },
        h('section', { class: 'card' }, h('h2', null, 'Status funnel'),
          h('ul', { class: 'bars' }, STATUSES.map((s) => barRow(s, n(s), maxStatus, link({ status: s }),
            ['booked', 'dead'].includes(statusKey(s)) ? statusKey(s) : '')))),
        h('section', { class: 'card' }, h('h2', null, 'Leads by source'),
          h('ul', { class: 'bars' }, bySource.map(([source, value]) => barRow(source || 'No source', value, maxSource, link({ source: source || NONE }))))))
        : emptyState('No leads yet', 'Counts and charts appear once leads are added.'),
      staffTable()));
}
