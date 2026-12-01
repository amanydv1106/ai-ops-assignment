/**
 * Local Node.js verification harness for Google Apps Script modules.
 * Mocks SpreadsheetApp, Utilities, LockService, MailApp, PropertiesService, Session, and HtmlService,
 * loads all production .gs modules, and runs TestSuite.runAllTests() + extra WebApp/onEdit checks.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

function createGasMock() {
  const sentEmails = [];
  const scriptProps = {};
  const sheets = {};
  let sheetOrder = [];
  let activeSheet = null;
  let toastLog = [];

  function colToLetter(col) {
    let s = '';
    let c = col;
    while (c > 0) {
      const m = (c - 1) % 26;
      s = String.fromCharCode(65 + m) + s;
      c = Math.floor((c - m) / 26);
    }
    return s;
  }

  function parseA1(a1) {
    const clean = a1.replace(/\$/g, '');
    const m = /^([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?$/i.exec(clean);
    if (!m) return { row: 1, col: 1, numRows: 1, numCols: 1 };
    const col1 = m[1].toUpperCase().split('').reduce((acc, ch) => acc * 26 + ch.charCodeAt(0) - 64, 0);
    const row1 = Number(m[2]);
    if (!m[3]) return { row: row1, col: col1, numRows: 1, numCols: 1 };
    const col2 = m[3].toUpperCase().split('').reduce((acc, ch) => acc * 26 + ch.charCodeAt(0) - 64, 0);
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
      getRow: () => row,
      getColumn: () => col,
      getNumRows: () => numRows,
      getNumColumns: () => numCols,
      getSheet: () => sheetObj,
      getValues: () => {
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
      getValue: () => api.getValues()[0][0],
      setValues: (matrix) => {
        for (let r = 0; r < matrix.length; r++) {
          const rIdx = row + r - 1;
          if (!sheetObj._grid[rIdx]) sheetObj._grid[rIdx] = [];
          for (let c = 0; c < matrix[r].length; c++) {
            sheetObj._grid[rIdx][col + c - 1] = matrix[r][c];
          }
        }
        return api;
      },
      setValue: (val) => api.setValues([[val]]),
      setFormula: (f) => api.setValues([[f]]),
      setFormulas: (m) => api.setValues(m),
      clearContent: () => {
        for (let r = 0; r < numRows; r++) {
          const rIdx = row + r - 1;
          if (!sheetObj._grid[rIdx]) continue;
          for (let c = 0; c < numCols; c++) {
            sheetObj._grid[rIdx][col + c - 1] = '';
          }
        }
        return api;
      },
      insertCheckboxes: () => api,
      merge: () => api,
      createFilter: () => { sheetObj._filter = true; return {}; },
      setBackground: () => api,
      setFontColor: () => api,
      setFontFamily: () => api,
      setFontSize: () => api,
      setFontWeight: () => api,
      setVerticalAlignment: () => api,
      setHorizontalAlignment: () => api,
      setWrap: () => api,
      setBorder: () => api,
      setDataValidation: () => api,
      setNumberFormat: () => api
    };
    return api;
  }

  function makeSheet(name) {
    const sheetObj = {
      _name: name,
      _grid: [],
      _filter: null,
      _cfRules: [],
      getName: () => sheetObj._name,
      getLastRow: () => {
        for (let r = sheetObj._grid.length - 1; r >= 0; r--) {
          const row = sheetObj._grid[r] || [];
          if (row.some((v) => v !== '' && v !== undefined && v !== null)) return r + 1;
        }
        return 0;
      },
      getLastColumn: () => {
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
      getMaxRows: () => Math.max(sheetObj._grid.length, 250),
      getRange: (a, b, c, d) => {
        if (typeof a === 'string') {
          const p = parseA1(a);
          return makeRange(sheetObj, p.row, p.col, p.numRows, p.numCols);
        }
        return makeRange(sheetObj, a, b, c || 1, d || 1);
      },
      deleteRow: (rowNum) => {
        sheetObj._grid.splice(rowNum - 1, 1);
      },
      clear: () => { sheetObj._grid = []; },
      clearConditionalFormatRules: () => { sheetObj._cfRules = []; },
      getConditionalFormatRules: () => sheetObj._cfRules.slice(),
      setConditionalFormatRules: (rules) => { sheetObj._cfRules = rules.slice(); },
      getFilter: () => sheetObj._filter,
      setTabColor: () => sheetObj,
      setHiddenGridlines: () => sheetObj,
      setRowHeight: () => sheetObj,
      setColumnWidth: () => sheetObj,
      setFrozenRows: () => sheetObj
    };
    return sheetObj;
  }

  const ss = {
    getUrl: () => 'https://docs.google.com/spreadsheets/d/mock-allo-innoware',
    setSpreadsheetTimeZone: () => {},
    getSheetByName: (name) => sheets[name] || null,
    getSheets: () => sheetOrder.map((n) => sheets[n]).filter(Boolean),
    insertSheet: (name, idx) => {
      const sh = makeSheet(name);
      sheets[name] = sh;
      if (typeof idx === 'number') sheetOrder.splice(idx, 0, name);
      else sheetOrder.push(name);
      return sh;
    },
    deleteSheet: (sh) => {
      const n = sh.getName();
      delete sheets[n];
      sheetOrder = sheetOrder.filter((x) => x !== n);
    },
    setActiveSheet: (sh) => { activeSheet = sh; },
    toast: (msg, title) => { toastLog.push({ title, msg }); }
  };

  function makeRuleBuilder() {
    const b = {
      whenTextEqualTo: () => b,
      setBackground: () => b,
      setFontColor: () => b,
      setBold: () => b,
      setRanges: () => b,
      build: () => ({})
    };
    return b;
  }

  function makeValidationBuilder() {
    const b = {
      requireValueInList: () => b,
      build: () => ({})
    };
    return b;
  }

  const context = {
    console,
    Date,
    Math,
    JSON,
    String,
    Number,
    Boolean,
    Array,
    Object,
    RegExp,
    Error,
    encodeURIComponent,
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ss,
      BorderStyle: { SOLID: 'SOLID' },
      newConditionalFormatRule: makeRuleBuilder,
      newDataValidation: makeValidationBuilder,
      getUi: () => ({ createMenu: () => ({ addItem: () => ({}), addSeparator: () => ({}), addToUi: () => {} }) })
    },
    Utilities: {
      getUuid: () => crypto.randomUUID(),
      computeHmacSha256Signature: (data, secret) => {
        const buf = crypto.createHmac('sha256', String(secret)).update(String(data)).digest();
        return Array.from(buf).map((b) => (b > 127 ? b - 256 : b));
      },
      formatDate: (date, tz, pattern) => {
        const d = new Date(date);
        // Convert to Asia/Kolkata (+05:30) deterministically in mock
        const offsetMs = (tz === 'Asia/Kolkata' ? 330 : 0) * 60000;
        const local = new Date(d.getTime() + d.getTimezoneOffset() * 60000 + offsetMs);
        const pad = (n) => String(n).padStart(2, '0');
        const yyyy = local.getFullYear();
        const MM = pad(local.getMonth() + 1);
        const dd = pad(local.getDate());
        const HH = pad(local.getHours());
        const mm = pad(local.getMinutes());
        const ssVal = pad(local.getSeconds());
        if (pattern === 'yyyy-MM-dd') return `${yyyy}-${MM}-${dd}`;
        if (pattern === 'yyyy-MM-dd HH:mm:ss') return `${yyyy}-${MM}-${dd} ${HH}:${mm}:${ssVal}`;
        if (pattern === 'HH:mm') return `${HH}:${mm}`;
        return `${yyyy}-${MM}-${dd} ${HH}:${mm}`;
      }
    },
    LockService: {
      getScriptLock: () => ({ waitLock: () => {}, releaseLock: () => {} })
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (k in scriptProps ? scriptProps[k] : null),
        setProperty: (k, v) => { scriptProps[k] = String(v); }
      })
    },
    Session: {
      getScriptTimeZone: () => 'Asia/Kolkata',
      getActiveUser: () => ({ getEmail: () => 'employee.b@gmail.com' })
    },
    MailApp: {
      sendEmail: (payload) => { sentEmails.push(payload); }
    },
    HtmlService: {
      createTemplateFromFile: (file) => {
        const tmpl = {
          evaluate: () => ({
            _title: '',
            setTitle: function (t) { this._title = t; return this; },
            addMetaTag: function () { return this; },
            getTitle: function () { return this._title; },
            _context: tmpl
          })
        };
        return tmpl;
      }
    }
  };

  return { context, ss, sentEmails, toastLog };
}

function main() {
  const { context } = createGasMock();
  vm.createContext(context);

  const srcDir = path.join(__dirname, '..', 'src');
  const gsFiles = [
    'Config.gs',
    'DateUtils.gs',
    'SheetRepository.gs',
    'NotificationService.gs',
    'EscalationService.gs',
    'CycleService.gs',
    'TaskService.gs',
    'SetupService.gs',
    'WebAppHandler.gs',
    'Main.gs',
    'TestSuite.gs'
  ];

  gsFiles.forEach((file) => {
    const code = fs.readFileSync(path.join(srcDir, file), 'utf8');
    vm.runInContext(code, context, { filename: file });
  });

  const summary = vm.runInContext('TestSuite.runAllTests()', context);
  console.log('\nAllo Innoware Recurring Task Tracker — Local Verification Results');
  console.log('==================================================================');
  summary.results.forEach((r) => {
    console.log(`[${r.status}] ${r.id}: ${r.name} (${r.durationMs}ms)`);
    console.log(`       ${r.evidence}`);
  });
  console.log('------------------------------------------------------------------');
  console.log(`Total: ${summary.passed}/${summary.total} passed, ${summary.failed} failed\n`);

  // Extra check: verify WebApp doGet(?action=ack) works end-to-end
  vm.runInContext(`
    SetupService.initializeWorkbook(true);
    CycleService.syncCycles(new Date(2026, 11, 1, 12, 5, 0));
    EscalationService.evaluateSLAs(new Date(2026, 11, 1, 12, 5, 0));
  `, context);

  const ackCheck = vm.runInContext(`
    (function() {
      var cId = 'TSK-001_2026-12-01';
      var token = EscalationService.buildAckToken(cId);
      var page = doGet({ parameter: { action: 'ack', cycleId: cId, token: token } });
      var rows = SheetRepository.readTable(Config.SHEETS.PENDING_TASKS, Config.LAYOUT.PENDING_HEADER_ROW).rows;
      var row = rows.find(function(r) { return r['Cycle ID'] === cId; });
      return { ok: Boolean(row && row['Manager Ack'] === true && row['Manager Ack At']), title: page.getTitle() };
    })()
  `, context);

  if (!ackCheck.ok) {
    console.error('[FAIL] WebApp doGet(?action=ack) failed to update Manager Ack.');
    process.exit(1);
  }
  console.log(`[PASS] WebApp 1-Click Ack endpoint verified (${ackCheck.title}).`);

  const dateCellCheck = vm.runInContext(`
    (function() {
      var dt = DateUtils.combineDateAndTime(new Date(2026, 11, 1), new Date(1899, 11, 30, 11, 0, 0), 'Asia/Kolkata');
      return DateUtils.formatDateTime(dt, 'Asia/Kolkata');
    })()
  `, context);
  if (dateCellCheck !== '2026-12-01 11:00:00') {
    console.error('[FAIL] Date-typed Due Time parsing returned: ' + dateCellCheck);
    process.exit(1);
  }
  console.log('[PASS] Google Sheets Date-typed Due Date/Time cell compatibility verified.');

  if (summary.failed > 0) {
    process.exit(1);
  }
}

main();
