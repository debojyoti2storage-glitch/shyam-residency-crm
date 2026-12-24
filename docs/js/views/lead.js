// The lead page, plus the forms and actions that other screens share.
import { h, clear, icon, toast, openDialog, formDialog, emptyState, statusBadge } from '../ui.js';
import { state, load, save, leadById, staffName, visitsFor, followUpsFor, bookingFor } from '../store.js';
import { call } from '../api.js';
import { openWhatsApp, waDisabledReason } from '../whatsapp.js';
import { STATUSES, MISSED_CALLS, NO_NAME, fmtDate, fmtDateTime, fmtMobile, fmtAmount, telHref, relativeDay, isTrue } from '../format.js';

export const BOOKING_STATUSES = ['Token received', 'Agreement done', 'Cancelled'];
export const leadHref = (id) => `#/lead/${encodeURIComponent(id)}`;

/** Staff that can be chosen or filtered on. */
export const staffOptions = (activeOnly) => state.staff
  .filter((s) => !activeOnly || isTrue(s.active))
  .map((s) => ({ value: String(s.email).toLowerCase(), label: s.name || s.email }));

async function refresh() {
  await load();
  toast('Data refreshed. Open the record again to make your change.', 'ok');
}

/** Gives a CONFLICT error a Refresh button inside a form. */
function explain(err) {
  if (err.code === 'CONFLICT') {
    err.confirmLabel = 'Refresh data';
    err.confirm = refresh;
  }
  return err;
}

/** For actions with no form open. */
export function reportError(err) {
  if (err.code === 'CONFLICT') {
    openDialog({
      title: 'This record has changed',
      body: err.message,
      actions: [{ label: 'Cancel', kind: 'quiet' }, { label: 'Refresh data', kind: 'primary', onClick: () => load() }]
    });
  } else toast(err.message || 'Could not save. Try again.', 'error');
}

async function submit(action, payload, done) {
  try {
    const data = await save(action, payload);
    if (done) toast(done, 'ok');
    return data;
  } catch (err) {
    throw explain(err);
  }
}

const edit = (row) => (row ? { id: row.id, updatedAt: row.updatedAt } : {});

/** preset = values to offer in the form that differ from the saved lead. */
export function leadForm(lead, preset = {}) {
  const lists = state.lists;
  const saved = lead ? { ...lead, assignedTo: String(lead.assignedTo || '').toLowerCase() } : null;
  const values = lead
    ? { ...saved, ...(lead.name === NO_NAME ? { name: '' } : {}), ...preset }
    : { status: 'New', date: state.today, assignedTo: state.me.email.toLowerCase() };
  const fields = [
    { name: 'name', label: 'Customer name', required: true },
    { name: 'mobile', label: 'Mobile', type: 'tel', hint: 'A mobile number or a remark is needed.' },
    { name: 'email', label: 'Email', type: 'email' },
    { name: 'source', label: 'Source', type: 'select', options: lists.sources },
    { name: 'location', label: 'Location' },
    { name: 'requirement', label: 'Requirement', type: 'select', options: lists.requirements },
    { name: 'budget', label: 'Budget' },
    { name: 'assignedTo', label: 'Assigned to', type: 'select', required: !!values.assignedTo, options: staffOptions(true) },
    { name: 'status', label: 'Status', type: 'select', required: true, options: lists.statuses || STATUSES },
    { name: 'deadReason', label: 'Why is it dead?', type: 'select', required: true, options: lists.deadReasons, showIf: (v) => v.status === 'Dead' },
    { name: 'interest', label: 'Interest', type: 'select', options: lists.interestLevels },
    { name: 'nextAction', label: 'Next action' },
    { name: 'date', label: 'Enquiry date', type: 'date' },
    { name: 'remark', label: 'Remark', type: 'textarea' }
  ];

  return formDialog({
    title: lead ? `Edit ${lead.name === NO_NAME ? fmtMobile(lead.mobile) : lead.name}` : 'Add lead',
    fields,
    values,
    submitLabel: lead ? 'Save changes' : 'Add lead',
    onSubmit: async (input) => {
      if (input.status !== 'Dead') delete input.deadReason;
      const patch = edit(lead);
      // Send only what changed, so untouched imported values are not re-validated.
      for (const [key, value] of Object.entries(input)) {
        if (!lead || value !== String(saved[key] ?? '').trim()) patch[key] = value;
      }
      if (lead && input.status === 'Dead' && lead.status !== 'Dead') patch.deadReason = input.deadReason;
      const send = async (allowDuplicate) => {
        await submit('lead.save', allowDuplicate ? { lead: patch, allowDuplicate: true } : { lead: patch },
          lead ? 'Changes saved' : 'Lead added');
      };
      try {
        await send(false);
      } catch (err) {
        if (err.code === 'DUPLICATE') {
          err.confirmLabel = 'Save anyway';
          err.confirm = () => send(true);
        }
        throw err;
      }
    }
  });
}

