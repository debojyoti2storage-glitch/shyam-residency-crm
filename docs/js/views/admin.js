// Admin: staff, WhatsApp templates, dropdown lists, activity log. The server enforces all the rules.
import { state, save, subscribe, staffName } from '../store.js';
import { call } from '../api.js';
import { h, toast, formDialog, emptyState } from '../ui.js';
import { fmtDateTime, fmtMobile, isTrue } from '../format.js';
import { fillTemplate, unfilledPlaceholders, PLACEHOLDERS } from '../whatsapp.js';
import { CONFIG } from '../config.js';

const TABS = [
  ['staff', 'Staff'],
  ['templates', 'WhatsApp templates'],
  ['lists', 'Dropdown lists'],
  ['activity', 'Activity log'],
];
const LISTS = [
  ['sources', 'Lead sources'],
  ['requirements', 'Requirements'],
  ['deadReasons', 'Dead reasons'],
  ['visitTypes', 'Visit types'],
  ['interestLevels', 'Interest levels'],
];

let current = 'staff';

const badge = (on) => h('span', { class: 'badge' }, on ? 'Active' : 'Inactive');

function item(title, lines, ...right) {
  return h('li', { class: 'card row', style: { 'justify-content': 'space-between', 'flex-wrap': 'wrap' } },
    h('div', { style: { 'min-width': '0', 'overflow-wrap': 'anywhere' } },
      h('strong', null, title),
      lines.filter(Boolean).map((l) => h('div', { class: 'muted' }, l))),
    h('div', { class: 'row' }, right));
}

const list = (items) => h('ul', { class: 'stack', style: { 'list-style': 'none', padding: '0', margin: '0' } }, items);

/* ---------- staff ---------- */

function editStaff(person) {
  const fields = [
    { name: 'name', label: 'Name', required: true },
    { name: 'role', label: 'Role', type: 'select', required: true, options: [{ value: 'staff', label: 'Staff: all leads' }, { value: 'admin', label: 'Admin: all leads and this screen' }] },
    { name: 'mobile', label: 'Mobile', type: 'tel' },
    { name: 'active', label: 'Active (can sign in)', type: 'checkbox' },
  ];
  if (!person) fields.unshift({ name: 'email', label: 'Google email', type: 'email', required: true, hint: 'The exact address they will sign in with. It cannot be changed later.' });
  formDialog({
    title: person ? `Edit ${person.name || person.email}` : 'Add staff',
    fields,
    values: person ? { ...person, active: isTrue(person.active) } : { role: 'staff', active: true },
    submitLabel: person ? 'Save' : 'Add',
    onSubmit: async (values) => {
      const email = (person ? person.email : values.email).toLowerCase();
      if (!person && state.staff.some((s) => String(s.email).toLowerCase() === email)) {
        throw new Error('This email is already on the staff list. Edit that entry instead.');
      }
      await save('staff.save', { staff: { ...values, email: person ? person.email : email } });
      toast('Staff saved', 'ok');
    },
  });
}

async function toggleStaff(person, button) {
  const active = !isTrue(person.active);
  button.disabled = true;
  try {
    await save('staff.save', { staff: { email: person.email, active } });
    toast(active ? 'Staff activated' : 'Staff deactivated', 'ok');
  } catch (err) {
    toast(err.message, 'error');
    button.disabled = false;
  }
}

function staffTab() {
  return [
    h('div', { class: 'toolbar' }, h('button', { type: 'button', class: 'btn btn-primary', onclick: () => editStaff(null) }, 'Add staff')),
    list(state.staff.map((s) => item(
      s.name || s.email,
      [s.email, [s.role === 'admin' ? 'Admin' : 'Staff', s.mobile && fmtMobile(s.mobile)].filter(Boolean).join(' · ')],
      badge(isTrue(s.active)),
      h('button', { type: 'button', class: 'btn', onclick: () => editStaff(s) }, 'Edit'),
      h('button', {
        type: 'button',
        class: isTrue(s.active) ? 'btn btn-danger' : 'btn',
        onclick: (e) => toggleStaff(s, e.currentTarget),
      }, isTrue(s.active) ? 'Deactivate' : 'Activate'),
    ))),
  ];
}

/* ---------- templates ---------- */

const sampleVars = () => ({
  name: 'Asha Verma',
  staff: state.me?.name || 'Your name',
  project: CONFIG.PROJECT_NAME,
  requirement: state.lists.requirements?.[0] || '2 BHK',
  visitDate: '12 Jan 2027',
  flat: 'A-101',
});

