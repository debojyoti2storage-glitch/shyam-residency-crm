/*
 * Sheet-backed store for CRMCore. Columns are found by header name, so people may
 * reorder or add columns. Everything is written as plain text and nothing can turn
 * into a formula.
 */
var Store = (function () {
  'use strict';

  var TIMESTAMP_FIELDS = ['createdAt', 'updatedAt', 'doneAt', 'at'];
  var TIME_ZONE = 'Asia/Kolkata';

  /* The leading apostrophe tells Sheets "this is text". */
  function encode(value) {
    if (value === undefined || value === null) return '';
    if (value === true) return 'TRUE';
    if (value === false) return 'FALSE';
    var s = String(value);
    return /^['=+\-@]/.test(s) ? "'" + s : s;
  }

  function isDateValue(v) {
    return Object.prototype.toString.call(v) === '[object Date]';
  }

  function decode(field, value) {
    if (value === undefined || value === null) return '';
    if (field === 'done' || field === 'active') {
      return value === true || String(value).trim().toLowerCase() === 'true';
    }
    if (isDateValue(value)) {
      return TIMESTAMP_FIELDS.indexOf(field) >= 0
        ? value.toISOString()
        : Utilities.formatDate(value, TIME_ZONE, 'yyyy-MM-dd');
    }
    if (value === true) return 'TRUE';
    if (value === false) return 'FALSE';
    return String(value).replace(/^'(?=['=+\-@])/, '');
  }

  function create(ss) {
    var cache = {};

    function sheetFor(tab) {
      var sheet = ss.getSheetByName(tab);
      if (!sheet) throw new Error('Missing tab "' + tab + '". Run CRM > Set up / repair.');
      return sheet;
    }

    function load(tab) {
      if (!cache[tab]) {
        var sheet = sheetFor(tab);
        var values = sheet.getDataRange().getValues();
        var headers = (values[0] || []).map(function (h) { return String(h).trim(); });
        var missing = CRMCore.SCHEMA[tab].filter(function (f) { return headers.indexOf(f) < 0; });
        if (missing.length) {
          throw new Error('Tab "' + tab + '" is missing columns: ' + missing.join(', ') + '. Run CRM > Set up / repair.');
        }
        cache[tab] = { sheet: sheet, headers: headers, values: values.slice(1) };
      }
      return cache[tab];
    }

    function isBlank(line) {
      return line.every(function (v) { return v === '' || v === null; });
    }

    function all(tab) {
      var data = load(tab);
      return data.values.filter(function (line) { return !isBlank(line); }).map(function (line) {
        var row = {};
        CRMCore.SCHEMA[tab].forEach(function (field) {
          row[field] = decode(field, line[data.headers.indexOf(field)]);
        });
        return row;
      });
    }

    function writeRange(sheet, row, column, lines) {
      var range = sheet.getRange(row, column, lines.length, lines[0].length);
      range.setNumberFormat('@');
      range.setValues(lines);
    }

    function insertMany(tab, objects) {
      if (!objects.length) return;
      var data = load(tab);
      var lines = objects.map(function (obj) {
        return data.headers.map(function (header) {
          return CRMCore.SCHEMA[tab].indexOf(header) >= 0 ? encode(obj[header]) : '';
        });
      });
      var start = data.sheet.getLastRow() + 1;
      var needed = start + lines.length - 1 - data.sheet.getMaxRows();
      if (needed > 0) data.sheet.insertRowsAfter(data.sheet.getMaxRows(), needed);
      writeRange(data.sheet, start, 1, lines);
      delete cache[tab];
    }

    function insert(tab, obj) {
      insertMany(tab, [obj]);
    }

    /* Writes only the fields present in obj, so extra columns added by people are left alone. */
    function update(tab, keyField, keyValue, obj) {
      var data = load(tab);
      var keyColumn = data.headers.indexOf(keyField);
      var index = -1;
      for (var i = 0; i < data.values.length; i++) {
        if (decode(keyField, data.values[i][keyColumn]) === String(keyValue)) {
          index = i;
          break;
        }
      }
      if (index < 0) throw new Error('No row in "' + tab + '" with ' + keyField + ' ' + keyValue);
      writeFields(tab, data, index, obj);
      delete cache[tab];
    }

    /* Completes rows whose key cell is empty. makeRow(row) returns the full row, or null to skip it. */
    function fillBlank(tab, keyField, makeRow) {
      var data = load(tab);
      data.values.forEach(function (line, index) {
        if (isBlank(line)) return;
        var row = {};
        CRMCore.SCHEMA[tab].forEach(function (field) {
          row[field] = decode(field, line[data.headers.indexOf(field)]);
        });
        if (row[keyField].trim()) return;
        var made = makeRow(row);
        if (made) writeFields(tab, data, index, made);
      });
      delete cache[tab];
    }

    function writeFields(tab, data, index, obj) {
      var run = [];
      var runStart = 0;
      for (var c = 0; c <= data.headers.length; c++) {
        var header = data.headers[c];
        if (c < data.headers.length && CRMCore.SCHEMA[tab].indexOf(header) >= 0 &&
            Object.prototype.hasOwnProperty.call(obj, header)) {
          if (!run.length) runStart = c;
          run.push(encode(obj[header]));
        } else if (run.length) {
          writeRange(data.sheet, index + 2, runStart + 1, [run]);
          run = [];
        }
      }
    }

    return { all: all, insert: insert, insertMany: insertMany, update: update, fillBlank: fillBlank };
  }

  return { create: create, encode: encode, decode: decode };
})();
