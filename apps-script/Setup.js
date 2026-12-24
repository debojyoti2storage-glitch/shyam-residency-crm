/*
 * One-time setup and repair, run from the CRM menu in the spreadsheet.
 * The original tabs are only ever read.
 */

var LEGACY_TAB = 'Sales Tracking';

/* Column positions in the legacy tab. Headers repeat, so names cannot be used. */
var LEGACY = {
  date: 0, leadId: 1, source: 2, location: 3, name: 4, mobile: 5, email: 6, requirement: 7, budget: 8,
  assignedTo: 9, status: 10, deadReason: 11, remark: 12, followUpDate: 13, followUpRemarks: 14,
  visitDate: 15, visitType: 16, attendees: 17, flatShown: 18, feedback: 19, objection: 20,
  interest: 21, nextAction: 22, status2: 23, deadReason2: 24, nextFollowDate: 25, bookingRemarks: 26
};

function onOpen() {
  SpreadsheetApp.getUi().createMenu('CRM')
    .addItem('Set up / repair', 'menuSetup')
    .addItem('Set client ID', 'menuSetClientId')
    .addToUi();
}

function menuSetup() {
  var ui = SpreadsheetApp.getUi();
  try {
    var s = setup();
    ui.alert('CRM setup finished',
      s.note + '\n\nImported: ' + s.leads + ' leads, ' + s.visits + ' visits, ' + s.followUps +
      ' follow-ups, ' + s.bookings + ' bookings.\nRows skipped (no customer name): ' + s.skipped +
      (s.skippedRows.length ? ' (rows ' + s.skippedRows.join(', ') + ')' : '') +
      (s.leads && s.unknownAssignees.length ? '\nNames not found in Staff (given to the admin): ' + s.unknownAssignees.join(', ') : ''),
      ui.ButtonSet.OK);
  } catch (err) {
    ui.alert('CRM setup stopped', err.message || String(err), ui.ButtonSet.OK);
  }
}

function menuSetClientId() {
  var ui = SpreadsheetApp.getUi();
  var answer = ui.prompt('Set client ID', 'Paste the OAuth web client ID:', ui.ButtonSet.OK_CANCEL);
  if (answer.getSelectedButton() !== ui.Button.OK) return;
  var id = answer.getResponseText().trim();
  if (!/\.apps\.googleusercontent\.com$/.test(id)) {
    ui.alert('That does not look like a client ID. It should end with .apps.googleusercontent.com');
    return;
  }
  PropertiesService.getScriptProperties().setProperty('CLIENT_ID', id);
  ui.alert('Client ID saved.');
}

/* Safe to run any number of times. Returns and logs a summary. */
function setup() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('Setup is already running. Try again in a minute.');
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var properties = PropertiesService.getScriptProperties();
    properties.setProperty('SPREADSHEET_ID', ss.getId());

    ensureTabs_(ss);
    var store = Store.create(ss);
    ensureDefaults_(store);
    var me = String(Session.getEffectiveUser().getEmail() || Session.getActiveUser().getEmail()).toLowerCase();
    var adminEmail = findAdmin_(store, me);

    var summary = {
      leads: 0, visits: 0, followUps: 0, bookings: 0, skipped: 0, skippedRows: [],
      unknownAssignees: [], unassignedRows: [], unparsedDates: 0, note: ''
    };
    var state = properties.getProperty('IMPORT_STATE');
    var legacy = legacySheet_(ss);
    if (state === 'done') {
      summary.note = 'Tabs checked. The old data was already imported earlier.';
    } else if (state === 'started') {
      summary.note = 'An earlier import was interrupted, so nothing was imported again. To retry, ' +
        'delete the data rows in Leads, Visits, FollowUps, Bookings and Activity, then delete the ' +
        'script property IMPORT_STATE.';
    } else if (!legacy) {
      summary.note = 'Tabs checked. No "' + LEGACY_TAB + '" tab found, so nothing was imported.';
    } else {
      var data = readLegacy_(legacy, store, adminEmail, me, summary);
      if (!adminEmail && (summary.unknownAssignees.length || summary.unassignedRows.length)) {
        /* The import runs once, so ask for the missing names first instead of losing who owns a lead. */
        summary.leads = summary.visits = summary.followUps = summary.bookings = 0;
        summary.note = 'Tabs checked, but nothing was imported yet.' +
          (summary.unknownAssignees.length ? ' Add these people to the Staff tab with their email and active = TRUE, ' +
            'spelled the same way: ' + summary.unknownAssignees.join(', ') + '.' : '') +
          (summary.unassignedRows.length ? ' Fill in "Assigned To" in ' + LEGACY_TAB + ' rows ' +
            summary.unassignedRows.join(', ') + '.' : '') + ' Then run this again.';
        Logger.log(JSON.stringify(summary));
        return summary;
      }
      properties.setProperty('IMPORT_STATE', 'started');
      store.insertMany('Visits', data.visits);
      store.insertMany('FollowUps', data.followUps);
      store.insertMany('Bookings', data.bookings);
      store.insertMany('Activity', data.activity);
      store.insertMany('Leads', data.leads);
      extendLists_(store, data);
      SpreadsheetApp.flush();
      properties.setProperty('IMPORT_STATE', 'done');
      summary.note = 'Tabs checked and old data imported.';
    }
    Logger.log(JSON.stringify(summary));
    return summary;
  } finally {
    lock.releaseLock();
  }
}

