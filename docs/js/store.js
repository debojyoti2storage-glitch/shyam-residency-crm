// Client-side copy of the bootstrap data, plus the only write path the screens use.
import { call } from './api.js';

const EMPTY = () => ({
  me: null, today: '', lists: {}, templates: [], staff: [],
  leads: [], visits: [], followUps: [], bookings: []
});

export const state = EMPTY();
const subscribers = new Set();
let generation = 0;

export function subscribe(fn) {
  subscribers.add(fn);
  return () => subscribers.delete(fn);
}

function notify() {
  for (const fn of [...subscribers]) fn(state);
}

export function reset() {
  generation += 1;
  Object.assign(state, EMPTY());
}

export async function load() {
  const mine = ++generation;
  const data = await call('bootstrap', {});
  // A newer load (for example after switching user) wins.
  if (mine !== generation) return state;
  Object.assign(state, EMPTY(), data);
  notify();
  return state;
}

function upsert(list, row, key = 'id') {
  if (!row) return;
  const match = (v) => String(v || '').toLowerCase();
  const i = list.findIndex((r) => match(r[key]) === match(row[key]));
  if (i === -1) list.push(row);
  else list[i] = row;
}

export async function save(action, payload) {
  const data = await call(action, payload);
  if (data) {
    upsert(state.leads, data.lead);
    upsert(state.visits, data.visit);
    upsert(state.followUps, data.followUp);
    upsert(state.bookings, data.booking);
    if (action === 'staff.save') {
      upsert(state.staff, data.staff, 'email');
      if (state.me && data.staff && data.staff.email.toLowerCase() === state.me.email.toLowerCase()) state.me = data.staff;
    }
    if (action === 'template.save') upsert(state.templates, data.template);
    if (action === 'settings.save' && data.key) state.lists = { ...state.lists, [data.key]: data.values };
    notify();
  }
  return data;
}

export const leadById = (id) => state.leads.find((l) => l.id === id) || null;

export function staffName(email) {
  if (!email) return 'Unassigned';
  const key = String(email).toLowerCase();
  const row = state.staff.find((s) => String(s.email).toLowerCase() === key);
  return (row && row.name) || email;
}

export const visitsFor = (leadId) => state.visits
  .filter((v) => v.leadId === leadId)
  .sort((a, b) => String(b.date).localeCompare(String(a.date)));

export const followUpsFor = (leadId) => state.followUps
  .filter((f) => f.leadId === leadId)
  .sort((a, b) => Number(a.done) - Number(b.done) || String(a.dueDate).localeCompare(String(b.dueDate)));

/** The live booking for a lead, or the latest cancelled one, or null. */
export function bookingFor(leadId) {
  const rows = state.bookings.filter((b) => b.leadId === leadId);
  return rows.filter((b) => b.status !== 'Cancelled').pop() || rows.pop() || null;
}