/** Field and value for picking the lead when a form is opened from a list screen. */
function leadPicker(filter) {
  return {
    name: 'leadId', label: 'Lead', type: 'select', required: true,
    options: state.leads.filter(filter || (() => true))
      .sort((a, b) => String(a.name).localeCompare(String(b.name)))
      .map((l) => ({ value: l.id, label: `${l.name} (${l.id})` }))
  };
}

export function visitForm(lead, visit) {
  const values = visit || { date: state.today };
  return formDialog({
    title: visit ? 'Edit visit' : lead ? `Add visit for ${lead.name}` : 'Add visit',
    fields: [
      !lead && !visit && leadPicker(),
      { name: 'date', label: 'Visit date', type: 'date', required: true, hint: 'A future date plans the visit.' },
      { name: 'visitType', label: 'Visit type', type: 'select', options: state.lists.visitTypes },
      { name: 'attendees', label: 'Who came' },
      { name: 'flatShown', label: 'Flat shown' },
      { name: 'interest', label: 'Interest', type: 'select', options: state.lists.interestLevels },
      { name: 'feedback', label: 'Customer feedback', type: 'textarea' },
      { name: 'objection', label: 'Main objection', type: 'textarea' }
    ].filter(Boolean),
    values,
    submitLabel: visit ? 'Save changes' : 'Add visit',
    onSubmit: async (input) => {
      const row = { ...input, ...edit(visit) };
      if (!visit && lead) row.leadId = lead.id;
      await submit('visit.save', { visit: row }, visit ? 'Changes saved' : 'Visit added');
    }
  });
}

export function followUpForm(lead, followUp) {
  return formDialog({
    title: followUp ? 'Edit follow-up' : `Set follow-up for ${lead.name}`,
    fields: [
      { name: 'dueDate', label: 'Follow up on', type: 'date', required: true },
      { name: 'remark', label: 'What to do', type: 'textarea' }
    ],
    values: followUp || { dueDate: state.today },
    submitLabel: followUp ? 'Save changes' : 'Set follow-up',
    onSubmit: async (input) => {
      const row = { ...input, ...edit(followUp) };
      if (!followUp) row.leadId = lead.id;
      await submit('followUp.save', { followUp: row }, followUp ? 'Changes saved' : 'Follow-up set');
    }
  });
}

export function doneForm(followUp) {
  const lead = leadById(followUp.leadId);
  let marked = false;
  return formDialog({
    title: `Mark follow-up done${lead ? ` for ${lead.name}` : ''}`,
    fields: [
      { name: 'outcome', label: 'Outcome', type: 'textarea', required: true },
      { name: 'nextDate', label: 'Next follow-up date', type: 'date', hint: 'Leave empty if none is needed.' },
      { name: 'nextRemark', label: 'What to do next' }
    ],
    submitLabel: 'Mark done',
    onSubmit: async ({ outcome, nextDate, nextRemark }) => {
      // If the second save fails, a retry must not repeat the first.
      if (!marked) {
        await submit('followUp.save', { followUp: { ...edit(followUp), done: true, outcome } });
        marked = true;
      }
      if (nextDate) {
        await submit('followUp.save', { followUp: { leadId: followUp.leadId, dueDate: nextDate, remark: nextRemark } });
      }
      toast(nextDate ? `Done. Next follow-up on ${fmtDate(nextDate)}` : 'Follow-up marked done', 'ok');
    }
  });
}