function legacySheet_(ss) {
  return ss.getSheets().filter(function (sheet) {
    return sheet.getName().trim().toLowerCase() === LEGACY_TAB.toLowerCase();
  })[0];
}

/* Checks every tab before changing anything, then creates tabs and missing columns. */
function ensureTabs_(ss) {
  var names = Object.keys(CRMCore.SCHEMA);
  var headers = {};
  names.forEach(function (name) {
    var sheet = ss.getSheetByName(name);
    if (!sheet || sheet.getLastRow() === 0) return;
    var row = sheet.getRange(1, 1, 1, Math.max(sheet.getLastColumn(), 1)).getValues()[0]
      .map(function (h) { return String(h).trim(); });
    if (row.indexOf(CRMCore.SCHEMA[name][0]) < 0) {
      throw new Error('A tab named "' + name + '" already exists with different columns. ' +
        'Rename that tab, then run setup again.');
    }
    headers[name] = row;
  });

  names.forEach(function (name) {
    var fields = CRMCore.SCHEMA[name];
    var sheet = ss.getSheetByName(name) || ss.insertSheet(name);
    var existing = headers[name];
    var add = existing ? fields.filter(function (f) { return existing.indexOf(f) < 0; }) : fields;
    if (!add.length) return;
    var start = existing ? sheet.getLastColumn() + 1 : 1;
    var short = start + add.length - 1 - sheet.getMaxColumns();
    if (short > 0) sheet.insertColumnsAfter(sheet.getMaxColumns(), short);
    sheet.getRange(1, start, sheet.getMaxRows(), add.length).setNumberFormat('@');
    sheet.getRange(1, start, 1, add.length).setValues([add]);
    if (!existing) sheet.setFrozenRows(1);
  });
}

function ensureDefaults_(store) {
  var keys = store.all('Settings').map(function (r) { return r.key; });
  store.insertMany('Settings', Object.keys(CRMCore.DEFAULT_SETTINGS)
    .filter(function (key) { return keys.indexOf(key) < 0; })
    .map(function (key) { return { key: key, value: JSON.stringify(CRMCore.DEFAULT_SETTINGS[key]) }; }));
  if (keys.indexOf('anyGoogleAccount') < 0) store.insert('Settings', { key: 'anyGoogleAccount', value: 'TRUE' });
  if (!store.all('Templates').length) store.insertMany('Templates', CRMCore.DEFAULT_TEMPLATES);
}

/* The active admin who receives leads with an unknown assignee, or '' when nobody is an admin. */
function findAdmin_(store, me) {
  var emails = store.all('Staff').filter(function (s) { return s.role === 'admin' && s.active; })
    .map(function (s) { return s.email.trim().toLowerCase(); });
  return emails.indexOf(me) >= 0 ? me : emails[0] || '';
}