function editTemplate(template) {
  const dialog = formDialog({
    title: template ? 'Edit template' : 'New template',
    fields: [
      { name: 'name', label: 'Template name', required: true },
      { name: 'body', label: 'Message', type: 'textarea', required: true, maxLength: 2000 },
      { name: 'active', label: 'Active (staff can use it)', type: 'checkbox' },
    ],
    values: template ? { ...template, active: isTrue(template.active) } : { active: true },
    onSubmit: async (values) => {
      await save('template.save', { template: template ? { id: template.id, ...values } : values });
      toast('Template saved', 'ok');
    },
  });
  const body = dialog.querySelector('[name="body"]');
  const preview = h('p', { style: { 'white-space': 'pre-wrap', 'overflow-wrap': 'anywhere' } });
  const unknown = h('p', { class: 'form-error', role: 'status', hidden: true });
  const known = new Set(PLACEHOLDERS.map(([key]) => `{${key}}`));
  const update = () => {
    preview.textContent = fillTemplate(body.value, sampleVars()) || 'Nothing to preview yet.';
    const bad = unfilledPlaceholders(body.value).filter((p) => !known.has(p));
    unknown.hidden = !bad.length;
    unknown.textContent = bad.length ? `Not a placeholder: ${bad.join(', ')}. Messages with it cannot be opened until it is replaced.` : '';
  };
  body.addEventListener('input', update);
  body.closest('.field').append(
    h('small', { class: 'muted' }, 'Placeholders: ', PLACEHOLDERS.map(([key, label]) => `{${key}} = ${label}`).join('; ')),
    unknown,
    h('div', { class: 'card' }, h('small', { class: 'muted' }, 'Preview with sample details'), preview));
  update();
}

function templatesTab() {
  return [
    h('div', { class: 'toolbar' }, h('button', { type: 'button', class: 'btn btn-primary', onclick: () => editTemplate(null) }, 'New template')),
    state.templates.length
      ? list(state.templates.map((t) => item(t.name, [t.body], badge(isTrue(t.active)),
        h('button', { type: 'button', class: 'btn', onclick: () => editTemplate(t) }, 'Edit'))))
      : emptyState('No templates yet', 'Add a message your team sends often.'),
  ];
}

/* ---------- dropdown lists ---------- */

// Unsaved text survives a redraw caused by saving another list.
const drafts = new Map();

function listsTab() {
  return [
    h('p', { class: 'muted' }, 'One choice per line. Lead statuses are fixed and cannot be changed. Removing a choice does not alter existing records.'),
    LISTS.map(([key, label]) => {
      const id = `list-${key}`;
      const area = h('textarea', { id, rows: 6, value: drafts.get(key) ?? (state.lists[key] || []).join('\n') });
      area.addEventListener('input', () => drafts.set(key, area.value));
      const error = h('p', { class: 'form-error', role: 'alert', hidden: true });
      const button = h('button', { type: 'submit', class: 'btn btn-primary' }, 'Save');
      return h('form', {
        class: 'card stack',
        onsubmit: async (e) => {
          e.preventDefault();
          const values = [...new Set(area.value.split('\n').map((v) => v.trim()).filter(Boolean))];
          button.disabled = true;
          error.hidden = true;
          const draft = drafts.get(key);
          drafts.delete(key);
          try {
            await save('settings.save', { key, values });
            toast(`${label} saved`, 'ok');
          } catch (err) {
            if (draft !== undefined) drafts.set(key, draft);
            error.textContent = err.message;
            error.hidden = false;
          } finally {
            button.disabled = false;
          }
        },
      }, h('div', { class: 'field' }, h('label', { for: id }, label), area), error, h('div', { class: 'row' }, button));
    }),
  ];
}

/* ---------- activity ---------- */

function activityTab() {
  const box = h('div', { class: 'stack' });
  const refresh = async () => {
    box.replaceChildren(h('p', { class: 'muted', role: 'status' }, 'Loading activity...'));
    try {
      const { activity } = await call('activity.list', { limit: 200 });
      box.replaceChildren(activity.length
        ? list(activity.map((a) => item(
          a.detail || a.type,
          [`${fmtDateTime(a.at)} · ${staffName(a.by)} · ${a.type}`],
          a.leadId ? h('a', { class: 'btn btn-quiet', href: `#/lead/${encodeURIComponent(a.leadId)}` }, a.leadId) : null,
        )))
        : emptyState('No activity yet'));
    } catch (err) {
      box.replaceChildren(
        h('p', { class: 'form-error', role: 'alert' }, err.message),
        h('button', { type: 'button', class: 'btn', onclick: refresh }, 'Try again'));
    }
  };
  refresh();
  return [h('div', { class: 'toolbar' }, h('button', { type: 'button', class: 'btn', onclick: refresh }, 'Refresh')), box];
}

/* ---------- view ---------- */

export function render(container) {
  if (state.me?.role !== 'admin') {
    container.replaceChildren(emptyState('Admins only', 'Ask your admin if you need a change here.'));
    return undefined;
  }
  drafts.clear();
  const panel = h('div', { class: 'stack', role: 'tabpanel', id: 'admin-panel' });
  const buttons = TABS.map(([key, label]) => h('button', {
    type: 'button',
    class: 'btn',
    role: 'tab',
    id: `admin-tab-${key}`,
    'aria-controls': 'admin-panel',
    onclick: () => { current = key; draw(); },
  }, label));

  function draw() {
    TABS.forEach(([key], i) => {
      const on = key === current;
      buttons[i].setAttribute('aria-selected', String(on));
      buttons[i].classList.toggle('active', on);
    });
    panel.setAttribute('aria-labelledby', `admin-tab-${current}`);
    const views = { staff: staffTab, templates: templatesTab, lists: listsTab, activity: activityTab };
    panel.replaceChildren(...[views[current]()].flat(Infinity));
  }

  container.replaceChildren(h('div', { class: 'stack' },
    h('h1', null, 'Admin'),
    h('div', { class: 'tabs', role: 'tablist', style: { 'flex-wrap': 'wrap' } }, buttons),
    panel));
  draw();
  return subscribe(draw);
}