export function bookingForm(lead, booking) {
  const values = booking || { status: 'Token received', tokenDate: state.today, flatType: lead ? lead.requirement : '' };
  return formDialog({
    title: booking ? 'Edit booking' : lead ? `Book a flat for ${lead.name}` : 'Add booking',
    fields: [
      !lead && !booking && leadPicker((l) => { const b = bookingFor(l.id); return !b || b.status === 'Cancelled'; }),
      { name: 'flatNo', label: 'Flat number' },
      { name: 'flatType', label: 'Flat type' },
      { name: 'ratePerSqft', label: 'Rate per sq ft', type: 'number' },
      { name: 'tokenAmount', label: 'Token amount', type: 'number' },
      { name: 'tokenDate', label: 'Token date', type: 'date' },
      { name: 'status', label: 'Booking status', type: 'select', required: true, options: BOOKING_STATUSES },
      { name: 'notes', label: 'Notes', type: 'textarea' }
    ].filter(Boolean),
    values,
    submitLabel: booking ? 'Save changes' : 'Save booking',
    onSubmit: async (input) => {
      const row = { ...input, ...edit(booking) };
      if (!booking && lead) row.leadId = lead.id;
      await submit('booking.save', { booking: row }, booking ? 'Changes saved' : 'Booking saved');
    }
  });
}

/** Move a lead to another status; Dead asks why, Wait list when to try again, Booked asks for the booking. */
export async function changeStatus(lead, status) {
  if (!status || status === lead.status) return;
  if (status === 'Dead') {
    formDialog({
      title: `Mark ${lead.name} as dead`,
      fields: [{ name: 'deadReason', label: 'Reason', type: 'select', required: true, options: state.lists.deadReasons }],
      submitLabel: 'Mark dead',
      onSubmit: ({ deadReason }) => submit('lead.save', { lead: { ...edit(lead), status, deadReason } }, `${lead.name} marked dead`).then(() => true)
    });
    return;
  }
  if (status === 'Wait list') {
    waitForm(lead);
    return;
  }
  const booking = bookingFor(lead.id);
  if (status === 'Booked' && (!booking || booking.status === 'Cancelled')) {
    bookingForm(lead);
    return;
  }
  try {
    await save('lead.save', { lead: { ...edit(lead), status } });
    toast(`${lead.name} moved to ${status}`, 'ok');
  } catch (err) {
    reportError(err);
  }
}

/** A called number leaves "To call" and waits under "Called" for its details. */
export async function markCalled(lead) {
  try {
    await save('lead.save', { lead: { ...edit(lead), status: 'Called', ...(lead.assignedTo ? {} : { assignedTo: state.me.email }) } });
    toast('Moved to Called. Fill in the customer details there.', 'ok');
  } catch (err) {
    reportError(err);
  }
}

const nameOf = (lead) => (lead.name === NO_NAME ? fmtMobile(lead.mobile) || lead.id : lead.name);

