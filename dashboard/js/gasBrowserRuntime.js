/**
 * Lightweight browser runtime shim for Google Apps Script APIs.
 * Allows the production src/*.gs microservices to execute directly in the browser
 * and captures dispatched HTML emails for live preview in the dashboard.
 */
(function (global) {
  const sentEmails = [];
  const toastLog = [];
  const scriptProps = {};
  let sheets = {};
  let sheetOrder = [];
  let activeSheet = null;
  let currentActorEmail = 'employee.b@gmail.com';

  function parseA1(a1) {
    const clean = String(a1).replace(/\$/g, '');
    const m = /^([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?$/i.exec(clean);
    if (!m) return { row: 1, col: 1, numRows: 1, numCols: 1 };
    const col1 = m[1].toUpperCase().split('').reduce(function (acc, ch) {
      return acc * 26 + ch.charCodeAt(0) - 64;
    }, 0);
    const row1 = Number(m[2]);
    if (!m[3]) return { row: row1, col: col1, numRows: 1, numCols: 1 };
    const col2 = m[3].toUpperCase().split('').reduce(function (acc, ch) {
      return acc * 26 + ch.charCodeAt(0) - 64;
    }, 0);
    const row2 = Number(m[4]);
    return {
      row: row1,
      col: col1,
      numRows: Math.max(1, row2 - row1 + 1),
      numCols: Math.max(1, col2 - col1 + 1)
    };
  }

  function makeRange(sheetObj, row, col, numRows, numCols) {
    const api = {
      getRow: function () { return row; },
      getColumn: function () { return col; },
      getNumRows: function () { return numRows; },
      getNumColumns: function () { return numCols; },
      getSheet: function () { return sheetObj; },
      getValues: function () {
        const out = [];
        for (let r = 0; r < numRows; r++) {
          const line = [];
          const gridRow = sheetObj._grid[row + r - 1] || [];
          for (let c = 0; c < numCols; c++) {
            const val = gridRow[col + c - 1];
            line.push(val === undefined ? '' : val);
          }
          out.push(line);
        }
        return out;
      },
      getValue: function () { return api.getValues()[0][0]; },
      setValues: function (matrix) {
        for (let r = 0; r < matrix.length; r++) {
          const rIdx = row + r - 1;
          if (!sheetObj._grid[rIdx]) sheetObj._grid[rIdx] = [];
          for (let c = 0; c < matrix[r].length; c++) {
            sheetObj._grid[rIdx][col + c - 1] = matrix[r][c];
          }
        }
        return api;
      },
      setValue: function (val) { return api.setValues([[val]]); },
      setFormula: function (f) { return api.setValues([[f]]); },
      setFormulas: function (m) { return api.setValues(m); },
      clearContent: function () {
        for (let r = 0; r < numRows; r++) {
          const rIdx = row + r - 1;
          if (!sheetObj._grid[rIdx]) continue;
          for (let c = 0; c < numCols; c++) {
            sheetObj._grid[rIdx][col + c - 1] = '';
          }
        }
        return api;
      },
      insertCheckboxes: function () { return api; },
      merge: function () { return api; },
      createFilter: function () { sheetObj._filter = true; return {}; },
      setBackground: function () { return api; },
      setFontColor: function () { return api; },
      setFontFamily: function () { return api; },
      setFontSize: function () { return api; },
      setFontWeight: function () { return api; },
      setVerticalAlignment: function () { return api; },
      setHorizontalAlignment: function () { return api; },
      setWrap: function () { return api; },
      setBorder: function () { return api; },
      setDataValidation: function () { return api; },
      setNumberFormat: function () { return api; }
    };
    return api;
  }

  function makeSheet(name) {
    const sheetObj = {
      _name: name,
      _grid: [],
      _filter: null,
      _cfRules: [],
      getName: function () { return sheetObj._name; },
      getLastRow: function () {
        for (let r = sheetObj._grid.length - 1; r >= 0; r--) {
          const row = sheetObj._grid[r] || [];
          if (row.some(function (v) { return v !== '' && v !== undefined && v !== null; })) {
            return r + 1;
          }
        }
        return 0;
      },
      getLastColumn: function () {
        let max = 0;
        for (let r = 0; r < sheetObj._grid.length; r++) {
          const row = sheetObj._grid[r] || [];
          for (let c = row.length - 1; c >= 0; c--) {
            if (row[c] !== '' && row[c] !== undefined && row[c] !== null) {
              max = Math.max(max, c + 1);
              break;
            }
          }
        }
        return max;
      },
      getMaxRows: function () { return Math.max(sheetObj._grid.length, 250); },
      getRange: function (a, b, c, d) {
        if (typeof a === 'string') {
          const p = parseA1(a);
          return makeRange(sheetObj, p.row, p.col, p.numRows, p.numCols);
        }
        return makeRange(sheetObj, a, b, c || 1, d || 1);
      },
      deleteRow: function (rowNum) { sheetObj._grid.splice(rowNum - 1, 1); },
      clear: function () { sheetObj._grid = []; },
      clearConditionalFormatRules: function () { sheetObj._cfRules = []; },
      getConditionalFormatRules: function () { return sheetObj._cfRules.slice(); },
      setConditionalFormatRules: function (rules) { sheetObj._cfRules = rules.slice(); },
      getFilter: function () { return sheetObj._filter; },
      setTabColor: function () { return sheetObj; },
      setHiddenGridlines: function () { return sheetObj; },
      setRowHeight: function () { return sheetObj; },
      setColumnWidth: function () { return sheetObj; },
      setFrozenRows: function () { return sheetObj; }
    };
    return sheetObj;
  }

  const ss = {
    getUrl: function () { return '#pending-view'; },
    setSpreadsheetTimeZone: function () {},
    getSheetByName: function (name) { return sheets[name] || null; },
    getSheets: function () {
      return sheetOrder.map(function (n) { return sheets[n]; }).filter(Boolean);
    },
    insertSheet: function (name, idx) {
      const sh = makeSheet(name);
      sheets[name] = sh;
      if (typeof idx === 'number') sheetOrder.splice(idx, 0, name);
      else sheetOrder.push(name);
      return sh;
    },
    deleteSheet: function (sh) {
      const n = sh.getName();
      delete sheets[n];
      sheetOrder = sheetOrder.filter(function (x) { return x !== n; });
    },
    setActiveSheet: function (sh) { activeSheet = sh; },
    toast: function (msg, title) {
      toastLog.unshift({ title: title || 'Notice', msg: msg, at: new Date().toLocaleTimeString() });
    }
  };

  function makeRuleBuilder() {
    const b = {
      whenTextEqualTo: function () { return b; },
      setBackground: function () { return b; },
      setFontColor: function () { return b; },
      setBold: function () { return b; },
      setRanges: function () { return b; },
      build: function () { return {}; }
    };
    return b;
  }

  function makeValidationBuilder() {
    const b = {
      requireValueInList: function () { return b; },
      build: function () { return {}; }
    };
    return b;
  }

  // Deterministic lightweight digest for browser Ack tokens
  function pseudoHmacBytes(data, secret) {
    const input = String(secret) + ':' + String(data);
    const bytes = [];
    let h1 = 0x811c9dc5;
    let h2 = 0x9e3779b9;
    for (let i = 0; i < 16; i++) {
      for (let j = 0; j < input.length; j++) {
        const ch = input.charCodeAt(j);
        h1 = (h1 ^ (ch + i * 31)) * 0x01000193 >>> 0;
        h2 = (h2 + (ch << (j % 7)) + i * 17) >>> 0;
      }
      bytes.push((h1 ^ h2) & 0xff);
    }
    return bytes;
  }

  global.SpreadsheetApp = {
    getActiveSpreadsheet: function () { return ss; },
    BorderStyle: { SOLID: 'SOLID' },
    newConditionalFormatRule: makeRuleBuilder,
    newDataValidation: makeValidationBuilder,
    getUi: function () {
      return {
        createMenu: function () {
          const m = { addItem: function () { return m; }, addSeparator: function () { return m; }, addToUi: function () {} };
          return m;
        }
      };
    }
  };

  global.Utilities = {
    getUuid: function () {
      return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
        const r = Math.random() * 16 | 0;
        const v = c === 'x' ? r : (r & 0x3 | 0x8);
        return v.toString(16);
      });
    },
    computeHmacSha256Signature: function (data, secret) {
      return pseudoHmacBytes(data, secret).map(function (b) { return b > 127 ? b - 256 : b; });
    },
    formatDate: function (date, tz, pattern) {
      const d = new Date(date);
      const pad = function (n) { return String(n).padStart(2, '0'); };
      const yyyy = d.getFullYear();
      const MM = pad(d.getMonth() + 1);
      const dd = pad(d.getDate());
      const HH = pad(d.getHours());
      const mm = pad(d.getMinutes());
      const ssVal = pad(d.getSeconds());
      if (pattern === 'yyyy-MM-dd') return yyyy + '-' + MM + '-' + dd;
      if (pattern === 'yyyy-MM-dd HH:mm:ss') return yyyy + '-' + MM + '-' + dd + ' ' + HH + ':' + mm + ':' + ssVal;
      if (pattern === 'HH:mm') return HH + ':' + mm;
      return yyyy + '-' + MM + '-' + dd + ' ' + HH + ':' + mm;
    }
  };

  global.LockService = {
    getScriptLock: function () {
      return { waitLock: function () {}, releaseLock: function () {} };
    }
  };

  global.PropertiesService = {
    getScriptProperties: function () {
      return {
        getProperty: function (k) { return Object.prototype.hasOwnProperty.call(scriptProps, k) ? scriptProps[k] : null; },
        setProperty: function (k, v) { scriptProps[k] = String(v); }
      };
    }
  };

  global.Session = {
    getScriptTimeZone: function () { return 'Asia/Kolkata'; },
    getActiveUser: function () {
      return { getEmail: function () { return currentActorEmail; } };
    }
  };

  global.MailApp = {
    sendEmail: function (payload) {
      sentEmails.unshift({
        id: 'MAIL-' + (sentEmails.length + 1),
        sentAt: global.Utilities.formatDate(AppClock.now(), 'Asia/Kolkata', 'yyyy-MM-dd HH:mm:ss'),
        to: payload.to,
        cc: payload.cc || '',
        subject: payload.subject,
        htmlBody: payload.htmlBody
      });
    }
  };

  global.HtmlService = {
    createTemplateFromFile: function (name) {
      const tmpl = {
        evaluate: function () {
          return {
            _title: name,
            setTitle: function (t) { this._title = t; return this; },
            addMetaTag: function () { return this; },
            getTitle: function () { return this._title; }
          };
        }
      };
      return tmpl;
    }
  };

  // Dashboard runtime controls
  global.GasRuntime = {
    getEmails: function () { return sentEmails; },
    clearEmails: function () { sentEmails.length = 0; },
    getToasts: function () { return toastLog; },
    setActorEmail: function (email) { currentActorEmail = email; },
    resetWorkbookStore: function () {
      sheets = {};
      sheetOrder = [];
      activeSheet = null;
      sentEmails.length = 0;
    }
  };

  // Simulated clock shared across dashboard controls
  global.AppClock = {
    _current: new Date(2026, 11, 1, 10, 0, 0),
    now: function () { return new Date(this._current.getTime()); },
    set: function (dateObj) { this._current = new Date(dateObj.getTime()); },
    addHours: function (hrs) {
      this._current = new Date(this._current.getTime() + Number(hrs) * 3600 * 1000);
    },
    addDays: function (days) {
      this._current = new Date(this._current.getTime() + Number(days) * 86400 * 1000);
    }
  };
})(window);
