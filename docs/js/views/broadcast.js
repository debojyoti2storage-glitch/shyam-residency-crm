// One message to many leads. Click-to-chat cannot send by itself, so the chats open one after another.
import { h, icon, openDialog, toast } from '../ui.js';
import { state, leadById } from '../store.js';
import { STATUSES, NO_NAME, fmtMobile } from '../format.js';
import { waNumber, templateVars, fillTemplate, unfilledPlaceholders, openChat, activeTemplates } from '../whatsapp.js';
import { leadHref } from './lead.js';

const EVERYONE = 'all';
const PAGE = 200;

// Kept while the app is open: each opened chat saves a log entry, which redraws this page.
let group = EVERYONE;
let templateId = '';
let message = '';
const selected = new Set();

const inGroup = (lead) => (group === EVERYONE ? lead.status !== 'Dead' : lead.status === group);
const personal = (lead, text) => {
  const vars = templateVars(lead);
  return fillTemplate(text, { ...vars, name: vars.name || 'Sir/Madam' });
};

/** Leads that can be messaged, one per phone number. */
export function recipients(leads) {
  const seen = new Set();
  return leads.filter((lead) => {
    const number = waNumber(lead.mobile);
    if (!number || seen.has(number)) return false;
    seen.add(number);
    return true;
  });
}

function send() {
  const queue = [...selected];
  const total = queue.length;
  const place = h('p', { role: 'status' });
  const text = h('textarea', { id: 'broadcast-one', rows: 7, maxlength: 2000 });
  const problem = h('p', { class: 'form-error', role: 'alert', hidden: true });
  let opened = 0;

  const show = () => {
    while (queue.length && !leadById(queue[0])) queue.shift();
    if (!queue.length) return false;
    const lead = leadById(queue[0]);
    place.replaceChildren(`${total - queue.length + 1} of ${total}: `, h('strong', null, lead.name === NO_NAME ? fmtMobile(lead.mobile) : lead.name));
    text.value = personal(lead, message);
    problem.hidden = true;
    return true;
  };
  // Returning true closes the dialog.
  const next = () => {
    queue.shift();
    if (show()) return false;
    toast(`Finished. ${opened} ${opened === 1 ? 'chat' : 'chats'} opened.`, 'ok');
    return true;
  };
  const warn = (words) => { problem.textContent = words; problem.hidden = false; return false; };

  if (!show()) return;
  openDialog({
    title: 'Send broadcast',
    body: h('div', { class: 'stack' }, place,
      h('p', { class: 'muted small' }, 'WhatsApp opens with the message ready. Press send there, then come back here for the next person.'),
      h('div', { class: 'field' }, h('label', { for: text.id }, 'Message'), text), problem),
    actions: [
      { label: 'Stop', kind: 'quiet' },
      { label: 'Skip', onClick: next },
      {
        label: 'Open WhatsApp',
        kind: 'primary',
        onClick: () => {
          const missing = unfilledPlaceholders(text.value);
          if (missing.length) return warn(`No value for ${missing.join(', ')}. Type over it, or skip this person.`);
          const id = queue[0];
          if (!openChat(leadById(id), text.value, templateId)) return warn('Your browser blocked the new tab. Allow pop-ups for this site, then press the button again.');
          opened += 1;
          // Whoever is done is unticked, so stopping halfway and starting again carries on from there.
          selected.delete(id);
          return next();
        }
      }
    ]
  });
}