/** Not now, maybe later: keeps the lead, with an optional follow-up to try again. */
export function waitForm(lead) {
  let moved = false;
  return formDialog({
    title: `Move ${nameOf(lead)} to the wait list`,
    fields: [
      { name: 'date', label: 'Try again on', type: 'date', hint: 'Shows under Today on that day and replaces any open follow-up. Leave empty if you do not know yet.' },
      { name: 'note', label: 'What did they say?', type: 'textarea' }
    ],
    submitLabel: 'Move to wait list',
    onSubmit: async ({ date, note }) => {
      if (date && date <= state.today) throw new Error('Choose a date after today.');
      // If the second save fails, a retry must not repeat the first.
      if (!moved) {
        const patch = { ...edit(lead), status: 'Wait list' };
        if (note) patch.remark = [lead.remark, note].filter(Boolean).join('\n');
        if (!lead.assignedTo) patch.assignedTo = state.me.email;
        await submit('lead.save', { lead: patch });
        moved = true;
      }
      // Older plans no longer apply, and would otherwise show as overdue.
      for (const old of followUpsFor(lead.id).filter((f) => !isTrue(f.done))) {
        await submit('followUp.save', { followUp: { ...edit(old), done: true, outcome: 'Moved to the wait list' } });
      }
      if (date) {
        await submit('followUp.save', { followUp: { leadId: lead.id, dueDate: date, remark: ['Wait list: try again.', note].filter(Boolean).join(' ') } });
      }
      toast(date ? `On the wait list. Try again on ${fmtDate(date)}.` : 'Moved to the wait list', 'ok');
    }
  });
}

/** 'Busy, 2 missed calls, last 24 Dec 2026, 3:05 pm', or ''. */
export function missedText(lead) {
  const n = Number(lead.missedCalls) || 0;
  return n ? `${lead.lastMissed}, ${n} missed ${n === 1 ? 'call' : 'calls'}, last ${fmtDateTime(lead.lastMissedAt)}` : '';
}

/** Asks how a call went and does the matching next step. */
export function callResult(lead) {
  const choice = (text, onclick, kind) => h('button', { type: 'button', class: ['btn', kind], onclick }, text);
  const then = (fn) => () => { dialog.close(); fn(); };
  const missed = async (result) => {
    try {
      await save('call.missed', { leadId: lead.id, result });
      toast(`${nameOf(lead)}: ${result.toLowerCase()}. Kept in the list to call again.`, 'ok');
    } catch (err) {
      reportError(err);
    }
  };
  const first = ['New', 'Called'].includes(lead.status);
  const dialog = openDialog({
    title: `How did the call to ${nameOf(lead)} go?`,
    body: h('div', { class: 'stack' },
      choice('Spoke: fill in details', then(() => leadForm(lead, first ? { status: 'WIP' } : {})), 'btn-primary'),
      MISSED_CALLS.map((result) => choice(result, then(() => missed(result)))),
      lead.status === 'Wait list' ? null : choice('Not now: move to wait list', then(() => waitForm(lead))),
      choice('Wrong number or never interested', then(() => changeStatus(lead, 'Dead'))))
  });
  return dialog;
}

export const callResultButton = (lead) => h('button', { type: 'button', class: 'btn', onclick: () => callResult(lead) }, icon('check'), 'Call result');

/** Call and WhatsApp buttons. Calling a new number also marks it as called. */
export function contactButtons(lead, compact) {
  const tel = telHref(lead.mobile);
  const reason = waDisabledReason(lead);
  const cls = compact ? 'btn btn-icon' : 'btn';
  return [
    tel ? h('a', { class: cls, href: tel, 'aria-label': `Call ${lead.name}`, title: 'Call', onclick: () => { if (lead.status === 'New') markCalled(lead); } }, icon('phone'), compact ? null : 'Call') : null,
    h('button', { type: 'button', class: cls, disabled: !!reason, 'aria-label': `WhatsApp ${lead.name}`, title: reason || 'WhatsApp', onclick: () => openWhatsApp(lead) },
      icon('whatsapp'), compact ? null : 'WhatsApp')
  ];
}

const ACTIVITY_TITLES = {
  'lead.create': 'Lead added', 'lead.update': 'Lead updated', 'visit.create': 'Visit recorded', 'visit.update': 'Visit updated',
  'followUp.create': 'Follow-up set', 'followUp.update': 'Follow-up updated', 'booking.create': 'Booking added',
  'booking.update': 'Booking updated', whatsapp: 'WhatsApp opened', 'call.missed': 'Call not answered', import: 'Imported from the old sheet'
};

