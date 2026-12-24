/* Web app entry point. POST body (text/plain): {action, idToken, payload}. */

var WRITE_ACTIONS = ['lead.save', 'visit.save', 'followUp.save', 'booking.save', 'whatsapp.log', 'call.missed',
  'staff.save', 'template.save', 'settings.save'];
var ERROR_CODES = ['UNAUTHENTICATED', 'FORBIDDEN', 'NOT_FOUND', 'VALIDATION', 'DUPLICATE',
  'CONFLICT', 'BUSY', 'SERVER'];
var LOCK_MS = 20000;

function doPost(e) {
  try {
    return reply_({ ok: true, data: run_(e) });
  } catch (err) {
    if (err && ERROR_CODES.indexOf(err.code) >= 0) {
      return reply_({ ok: false, error: { code: err.code, message: err.message } });
    }
    console.error(err && err.stack ? err.stack : err);
    return reply_({ ok: false, error: { code: 'SERVER', message: 'Something went wrong. Please try again.' } });
  }
}

function doGet() {
  return ContentService.createTextOutput('CRM API is running.');
}

function run_(e) {
  var body;
  try {
    body = JSON.parse(e.postData.contents);
  } catch (err) {
    throw { code: 'VALIDATION', message: 'The request was not understood.' };
  }
  if (!body || typeof body.action !== 'string') {
    throw { code: 'VALIDATION', message: 'The request was not understood.' };
  }
  var email = Auth.email(body.idToken);
  if (WRITE_ACTIONS.indexOf(body.action) < 0) {
    if (body.action === 'bootstrap') admitNewcomer_(email);
    var result = handle_(email, body);
    if (body.action === 'bootstrap') recordLogin_(email);
    return body.action === 'bootstrap' && adoptTypedLeads_() ? handle_(email, body) : result;
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(LOCK_MS)) {
    throw { code: 'BUSY', message: 'The system is busy. Please try again.' };
  }
  try {
    var data = handle_(email, body);
    SpreadsheetApp.flush();
    return data;
  } finally {
    lock.releaseLock();
  }
}

function handle_(email, body) {
  return CRMCore.handle(Store.create(spreadsheet_()), context_(email), body.action, body.payload || {});
}

function context_(email) {
  var now = new Date();
  return {
    email: email,
    now: now.toISOString(),
    today: Utilities.formatDate(now, 'Asia/Kolkata', 'yyyy-MM-dd'),
    clock: Utilities.formatDate(now, 'Asia/Kolkata', 'yyyy-MM-dd HH:mm')
  };
}

/* While Settings > anyGoogleAccount is TRUE, a first sign-in adds the person to the Staff tab. */
function admitNewcomer_(email) {
  var ss = spreadsheet_();
  if (!CRMCore.isNewcomer(Store.create(ss), email)) return;
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(LOCK_MS)) {
    throw { code: 'BUSY', message: 'The system is busy. Please try again.' };
  }
  try {
    CRMCore.admitNewcomer(Store.create(ss), context_(email));
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
}

/* Keeps the Logins tab. A problem here is only noted: it must never stop anyone from logging in. */
function recordLogin_(email) {
  try {
    var ss = spreadsheet_();
    if (!CRMCore.loginIsNews(Store.create(ss), context_(email))) return;
    var lock = LockService.getScriptLock();
    if (!lock.tryLock(5000)) return;
    try {
      CRMCore.recordLogin(Store.create(ss), context_(email));
      SpreadsheetApp.flush();
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    console.error(err && err.stack ? err.stack : err);
  }
}

/* Picks up numbers typed into the Leads tab. Returns how many became leads. */
function adoptTypedLeads_() {
  var ss = spreadsheet_();
  /* Old leads keep their old IDs, so they must be imported before new IDs are handed out. */
  if (PropertiesService.getScriptProperties().getProperty('IMPORT_STATE') !== 'done' && legacySheet_(ss)) return 0;
  if (!CRMCore.hasTypedLeads(Store.create(ss))) return 0;
  var lock = LockService.getScriptLock();
  /* If someone is saving, the numbers are picked up on the next refresh instead. */
  if (!lock.tryLock(5000)) return 0;
  try {
    var count = CRMCore.adoptTypedLeads(Store.create(ss), context_(''));
    SpreadsheetApp.flush();
    return count;
  } finally {
    lock.releaseLock();
  }
}

/*
 * Apps Script does not promise getActiveSpreadsheet() inside a web app, so setup()
 * remembers the sheet's ID and web requests open it by ID.
 */
function spreadsheet_() {
  var id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (!id) throw { code: 'SERVER', message: 'The CRM is not set up yet. Ask your admin to run setup.' };
  return SpreadsheetApp.openById(id);
}

function reply_(body) {
  return ContentService.createTextOutput(JSON.stringify(body)).setMimeType(ContentService.MimeType.JSON);
}