/* ---------- legacy import ---------- */

function cell_(value) {
  if (value === undefined || value === null) return '';
  if (Object.prototype.toString.call(value) === '[object Date]') {
    return Utilities.formatDate(value, 'Asia/Kolkata', 'yyyy-MM-dd');
  }
  var s = String(value).replace(/\r\n?/g, '\n').trim();
  return /^(na|n\/a|n\.a\.?)$/i.test(s) ? '' : s;
}

/* 'YYYY-MM-DD' from dd.mm.yyyy (also / or -) or ISO text; '' when it cannot be read. */
function parseDate_(s) {
  var y, m, d, match;
  if ((match = /^(\d{1,2})[.\/\-](\d{1,2})[.\/\-](\d{2}|\d{4})$/.exec(s))) {
    d = +match[1];
    m = +match[2];
    y = +match[3];
    if (y < 100) y += 2000;
  } else if ((match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s))) {
    y = +match[1];
    m = +match[2];
    d = +match[3];
  } else {
    return '';
  }
  var date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return '';
  return date.toISOString().slice(0, 10);
}

function join_(parts, separator) {
  return parts.filter(function (p) { return !!p; }).join(separator || '\n');
}

function lines_(s) {
  var lines = s ? s.split('\n').map(function (line) { return cell_(line); }) : [];
  while (lines.length && !lines[lines.length - 1]) lines.pop();
  return lines;
}

function mapStatus_(status, status2, visits, today) {
  var texts = [status2.toLowerCase(), status.toLowerCase()].filter(function (t) { return !!t; });
  /* The later column wins, so a booking that later died is Dead. */
  for (var i = 0; i < texts.length; i++) {
    if (/\bdead\b/.test(texts[i])) return 'Dead';
    if (/book/.test(texts[i])) return 'Booked';
  }
  for (var j = 0; j < texts.length; j++) {
    var t = texts[j];
    if (/plan|schedul/.test(t)) return 'Site Visit Planned';
    if (/visit.*(done|complete)|visited/.test(t)) return 'Site Visit Done';
    if (/wip|progress|follow/.test(t)) return 'WIP';
    if (/^new\b/.test(t)) return 'New';
  }
  var dated = visits.filter(function (v) { return !!v.date; });
  if (dated.some(function (v) { return v.date <= today; })) return 'Site Visit Done';
  if (dated.length) return 'Site Visit Planned';
  return texts.length ? 'WIP' : 'New';
}

