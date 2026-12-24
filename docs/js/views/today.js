import { h, icon, emptyState } from '../ui.js';
import { state, leadById, staffName } from '../store.js';
import { bucketFollowUps, dayParts, relativeDay, addDays, fmtDate } from '../format.js';
import { contactButtons, doneForm, followUpForm, isAdmin, leadHref, staffOptions } from './lead.js';

// Kept while the app is open, so a save does not reset the admin's choice.
let person = '';

function dueRow(date, tone, lead, lines, buttons) {
  const d = dayParts(date);
  return h('li', { class: ['due', tone && `due--${tone}`] },
    h('div', { class: 'dateblock' }, h('b', null, d.day), h('span', null, d.month), h('span', null, d.weekday),
      h('span', { class: 'visually-hidden' }, `${fmtDate(date)}, ${relativeDay(date, state.today)}`)),
    h('div', { class: 'wrap' },
      h('a', { class: 'due-name', href: leadHref(lead.id) }, lead.name),
      lines.filter(Boolean).map((line) => h('p', { class: 'muted small pre' }, line))),
    h('div', { class: 'actions' }, buttons));
}

export function render(container) {
  const admin = isAdmin();
  if (!admin) person = '';
  const mine = (lead) => lead && (!person || String(lead.assignedTo).toLowerCase() === person);
  const buckets = bucketFollowUps(state.followUps.filter((f) => mine(leadById(f.leadId))), state.today);
  const end = addDays(state.today, 7);
  const visits = state.visits
    .filter((v) => v.date >= state.today && v.date <= end && mine(leadById(v.leadId)))
    .sort((a, b) => a.date.localeCompare(b.date));

  const followRow = (tone) => (f) => {
    const lead = leadById(f.leadId);
    return dueRow(f.dueDate, tone, lead,
      [f.remark, [tone === 'overdue' ? relativeDay(f.dueDate, state.today) : '', lead.requirement, admin ? staffName(lead.assignedTo) : ''].filter(Boolean).join(', ')],
      [
        contactButtons(lead),
        h('button', { type: 'button', class: 'btn btn-primary', onclick: () => doneForm(f) }, icon('check'), 'Mark done'),
        h('button', { type: 'button', class: 'btn btn-quiet btn-icon', 'aria-label': `Change follow-up for ${lead.name}`, title: 'Change date', onclick: () => followUpForm(lead, f) }, icon('edit'))
      ]);
  };

  const section = (title, rows, none) => h('section', { class: 'stack' },
    h('h2', null, `${title} (${rows.length})`),
    rows.length ? h('ul', { class: 'duelist' }, rows) : h('p', { class: 'muted' }, none));

  let filter = null;
  if (admin) {
    const select = h('select', { id: 'today-person', value: person },
      h('option', { value: '' }, 'Everyone'),
      staffOptions(false).map((o) => h('option', { value: o.value }, o.label)));
    select.addEventListener('change', () => {
      person = select.value;
      container.replaceChildren();
      render(container);
      container.querySelector('#today-person').focus();
    });
    filter = h('div', { class: 'field' }, h('label', { for: 'today-person', class: 'visually-hidden' }, 'Show follow-ups of'), select);
  }

  const nothing = !buckets.overdue.length && !buckets.today.length && !buckets.upcoming.length && !visits.length;

  container.append(
    h('div', { class: 'page-head' },
      h('div', null, h('h1', null, 'Today'), h('p', { class: 'muted' }, `${dayParts(state.today).weekday}, ${fmtDate(state.today)}`)),
      filter),
    h('div', { class: 'stack-lg' }, nothing
      ? emptyState('Nothing due this week', 'Set a follow-up from a lead to see it here.', h('a', { class: 'btn', href: '#/leads?status=open' }, 'See open leads'))
      : [
        section('Overdue', buckets.overdue.map(followRow('overdue')), 'Nothing overdue.'),
        section('Due today', buckets.today.map(followRow('today')), 'Nothing due today.'),
        section('Next 7 days', buckets.upcoming.map(followRow('')), 'No follow-ups in the next 7 days.'),
        visits.length ? section('Site visits coming up', visits.map((v) => {
          const lead = leadById(v.leadId);
          return dueRow(v.date, v.date === state.today ? 'today' : '', lead,
            [[v.visitType || 'Site visit', v.attendees, admin ? staffName(lead.assignedTo) : ''].filter(Boolean).join(', ')],
            contactButtons(lead));
        })) : null
      ]));
}
