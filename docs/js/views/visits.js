import { h, icon, emptyState } from '../ui.js';
import { state, leadById, staffName } from '../store.js';
import { fmtDate, relativeDay } from '../format.js';
import { visitForm, contactButtons, isAdmin, leadHref } from './lead.js';

const PAGE = 100;
let tab = 'upcoming';

export function render(container) {
  let limit = PAGE;
  const admin = isAdmin();
  const known = state.visits.filter((v) => leadById(v.leadId));
  const lists = {
    upcoming: known.filter((v) => v.date >= state.today).sort((a, b) => a.date.localeCompare(b.date)),
    past: known.filter((v) => v.date < state.today).sort((a, b) => String(b.date).localeCompare(String(a.date)))
  };
  const body = h('div', { class: 'stack' });
  const cell = (label, ...content) => h('td', { 'data-label': label }, ...content);

  function row(visit) {
    const lead = leadById(visit.leadId);
    return h('tr', null,
      h('td', null, h('a', { class: 'lead-link', href: leadHref(lead.id) }, lead.name),
        h('div', { class: 'muted small' }, lead.id)),
      cell('Date', h('span', null, fmtDate(visit.date), tab === 'upcoming' ? h('span', { class: 'muted small' }, ` ${relativeDay(visit.date, state.today)}`) : null)),
      cell('Type', visit.visitType),
      cell('Flat shown', visit.flatShown),
      cell('Interest', visit.interest),
      cell('Feedback', visit.feedback),
      admin ? cell('Assigned to', staffName(lead.assignedTo)) : null,
      h('td', null, h('div', { class: 'actions' }, contactButtons(lead, true),
        h('button', { type: 'button', class: 'btn btn-icon', 'aria-label': `Edit visit of ${lead.name}`, title: 'Edit', onclick: () => visitForm(lead, visit) }, icon('edit')))));
  }

  const tabs = h('div', { class: 'tabs', role: 'group', 'aria-label': 'Which visits' });

  function draw() {
    tabs.replaceChildren(...[['upcoming', 'Upcoming'], ['past', 'Past']].map(([key, label]) =>
      h('button', { type: 'button', 'aria-pressed': String(tab === key), onclick: () => {
        tab = key;
        limit = PAGE;
        draw();
        tabs.querySelector('[aria-pressed="true"]').focus();
      } }, `${label} (${lists[key].length})`)));
    const rows = lists[tab];
    if (!rows.length) {
      body.replaceChildren(emptyState(tab === 'upcoming' ? 'No visits planned' : 'No past visits',
        tab === 'upcoming' ? 'Add a visit with a future date to plan it.' : 'Visits appear here after their date.'));
      return;
    }
    const heads = ['Lead', 'Date', 'Type', 'Flat shown', 'Interest', 'Feedback', admin && 'Assigned to', 'Actions'].filter(Boolean);
    body.replaceChildren(h('table', { class: 'table' },
      h('thead', null, h('tr', null, heads.map((t) => h('th', { scope: 'col' }, t)))),
      h('tbody', null, rows.slice(0, limit).map(row))));
    if (rows.length > limit) {
      body.append(h('button', { type: 'button', class: 'btn', onclick: () => { limit += PAGE; draw(); } }, `Show more (${rows.length - limit} left)`));
    }
  }

  draw();
  container.append(
    h('div', { class: 'page-head' }, h('h1', null, 'Site visits'),
      h('button', { type: 'button', class: 'btn btn-primary', disabled: !state.leads.length, onclick: () => visitForm(null) }, icon('plus'), 'Add visit')),
    h('div', { class: 'stack' }, tabs, body));
}
