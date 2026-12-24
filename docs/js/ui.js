// DOM helpers. All data goes into the page as text nodes or properties, never as markup.
import { statusKey } from './format.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const PROPS = new Set(['value', 'checked', 'selected', 'disabled', 'required', 'readOnly', 'multiple', 'indeterminate', 'open', 'hidden', 'draggable']);

export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  const later = [];
  for (const [key, val] of Object.entries(props || {})) {
    if (val === undefined || val === null) continue;
    if (key === 'class' || key === 'className') el.className = Array.isArray(val) ? val.filter(Boolean).join(' ') : val;
    else if (key.startsWith('on') && typeof val === 'function') el.addEventListener(key.slice(2).toLowerCase(), val);
    else if (key === 'dataset') Object.assign(el.dataset, val);
    else if (key === 'style') {
      // CSSOM only, so the Content-Security-Policy can stay strict.
      if (typeof val === 'string') el.style.cssText = val;
      else for (const [k, v] of Object.entries(val)) el.style.setProperty(k, v);
    } else if (key === 'text') el.textContent = String(val);
    else if (key === 'innerHTML' || key === 'outerHTML') throw new Error('h() does not accept markup');
    else if (PROPS.has(key)) later.push([key, val]);
    else if (val === false) continue;
    else el.setAttribute(key, val === true ? '' : String(val));
  }
  append(el, children);
  // After children, so that a <select> can take its value.
  for (const [key, val] of later) el[key] = val;
  return el;
}

export function append(el, children) {
  for (const child of [children].flat(Infinity)) {
    if (child === null || child === undefined || child === false || child === true) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return el;
}

export function clear(el) { el.replaceChildren(); return el; }

const ICONS = {
  home: 'M4 11 12 4l8 7M6 10v10h12V10',
  today: 'M5 5h14v15H5zM5 10h14M9 3v4M15 3v4M9 15l2 2 4-4',
  leads: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3 20c0-3.3 2.7-6 6-6s6 2.700 6 6M16 5a3 3 0 0 1 0 6M17 14c2.400.5 4 2.700 4 6',
  pipeline: 'M4 4h4v16H4zM10 4h4v11h-4zM16 4h4v7h-4z',
  visits: 'M4 21V8l8-5 8 5v13M9 21v-6h6v6',
  bookings: 'M6 3h12v18l-6-4-6 4z',
  admin: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
  broadcast: 'M4 10v4h3l9 5V5l-9 5zM19 9a4 4 0 0 1 0 6',
  phone: 'M5 4h4l2 5-2.500 1.500a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A15 15 0 0 1 3 6a2 2 0 0 1 2-2z',
  whatsapp: 'M4 20l1.400-4.200A8 8 0 1 1 8.400 18.700zM9 9c0 3 3 6 6 6l1-1.500-2-1-1 1c-1-.4-2-1.400-2.500-2.500l1-1-1-2z',
  plus: 'M12 5v14M5 12h14',
  refresh: 'M20 11a8 8 0 1 0-2.300 6.300M20 4v7h-7',
  moon: 'M20 14A8 8 0 0 1 10 4a8 8 0 1 0 10 10z',
  sun: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2',
  check: 'M5 13l4 4L19 7',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',
  download: 'M12 4v11M7 11l5 5 5-5M5 20h14',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM16 16l5 5',
  back: 'M19 12H5M11 6l-6 6 6 6',
  signout: 'M14 4H5v16h9M10 12h11M17 8l4 4-4 4',
  close: 'M6 6l12 12M18 6 6 18'
};

export function icon(name) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', ICONS[name] || ICONS.more);
  svg.append(path);
  return svg;
}

export function statusBadge(status) {
  return h('span', { class: `badge badge--${statusKey(status)}` }, status || 'New');
}

export function emptyState(title, hint, action) {
  return h('div', { class: 'empty' },
    h('p', { class: 'empty-title' }, title),
    hint ? h('p', { class: 'muted' }, hint) : null,
    action || null);
}

