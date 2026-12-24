import { h, clear } from '../ui.js';
import { state, leadById, staffName } from '../store.js';
import { STATUSES, filterLeads } from '../format.js';
import { changeStatus, staffOptions, isAdmin, leadHref } from './lead.js';

const CAP = 50;
let person = '';
const openColumns = new Map();

export function render(container) {
  const admin = isAdmin();
  if (!admin) person = '';
  const narrow = window.matchMedia('(max-width: 767px)').matches;
  const board = h('div', { class: 'board' });
  let dragged = '';

  function card(lead) {
    const move = h('select', { 'aria-label': `Move ${lead.name} to`, id: `move-${lead.id}` },
      h('option', { value: '' }, 'Move to'),
      STATUSES.filter((s) => s !== lead.status).map((s) => h('option', { value: s }, s)));
    move.addEventListener('change', () => {
      const next = move.value;
      move.value = '';
      changeStatus(lead, next);
    });
    const li = h('li', { class: 'pcard wrap', draggable: !narrow },
      h('a', { class: 'lead-link', href: leadHref(lead.id), draggable: false }, lead.name || lead.id),
      h('p', { class: 'muted small' }, [lead.requirement, lead.budget, lead.interest].filter(Boolean).join(', ')),
      admin ? h('p', { class: 'muted small' }, staffName(lead.assignedTo)) : null,
      move);
    li.addEventListener('dragstart', (e) => {
      dragged = lead.id;
      e.dataTransfer.setData('text/plain', lead.id);
      e.dataTransfer.effectAllowed = 'move';
    });
    li.addEventListener('dragend', () => { dragged = ''; });
    return li;
  }

  function column(status, leads) {
    const box = h('details', { class: 'column', open: openColumns.get(status) ?? (!narrow || (leads.length > 0 && status !== 'Dead' && status !== 'Booked')) },
      h('summary', null, h('span', null, status), h('span', { class: 'muted' }, leads.length)),
      h('ul', { 'aria-label': `${status} leads` }, leads.slice(0, CAP).map(card)),
      leads.length > CAP ? h('p', null, h('a', { href: `#/leads?${new URLSearchParams(person ? { status, assignee: person } : { status })}` }, `See all ${leads.length}`)) : null);
    box.addEventListener('toggle', () => openColumns.set(status, box.open));
    box.addEventListener('dragover', (e) => {
      if (!dragged) return;
      e.preventDefault();
      box.classList.add('column--over');
    });
    box.addEventListener('dragleave', (e) => { if (!box.contains(e.relatedTarget)) box.classList.remove('column--over'); });
    box.addEventListener('drop', (e) => {
      e.preventDefault();
      box.classList.remove('column--over');
      const lead = leadById(dragged);
      if (lead) changeStatus(lead, status);
    });
    return box;
  }

  function draw() {
    const leads = filterLeads(state.leads, { assignee: person })
      .sort((a, b) => String(b.date).localeCompare(String(a.date)));
    clear(board).append(...STATUSES.map((s) => column(s, leads.filter((l) => l.status === s))));
  }

  let filter = null;
  if (admin) {
    const select = h('select', { id: 'pipe-person', value: person },
      h('option', { value: '' }, 'Everyone'),
      staffOptions(false).map((o) => h('option', { value: o.value }, o.label)));
    select.addEventListener('change', () => { person = select.value; draw(); });
    filter = h('div', { class: 'field' }, h('label', { for: 'pipe-person', class: 'visually-hidden' }, 'Show leads of'), select);
  }

  draw();
  container.append(h('div', { class: 'page-head' }, h('h1', null, 'Pipeline'), filter), board);
}
