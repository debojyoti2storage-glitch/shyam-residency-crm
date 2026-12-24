// Small fakes of the Google services the Apps Script files use. Not a test file.
import vm from 'node:vm';
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';

export const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

/* Values made inside a vm context have foreign prototypes; this makes them comparable. */
export const plain = (value) => JSON.parse(JSON.stringify(value));

export function loadCore() {
  const context = vm.createContext({});
  vm.runInContext(read('apps-script/Core.js'), context, { filename: 'Core.js' });
  return context.CRMCore;
}

export class FakeSheet {
  constructor(name, data = [], options = {}) {
    this.name = name;
    this.data = data.map((line) => line.slice());
    this.maxRows = Math.max(20, this.data.length);
    this.maxColumns = 30;
    this.stripsApostrophe = options.stripsApostrophe !== false;
    this.formulas = [];
    this.writes = 0;
  }
  getName() { return this.name; }
  getLastRow() {
    for (let r = this.data.length; r > 0; r--) {
      if ((this.data[r - 1] || []).some((v) => v !== '' && v !== undefined)) return r;
    }
    return 0;
  }
  getLastColumn() {
    let max = 0;
    for (const line of this.data) {
      (line || []).forEach((v, i) => { if (v !== '' && v !== undefined) max = Math.max(max, i + 1); });
    }
    return max;
  }
  getMaxRows() { return this.maxRows; }
  getMaxColumns() { return this.maxColumns; }
  insertRowsAfter(after, count) { this.maxRows += count; }
  insertColumnsAfter(after, count) { this.maxColumns += count; }
  setFrozenRows() {}
  getDataRange() { return this.getRange(1, 1, Math.max(this.getLastRow(), 1), Math.max(this.getLastColumn(), 1)); }
  getRange(row, column, rowCount = 1, columnCount = 1) {
    if (row + rowCount - 1 > this.maxRows || column + columnCount - 1 > this.maxColumns) {
      throw new Error(`Range outside sheet ${this.name}`);
    }
    const sheet = this;
    return {
      getValues() {
        return Array.from({ length: rowCount }, (_, r) =>
          Array.from({ length: columnCount }, (_, c) => sheet.data[row - 1 + r]?.[column - 1 + c] ?? ''));
      },
      setNumberFormat() { return this; },
      setValues(values) {
        if (values.length !== rowCount || values.some((l) => l.length !== columnCount)) {
          throw new Error('Range size mismatch');
        }
        sheet.writes++;
        values.forEach((line, r) => {
          sheet.data[row - 1 + r] ??= [];
          line.forEach((value, c) => {
            let v = value;
            if (typeof v === 'string' && /^[=+\-@]/.test(v)) sheet.formulas.push(v);
            if (typeof v === 'string' && sheet.stripsApostrophe && v.startsWith("'")) v = v.slice(1);
            const target = sheet.data[row - 1 + r];
            for (let i = 0; i < column - 1 + c; i++) target[i] ??= '';
            target[column - 1 + c] = v;
          });
        });
        for (let i = 0; i < sheet.data.length; i++) sheet.data[i] ??= [];
        return this;
      }
    };
  }
  objects() {
    const [headers, ...lines] = this.getDataRange().getValues();
    return lines.map((line) => Object.fromEntries(headers.map((h, i) => [h, line[i]])));
  }
}

export class FakeSpreadsheet {
  constructor(sheets = [], options = {}) {
    this.options = options;
    this.sheets = sheets;
  }
  getId() { return 'fake-sheet-id'; }
  getSheets() { return this.sheets; }
  getSheetByName(name) { return this.sheets.find((s) => s.name === name) || null; }
  insertSheet(name) {
    const sheet = new FakeSheet(name, [], this.options);
    this.sheets.push(sheet);
    return sheet;
  }
}

/* Loads every Apps Script file into one global scope, like Apps Script does. */
export function loadAppsScript({ spreadsheet = new FakeSpreadsheet(), email = 'admin@example.com' } = {}) {
  const properties = {};
  const cache = new Map();
  const state = { fetches: [], tokeninfo: () => ({ code: 400, body: {} }), locked: false, errors: [] };
  const context = vm.createContext({
    console: { error: (...args) => state.errors.push(args.join(' ')), log: () => {} },
    Logger: { log: () => {} },
    SpreadsheetApp: {
      getActiveSpreadsheet: () => spreadsheet,
      openById: (id) => { if (id !== spreadsheet.getId()) throw new Error('unknown id'); return spreadsheet; },
      flush: () => {}
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => properties[k] ?? null,
        setProperty: (k, v) => { properties[k] = String(v); }
      })
    },
    CacheService: {
      getScriptCache: () => ({
        get: (k) => cache.get(k)?.value ?? null,
        put: (k, value, ttl) => cache.set(k, { value, ttl })
      })
    },
    LockService: {
      getScriptLock: () => ({ tryLock: () => !state.locked, releaseLock: () => {} })
    },
    Session: {
      getEffectiveUser: () => ({ getEmail: () => email }),
      getActiveUser: () => ({ getEmail: () => email })
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' },
      Charset: { UTF_8: 'utf8' },
      computeDigest: (algorithm, text) => [...crypto.createHash(algorithm).update(text).digest()],
      base64EncodeWebSafe: (bytes) => Buffer.from(bytes).toString('base64url'),
      formatDate: (date, timeZone, format) => {
        const day = new Intl.DateTimeFormat('en-CA', {
          timeZone, year: 'numeric', month: '2-digit', day: '2-digit'
        }).format(date);
        if (format !== 'yyyy-MM-dd HH:mm') return day;
        return day + ' ' + new Intl.DateTimeFormat('en-GB', {
          timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
        }).format(date);
      }
    },
    UrlFetchApp: {
      fetch: (url) => {
        state.fetches.push(url);
        const { code, body } = state.tokeninfo(url);
        return { getResponseCode: () => code, getContentText: () => JSON.stringify(body) };
      }
    },
    ContentService: {
      MimeType: { JSON: 'json' },
      createTextOutput: (content) => ({ content, setMimeType() { return this; } })
    }
  });
  for (const file of ['Core.js', 'Store.js', 'Auth.js', 'Code.js', 'Setup.js']) {
    vm.runInContext(read('apps-script/' + file), context, { filename: file });
  }
  /* Date cells must be Dates of the script's own realm or not; both have to work. */
  return { gas: context, spreadsheet, properties, cache, state };
}