function records(lead) {
  return [
    ...visitsFor(lead.id).map((v) => ({ at: v.date, title: v.date > state.today ? 'Visit planned' : 'Site visit', detail: [v.visitType, v.flatShown, v.feedback].filter(Boolean).join('. ') })),
    ...followUpsFor(lead.id).filter((f) => isTrue(f.done)).map((f) => ({ at: f.doneAt || f.dueDate, title: 'Follow-up done', detail: f.outcome })),
    ...state.bookings.filter((b) => b.leadId === lead.id && b.tokenDate).map((b) => ({ at: b.tokenDate, title: 'Token date', detail: [b.flatNo && `Flat ${b.flatNo}`, b.status].filter(Boolean).join(', ') }))
  ];
}

const when = (at) => (String(at).includes('T') ? fmtDateTime(at) : fmtDate(at));

function timeline(lead, activity) {
  const items = [
    ...records(lead),
    ...activity.map((a) => ({ at: a.at, title: ACTIVITY_TITLES[a.type] || a.type, detail: a.detail, by: staffName(a.by) }))
  ].sort((a, b) => String(b.at).localeCompare(String(a.at)));
  if (!items.length) return h('p', { class: 'muted' }, 'Nothing recorded yet.');
  return h('ol', { class: 'timeline' }, items.map((i) => h('li', null,
    h('h3', null, i.title),
    i.detail ? h('p', { class: 'pre' }, i.detail) : null,
    h('p', { class: 'muted small' }, when(i.at), i.by ? ` by ${i.by}` : ''))));
}

const pairs = (rows) => h('dl', { class: 'details' }, rows.filter(([, v]) => v).map(([k, v]) => [h('dt', null, k), h('dd', null, v)]));

function card(title, button, ...body) {
  return h('section', { class: 'card stack' },
    h('div', { class: 'row row-between' }, h('h2', null, title), button),
    ...body);
}

const addButton = (label, onclick) => h('button', { type: 'button', class: 'btn', onclick }, icon('plus'), label);
const editButton = (label, onclick) => h('button', { type: 'button', class: 'btn btn-quiet', 'aria-label': label, onclick }, icon('edit'), 'Edit');

