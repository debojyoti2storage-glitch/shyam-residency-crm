// Numbers waiting for a first call, then called numbers waiting for their details.
import { h, icon, emptyState } from '../ui.js';
import { state, staffName } from '../store.js';
import { NO_NAME, fmtDate, fmtMobile } from '../format.js';
import { contactButtons, callResultButton, leadForm, leadHref, missedText } from './lead.js';

const PAGE = 100;
// Kept while the app is open, so saving one row does not fold the list back up.
const limits = { New: PAGE, Called: PAGE };

function row(lead, buttons) {
  const name = lead.name === NO_NAME ? '' : lead.name;
  return h('li', { class: 'entry row row-between' },
    h('div', { class: 'grow wrap' },
      h('a', { class: 'lead-link', href: leadHref(lead.id) }, fmtMobile(lead.mobile) || name || lead.id),
      h('p', { class: 'muted small' }, [lead.mobile && name, lead.source, lead.requirement, staffName(lead.assignedTo), `added ${fmtDate(lead.date)}`].filter(Boolean).join(', ')),
      missedText(lead) ? h('p', { class: 'small' }, missedText(lead)) : null),
    h('div', { class: 'actions' }, contactButtons(lead), buttons));
}

export function render(container) {
  // Numbers never tried come first, oldest first; then missed calls, longest ago first.
  const withStatus = (status) => state.leads.filter((l) => l.status === status)
    .sort((a, b) => String(a.lastMissedAt || '').localeCompare(String(b.lastMissedAt || '')) || String(a.date).localeCompare(String(b.date)) || String(a.id).localeCompare(String(b.id), undefined, { numeric: true }));

  function section(title, hint, status, none, buttons) {
    const leads = withStatus(status);
    const left = leads.length - limits[status];
    return h('section', { class: 'card stack' },
      h('div', null, h('h2', null, `${title} (${leads.length})`), h('p', { class: 'muted small' }, hint)),
      leads.length ? h('ul', null, leads.slice(0, limits[status]).map((lead) => row(lead, buttons(lead)))) : h('p', { class: 'muted' }, none),
      left > 0 ? h('button', { type: 'button', class: 'btn', onclick: () => { limits[status] += PAGE; container.replaceChildren(); render(container); } }, `Show more (${left} left)`) : null);
  }

  container.append(
    h('div', { class: 'page-head' }, h('h1', null, 'Calls'),
      h('button', { type: 'button', class: 'btn', onclick: () => leadForm() }, icon('plus'), 'Add lead')),
    h('div', { class: 'stack-lg' },
      state.leads.length ? null : emptyState('No numbers yet', 'Type mobile numbers in the Leads tab of the sheet, then press Refresh.'),
      section('To call', 'Pressing Call moves the number to Called. Busy or unreachable numbers come back here.', 'New', 'No numbers waiting for a call.', (lead) => callResultButton(lead)),
      section('Called: fill in details', 'Saving the details moves the customer on to WIP.', 'Called', 'Nobody is waiting for details.', (lead) => [
        h('button', { type: 'button', class: 'btn btn-primary', onclick: () => leadForm(lead, { status: 'WIP' }) }, icon('edit'), 'Fill details'),
        callResultButton(lead)
      ])));
}
