/*
 * CRMCore: every business rule of the CRM, with no Google or browser globals.
 * The same file runs in Apps Script (V8) and in Node tests (node:vm).
 *
 * CRMCore.handle(store, ctx, action, payload) returns data or throws {code, message}.
 *   store: { all(tab), insert(tab, obj), update(tab, keyField, keyValue, obj) }
 *   ctx:   { email, now: ISO string, today: 'YYYY-MM-DD' }
 */
var CRMCore = (function () {
  'use strict';

  var SCHEMA = {
    Leads: ['id', 'date', 'source', 'location', 'name', 'mobile', 'email', 'requirement', 'budget',
      'assignedTo', 'status', 'deadReason', 'remark', 'interest', 'nextAction', 'createdAt', 'updatedAt',
      'missedCalls', 'lastMissed', 'lastMissedAt'],
    Visits: ['id', 'leadId', 'date', 'visitType', 'attendees', 'flatShown', 'feedback', 'objection',
      'interest', 'createdBy', 'createdAt', 'updatedAt'],
    FollowUps: ['id', 'leadId', 'dueDate', 'remark', 'done', 'outcome', 'doneAt', 'createdBy',
      'createdAt', 'updatedAt'],
    Bookings: ['id', 'leadId', 'flatNo', 'flatType', 'ratePerSqft', 'tokenAmount', 'tokenDate',
      'status', 'notes', 'createdBy', 'createdAt', 'updatedAt'],
    Activity: ['id', 'at', 'by', 'leadId', 'type', 'detail'],
    Staff: ['email', 'name', 'role', 'mobile', 'active'],
    Logins: ['email', 'firstLogin', 'lastLogin'],
    Templates: ['id', 'name', 'body', 'active'],
    Settings: ['key', 'value']
  };

  var BOOLEAN_FIELDS = ['done', 'active'];
  var STATUSES = ['New', 'Called', 'WIP', 'Site Visit Planned', 'Site Visit Done', 'Booked', 'Wait list', 'Dead'];
  var MISSED_CALLS = ['Busy', 'Unreachable', 'No answer'];
  var BOOKING_STATUSES = ['Token received', 'Agreement done', 'Cancelled'];
  var ROLES = ['admin', 'staff'];
  var LIST_KEYS = ['sources', 'requirements', 'statuses', 'deadReasons', 'visitTypes', 'interestLevels'];
  var MAX_LENGTH = 5000;

  var DEFAULT_SETTINGS = {
    sources: ['Walk-in', 'Reference', 'Website', 'Facebook', 'Instagram', 'Google Ads', 'Hoarding',
      'Newspaper', 'Property portal', 'Channel partner', 'Other'],
    requirements: ['1 BHK', '2 BHK', '3 BHK', '4 BHK', 'Shop', 'Office', 'Other'],
    statuses: STATUSES.slice(),
    deadReasons: ['Budget mismatch', 'Bought elsewhere', 'Location not suitable',
      'Requirement not available', 'Not responding', 'Plan postponed', 'Wrong number', 'Other'],
    visitTypes: ['1st Visit', '2nd Visit', '3rd Visit', 'Further visit'],
    interestLevels: ['High', 'Medium', 'Low']
  };

  var DEFAULT_TEMPLATES = [
    { id: 'T-0001', name: 'First hello', active: true,
      body: 'Hello {name}, this is {staff} from {project}. Thank you for your enquiry. When would be a good time to talk?' },
    { id: 'T-0002', name: 'Visit reminder', active: true,
      body: 'Hello {name}, a reminder of your site visit to {project} on {visitDate}. See you there. - {staff}' },
    { id: 'T-0003', name: 'After visit', active: true,
      body: 'Hello {name}, thank you for visiting {project}. Do you have any questions about the {requirement} options? - {staff}' },
    { id: 'T-0004', name: 'Follow-up', active: true,
      body: 'Hello {name}, {staff} from {project} here. Just checking whether you had a chance to think it over. Happy to help.' },
    { id: 'T-0005', name: 'Booking update', active: true,
      body: 'Hello {name}, an update on your booking of flat {flat} at {project}. - {staff}' }
  ];

  /* ---------- small helpers ---------- */

  function fail(code, message) {
    throw { code: code, message: message };
  }

  function has(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  function isObject(v) {
    return v !== null && typeof v === 'object' && !Array.isArray(v);
  }

  function text(v) {
    return v === undefined || v === null ? '' : String(v);
  }

  function lower(v) {
    return text(v).trim().toLowerCase();
  }

  function isTrue(v) {
    return v === true || lower(v) === 'true';
  }

  /* Copy of a stored row holding exactly the schema fields, with the right types. */
  function pick(tab, row) {
    var out = {};
    SCHEMA[tab].forEach(function (col) {
      out[col] = BOOLEAN_FIELDS.indexOf(col) >= 0 ? isTrue(row[col]) : text(row[col]);
    });
    return out;
  }

  function rows(store, tab) {
    return store.all(tab).map(function (r) { return pick(tab, r); });
  }

  function findBy(list, field, value) {
    for (var i = 0; i < list.length; i++) {
      if (list[i][field] === value) return list[i];
    }
    return null;
  }

  function pad(n, width) {
    var s = String(n);
    while (s.length < width) s = '0' + s;
    return s;
  }

  function maxNumber(list, prefix) {
    var max = 0;
    list.forEach(function (row) {
      var id = text(row.id);
      if (id.indexOf(prefix) !== 0) return;
      var rest = id.slice(prefix.length);
      if (/^\d+$/.test(rest)) max = Math.max(max, Number(rest));
    });
    return max;
  }

  function nextId(list, prefix, width) {
    return prefix + pad(maxNumber(list, prefix) + 1, width);
  }

  function isDate(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (!m) return false;
    var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
  }

  function isEmail(s) {
    return /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/.test(s);
  }

  /* '' for empty input, null when the number is not acceptable. */
  function normaliseMobile(value) {
    var s = text(value).trim();
    if (!s) return '';
    s = s.replace(/[\s().\-]/g, '');
    if (s.indexOf('00') === 0) s = '+' + s.slice(2);
    var plus = s.charAt(0) === '+';
    var digits = plus ? s.slice(1) : s;
    if (!/^\d+$/.test(digits)) return null;
    if (plus) {
      if (digits.indexOf('91') === 0) {
        var national = digits.slice(2).replace(/^0+/, '');
        return national.length === 10 ? national : null;
      }
      return digits.length >= 8 && digits.length <= 15 ? '+' + digits : null;
    }
    digits = digits.replace(/^0+/, '');
    if (digits.length === 12 && digits.indexOf('91') === 0) digits = digits.slice(2);
    return digits.length === 10 ? digits : null;
  }

  /* The fields the client actually supplied, as trimmed strings. Everything else is ignored. */
  function supplied(input, fields) {
    var out = {};
    fields.forEach(function (f) {
      if (!has(input, f) || input[f] === undefined) return;
      var v = input[f];
      if (BOOLEAN_FIELDS.indexOf(f) >= 0) {
        out[f] = isTrue(v);
        return;
      }
      if (v !== null && typeof v === 'object') fail('VALIDATION', 'The field "' + f + '" is not valid.');
      var s = text(v).trim();
      if (s === 'NA' || s === 'N/A') s = '';
      if (s.length > MAX_LENGTH) fail('VALIDATION', 'The field "' + f + '" is too long (5000 characters at most).');
      out[f] = s;
    });
    return out;
  }

  function changedFields(before, after, fields) {
    return fields.filter(function (f) { return before[f] !== after[f]; });
  }

  function requireDate(value, label) {
    if (value && !isDate(value)) fail('VALIDATION', label + ' must be a valid date.');
  }

  /* A new updatedAt that always differs from the previous one. */
  function stamp(ctx, previous) {
    if (!previous || ctx.now > previous) return ctx.now;
    var t = Date.parse(previous);
    return isNaN(t) ? ctx.now : new Date(t + 1).toISOString();
  }

  function checkConflict(input, row) {
    if (text(input.updatedAt) !== row.updatedAt) {
      fail('CONFLICT', 'Someone else changed this. Refresh and try again.');
    }
  }

  function summary(verb, noun, changed) {
    if (!changed) return verb + ' ' + noun;
    return changed.length ? 'Changed ' + noun + ': ' + changed.join(', ') : 'Saved ' + noun + ' with no changes';
  }

  /* ---------- access ---------- */

  function isAdmin(me) {
    return me.role === 'admin';
  }

  function requireAdmin(me) {
    if (!isAdmin(me)) fail('FORBIDDEN', 'Only an admin can do this.');
  }

  /* Every active person on the Staff tab works on all leads. */
  function findLead(store, id) {
    var lead = text(id) && findBy(rows(store, 'Leads'), 'id', text(id));
    if (!lead) fail('NOT_FOUND', 'Lead not found.');
    return lead;
  }

  function findChild(store, list, id, noun) {
    var row = findBy(list, 'id', id);
    var lead = row && row.leadId && findBy(rows(store, 'Leads'), 'id', row.leadId);
    if (!row || !lead) fail('NOT_FOUND', noun + ' not found.');
    return { row: row, lead: lead };
  }

  function lists(store) {
    var settings = rows(store, 'Settings');
    var out = {};
    LIST_KEYS.forEach(function (key) {
      var values = null;
      var row = findBy(settings, 'key', key);
      if (row && key !== 'statuses') {
        try {
          var parsed = JSON.parse(row.value);
          if (Array.isArray(parsed)) values = parsed.map(text);
        } catch (e) { values = null; }
      }
      out[key] = values || DEFAULT_SETTINGS[key].slice();
    });
    return out;
  }

  function log(store, ctx, me, leadId, type, detail) {
    var entry = {
      id: nextId(store.all('Activity'), 'A-', 4),
      at: ctx.now,
      by: me.email,
      leadId: leadId || '',
      type: type,
      detail: detail.slice(0, 500)
    };
    store.insert('Activity', entry);
    return pick('Activity', entry);
  }

  function newestFirst(a, b) {
    if (a.at !== b.at) return a.at < b.at ? 1 : -1;
    return (Number(b.id.replace(/\D/g, '')) || 0) - (Number(a.id.replace(/\D/g, '')) || 0);
  }

  /* ---------- actions ---------- */

  var LEAD_FIELDS = ['date', 'source', 'location', 'name', 'mobile', 'email', 'requirement', 'budget',
    'assignedTo', 'status', 'deadReason', 'remark', 'interest', 'nextAction'];
  var VISIT_FIELDS = ['date', 'visitType', 'attendees', 'flatShown', 'feedback', 'objection', 'interest'];
  var FOLLOWUP_FIELDS = ['dueDate', 'remark', 'done', 'outcome'];
  var BOOKING_FIELDS = ['flatNo', 'flatType', 'ratePerSqft', 'tokenAmount', 'tokenDate', 'status', 'notes'];

  function bootstrap(store, ctx, me) {
    var admin = isAdmin(me);
    var leads = rows(store, 'Leads').filter(function (l) { return !!l.id; });
    var ids = {};
    leads.forEach(function (l) { ids['#' + l.id] = true; });
    function children(tab) {
      return rows(store, tab).filter(function (r) { return ids['#' + r.leadId] === true; });
    }
    return {
      me: me,
      today: ctx.today,
      lists: lists(store),
      templates: rows(store, 'Templates').filter(function (t) { return admin || t.active; }),
      staff: rows(store, 'Staff').map(function (s) {
        if (!admin && lower(s.email) !== me.email) s.mobile = '';
        return s;
      }),
      leads: leads,
      visits: children('Visits'),
      followUps: children('FollowUps'),
      bookings: children('Bookings')
    };
  }

  function leadSave(store, ctx, me, payload) {
    var input = isObject(payload.lead) ? payload.lead : fail('VALIDATION', 'Lead details are missing.');
    var id = text(input.id);
    var creating = !id;
    var all = rows(store, 'Leads');
    var current = null;
    if (!creating) {
      current = findBy(all, 'id', id);
      if (!current) fail('NOT_FOUND', 'Lead not found.');
      checkConflict(input, current);
    }

    var patch = supplied(input, LEAD_FIELDS);
    if (has(patch, 'assignedTo')) patch.assignedTo = lower(patch.assignedTo);

    var lead = current ? pick('Leads', current) : pick('Leads', {});
    Object.keys(patch).forEach(function (f) { lead[f] = patch[f]; });
    if (creating) {
      if (!lead.status) lead.status = 'New';
      if (!lead.date) lead.date = ctx.today;
      if (!lead.assignedTo) lead.assignedTo = lower(me.email);
    }

    /* Only new or changed values are validated, so imported rows with old quirks stay editable. */
    function changed(f) { return creating || (has(patch, f) && patch[f] !== current[f]); }

    if (changed('name') && !lead.name) fail('VALIDATION', 'Customer name is required.');
    if (changed('mobile') && lead.mobile) {
      var mobile = normaliseMobile(lead.mobile);
      if (mobile === null) {
        fail('VALIDATION', 'Enter a 10-digit mobile number, or a foreign number starting with +.');
      }
      lead.mobile = mobile;
    }
    if ((changed('mobile') || changed('remark')) && !lead.mobile && !lead.remark) {
      fail('VALIDATION', 'Add a mobile number or a remark.');
    }
    if (changed('email') && lead.email && !isEmail(lead.email)) fail('VALIDATION', 'Enter a valid email address.');
    if (changed('date')) requireDate(lead.date, 'Lead date');
    if (changed('status') && STATUSES.indexOf(lead.status) < 0) fail('VALIDATION', 'Choose a valid status.');
    if ((changed('status') || changed('deadReason')) && lead.status === 'Dead' && !lead.deadReason) {
      fail('VALIDATION', 'Choose why this lead is dead.');
    }
    if (current && current.status === 'Dead' && lead.status !== 'Dead') lead.deadReason = '';

    if (changed('assignedTo') && (!current || lead.assignedTo !== lower(current.assignedTo))) {
      var assignee = rows(store, 'Staff').filter(function (s) { return lower(s.email) === lead.assignedTo; })[0];
      if (!assignee || !assignee.active) fail('VALIDATION', 'Choose an active staff member to assign this lead to.');
    }

    if (lead.mobile && (creating || lead.mobile !== current.mobile) && payload.allowDuplicate !== true) {
      var twin = all.filter(function (l) {
        return l.id !== id && (normaliseMobile(l.mobile) || l.mobile) === lead.mobile;
      })[0];
      if (twin) {
        fail('DUPLICATE', 'This mobile number is already on lead ' + twin.id + ' (' + twin.name + ').');
      }
    }

    var changes = current ? changedFields(current, lead, LEAD_FIELDS) : null;
    if (creating) {
      lead.id = nextId(all, 'SRP-', 3);
      lead.createdAt = ctx.now;
      lead.updatedAt = ctx.now;
      store.insert('Leads', lead);
    } else {
      lead.updatedAt = stamp(ctx, current.updatedAt);
      store.update('Leads', 'id', id, lead);
    }
    var detail = summary('Created', 'lead', changes);
    if (changes && changes.indexOf('status') >= 0) detail += '. Status ' + current.status + ' to ' + lead.status;
    if (changes && changes.indexOf('assignedTo') >= 0) detail += '. Assigned to ' + lead.assignedTo;
    log(store, ctx, me, lead.id, creating ? 'lead.create' : 'lead.update', detail);
    return { lead: lead };
  }

  /* Shared upsert steps for Visits, FollowUps and Bookings: access, conflict, patch. */
  function openChild(store, tab, noun, input, fields) {
    var list = rows(store, tab);
    var id = text(input.id);
    var current = null;
    var lead;
    if (id) {
      var found = findChild(store, list, id, noun);
      current = found.row;
      lead = found.lead;
      if (has(input, 'leadId') && input.leadId !== undefined && text(input.leadId) !== current.leadId) {
        fail('VALIDATION', 'This cannot be moved to another lead.');
      }
      checkConflict(input, current);
    } else {
      lead = findLead(store, input.leadId);
    }
    var patch = supplied(input, fields);
    var row = current ? pick(tab, current) : pick(tab, {});
    Object.keys(patch).forEach(function (f) { row[f] = patch[f]; });
    row.leadId = lead.id;
    return { list: list, current: current, lead: lead, patch: patch, row: row };
  }

  function writeChild(store, ctx, tab, prefix, child) {
    var row = child.row;
    if (child.current) {
      row.updatedAt = stamp(ctx, child.current.updatedAt);
      store.update(tab, 'id', row.id, row);
    } else {
      row.id = nextId(child.list, prefix, 4);
      row.createdBy = lower(ctx.email);
      row.createdAt = ctx.now;
      row.updatedAt = ctx.now;
      store.insert(tab, row);
    }
  }

  function saveLeadIfChanged(store, ctx, before, lead) {
    if (!changedFields(before, lead, LEAD_FIELDS).length) return '';
    lead.updatedAt = stamp(ctx, before.updatedAt);
    store.update('Leads', 'id', lead.id, lead);
    return before.status !== lead.status ? '. Status ' + before.status + ' to ' + lead.status : '';
  }

  function visitSave(store, ctx, me, payload) {
    var input = isObject(payload.visit) ? payload.visit : fail('VALIDATION', 'Visit details are missing.');
    var child = openChild(store, 'Visits', 'Visit', input, VISIT_FIELDS);
    var visit = child.row;
    if (!child.current && !visit.date) visit.date = ctx.today;
    if (!child.current || visit.date !== child.current.date) {
      if (!visit.date) fail('VALIDATION', 'Visit date is required.');
      requireDate(visit.date, 'Visit date');
    }
    writeChild(store, ctx, 'Visits', 'V-', child);

    var lead = pick('Leads', child.lead);
    if (visit.date && visit.date <= ctx.today) {
      if (['New', 'Called', 'WIP', 'Site Visit Planned', 'Wait list'].indexOf(lead.status) >= 0) lead.status = 'Site Visit Done';
    } else if (visit.date) {
      if (['New', 'Called', 'WIP', 'Wait list'].indexOf(lead.status) >= 0) lead.status = 'Site Visit Planned';
    }
    if (visit.interest) lead.interest = visit.interest;
    var moved = saveLeadIfChanged(store, ctx, child.lead, lead);

    var changes = child.current ? changedFields(child.current, visit, VISIT_FIELDS) : null;
    log(store, ctx, me, lead.id, child.current ? 'visit.update' : 'visit.create',
      summary('Added', 'visit', changes) + ' ' + visit.id + moved);
    return { visit: visit, lead: lead };
  }

  function followUpSave(store, ctx, me, payload) {
    var input = isObject(payload.followUp) ? payload.followUp : fail('VALIDATION', 'Follow-up details are missing.');
    var child = openChild(store, 'FollowUps', 'Follow-up', input, FOLLOWUP_FIELDS);
    var followUp = child.row;
    if (!child.current || followUp.dueDate !== child.current.dueDate) {
      if (!followUp.dueDate) fail('VALIDATION', 'Follow-up date is required.');
      requireDate(followUp.dueDate, 'Follow-up date');
    }
    if (!followUp.done) followUp.doneAt = '';
    else if (!child.current || !child.current.done) followUp.doneAt = ctx.now;
    writeChild(store, ctx, 'FollowUps', 'F-', child);

    var changes = child.current ? changedFields(child.current, followUp, FOLLOWUP_FIELDS) : null;
    log(store, ctx, me, child.lead.id, child.current ? 'followUp.update' : 'followUp.create',
      summary('Added', 'follow-up', changes) + ' ' + followUp.id);
    return { followUp: followUp };
  }

  function bookingSave(store, ctx, me, payload) {
    var input = isObject(payload.booking) ? payload.booking : fail('VALIDATION', 'Booking details are missing.');
    var child = openChild(store, 'Bookings', 'Booking', input, BOOKING_FIELDS);
    var booking = child.row;
    if (!booking.status) booking.status = 'Token received';
    if (BOOKING_STATUSES.indexOf(booking.status) < 0) fail('VALIDATION', 'Choose a valid booking status.');
    if (!child.current || booking.tokenDate !== child.current.tokenDate) requireDate(booking.tokenDate, 'Token date');
    var wasCancelled = !!child.current && child.current.status === 'Cancelled';
    writeChild(store, ctx, 'Bookings', 'B-', child);

    var lead = pick('Leads', child.lead);
    if (booking.status !== 'Cancelled') {
      lead.status = 'Booked';
      lead.deadReason = '';
    } else if (!wasCancelled && lead.status === 'Booked') {
      var stillBooked = child.list.some(function (b) {
        return b.leadId === lead.id && b.id !== booking.id && b.status !== 'Cancelled';
      });
      if (!stillBooked) lead.status = 'WIP';
    }
    var moved = saveLeadIfChanged(store, ctx, child.lead, lead);

    var changes = child.current ? changedFields(child.current, booking, BOOKING_FIELDS) : null;
    log(store, ctx, me, lead.id, child.current ? 'booking.update' : 'booking.create',
      summary('Added', 'booking', changes) + ' ' + booking.id + moved);
    return { booking: booking, lead: lead };
  }

  function leadHistory(store, ctx, me, payload) {
    var lead = findLead(store, payload.leadId);
    return {
      activity: rows(store, 'Activity')
        .filter(function (a) { return a.leadId === lead.id; })
        .sort(newestFirst)
    };
  }

  function whatsappLog(store, ctx, me, payload) {
    var lead = findLead(store, payload.leadId);
    var template = findBy(rows(store, 'Templates'), 'id', text(payload.templateId));
    var named = template && (isAdmin(me) || template.active);
    return {
      activity: log(store, ctx, me, lead.id, 'whatsapp',
        named ? 'WhatsApp opened with template "' + template.name + '"' : 'WhatsApp opened')
    };
  }

  /* A call nobody picked up. The lead stays in the lists; a number waiting for details goes back to "To call". */
  function callMissed(store, ctx, me, payload) {
    var before = findLead(store, payload.leadId);
    var result = text(payload.result);
    if (MISSED_CALLS.indexOf(result) < 0) fail('VALIDATION', 'Choose what happened on the call.');
    var lead = pick('Leads', before);
    var count = (Number(before.missedCalls) || 0) + 1;
    lead.missedCalls = String(count);
    lead.lastMissed = result;
    lead.lastMissedAt = ctx.now;
    if (lead.status === 'Called') lead.status = 'New';
    if (!lead.assignedTo) lead.assignedTo = me.email;
    lead.updatedAt = stamp(ctx, before.updatedAt);
    store.update('Leads', 'id', lead.id, lead);
    log(store, ctx, me, lead.id, 'call.missed', result + ' (missed call ' + count + ')');
    return { lead: lead };
  }

  function staffSave(store, ctx, me, payload) {
    requireAdmin(me);
    var input = isObject(payload.staff) ? payload.staff : fail('VALIDATION', 'Staff details are missing.');
    var patch = supplied(input, ['email', 'name', 'role', 'mobile', 'active']);
    var email = lower(patch.email);
    if (!isEmail(email)) fail('VALIDATION', 'Enter a valid email address.');
    var all = rows(store, 'Staff');
    var current = all.filter(function (s) { return lower(s.email) === email; })[0] || null;
    var staff = current ? pick('Staff', current) : pick('Staff', { email: email, role: 'staff', active: true });
    ['name', 'role', 'mobile', 'active'].forEach(function (f) {
      if (has(patch, f)) staff[f] = patch[f];
    });
    if ((!current || has(patch, 'name')) && !staff.name) fail('VALIDATION', 'Name is required.');
    if ((!current || has(patch, 'role')) && ROLES.indexOf(staff.role) < 0) fail('VALIDATION', 'Role must be admin or staff.');
    if (staff.mobile && (!current || staff.mobile !== current.mobile)) {
      var mobile = normaliseMobile(staff.mobile);
      if (mobile === null) fail('VALIDATION', 'Enter a 10-digit mobile number, or a foreign number starting with +.');
      staff.mobile = mobile;
    }
    if (current && current.role === 'admin' && current.active && !(staff.role === 'admin' && staff.active)) {
      var others = all.some(function (s) {
        return lower(s.email) !== email && s.role === 'admin' && s.active;
      });
      if (!others) fail('VALIDATION', 'You cannot remove the last active admin.');
    }
    var changes = current ? changedFields(current, staff, ['name', 'role', 'mobile', 'active']) : null;
    if (current) store.update('Staff', 'email', current.email, staff);
    else store.insert('Staff', staff);
    log(store, ctx, me, '', 'staff.save', summary('Added', 'staff', changes) + ' (' + email + ')');
    return { staff: staff };
  }

  function templateSave(store, ctx, me, payload) {
    requireAdmin(me);
    var input = isObject(payload.template) ? payload.template : fail('VALIDATION', 'Template details are missing.');
    var patch = supplied(input, ['name', 'body', 'active']);
    var all = rows(store, 'Templates');
    var id = text(input.id);
    var current = null;
    if (id) {
      current = findBy(all, 'id', id);
      if (!current) fail('NOT_FOUND', 'Template not found.');
    }
    var template = current ? pick('Templates', current) : pick('Templates', { active: true });
    Object.keys(patch).forEach(function (f) { template[f] = patch[f]; });
    if (!template.name) fail('VALIDATION', 'Template name is required.');
    if (!template.body) fail('VALIDATION', 'Template message is required.');
    var changes = current ? changedFields(current, template, ['name', 'body', 'active']) : null;
    if (current) {
      store.update('Templates', 'id', id, template);
    } else {
      template.id = nextId(all, 'T-', 4);
      store.insert('Templates', template);
    }
    log(store, ctx, me, '', 'template.save', summary('Added', 'template', changes) + ' ' + template.id);
    return { template: template };
  }

  function settingsSave(store, ctx, me, payload) {
    requireAdmin(me);
    var key = text(payload.key);
    if (key === 'statuses') fail('VALIDATION', 'Statuses are fixed and cannot be changed.');
    if (LIST_KEYS.indexOf(key) < 0) fail('VALIDATION', 'Unknown list.');
    if (!Array.isArray(payload.values) || payload.values.length > 100) {
      fail('VALIDATION', 'Send a list of up to 100 values.');
    }
    var values = [];
    payload.values.forEach(function (v) {
      if (typeof v !== 'string') fail('VALIDATION', 'Every value must be text.');
      var s = v.trim();
      if (s.length > 200) fail('VALIDATION', 'Each value can be 200 characters at most.');
      if (s && values.indexOf(s) < 0) values.push(s);
    });
    if (!values.length) fail('VALIDATION', 'Add at least one value.');
    var row = { key: key, value: JSON.stringify(values) };
    if (findBy(rows(store, 'Settings'), 'key', key)) store.update('Settings', 'key', key, row);
    else store.insert('Settings', row);
    log(store, ctx, me, '', 'settings.save', 'Changed list: ' + key);
    return { key: key, values: values };
  }

  function activityList(store, ctx, me, payload) {
    requireAdmin(me);
    var limit = Math.floor(Number(payload.limit)) || 200;
    limit = Math.min(Math.max(limit, 1), 1000);
    return { activity: rows(store, 'Activity').sort(newestFirst).slice(0, limit) };
  }

  /* ---------- numbers typed straight into the Leads tab ---------- */

  function isTyped(row) {
    return !text(row.id).trim() && !!(text(row.mobile).trim() || text(row.name).trim());
  }

  function hasTypedLeads(store) {
    return store.all('Leads').some(isTyped);
  }

  /* dd.mm.yyyy (also / or -) or ISO; '' when it cannot be read. */
  function readDate(value) {
    var m = /^(\d{1,2})[.\/\-](\d{1,2})[.\/\-](\d{4})$/.exec(value);
    var iso = m ? m[3] + '-' + pad(m[2], 2) + '-' + pad(m[1], 2) : value;
    return isDate(iso) ? iso : '';
  }

  /*
   * Gives rows that have a number (or name) but no ID everything a lead needs, so they show up
   * under "To call". store.fillBlank(tab, keyField, makeRow) writes the row makeRow returns.
   */
  function adoptTypedLeads(store, ctx) {
    var known = rows(store, 'Leads');
    var staff = rows(store, 'Staff');
    var next = maxNumber(known, 'SRP-');
    var nextActivity = maxNumber(store.all('Activity'), 'A-');
    var owners = {};
    known.forEach(function (l) {
      var mobile = normaliseMobile(l.mobile);
      if (l.id && mobile && !owners['#' + mobile]) owners['#' + mobile] = l.id;
    });
    var activity = [];
    store.fillBlank('Leads', 'id', function (raw) {
      if (!isTyped(raw)) return null;
      var lead = pick('Leads', raw);
      LEAD_FIELDS.forEach(function (f) { lead[f] = lead[f].trim(); });
      var detail = 'Number added in the sheet';
      next += 1;
      lead.id = 'SRP-' + pad(next, 3);
      lead.name = lead.name || 'No name';
      lead.mobile = normaliseMobile(lead.mobile) || lead.mobile;
      var twin = lead.mobile && owners['#' + lead.mobile];
      if (twin) detail += '. Same number as ' + twin;
      else if (lead.mobile) owners['#' + lead.mobile] = lead.id;
      if (lead.date && !readDate(lead.date)) detail += '. Date typed as: ' + lead.date;
      lead.date = readDate(lead.date) || ctx.today;
      lead.status = STATUSES.filter(function (s) { return lower(s) === lower(lead.status); })[0] || 'New';
      if (lead.assignedTo) {
        var matches = staff.filter(function (s) {
          return s.active && (lower(s.email) === lower(lead.assignedTo) || lower(s.name) === lower(lead.assignedTo));
        });
        if (matches.length !== 1) detail += '. Assigned to (not on the staff list): ' + lead.assignedTo;
        lead.assignedTo = matches.length === 1 ? lower(matches[0].email) : '';
      }
      lead.createdAt = ctx.now;
      lead.updatedAt = ctx.now;
      nextActivity += 1;
      activity.push({
        id: 'A-' + pad(nextActivity, 4), at: ctx.now, by: 'CRM sheet', leadId: lead.id,
        type: 'lead.create', detail: detail.slice(0, 500)
      });
      return lead;
    });
    store.insertMany('Activity', activity);
    return activity.length;
  }

  var ACTIONS = {
    'bootstrap': bootstrap,
    'lead.save': leadSave,
    'visit.save': visitSave,
    'followUp.save': followUpSave,
    'booking.save': bookingSave,
    'lead.history': leadHistory,
    'whatsapp.log': whatsappLog,
    'call.missed': callMissed,
    'staff.save': staffSave,
    'template.save': templateSave,
    'settings.save': settingsSave,
    'activity.list': activityList
  };

  /* ---------- open sign-in ---------- */

  /*
   * True when the Settings row anyGoogleAccount is TRUE and this email is not on the Staff tab.
   * Someone listed with active = FALSE is blocked and never let back in this way.
   */
  function isNewcomer(store, email) {
    var row = findBy(rows(store, 'Settings'), 'key', 'anyGoogleAccount');
    return !!row && isTrue(row.value) && isEmail(lower(email)) &&
      !rows(store, 'Staff').some(function (s) { return lower(s.email) === lower(email); });
  }

  function admitNewcomer(store, ctx) {
    if (!isNewcomer(store, ctx.email)) return false;
    var email = lower(ctx.email);
    store.insert('Staff', pick('Staff', { email: email, name: email.split('@')[0], role: 'staff', active: true }));
    log(store, ctx, { email: email }, '', 'staff.join', 'Signed in for the first time and was added to Staff (' + email + ')');
    return true;
  }

  /* Lists who logged in and when. lastLogin moves at most once an hour, so refreshing the page is cheap. */
  function loginIsNews(store, ctx) {
    var seen = findBy(rows(store, 'Logins'), 'email', lower(ctx.email));
    return !seen || text(seen.lastLogin).slice(0, 13) !== ctx.clock.slice(0, 13);
  }

  function recordLogin(store, ctx) {
    var email = lower(ctx.email);
    if (!loginIsNews(store, ctx)) return;
    if (findBy(rows(store, 'Logins'), 'email', email)) store.update('Logins', 'email', email, { lastLogin: ctx.clock });
    else store.insert('Logins', { email: email, firstLogin: ctx.clock, lastLogin: ctx.clock });
  }

  function handle(store, ctx, action, payload) {
    var email = lower(ctx && ctx.email);
    var me = email && rows(store, 'Staff').filter(function (s) {
      return lower(s.email) === email && s.active;
    })[0];
    if (!me) fail('FORBIDDEN', 'Your account does not have access. Ask your admin to add you.');
    me.email = email;
    if (!has(ACTIONS, action)) fail('VALIDATION', 'Unknown action.');
    return ACTIONS[action](store, ctx, me, isObject(payload) ? payload : {});
  }

  return {
    handle: handle,
    hasTypedLeads: hasTypedLeads,
    adoptTypedLeads: adoptTypedLeads,
    isNewcomer: isNewcomer,
    admitNewcomer: admitNewcomer,
    loginIsNews: loginIsNews,
    recordLogin: recordLogin,
    SCHEMA: SCHEMA,
    DEFAULT_SETTINGS: DEFAULT_SETTINGS,
    DEFAULT_TEMPLATES: DEFAULT_TEMPLATES,
    normaliseMobile: normaliseMobile
  };
})();