function readLegacy_(sheet, store, adminEmail, importedBy, summary) {
  var values = sheet.getDataRange().getValues();
  var now = new Date();
  var at = now.toISOString();
  var today = Utilities.formatDate(now, 'Asia/Kolkata', 'yyyy-MM-dd');
  var out = { leads: [], visits: [], followUps: [], bookings: [], activity: [] };

  var byName = {};
  store.all('Staff').forEach(function (s) {
    if (!s.active) return;
    [s.name, s.email].forEach(function (key) {
      var k = String(key).trim().toLowerCase();
      if (!k) return;
      /* Two people with the same name: do not guess. */
      byName['#' + k] = byName['#' + k] === undefined ? s.email.toLowerCase() : null;
    });
  });

  function highest(tab, prefix) {
    return store.all(tab).reduce(function (max, row) {
      var id = String(row.id);
      var n = id.indexOf(prefix) === 0 ? Number(id.slice(prefix.length)) : 0;
      return n > max ? n : max;
    }, 0);
  }
  var counters = {
    'V-': highest('Visits', 'V-'), 'F-': highest('FollowUps', 'F-'),
    'B-': highest('Bookings', 'B-'), 'A-': highest('Activity', 'A-')
  };
  function newId(prefix) {
    counters[prefix] += 1;
    return prefix + ('000' + counters[prefix]).slice(-Math.max(4, String(counters[prefix]).length));
  }
  function leadId(n) {
    return 'SRP-' + ('00' + n).slice(-Math.max(3, String(n).length));
  }

  /* Keep the IDs people already use; number the rest after the highest one. */
  var used = {};
  var maxLead = 0;
  store.all('Leads').forEach(function (l) {
    used[l.id] = true;
    var m = /^SRP-(\d+)$/.exec(l.id);
    if (m) maxLead = Math.max(maxLead, +m[1]);
  });
  var items = [];
  for (var i = 2; i < values.length; i++) {
    var raw = values[i];
    var get = (function (line) {
      return function (key) { return cell_(line[LEGACY[key]]); };
    })(raw);
    if (!get('name')) {
      if (raw.some(function (v) { return cell_(v) !== ''; })) {
        summary.skipped += 1;
        summary.skippedRows.push(i + 1);
      }
      continue;
    }
    var original = get('leadId');
    var match = /^SRP[\s\-_]*(\d+)$/i.exec(original);
    var id = match && +match[1] > 0 ? leadId(+match[1]) : '';
    if (id && used[id]) id = '';
    if (id) {
      used[id] = true;
      maxLead = Math.max(maxLead, +match[1]);
    }
    items.push({ row: i + 1, get: get, id: id, originalId: original });
  }

  items.forEach(function (item) {
    var get = item.get;
    var id = item.id || leadId(++maxLead);
    var notes = [get('remark')];

    function date(value, label) {
      if (!value) return '';
      var parsed = parseDate_(value);
      if (!parsed) {
        summary.unparsedDates += 1;
        notes.push(label + ': ' + value);
      }
      return parsed;
    }

    var assigneeName = get('assignedTo');
    var assignee = byName['#' + assigneeName.toLowerCase()];
    if (!assignee) {
      assignee = adminEmail;
      if (assigneeName && summary.unknownAssignees.indexOf(assigneeName) < 0) {
        summary.unknownAssignees.push(assigneeName);
      }
      if (!assigneeName) summary.unassignedRows.push(item.row);
    }

    function child(prefix, fields) {
      var row = { id: newId(prefix), leadId: id, createdBy: importedBy, createdAt: at, updatedAt: at };
      Object.keys(fields).forEach(function (k) { row[k] = fields[k]; });
      return row;
    }

    /* Visits: one per line of date / type / attendees. */
    var dates = lines_(get('visitDate'));
    var types = lines_(get('visitType'));
    var attendees = lines_(get('attendees'));
    var count = Math.max(dates.length, types.length, attendees.length);
    var visits = [];
    for (var n = 0; n < count; n++) {
      var visitDate = date(dates[n] || '', 'Visit date');
      if (!visitDate && !types[n] && !attendees[n]) continue;
      visits.push(child('V-', {
        date: visitDate, visitType: types[n] || '', attendees: attendees[n] || '',
        flatShown: '', feedback: '', objection: '', interest: ''
      }));
    }
    var flatShown = get('flatShown');
    var feedback = get('feedback');
    var objection = get('objection');
    var interest = get('interest');
    if (!visits.length && flatShown) {
      visits.push(child('V-', {
        date: '', visitType: '', attendees: '', flatShown: '', feedback: '', objection: '', interest: ''
      }));
    }
    if (visits.length) {
      var last = visits[visits.length - 1];
      last.flatShown = flatShown;
      last.feedback = feedback;
      last.objection = objection;
      last.interest = interest;
    } else {
      if (feedback) notes.push('Customer feedback: ' + feedback);
      if (objection) notes.push('Main objection: ' + objection);
    }
    Array.prototype.push.apply(out.visits, visits);

    var status = get('status');
    var status2 = get('status2');
    var mapped = mapStatus_(status, status2, visits, today);

    var bookingRemarks = get('bookingRemarks');
    if (mapped === 'Booked') {
      out.bookings.push(child('B-', {
        flatNo: '', flatType: '', ratePerSqft: '', tokenAmount: '', tokenDate: '',
        status: 'Token received', notes: join_([status2, bookingRemarks])
      }));
    } else if (bookingRemarks) {
      notes.push(bookingRemarks);
    }

    /* The follow-up before the site visit is finished once the lead moved on. */
    var followText = get('followUpRemarks');
    var followDate = date(get('followUpDate'), 'Follow-up date');
    if (followDate) {
      var past = visits.length > 0 || mapped === 'Booked' || mapped === 'Dead' || !!get('nextFollowDate');
      out.followUps.push(child('F-', {
        dueDate: followDate, remark: followText, done: past, outcome: '', doneAt: past ? at : ''
      }));
    } else if (followText) {
      notes.push('Follow-up note: ' + followText);
    }
    var nextDate = date(get('nextFollowDate'), 'Next follow-up date');
    if (nextDate) {
      out.followUps.push(child('F-', {
        dueDate: nextDate, remark: bookingRemarks || get('nextAction'), done: false, outcome: '', doneAt: ''
      }));
    }

    var reason = get('deadReason2') || get('deadReason');
    var otherReason = get('deadReason2') && get('deadReason') !== get('deadReason2') ? get('deadReason') : '';
    if (mapped === 'Dead') {
      if (otherReason) notes.push('Earlier dead reason: ' + otherReason);
    } else {
      if (reason) notes.push('Dead reason: ' + reason);
      if (otherReason) notes.push('Earlier dead reason: ' + otherReason);
      reason = '';
    }

    var mobileText = get('mobile');
    var mobile = CRMCore.normaliseMobile(mobileText);
    if (mobile === null) {
      var numbers = mobileText.split(/[\/,;&\n]/).map(function (p) { return CRMCore.normaliseMobile(p); })
        .filter(function (p) { return !!p; });
      if (numbers.length) {
        mobile = numbers[0];
        notes.push('Mobile as entered: ' + mobileText);
      } else {
        mobile = mobileText;
      }
    }

    var leadDate = date(get('date'), 'Date');
    out.leads.push({
      id: id, date: leadDate, source: get('source'), location: get('location'), name: get('name'),
      mobile: mobile, email: get('email'), requirement: get('requirement'), budget: get('budget'),
      assignedTo: assignee, status: mapped, deadReason: reason, remark: join_(notes), interest: interest,
      nextAction: get('nextAction'), createdAt: at, updatedAt: at
    });
    out.activity.push({
      id: newId('A-'), at: at, by: importedBy, leadId: id, type: 'import',
      detail: join_([
        'Imported from ' + LEGACY_TAB + ' row ' + item.row,
        item.originalId && item.originalId !== id ? 'Old lead ID: ' + item.originalId : '',
        assigneeName ? 'Assigned to: ' + assigneeName : '',
        status ? 'Status: ' + status : '',
        status2 ? 'Second status: ' + status2 : ''
      ], '. ')
    });
  });

  summary.leads = out.leads.length;
  summary.visits = out.visits.length;
  summary.followUps = out.followUps.length;
  summary.bookings = out.bookings.length;
  return out;
}

/* Adds values found in the old data to the dropdown lists, so editing a lead keeps them. */
function extendLists_(store, data) {
  var found = {
    sources: data.leads.map(function (l) { return l.source; }),
    requirements: data.leads.map(function (l) { return l.requirement; }),
    deadReasons: data.leads.map(function (l) { return l.deadReason; }),
    visitTypes: data.visits.map(function (v) { return v.visitType; }),
    interestLevels: data.leads.map(function (l) { return l.interest; })
  };
  store.all('Settings').forEach(function (row) {
    if (!found[row.key]) return;
    var values;
    try {
      values = JSON.parse(row.value);
    } catch (e) {
      return;
    }
    var known = values.map(function (v) { return String(v).toLowerCase(); });
    var before = values.length;
    found[row.key].forEach(function (v) {
      var key = v.toLowerCase();
      if (v && v.length <= 200 && v.indexOf('\n') < 0 && known.indexOf(key) < 0 && values.length < 100) {
        values.push(v);
        known.push(key);
      }
    });
    if (values.length > before) {
      store.update('Settings', 'key', row.key, { key: row.key, value: JSON.stringify(values) });
    }
  });
}
