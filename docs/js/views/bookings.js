import { h, icon, emptyState } from '../ui.js';
import { state, leadById, staffName } from '../store.js';
import { fmtDate, fmtAmount } from '../format.js';
import { bookingForm, contactButtons, isAdmin, leadHref, BOOKING_STATUSES } from './lead.js';

let tab = '';

export function render(container) {
  const admin = isAdmin();
  const all = state.bookings.filter((b) => leadById(b.leadId))
    .sort((a, b) => String(b.tokenDate || b.createdAt).localeCompare(String(a.tokenDate || a.createdAt)));
  const body = h('div');
  const tabs = h('div', { class: 'tabs', role: 'group', 'aria-label': 'Booking status' });
  const cell = (label, value, cls) => h('td', { 'data-label': label, class: cls || null }, value);

  function row(booking) {
    const lead = leadById(booking.leadId);
    return h('tr', null,
      h('td', null, h('a', { class: 'lead-link', href: leadHref(lead.id) }, lead.name),
        h('div', { class: 'muted small' }, lead.id)),
      cell('Flat', booking.flatNo),
      cell('Type', booking.flatType),
      cell('Rate per sq ft', fmtAmount(booking.ratePerSqft), 'num'),
      cell('Token amount', fmtAmount(booking.tokenAmount), 'num'),
      cell('Token date', booking.tokenDate && fmtDate(booking.tokenDate)),
      cell('Status', h('span', { class: ['badge', booking.status === 'Cancelled' ? 'badge--dead' : booking.status === 'Agreement done' ? 'badge--booked' : 'badge--wip'] }, booking.status)),
      admin ? cell('Assigned to', staffName(lead.assignedTo)) : null,
      h('td', null, h('div', { class: 'actions' }, contactButtons(lead, true),
        h('button', { type: 'button', class: 'btn btn-icon', 'aria-label': `Edit booking of ${lead.name}`, title: 'Edit', onclick: () => bookingForm(lead, booking) }, icon('edit')))));
  }

  function draw() {
    tabs.replaceChildren(...['', ...BOOKING_STATUSES].map((status) =>
      h('button', { type: 'button', 'aria-pressed': String(tab === status), onclick: () => {
        tab = status;
        draw();
        tabs.querySelector('[aria-pressed="true"]').focus();
      } }, `${status || 'All'} (${all.filter((b) => !status || b.status === status).length})`)));
    const rows = all.filter((b) => !tab || b.status === tab);
    if (!rows.length) {
      body.replaceChildren(emptyState('No bookings here', 'A booking appears when a token is recorded for a lead.'));
      return;
    }
    const heads = ['Lead', 'Flat', 'Type', 'Rate per sq ft', 'Token amount', 'Token date', 'Status', admin && 'Assigned to', 'Actions'].filter(Boolean);
    body.replaceChildren(h('table', { class: 'table' },
      h('thead', null, h('tr', null, heads.map((t) => h('th', { scope: 'col', class: t === 'Rate per sq ft' || t === 'Token amount' ? 'num' : null }, t)))),
      h('tbody', null, rows.map(row))));
  }

  draw();
  container.append(
    h('div', { class: 'page-head' }, h('h1', null, 'Bookings'),
      h('button', { type: 'button', class: 'btn btn-primary', disabled: !state.leads.length, onclick: () => bookingForm(null) }, icon('plus'), 'Add booking')),
    h('div', { class: 'stack' }, tabs, body));
}
