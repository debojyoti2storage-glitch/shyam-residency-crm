import { h, clear, icon, emptyState, statusBadge, toast } from '../ui.js';
import { state, staffName } from '../store.js';
import { STATUSES, NONE, filterLeads, toCSV, fmtDate, fmtMobile } from '../format.js';
import { leadForm, contactButtons, staffOptions, isAdmin, leadHref } from './lead.js';

const KEYS = ['q', 'status', 'source', 'assignee', 'interest'];
const PAGE = 100;

const CSV_COLUMNS = [
  ['Lead ID', (l) => l.id], ['Date', (l) => fmtDate(l.date)], ['Name', (l) => l.name], ['Mobile', (l) => l.mobile],
  ['Email', (l) => l.email], ['Status', (l) => l.status], ['Dead reason', (l) => l.deadReason], ['Interest', (l) => l.interest],
  ['Requirement', (l) => l.requirement], ['Budget', (l) => l.budget], ['Source', (l) => l.source], ['Location', (l) => l.location],
  ['Assigned to', (l) => staffName(l.assignedTo)], ['Next action', (l) => l.nextAction], ['Remark', (l) => l.remark]
];

function download(rows) {
  // The byte order mark makes Excel read the file as UTF-8.
  const blob = new Blob(['﻿', toCSV(rows, CSV_COLUMNS)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = h('a', { href: url, download: `leads-${state.today}.csv` });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast(`Exported ${rows.length} ${rows.length === 1 ? 'lead' : 'leads'}`, 'ok');
}

const unique = (values) => [...new Set(values.filter(Boolean))];

export function render(container, params) {
  const filters = {};
  for (const key of KEYS) filters[key] = params.query.get(key) || '';
  let limit = PAGE;
  let visible = [];
  const results = h('div', { class: 'stack' });
  const exportButton = h('button', { type: 'button', class: 'btn', onclick: () => download(visible) }, icon('download'), 'Export CSV');

  function syncHash() {
    const query = new URLSearchParams();
    for (const key of KEYS) if (filters[key]) query.set(key, filters[key]);
    const text = query.toString();
    history.replaceState(null, '', `#/leads${text ? `?${text}` : ''}`);
  }

  function select(key, label, options) {
    const current = filters[key];
    if (current && !options.some((o) => o.value === current)) options.push({ value: current, label: current });
    const el = h('select', { id: `filter-${key}`, value: current },
      h('option', { value: '' }, `Any ${label.toLowerCase()}`),
      options.map((o) => h('option', { value: o.value }, o.label)));
    el.addEventListener('change', () => { filters[key] = el.value; limit = PAGE; syncHash(); draw(); });
    return h('div', { class: 'field' }, h('label', { for: el.id, class: 'visually-hidden' }, label), el);
  }
  const plain = (list) => list.map((v) => ({ value: v, label: v }));

  const search = h('input', { id: 'filter-q', type: 'search', placeholder: 'Name, mobile or lead ID', value: filters.q, autocomplete: 'off' });
  search.addEventListener('input', () => { filters.q = search.value; limit = PAGE; syncHash(); draw(); });

  const sources = plain(unique([...(state.lists.sources || []), ...state.leads.map((l) => l.source)]));
  if (state.leads.some((l) => !l.source)) sources.push({ value: NONE, label: 'No source' });

  const bar = h('div', { class: 'filters', role: 'search' },
    h('div', { class: 'field' }, h('label', { for: 'filter-q', class: 'visually-hidden' }, 'Search leads'), search),
    select('status', 'Status', [{ value: 'open', label: 'All open' }, ...plain(STATUSES)]),
    select('source', 'Source', sources),
    isAdmin() ? select('assignee', 'Assignee', staffOptions(false)) : null,
    select('interest', 'Interest', plain([...(state.lists.interestLevels || [])])));

  function clearFilters() {
    for (const key of KEYS) filters[key] = '';
    for (const el of bar.querySelectorAll('input, select')) el.value = '';
    syncHash();
    draw();
  }

  const cell = (label, ...content) => h('td', { 'data-label': label }, ...content);

  function row(lead) {
    return h('tr', null,
      h('td', null,
        h('a', { class: 'lead-link', href: leadHref(lead.id) }, lead.name || lead.id),
        h('div', { class: 'muted small' }, lead.id)),
      cell('Mobile', fmtMobile(lead.mobile)),
      cell('Status', statusBadge(lead.status)),
      cell('Interest', lead.interest),
      cell('Requirement', lead.requirement),
      cell('Source', lead.source),
      isAdmin() ? cell('Assigned to', staffName(lead.assignedTo)) : null,
      cell('Date', lead.date && fmtDate(lead.date)),
      h('td', null, h('div', { class: 'actions' }, contactButtons(lead, true))));
  }

  function draw() {
    // Newest enquiry first.
    visible = filterLeads(state.leads, filters)
      .sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.id).localeCompare(String(a.id), undefined, { numeric: true }));
    exportButton.disabled = !visible.length;
    const filtered = KEYS.some((k) => filters[k]);
    clear(results);
    if (!visible.length) {
      results.append(filtered
        ? emptyState('No leads match', 'Change the search or clear the filters.', h('button', { type: 'button', class: 'btn', onclick: clearFilters }, 'Clear filters'))
        : emptyState('No leads yet', 'Add your first enquiry.', h('button', { type: 'button', class: 'btn btn-primary', onclick: () => leadForm() }, 'Add lead')));
      return;
    }
    const heads = ['Lead', 'Mobile', 'Status', 'Interest', 'Requirement', 'Source', isAdmin() && 'Assigned to', 'Date', 'Contact'].filter(Boolean);
    results.append(
      h('div', { class: 'row row-between' },
        h('p', { class: 'muted', role: 'status' }, `${visible.length} of ${state.leads.length} leads`),
        filtered ? h('button', { type: 'button', class: 'btn btn-quiet', onclick: clearFilters }, 'Clear filters') : null),
      h('table', { class: 'table' },
        h('thead', null, h('tr', null, heads.map((t) => h('th', { scope: 'col' }, t)))),
        h('tbody', null, visible.slice(0, limit).map(row))));
    if (visible.length > limit) {
      results.append(h('button', { type: 'button', class: 'btn', onclick: () => { limit += PAGE; draw(); } }, `Show more (${visible.length - limit} left)`));
    }
  }

  draw();
  container.append(
    h('div', { class: 'page-head' }, h('h1', null, 'Leads'),
      h('div', { class: 'actions' }, exportButton,
        h('button', { type: 'button', class: 'btn btn-primary', onclick: () => leadForm() }, icon('plus'), 'Add lead'))),
    bar, results);
}