export function render(container, params) {
  const lead = leadById(params.id);
  if (!lead) {
    container.append(emptyState('Lead not found', 'The link may be wrong.',
      h('a', { class: 'btn', href: '#/leads' }, 'Go to leads')));
    return undefined;
  }
  let alive = true;

  const statusSelect = h('select', { id: 'quick-status', value: lead.status },
    (state.lists.statuses || STATUSES).map((s) => h('option', { value: s }, s)));
  statusSelect.addEventListener('change', () => {
    const next = statusSelect.value;
    // The select shows the saved status until the change is actually saved.
    statusSelect.value = lead.status;
    changeStatus(lead, next);
  });

  const visits = visitsFor(lead.id);
  const followUps = followUpsFor(lead.id);
  const booking = bookingFor(lead.id);
  const history = h('div', null, h('p', { class: 'muted', role: 'status' }, 'Loading history…'));

  async function loadHistory() {
    try {
      const { activity } = await call('lead.history', { leadId: lead.id });
      if (alive) clear(history).append(timeline(lead, activity));
    } catch (err) {
      if (!alive) return;
      clear(history).append(
        h('p', { class: 'muted', role: 'alert' }, `Could not load the change history. ${err.message}`),
        h('button', { type: 'button', class: 'btn', onclick: loadHistory }, 'Try again'),
        timeline(lead, []));
    }
  }

  const followUpList = followUps.length ? h('ul', null, followUps.map((f) => h('li', { class: 'entry row row-between' },
    h('div', { class: 'grow' },
      h('p', null, h('strong', null, fmtDate(f.dueDate)), ' ',
        h('span', { class: 'muted small' }, isTrue(f.done) ? 'Done' : relativeDay(f.dueDate, state.today))),
      f.remark ? h('p', { class: 'pre' }, f.remark) : null,
      f.outcome ? h('p', { class: 'pre muted' }, `Outcome: ${f.outcome}`) : null),
    isTrue(f.done) ? null : h('div', { class: 'actions' },
      h('button', { type: 'button', class: 'btn', onclick: () => doneForm(f) }, icon('check'), 'Mark done'),
      editButton(`Edit follow-up of ${fmtDate(f.dueDate)}`, () => followUpForm(lead, f))))))
    : h('p', { class: 'muted' }, 'No follow-ups yet. Set one so this lead is not forgotten.');

  const visitList = visits.length ? h('ul', null, visits.map((v) => h('li', { class: 'entry row row-between' },
    h('div', { class: 'grow' },
      h('p', null, h('strong', null, fmtDate(v.date)), ' ', h('span', { class: 'muted' }, v.visitType)),
      pairs([['Who came', v.attendees], ['Flat shown', v.flatShown], ['Interest', v.interest], ['Feedback', v.feedback], ['Objection', v.objection]])),
    editButton(`Edit visit of ${fmtDate(v.date)}`, () => visitForm(lead, v)))))
    : h('p', { class: 'muted' }, 'No site visits yet.');

  const bookingBody = booking
    ? pairs([['Booking status', booking.status], ['Flat number', booking.flatNo], ['Flat type', booking.flatType],
      ['Rate per sq ft', fmtAmount(booking.ratePerSqft)], ['Token amount', fmtAmount(booking.tokenAmount)],
      ['Token date', booking.tokenDate && fmtDate(booking.tokenDate)], ['Notes', booking.notes]])
    : h('p', { class: 'muted' }, 'No booking yet.');

  const bookingButtons = h('div', { class: 'actions' },
    booking ? editButton('Edit booking', () => bookingForm(lead, booking)) : null,
    !booking || booking.status === 'Cancelled' ? addButton('Book flat', () => bookingForm(lead)) : null);

  container.append(h('div', { class: 'stack' },
    h('p', null, h('a', { href: '#/leads' }, 'All leads')),
    h('div', { class: 'page-head' },
      h('div', null,
        h('h1', { class: 'wrap' }, lead.name),
        h('p', { class: 'row' }, statusBadge(lead.status), h('span', { class: 'muted' }, lead.id), lead.mobile ? h('span', null, fmtMobile(lead.mobile)) : null)),
      h('div', { class: 'actions' }, contactButtons(lead), callResultButton(lead),
        h('button', { type: 'button', class: 'btn', onclick: () => leadForm(lead) }, icon('edit'), 'Edit lead'))),
    h('div', { class: 'toolbar' }, h('div', { class: 'field' }, h('label', { for: 'quick-status' }, 'Status'), statusSelect)),
    h('div', { class: 'lead-grid' },
      h('div', { class: 'stack' },
        card('Details', null, pairs([
          ['Email', lead.email], ['Requirement', lead.requirement], ['Budget', lead.budget], ['Location', lead.location],
          ['Source', lead.source], ['Interest', lead.interest], ['Assigned to', staffName(lead.assignedTo)],
          ['Enquiry date', lead.date && fmtDate(lead.date)], ['Next action', lead.nextAction],
          ['Missed calls', missedText(lead)],
          ['Dead reason', lead.status === 'Dead' && lead.deadReason], ['Remark', lead.remark]
        ])),
        card('Booking', bookingButtons, bookingBody),
        card('History', null, history)),
      h('div', { class: 'stack' },
        card('Follow-ups', addButton('Set follow-up', () => followUpForm(lead)), followUpList),
        card('Site visits', addButton('Add visit', () => visitForm(lead)), visitList)))));

  loadHistory();
  return () => { alive = false; };
}
