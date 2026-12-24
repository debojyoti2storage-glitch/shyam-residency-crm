// Click-to-chat: opens WhatsApp with a prepared message. The CRM cannot know whether it was sent.
import { CONFIG } from './config.js';
import { state, save, visitsFor, bookingFor, staffName } from './store.js';
import { h, openDialog, toast } from './ui.js';
import { fmtDate, NO_NAME } from './format.js';

export const PLACEHOLDERS = [
  ['name', 'Customer name'],
  ['staff', 'Your name'],
  ['project', 'Project name'],
  ['requirement', 'What the customer is looking for'],
  ['visitDate', 'Next (or latest) site visit date'],
  ['flat', 'Booked flat number, or the flat last shown'],
];

/** Digits for wa.me, or '' when the number cannot be used. 10-digit numbers are Indian. */
export function waNumber(mobile) {
  const raw = String(mobile ?? '').trim();
  if (!/^\+?[\d\s().-]+$/.test(raw)) return '';
  const digits = raw.replace(/\D/g, '');
  if (raw.startsWith('+')) return /^[1-9]\d{7,14}$/.test(digits) ? digits : '';
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `91${digits.slice(1)}`;
  if (digits.length === 12 && digits.startsWith('91')) return digits;
  return '';
}

/** Replace {key} with vars[key]. Placeholders without a value are left in place so they can be reported. */
export function fillTemplate(body, vars = {}) {
  return String(body ?? '').replace(/\{(\w+)\}/g, (whole, key) => {
    const value = Object.hasOwn(vars, key) ? String(vars[key] ?? '').trim() : '';
    return value || whole;
  });
}

export function unfilledPlaceholders(text) {
  return [...new Set(String(text ?? '').match(/\{[A-Za-z]\w*\}/g) || [])];
}

export function waUrl(mobile, text) {
  const number = waNumber(mobile);
  if (!number) return '';
  // Lone surrogates would make encodeURIComponent throw.
  const clean = String(text ?? '').replace(/\r\n?/g, '\n').replace(/\p{Surrogate}/gu, '\uFFFD');
  return `https://wa.me/${number}?text=${encodeURIComponent(clean)}`;
}

/** Why WhatsApp is unavailable for this lead, or '' when it can be used. */
export function waDisabledReason(lead) {
  if (!String(lead?.mobile ?? '').trim()) return 'No mobile number on this lead. Add one to use WhatsApp.';
  if (!waNumber(lead.mobile)) return 'The mobile number on this lead is not a usable phone number. Correct it to use WhatsApp.';
  return '';
}

export function templateVars(lead) {
  const today = state.today;
  const visits = visitsFor(lead.id).filter((v) => v.date);
  const dates = visits.map((v) => v.date).sort();
  const visitDate = dates.find((d) => d >= today) || dates.at(-1) || '';
  const shown = [...visits].sort((a, b) => b.date.localeCompare(a.date)).find((v) => v.flatShown)?.flatShown || '';
  const booking = bookingFor(lead.id);
  const booked = booking && booking.status !== 'Cancelled' ? booking.flatNo : '';
  return {
    name: lead.name === NO_NAME ? '' : lead.name,
    staff: state.me?.name || (state.me?.email ? staffName(state.me.email) : ''),
    project: CONFIG.PROJECT_NAME,
    requirement: lead.requirement,
    visitDate: visitDate ? fmtDate(visitDate) : '',
    flat: booked || shown.split('\n').map((s) => s.trim()).filter(Boolean).join(', '),
  };
}

/** Must be called directly from a click so the browser allows the new tab. */
function openTab(url) {
  // window.open(..., 'noopener') always returns null, which would hide a blocked popup,
  // so open a blank tab, cut its link back to this page, then send it to WhatsApp.
  const tab = window.open('', '_blank');
  if (!tab) return false;
  tab.opener = null;
  tab.location.href = url;
  return true;
}

function record(lead, templateId) {
  toast(`WhatsApp opened for ${lead.name}. Press send there.`, 'ok');
  save('whatsapp.log', { leadId: lead.id, templateId }).catch(() => {
    toast('WhatsApp opened, but this could not be added to the activity log.', 'warn');
  });
}

/** Opens the chat and logs it. Call directly from a click. False when the browser blocked the tab. */
export function openChat(lead, text, templateId) {
  if (!openTab(waUrl(lead.mobile, text))) return false;
  record(lead, templateId);
  return true;
}

export const activeTemplates = () => (state.templates || []).filter((t) => String(t.active).toLowerCase() !== 'false');

export function openWhatsApp(lead) {
  const reason = waDisabledReason(lead);
  if (reason) {
    openDialog({
      title: 'WhatsApp not available',
      body: h('p', null, reason),
      actions: [{ label: 'Open WhatsApp', kind: 'primary', disabled: true }, { label: 'Close' }],
    });
    return;
  }

  const templates = activeTemplates();
  const vars = templateVars(lead);
  const select = h('select', { id: 'wa-template' },
    templates.map((t) => h('option', { value: t.id }, t.name)),
    h('option', { value: '' }, 'Blank message'));
  const text = h('textarea', { id: 'wa-text', rows: 8, maxlength: 2000 });
  const problem = h('p', { class: 'form-error', role: 'alert', hidden: true });
  const fallback = h('p', { role: 'alert', hidden: true });

  const check = () => {
    const missing = unfilledPlaceholders(text.value);
    problem.hidden = !missing.length;
    problem.textContent = missing.length
      ? `No value for ${missing.join(', ')}. Type over ${missing.length > 1 ? 'them' : 'it'} in the message before opening WhatsApp.`
      : '';
    return !missing.length;
  };
  const fill = () => {
    const template = templates.find((t) => t.id === select.value);
    text.value = template ? fillTemplate(template.body, vars) : '';
    fallback.hidden = true;
    check();
  };
  select.addEventListener('change', fill);
  text.addEventListener('input', () => { fallback.hidden = true; check(); });
  fill();

  openDialog({
    title: `WhatsApp ${lead.name}`,
    body: h('div', { class: 'stack' },
      h('div', { class: 'field' }, h('label', { for: 'wa-template' }, 'Template'), select),
      h('div', { class: 'field' }, h('label', { for: 'wa-text' }, 'Message (you can edit it)'), text),
      problem,
      fallback),
    actions: [
      { label: 'Cancel', kind: 'quiet' },
      {
        label: 'Open WhatsApp',
        kind: 'primary',
        onClick: () => {
          if (!check()) { text.focus(); return false; }
          const url = waUrl(lead.mobile, text.value);
          if (!openChat(lead, text.value, select.value)) {
            fallback.replaceChildren(
              'Your browser blocked the new tab. ',
              h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, 'Open WhatsApp with this link'),
              '. This will not be added to the activity log.');
            fallback.hidden = false;
            return false;
          }
          return true;
        },
      },
    ],
  });
}
