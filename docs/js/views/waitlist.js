// People who do not want a flat now but may later.
import { h, icon, emptyState } from '../ui.js';
import { state, staffName, followUpsFor } from '../store.js';
import { fmtDate, fmtMobile, isTrue, relativeDay } from '../format.js';
import { contactButtons, changeStatus, followUpForm, leadHref } from './lead.js';

const nextTry = (lead) => followUpsFor(lead.id).find((f) => !isTrue(f.done));

export function render(container) {
  // Earliest date to try again first; people without a date last.
  const rows = state.leads.filter((l) => l.status === 'Wait list')
    .map((lead) => ({ lead, next: nextTry(lead) }))
    .sort((a, b) => (a.next?.dueDate || '9999').localeCompare(b.next?.dueDate || '9999'));

  container.append(
    h('div', { class: 'page-head' },
      h('div', null, h('h1', null, `Wait list (${rows.length})`),
        h('p', { class: 'muted' }, 'Not buying now. Nobody here is deleted.')),
      rows.length ? h('a', { class: 'btn', href: '#/broadcast?status=Wait+list' }, icon('broadcast'), 'Message them') : null),
    rows.length ? h('section', { class: 'card' }, h('ul', null, rows.map(({ lead, next }) => h('li', { class: 'entry row row-between' },
      h('div', { class: 'grow wrap' },
        h('a', { class: 'lead-link', href: leadHref(lead.id) }, lead.name),
        h('p', { class: 'muted small' }, [fmtMobile(lead.mobile), lead.requirement, lead.budget, staffName(lead.assignedTo)].filter(Boolean).join(', ')),
        lead.remark ? h('p', { class: 'small pre' }, lead.remark) : null,
        h('p', { class: 'small' }, next ? `Try again on ${fmtDate(next.dueDate)} (${relativeDay(next.dueDate, state.today).toLowerCase()})` : 'No date to try again')),
      h('div', { class: 'actions' }, contactButtons(lead),
        h('button', { type: 'button', class: 'btn', onclick: () => followUpForm(lead, next) }, next ? 'Change date' : 'Set date'),
        h('button', { type: 'button', class: 'btn', onclick: () => changeStatus(lead, 'New') }, 'Back to call list'))))))
      : emptyState('Nobody is waiting', 'After a call, choose "Not now: move to wait list".'));
}