export function toast(msg, kind = 'info') {
  let region = document.getElementById('toasts');
  if (!region) {
    region = h('div', { id: 'toasts', 'aria-live': 'polite' });
    document.body.append(region);
  }
  // A modal dialog sits in the top layer, so the toast has to live inside it to be seen.
  const open = [...document.querySelectorAll('dialog[open]')].pop();
  (open || document.body).append(region);
  const bad = kind === 'error' || kind === 'danger';
  const item = h('div', { class: ['toast', bad ? 'toast--error' : kind === 'ok' || kind === 'success' ? 'toast--ok' : ''], role: bad ? 'alert' : 'status' }, msg);
  region.append(item);
  setTimeout(() => {
    item.remove();
    if (!region.childElementCount) document.body.append(region);
  }, bad ? 7000 : 4000);
}

let dialogSeq = 0;

function makeDialog(title) {
  const titleId = `dlg-title-${++dialogSeq}`;
  const dialog = h('dialog', { class: 'dialog', 'aria-labelledby': titleId });
  const closeBtn = h('button', { type: 'button', class: 'btn btn-quiet btn-icon', 'aria-label': 'Close' }, icon('close'));
  const head = h('header', { class: 'dialog-head' }, h('h2', { id: titleId }, title), closeBtn);
  const returnTo = document.activeElement;
  dialog.addEventListener('close', () => {
    const region = document.getElementById('toasts');
    if (region && dialog.contains(region)) document.body.append(region);
    dialog.remove();
    if (returnTo && returnTo.isConnected && returnTo.focus) returnTo.focus();
  });
  return { dialog, head, closeBtn };
}

/**
 * openDialog({title, body, actions}) -> the <dialog> element (call .close() to dismiss).
 * action = {label, kind: 'primary'|'danger'|'quiet', onClick(dialog)}.
 * onClick runs synchronously inside the click; return false (or resolve false) to keep the dialog open.
 */
export function openDialog({ title, body, actions = [] }) {
  const { dialog, head, closeBtn } = makeDialog(title);
  closeBtn.addEventListener('click', () => dialog.close());
  const content = h('div', { class: 'dialog-body stack' }, typeof body === 'string' ? h('p', null, body) : body);
  const foot = h('footer', { class: 'dialog-foot' }, actions.map((a) => {
    const kind = a.kind || a.variant || (a.primary ? 'primary' : a.danger ? 'danger' : '');
    const btn = h('button', { type: 'button', class: ['btn', kind && `btn-${kind}`], disabled: !!a.disabled }, a.label);
    btn.addEventListener('click', async () => {
      const handler = a.onClick || a.handler || a.action;
      let result;
      try {
        result = typeof handler === 'function' ? handler(dialog) : undefined;
        if (result && typeof result.then === 'function') {
          btn.disabled = true;
          result = await result;
        }
      } catch (err) {
        toast(err.message || 'That did not work. Try again.', 'error');
        result = false;
      } finally {
        btn.disabled = false;
      }
      if (result !== false && dialog.open) dialog.close();
    });
    return btn;
  }));
  append(dialog, [head, content, actions.length ? foot : null]);
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}

function optionList(field, current) {
  const raw = typeof field.options === 'function' ? field.options() : field.options || [];
  const opts = raw.map((o) => (typeof o === 'object' ? { value: String(o.value), label: o.label ?? String(o.value) } : { value: String(o), label: String(o) }));
  // Keep a stored value that is no longer in the list, so saving does not silently change it.
  if (current && !opts.some((o) => o.value === current)) opts.push({ value: current, label: current });
  if (!opts.some((o) => o.value === '')) opts.unshift({ value: '', label: field.required ? 'Choose one' : 'Not set' });
  return opts.map((o) => h('option', { value: o.value }, o.label));
}

/**
 * formDialog({title, fields, values, submitLabel, onSubmit}) -> the <dialog>.
 * field = {name, label, type, options, required, hint, showIf(values), maxLength}.
 * onSubmit(values) may be async. If it throws, the message is shown and the input kept.
 * A thrown error may carry {confirmLabel, confirm()} to offer a second action.
 */