export function render(container, params) {
  const wanted = params.query.get('status');
  if (wanted) {
    group = STATUSES.includes(wanted) ? wanted : EVERYONE;
    selected.clear();
    history.replaceState(null, '', '#/broadcast');
  }
  const members = state.leads.filter(inGroup);
  const people = recipients(members);
  const ids = new Set(people.map((l) => l.id));
  for (const id of [...selected]) if (!ids.has(id)) selected.delete(id);

  const groupSelect = h('select', { id: 'broadcast-group', value: group },
    h('option', { value: EVERYONE }, 'Everyone except dead leads'), STATUSES.map((s) => h('option', { value: s }, s)));
  groupSelect.addEventListener('change', () => {
    group = groupSelect.value;
    selected.clear();
    container.replaceChildren();
    render(container, { query: new URLSearchParams() });
    container.querySelector('#broadcast-group').focus();
  });

  const templates = activeTemplates();
  const templateSelect = h('select', { id: 'broadcast-template', value: templateId },
    h('option', { value: '' }, 'Write my own'), templates.map((t) => h('option', { value: t.id }, t.name)));
  const text = h('textarea', { id: 'broadcast-text', rows: 6, maxlength: 2000, value: message });
  templateSelect.addEventListener('change', () => {
    templateId = templateSelect.value;
    message = templates.find((t) => t.id === templateId)?.body || '';
    text.value = message;
    sync();
  });
  text.addEventListener('input', () => { message = text.value; sync(); });

  const all = h('input', { id: 'broadcast-all', type: 'checkbox' });
  const boxes = new Map();
  const status = h('p', { role: 'status' });
  const example = h('div', { class: 'preview', hidden: true });
  const start = h('button', { type: 'button', class: 'btn btn-primary', onclick: send }, icon('whatsapp'), 'Start sending');

  function sync() {
    for (const [id, box] of boxes) box.checked = selected.has(id);
    all.checked = people.length > 0 && selected.size === people.length;
    all.indeterminate = selected.size > 0 && !all.checked;
    status.textContent = `${selected.size} of ${people.length} selected`;
    start.disabled = !selected.size || !message.trim();
    const first = leadById([...selected][0]) || people[0];
    example.hidden = !message.trim() || !first;
    if (!example.hidden) example.textContent = personal(first, message);
  }
  all.addEventListener('change', () => {
    selected.clear();
    if (all.checked) for (const lead of people) selected.add(lead.id);
    sync();
  });

  const row = (lead) => {
    const box = h('input', { id: `pick-${lead.id}`, type: 'checkbox' });
    box.addEventListener('change', () => {
      if (box.checked) selected.add(lead.id);
      else selected.delete(lead.id);
      sync();
    });
    boxes.set(lead.id, box);
    return h('li', { class: 'entry row' },
      h('label', { class: 'pick grow' }, box,
        h('span', null, h('strong', null, lead.name), h('span', { class: 'muted small' }, ` ${fmtMobile(lead.mobile)}, ${lead.status}`))),
      h('a', { class: 'small', href: leadHref(lead.id), 'aria-label': `Open ${lead.name}` }, 'Open'));
  };
  const left = members.length - people.length;
  const hidden = people.length - PAGE;

  container.append(
    h('div', { class: 'page-head' }, h('h1', null, 'Broadcast'), start),
    h('div', { class: 'lead-grid' },
      h('section', { class: 'card stack' }, h('h2', null, 'Message'),
        h('div', { class: 'field' }, h('label', { for: 'broadcast-template' }, 'Template'), templateSelect),
        h('div', { class: 'field' }, h('label', { for: 'broadcast-text' }, 'Text'), text,
          h('small', { class: 'muted' }, '{name}, {requirement} and {staff} are filled in for each person.')),
        example),
      h('section', { class: 'card stack' }, h('h2', null, 'People'),
        h('div', { class: 'field' }, h('label', { for: 'broadcast-group' }, 'Show'), groupSelect),
        h('div', { class: 'row row-between' }, h('label', { class: 'pick' }, all, h('strong', null, 'Select all')), status),
        left ? h('p', { class: 'muted small' }, `${left} left out: no usable number, or the same number twice.`) : null,
        people.length ? h('ul', null, people.slice(0, PAGE).map(row)) : h('p', { class: 'muted' }, 'Nobody here has a usable number.'),
        hidden > 0 ? h('p', { class: 'muted small' }, `${hidden} more not shown. Select all includes them.`) : null)));
  sync();
}