export function formDialog({ title, fields, values = {}, submitLabel = 'Save', onSubmit }) {
  const { dialog, head, closeBtn } = makeDialog(title);
  const uid = dialogSeq;
  const controls = new Map();
  const wrappers = new Map();
  let busy = false;

  const read = () => {
    const out = {};
    for (const [name, el] of controls) out[name] = el.type === 'checkbox' ? el.checked : el.value.trim();
    return out;
  };

  const rows = fields.map((f) => {
    const id = `f${uid}-${f.name}`;
    const initial = values[f.name];
    const text = initial === undefined || initial === null ? '' : String(initial);
    const hintId = f.hint ? `${id}-hint` : null;
    const common = { id, name: f.name, 'aria-describedby': hintId };
    let control;
    if (f.type === 'select') control = h('select', { ...common, value: text }, optionList(f, text));
    else if (f.type === 'textarea') control = h('textarea', { ...common, rows: 3, maxlength: f.maxLength || 5000, value: text });
    else if (f.type === 'checkbox') control = h('input', { ...common, type: 'checkbox', checked: initial === true || text === 'true' });
    else {
      let type = f.type || 'text';
      let inputmode = null;
      // A number input would blank an imported value such as "4,500/-".
      if (type === 'number') { type = 'text'; inputmode = 'decimal'; }
      if (type === 'date' && text && !/^\d{4}-\d{2}-\d{2}$/.test(text)) type = 'text';
      control = h('input', { ...common, type, inputmode, maxlength: f.maxLength || 5000, autocomplete: 'off', value: text });
    }
    control.required = !!f.required && f.type !== 'checkbox';
    controls.set(f.name, control);
    const label = h('label', { for: id }, f.label, f.required ? h('span', { class: 'muted' }, ' (required)') : null);
    const hint = f.hint ? h('small', { id: hintId, class: 'muted' }, f.hint) : null;
    const row = f.type === 'checkbox'
      ? h('div', { class: 'field field--check' }, control, label, hint)
      : h('div', { class: ['field', f.type === 'textarea' && 'field--wide'] }, label, control, hint);
    wrappers.set(f.name, row);
    return row;
  });

  const sync = () => {
    const current = read();
    for (const f of fields) {
      if (!f.showIf) continue;
      const show = !!f.showIf(current);
      wrappers.get(f.name).hidden = !show;
      controls.get(f.name).disabled = !show;
    }
  };

  const errorBox = h('div', { class: 'form-error', role: 'alert', hidden: true });
  const submit = h('button', { type: 'submit', class: 'btn btn-primary' }, submitLabel);
  const cancel = h('button', { type: 'button', class: 'btn btn-quiet', onclick: () => dialog.close() }, 'Cancel');

  const setBusy = (on) => {
    busy = on;
    submit.disabled = on;
    cancel.disabled = on;
    closeBtn.disabled = on;
    submit.textContent = on ? 'Saving…' : submitLabel;
    for (const b of errorBox.querySelectorAll('button')) b.disabled = on;
  };

  const showError = (err) => {
    clear(errorBox);
    errorBox.hidden = false;
    errorBox.append(h('p', null, err.message || 'Could not save. Try again.'));
    if (err.confirm) {
      errorBox.append(h('button', { type: 'button', class: 'btn', onclick: () => run(err.confirm) }, err.confirmLabel || 'Continue'));
    }
    errorBox.scrollIntoView({ block: 'nearest' });
  };

  async function run(action) {
    if (busy) return;
    setBusy(true);
    try {
      const result = await action();
      setBusy(false);
      if (result !== false) dialog.close();
    } catch (err) {
      setBusy(false);
      showError(err);
    }
  }

  const form = h('form', {
    novalidate: true,
    onsubmit: (e) => {
      e.preventDefault();
      if (busy) return;
      const current = read();
      const missing = fields.find((f) => f.required && !controls.get(f.name).disabled && !current[f.name]);
      if (missing) {
        showError({ message: `Enter ${missing.label.toLowerCase()}.` });
        controls.get(missing.name).focus();
        return;
      }
      errorBox.hidden = true;
      run(() => onSubmit(current));
    }
  },
  h('div', { class: 'dialog-body form-grid' }, rows),
  errorBox,
  h('footer', { class: 'dialog-foot' }, cancel, submit));

  form.addEventListener('input', sync);
  form.addEventListener('change', sync);
  closeBtn.addEventListener('click', () => dialog.close());
  dialog.addEventListener('cancel', (e) => { if (busy) e.preventDefault(); });
  append(dialog, [head, form]);
  document.body.append(dialog);
  sync();
  dialog.showModal();
  return dialog;
}
