/**
 * Initializes and styles the entire AI Operations Recurring Task Tracker workbook.
 * Creates sheets, headers, KPI formulas, data validations, conditional formatting, and sample tasks.
 */
const SetupService = (function () {
  const T = Config.THEME;

  function initializeWorkbook(resetExisting, referenceNow) {
    const ss = SheetRepository.getSpreadsheet();
    const tz = Config.DEFAULT_SETTINGS.find(function (s) { return s[0] === 'TIMEZONE'; })[1];
    ss.setSpreadsheetTimeZone(tz);
    const now = referenceNow ? new Date(referenceNow) : new Date();

    const sheetSpecs = [
      { name: Config.SHEETS.PENDING_TASKS, color: T.INDIGO },
      { name: Config.SHEETS.MANAGER_DASHBOARD, color: T.NAVY },
      { name: Config.SHEETS.TASK_MASTER, color: T.SLATE_DARK },
      { name: Config.SHEETS.COMPLETION_LOG, color: '#15803D' },
      { name: Config.SHEETS.ESCALATION_LOG, color: '#B91C1C' },
      { name: Config.SHEETS.SETTINGS, color: '#D97706' }
    ];

    sheetSpecs.forEach(function (spec, idx) {
      let sheet = ss.getSheetByName(spec.name);
      if (!sheet) {
        sheet = ss.insertSheet(spec.name, idx);
      } else if (resetExisting) {
        sheet.clear();
        sheet.clearConditionalFormatRules();
        removeExistingBandings(sheet);
        removeExistingCharts(sheet);
        removeExistingProtections(sheet);
      }
      sheet.setTabColor(spec.color);
    });

    // Remove default 'Sheet1' if empty and unused
    const defaultSheet = ss.getSheetByName('Sheet1');
    if (defaultSheet && ss.getSheets().length > 1 && defaultSheet.getLastRow() === 0) {
      ss.deleteSheet(defaultSheet);
    }

    setupSettingsSheet(ss.getSheetByName(Config.SHEETS.SETTINGS), resetExisting);
    setupTaskMasterSheet(ss.getSheetByName(Config.SHEETS.TASK_MASTER), resetExisting, tz, now);
    setupPendingTasksSheet(ss.getSheetByName(Config.SHEETS.PENDING_TASKS), resetExisting);
    setupManagerDashboardSheet(ss.getSheetByName(Config.SHEETS.MANAGER_DASHBOARD), resetExisting);
    setupLogSheet(
      ss.getSheetByName(Config.SHEETS.COMPLETION_LOG),
      'ALLO INNOWARE — COMPLETION AUDIT LOG',
      'Immutable record of completed recurring task cycles, proofs, verification status, and SLA performance.',
      T.NAVY,
      Config.HEADERS.COMPLETION_LOG,
      [150, 145, 85, 200, 120, 125, 150, 140, 150, 130, 210, 165, 220, 145, 120, 145],
      resetExisting
    );
    setupLogSheet(
      ss.getSheetByName(Config.SHEETS.ESCALATION_LOG),
      'ALLO INNOWARE — ALERT & ESCALATION LOG',
      'Audit trail of same-day manager alerts, manager acknowledgements, leadership escalations, and resolutions.',
      T.NAVY,
      Config.HEADERS.ESCALATION_LOG,
      [150, 150, 145, 85, 200, 120, 175, 220, 320, 120],
      resetExisting
    );

    CycleService.syncCycles(now);
    ss.setActiveSheet(ss.getSheetByName(Config.SHEETS.PENDING_TASKS));
  }

  /**
   * Fast state reset for automated test isolation without rebuilding sheet formatting/charts/protections.
   */
  function resetRuntimeStateForTest(referenceNow) {
    const ss = SheetRepository.getSpreadsheet();
    const tz = Config.DEFAULT_SETTINGS.find(function (s) { return s[0] === 'TIMEZONE'; })[1];
    const now = referenceNow ? new Date(referenceNow) : new Date();

    const required = [
      Config.SHEETS.PENDING_TASKS,
      Config.SHEETS.MANAGER_DASHBOARD,
      Config.SHEETS.TASK_MASTER,
      Config.SHEETS.COMPLETION_LOG,
      Config.SHEETS.ESCALATION_LOG,
      Config.SHEETS.SETTINGS
    ];
    const needsInit = required.some(function (name) {
      const sh = ss.getSheetByName(name);
      return !sh || sh.getLastRow() === 0;
    });
    if (needsInit) {
      initializeWorkbook(true, now);
      return;
    }

    // Clear data rows in active/log sheets
    clearDataRows(ss.getSheetByName(Config.SHEETS.PENDING_TASKS), Config.LAYOUT.PENDING_HEADER_ROW, Config.HEADERS.PENDING_TASKS.length);
    clearDataRows(ss.getSheetByName(Config.SHEETS.MANAGER_DASHBOARD), Config.LAYOUT.DASHBOARD_QUEUE_HEADER_ROW, Config.HEADERS.MANAGER_QUEUE.length);
    clearDataRows(ss.getSheetByName(Config.SHEETS.COMPLETION_LOG), Config.LAYOUT.LOG_HEADER_ROW, Config.HEADERS.COMPLETION_LOG.length);
    clearDataRows(ss.getSheetByName(Config.SHEETS.ESCALATION_LOG), Config.LAYOUT.LOG_HEADER_ROW, Config.HEADERS.ESCALATION_LOG.length);

    // Reset Settings
    const settingsSheet = ss.getSheetByName(Config.SHEETS.SETTINGS);
    clearDataRows(settingsSheet, Config.LAYOUT.SETTINGS_HEADER_ROW, Config.HEADERS.SETTINGS.length);
    settingsSheet.getRange(Config.LAYOUT.SETTINGS_DATA_START_ROW, 1, Config.DEFAULT_SETTINGS.length, 3)
      .setValues(Config.DEFAULT_SETTINGS);

    // Reset Task Master anchored to `now`
    const masterSheet = ss.getSheetByName(Config.SHEETS.TASK_MASTER);
    clearDataRows(masterSheet, Config.LAYOUT.MASTER_HEADER_ROW, Config.HEADERS.TASK_MASTER.length);
    const settings = SheetRepository.getSettings();
    const workingDaysCsv = settings.WORKING_DAYS || 'Mon,Tue,Wed,Thu,Fri';
    const today = DateUtils.parseDateOnly(now, tz);
    const todayStr = DateUtils.formatDate(today, tz);
    const dailyStart = DateUtils.formatDate(DateUtils.snapToWorkingDay(today, workingDaysCsv, tz), tz);

    const rows = Config.DEFAULT_TASKS.map(function (task) {
      const copy = task.slice();
      const isDaily = copy[5] === 1;
      copy[9] = isDaily ? dailyStart : todayStr;
      copy[10] = isDaily ? dailyStart : todayStr;
      return copy;
    });
    masterSheet.getRange(Config.LAYOUT.MASTER_DATA_START_ROW, 1, rows.length, Config.HEADERS.TASK_MASTER.length)
      .setValues(rows);

    CycleService.syncCycles(now);
  }

  function clearDataRows(sheet, headerRow, numCols) {
    const lastRow = sheet.getLastRow();
    if (lastRow > headerRow) {
      sheet.getRange(headerRow + 1, 1, lastRow - headerRow, numCols).clearContent();
    }
  }

  function styleBanner(sheet, totalCols, bgColor, title, subtitle) {
    sheet.setHiddenGridlines(false);
    sheet.getRange(1, 1, 1, totalCols).merge()
      .setValue(title)
      .setBackground(bgColor)
      .setFontColor(T.WHITE)
      .setFontFamily(T.FONT_FAMILY)
      .setFontSize(14)
      .setFontWeight('bold')
      .setVerticalAlignment('middle')
      .setHorizontalAlignment('left');
    sheet.setRowHeight(1, 38);

    sheet.getRange(2, 1, 1, totalCols).merge()
      .setValue(subtitle)
      .setBackground('#F1F5F9')
      .setFontColor(T.SLATE_DARK)
      .setFontFamily(T.FONT_FAMILY)
      .setFontSize(10)
      .setVerticalAlignment('middle')
      .setHorizontalAlignment('left');
    sheet.setRowHeight(2, 24);
    sheet.setRowHeight(3, 10);
  }

  function styleTableHeader(sheet, row, headers, bgColor) {
    const range = sheet.getRange(row, 1, 1, headers.length);
    range.setValues([headers])
      .setBackground(bgColor)
      .setFontColor(T.WHITE)
      .setFontFamily(T.FONT_FAMILY)
      .setFontSize(10)
      .setFontWeight('bold')
      .setVerticalAlignment('middle')
      .setHorizontalAlignment('left')
      .setWrap(true);
    sheet.setRowHeight(row, 32);
    sheet.setFrozenRows(row);
  }

  function setupSettingsSheet(sheet, resetExisting) {
    const headers = Config.HEADERS.SETTINGS;
    if (resetExisting || sheet.getLastRow() === 0) {
      styleBanner(
        sheet,
        headers.length,
        T.NAVY,
        'ALLO INNOWARE — SYSTEM & SLA SETTINGS',
        'Configure manager/leadership recipients, working days, SLA windows, and notification mode.'
      );
      styleTableHeader(sheet, Config.LAYOUT.SETTINGS_HEADER_ROW, headers, T.INDIGO);
      sheet.getRange(Config.LAYOUT.SETTINGS_DATA_START_ROW, 1, Config.DEFAULT_SETTINGS.length, 3)
        .setValues(Config.DEFAULT_SETTINGS)
        .setFontFamily(T.FONT_FAMILY)
        .setFontSize(10)
        .setVerticalAlignment('middle');

      sheet.getRange(Config.LAYOUT.SETTINGS_DATA_START_ROW, 1, Config.DEFAULT_SETTINGS.length, 1)
        .setFontWeight('bold')
        .setFontColor(T.NAVY);
      sheet.getRange(Config.LAYOUT.SETTINGS_DATA_START_ROW, 2, Config.DEFAULT_SETTINGS.length, 1)
        .setBackground(T.INPUT_BG);
      sheet.getRange(Config.LAYOUT.SETTINGS_DATA_START_ROW, 3, Config.DEFAULT_SETTINGS.length, 1)
        .setFontColor(T.SLATE_MUTED);

      [250, 290, 480].forEach(function (w, i) { sheet.setColumnWidth(i + 1, w); });
      sheet.getRange(Config.LAYOUT.SETTINGS_HEADER_ROW, 1, Config.DEFAULT_SETTINGS.length + 1, 3)
        .setBorder(true, true, true, true, true, true, T.BORDER, SpreadsheetApp.BorderStyle.SOLID);
    }
  }

  function setupTaskMasterSheet(sheet, resetExisting, tz, referenceNow) {
    const headers = Config.HEADERS.TASK_MASTER;
    if (resetExisting || sheet.getLastRow() === 0) {
      styleBanner(
        sheet,
        headers.length,
        T.NAVY,
        'ALLO INNOWARE — RECURRING TASK MASTER',
        'Master schedule for recurring operational tasks. Next Due Date updates automatically upon cycle completion.'
      );
      styleTableHeader(sheet, Config.LAYOUT.MASTER_HEADER_ROW, headers, T.INDIGO);

      const settings = SheetRepository.getSettings();
      const workingDaysCsv = settings.WORKING_DAYS || 'Mon,Tue,Wed,Thu,Fri';
      const today = DateUtils.parseDateOnly(referenceNow || new Date(), tz);
      const todayStr = DateUtils.formatDate(today, tz);
      const dailyStart = DateUtils.formatDate(DateUtils.snapToWorkingDay(today, workingDaysCsv, tz), tz);

      const rows = Config.DEFAULT_TASKS.map(function (task) {
        const copy = task.slice();
        const isDaily = copy[5] === 1;
        copy[9] = isDaily ? dailyStart : todayStr;
        copy[10] = isDaily ? dailyStart : todayStr;
        return copy;
      });

      const startRow = Config.LAYOUT.MASTER_DATA_START_ROW;
      const dataRange = sheet.getRange(startRow, 1, rows.length, headers.length);
      dataRange.setValues(rows)
        .setFontFamily(T.FONT_FAMILY)
        .setFontSize(10)
        .setVerticalAlignment('middle');

      // Checkboxes only on active task rows so empty rows stay clean
      sheet.getRange(startRow, 7, rows.length, 1).insertCheckboxes();
      sheet.getRange(startRow, 14, rows.length, 1).insertCheckboxes();
      sheet.getRange(startRow, 7, rows.length, 1).setValues(rows.map(function (r) { return [r[6]]; }));
      sheet.getRange(startRow, 14, rows.length, 1).setValues(rows.map(function (r) { return [r[13]]; }));

      // Dropdown validations for Frequency and Proof Type
      const freqRule = SpreadsheetApp.newDataValidation()
        .requireValueInList(['Daily', 'Every 7 Days', 'Every 15 Days', 'Every 30 Days', 'Custom'], true)
        .build();
      sheet.getRange(startRow, 5, 25, 1).setDataValidation(freqRule);

      const proofRule = SpreadsheetApp.newDataValidation()
        .requireValueInList([Config.PROOF_TYPE.TICKET_ID, Config.PROOF_TYPE.WHATSAPP_UPDATE], true)
        .build();
      sheet.getRange(startRow, 9, 25, 1).setDataValidation(proofRule);

      sheet.getRange(startRow, 10, 25, 2).setNumberFormat('yyyy-mm-dd');
      sheet.getRange(startRow, 8, 25, 1).setNumberFormat('@');

      const widths = [85, 200, 120, 220, 120, 90, 125, 85, 130, 110, 110, 150, 160, 70, 125, 145];
      widths.forEach(function (w, i) { sheet.setColumnWidth(i + 1, w); });
      sheet.getRange(Config.LAYOUT.MASTER_HEADER_ROW, 1, rows.length + 1, headers.length)
        .setBorder(true, true, true, true, true, true, T.BORDER, SpreadsheetApp.BorderStyle.SOLID);
    }
  }

  function setupPendingTasksSheet(sheet, resetExisting) {
    const headers = Config.HEADERS.PENDING_TASKS;
    if (resetExisting || sheet.getLastRow() === 0) {
      styleBanner(
        sheet,
        headers.length,
        T.NAVY,
        'ALLO INNOWARE — EMPLOYEE PENDING TASKS (SINGLE-POINT OPERATING VIEW)',
        'Filter by "Assigned To" below. Enter your Ticket ID (or check "Mark Done" for Daily updates) directly in the blue columns.'
      );

      // KPI Cards on Rows 4-5
      const kpis = [
        { labelCol: 1, title: 'ACTIVE ITEMS', formula: '=COUNTA(A8:A)', bg: '#EFF6FF', fg: T.INDIGO },
        { labelCol: 4, title: 'PENDING / DUE', formula: '=COUNTIF(H8:H,"Due Today")+COUNTIF(H8:H,"Pending")', bg: T.YELLOW_BG, fg: T.YELLOW_FG },
        { labelCol: 7, title: 'OVERDUE / ESCALATED', formula: '=COUNTIF(H8:H,"Overdue")+COUNTIF(H8:H,"Escalated")', bg: T.RED_BG, fg: T.RED_FG },
        { labelCol: 10, title: 'COMPLETED (IN VIEW)', formula: '=COUNTIF(H8:H,"Completed")', bg: T.GREEN_BG, fg: T.GREEN_FG }
      ];

      sheet.setRowHeight(4, 20);
      sheet.setRowHeight(5, 28);
      sheet.setRowHeight(6, 10);

      kpis.forEach(function (k) {
        sheet.getRange(4, k.labelCol, 1, 2).merge()
          .setValue(k.title)
          .setBackground(k.bg)
          .setFontColor(k.fg)
          .setFontFamily(T.FONT_FAMILY)
          .setFontSize(9)
          .setFontWeight('bold')
          .setHorizontalAlignment('center')
          .setVerticalAlignment('middle');

        sheet.getRange(5, k.labelCol, 1, 2).merge()
          .setFormula(k.formula)
          .setBackground(k.bg)
          .setFontColor(k.fg)
          .setFontFamily(T.FONT_FAMILY)
          .setFontSize(16)
          .setFontWeight('bold')
          .setHorizontalAlignment('center')
          .setVerticalAlignment('middle');

        sheet.getRange(4, k.labelCol, 2, 2)
          .setBorder(true, true, true, true, false, false, T.BORDER, SpreadsheetApp.BorderStyle.SOLID);
      });

      // Employee View Filter Dropdown (M4:N5) so employees can isolate their own rows in 1 click
      sheet.getRange(4, 13, 1, 2).merge()
        .setValue('FILTER BY EMPLOYEE')
        .setBackground('#EFF6FF')
        .setFontColor(T.INDIGO)
        .setFontFamily(T.FONT_FAMILY)
        .setFontSize(9)
        .setFontWeight('bold')
        .setHorizontalAlignment('center')
        .setVerticalAlignment('middle');

      const empFilterRange = sheet.getRange(5, 13, 1, 2).merge()
        .setValue('All Employees')
        .setBackground(T.WHITE)
        .setFontColor(T.NAVY)
        .setFontFamily(T.FONT_FAMILY)
        .setFontSize(11)
        .setFontWeight('bold')
        .setHorizontalAlignment('center')
        .setVerticalAlignment('middle');
      const empNames = ['All Employees'].concat(
        Config.DEFAULT_TASKS.map(function (t) { return t[2]; })
      );
      const empFilterRule = SpreadsheetApp.newDataValidation()
        .requireValueInList(empNames, true)
        .build();
      empFilterRange.setDataValidation(empFilterRule);
      sheet.getRange(4, 13, 2, 2)
        .setBorder(true, true, true, true, true, true, T.BORDER, SpreadsheetApp.BorderStyle.SOLID);

      // 1-Click Mobile Daily Check-In Link (O4:O5)
      sheet.getRange(4, 15).setValue('DAILY CHECK-IN')
        .setBackground('#F0FDFA')
        .setFontColor('#0F766E')
        .setFontFamily(T.FONT_FAMILY)
        .setFontSize(9)
        .setFontWeight('bold')
        .setHorizontalAlignment('center')
        .setVerticalAlignment('middle');
      sheet.getRange(5, 15)
        .setFormula('=IFERROR(HYPERLINK(VLOOKUP("WEB_APP_URL",Settings!A5:B20,2,FALSE)&"?action=checkin","Open 1-Click Check-In"),"")')
        .setBackground('#F0FDFA')
        .setFontColor('#0F766E')
        .setFontFamily(T.FONT_FAMILY)
        .setFontSize(10)
        .setFontWeight('bold')
        .setHorizontalAlignment('center')
        .setVerticalAlignment('middle');
      sheet.getRange(4, 15, 2, 1)
        .setBorder(true, true, true, true, true, true, T.BORDER, SpreadsheetApp.BorderStyle.SOLID);

      styleTableHeader(sheet, Config.LAYOUT.PENDING_HEADER_ROW, headers, T.INDIGO);

      applyAlternatingBanding(sheet, 8, 200, headers.length);

      // Highlight editable columns (J = Ticket ID / Proof, K = Mark Done, P = Manager Ack)
      sheet.getRange(8, 10, 200, 2).setBackground(T.INPUT_BG);
      sheet.getRange(8, 16, 200, 1).setBackground('#F0FDFA');
      sheet.getRange(8, 1, 200, headers.length)
        .setFontFamily(T.FONT_FAMILY)
        .setFontSize(10)
        .setVerticalAlignment('middle');
      sheet.getRange(8, 1, 200, 1).setFontColor(T.SLATE_MUTED);
      sheet.getRange(8, 6, 200, 1).setNumberFormat('yyyy-mm-dd');
      sheet.getRange(8, 7, 200, 1).setNumberFormat('@');
      sheet.getRange(8, 17, 200, 3).setFontColor(T.SLATE_MUTED);

      // Enable AutoFilter on Header Row so employees can filter by Assigned To in 1 click
      if (sheet.getFilter()) {
        sheet.getFilter().remove();
      }
      sheet.getRange(Config.LAYOUT.PENDING_HEADER_ROW, 1, 200, headers.length).createFilter();

      const widths = [145, 78, 200, 115, 115, 100, 80, 110, 125, 200, 90, 130, 150, 220, 160, 105, 150, 150, 150];
      widths.forEach(function (w, i) { sheet.setColumnWidth(i + 1, w); });

      applyStatusConditionalFormatting(sheet, 'H8:H200', 'O8:O200');
      // Hide manager/internal SLA columns (P:S) on the employee sheet; managers use Manager Dashboard
      if (typeof sheet.showColumns === 'function') {
        sheet.showColumns(1, headers.length);
      }
      if (typeof sheet.hideColumns === 'function') {
        sheet.hideColumns(16, 4);
      }
      protectWarningRange(sheet.getRange('A4:L7'), 'System KPIs and table headers');
      protectWarningRange(sheet.getRange('O4:S7'), 'System links and table headers');
      protectWarningRange(sheet.getRange('A8:I200'), 'System-managed task cycle fields');
      protectWarningRange(sheet.getRange('L8:O200'), 'System-managed completion and alert fields');
      protectWarningRange(sheet.getRange('Q8:S200'), 'System-managed SLA timestamps');
    }
  }

  function setupManagerDashboardSheet(sheet, resetExisting) {
    const queueHeaders = Config.HEADERS.MANAGER_QUEUE;
    if (resetExisting || sheet.getLastRow() === 0) {
      styleBanner(
        sheet,
        queueHeaders.length,
        T.NAVY,
        'ALLO INNOWARE — MANAGER MONITORING & ESCALATION DASHBOARD',
        'Executive KPIs, employee workload summary, and overdue/escalated review queue. Check "Manager Ack" to record review.'
      );

      // Top KPI Metrics (Rows 4-5)
      const dashKpis = [
        { col: 1, title: 'TOTAL TASKS', formula: '=COUNTA(\'Task Master\'!A5:A50)', bg: '#EFF6FF', fg: T.INDIGO },
        { col: 3, title: 'PENDING / DUE', formula: '=COUNTIF(\'Pending Tasks\'!H8:H,"Pending")+COUNTIF(\'Pending Tasks\'!H8:H,"Due Today")', bg: T.YELLOW_BG, fg: T.YELLOW_FG },
        { col: 5, title: 'COMPLETED', formula: '=COUNTA(\'Completion Log\'!A5:A)', bg: T.GREEN_BG, fg: T.GREEN_FG },
        { col: 7, title: 'OVERDUE', formula: '=COUNTIF(\'Pending Tasks\'!H8:H,"Overdue")', bg: T.RED_BG, fg: T.RED_FG },
        { col: 9, title: 'ESCALATED', formula: '=COUNTIF(\'Pending Tasks\'!H8:H,"Escalated")', bg: T.ORANGE_BG, fg: T.ORANGE_FG },
        { col: 11, title: 'COMPLETION %', formula: '=IFERROR(E5/(E5+C5+G5+I5),0)', bg: '#EFF6FF', fg: T.INDIGO, format: '0.0%' }
      ];

      sheet.setRowHeight(4, 20);
      sheet.setRowHeight(5, 28);
      sheet.setRowHeight(6, 10);

      dashKpis.forEach(function (k) {
        sheet.getRange(4, k.col, 1, 2).merge()
          .setValue(k.title)
          .setBackground(k.bg)
          .setFontColor(k.fg)
          .setFontFamily(T.FONT_FAMILY)
          .setFontSize(9)
          .setFontWeight('bold')
          .setHorizontalAlignment('center')
          .setVerticalAlignment('middle');

        const valCell = sheet.getRange(5, k.col, 1, 2).merge()
          .setFormula(k.formula)
          .setBackground(k.bg)
          .setFontColor(k.fg)
          .setFontFamily(T.FONT_FAMILY)
          .setFontSize(16)
          .setFontWeight('bold')
          .setHorizontalAlignment('center')
          .setVerticalAlignment('middle');
        if (k.format) valCell.setNumberFormat(k.format);

        sheet.getRange(4, k.col, 2, 2)
          .setBorder(true, true, true, true, false, false, T.BORDER, SpreadsheetApp.BorderStyle.SOLID);
      });

      const summaryHeaders = [
        'Team Member',
        'Assignee Email',
        'Pending / Due',
        'Overdue',
        'Escalated',
        'Manager Ack\'d',
        'Completed (Total)',
        'Completion %',
        'Attention Needed'
      ];
      styleTableHeader(sheet, Config.LAYOUT.DASHBOARD_SUMMARY_HEADER_ROW, summaryHeaders, T.INDIGO);

      // Team Summary Rows (Rows 8..11 linked dynamically to Task Master rows 5..8)
      const summaryFormulas = [];
      for (let i = 0; i < 4; i++) {
        const masterRow = Config.LAYOUT.MASTER_DATA_START_ROW + i;
        const dashRow = Config.LAYOUT.DASHBOARD_SUMMARY_START_ROW + i;
        summaryFormulas.push([
          "='Task Master'!C" + masterRow,
          "='Task Master'!D" + masterRow,
          '=COUNTIFS(\'Pending Tasks\'!$D$8:$D, A' + dashRow + ', \'Pending Tasks\'!$H$8:$H, "Due Today")+COUNTIFS(\'Pending Tasks\'!$D$8:$D, A' + dashRow + ', \'Pending Tasks\'!$H$8:$H, "Pending")',
          '=COUNTIFS(\'Pending Tasks\'!$D$8:$D, A' + dashRow + ', \'Pending Tasks\'!$H$8:$H, "Overdue")',
          '=COUNTIFS(\'Pending Tasks\'!$D$8:$D, A' + dashRow + ', \'Pending Tasks\'!$H$8:$H, "Escalated")',
          '=COUNTIFS(\'Pending Tasks\'!$D$8:$D, A' + dashRow + ', \'Pending Tasks\'!$P$8:$P, TRUE)',
          '=COUNTIF(\'Completion Log\'!$E$5:$E, A' + dashRow + ')',
          '=IFERROR(G' + dashRow + '/(G' + dashRow + '+C' + dashRow + '+D' + dashRow + '+E' + dashRow + '),0)',
          '=IF((D' + dashRow + '+E' + dashRow + ')>0, "Action Needed", "On Track")'
        ]);
      }

      const summaryRange = sheet.getRange(Config.LAYOUT.DASHBOARD_SUMMARY_START_ROW, 1, 4, 9);
      summaryRange.setFormulas(summaryFormulas)
        .setFontFamily(T.FONT_FAMILY)
        .setFontSize(10)
        .setVerticalAlignment('middle');
      sheet.getRange(Config.LAYOUT.DASHBOARD_SUMMARY_START_ROW, 3, 4, 5).setHorizontalAlignment('center');
      sheet.getRange(Config.LAYOUT.DASHBOARD_SUMMARY_START_ROW, 8, 4, 1).setNumberFormat('0.0%').setHorizontalAlignment('center');
      sheet.getRange(Config.LAYOUT.DASHBOARD_SUMMARY_HEADER_ROW, 1, 5, 9)
        .setBorder(true, true, true, true, true, true, T.BORDER, SpreadsheetApp.BorderStyle.SOLID);

      // Attention Queue Header (Rows 14-15)
      sheet.setRowHeight(13, 12);
      sheet.getRange(14, 1, 1, queueHeaders.length).merge()
        .setValue('OVERDUE, ALERTED & ESCALATED ITEMS REQUIRING MANAGER ATTENTION')
        .setBackground('#F1F5F9')
        .setFontColor(T.NAVY)
        .setFontFamily(T.FONT_FAMILY)
        .setFontSize(10)
        .setFontWeight('bold')
        .setVerticalAlignment('middle');
      sheet.setRowHeight(14, 26);

      styleTableHeader(sheet, Config.LAYOUT.DASHBOARD_QUEUE_HEADER_ROW, queueHeaders, T.INDIGO);
      sheet.setFrozenRows(0);

      applyAlternatingBanding(sheet, Config.LAYOUT.DASHBOARD_QUEUE_START_ROW, 100, queueHeaders.length);
      sheet.getRange(Config.LAYOUT.DASHBOARD_QUEUE_START_ROW, 11, 100, 2).setBackground('#F0FDFA');
      sheet.getRange(Config.LAYOUT.DASHBOARD_QUEUE_START_ROW, 1, 100, queueHeaders.length)
        .setFontFamily(T.FONT_FAMILY)
        .setFontSize(10)
        .setVerticalAlignment('middle');

      const widths = [145, 78, 200, 120, 115, 100, 80, 110, 165, 105, 105, 220, 150];
      widths.forEach(function (w, i) { sheet.setColumnWidth(i + 1, w); });

      applyStatusConditionalFormatting(sheet, 'H16:H200', 'I16:I200');
      const extraRules = sheet.getConditionalFormatRules();
      extraRules.push(
        SpreadsheetApp.newConditionalFormatRule()
          .whenTextEqualTo('Action Needed')
          .setBackground(T.RED_BG).setFontColor(T.RED_FG).setBold(true)
          .setRanges([sheet.getRange('I8:I11')])
          .build(),
        SpreadsheetApp.newConditionalFormatRule()
          .whenTextEqualTo('On Track')
          .setBackground(T.GREEN_BG).setFontColor(T.GREEN_FG).setBold(true)
          .setRanges([sheet.getRange('I8:I11')])
          .build()
      );
      sheet.setConditionalFormatRules(extraRules);

      addEmployeeStatusChart(sheet);
      protectWarningRange(sheet.getRange('A4:M15'), 'Dashboard KPIs, team formulas, and queue headers');
    }
  }

  function setupLogSheet(sheet, title, subtitle, accentColor, headers, widths, resetExisting) {
    if (resetExisting || sheet.getLastRow() === 0) {
      styleBanner(sheet, headers.length, accentColor, title, subtitle);
      styleTableHeader(sheet, Config.LAYOUT.LOG_HEADER_ROW, headers, T.INDIGO);
      applyAlternatingBanding(sheet, Config.LAYOUT.LOG_DATA_START_ROW, 200, headers.length);
      sheet.getRange(Config.LAYOUT.LOG_DATA_START_ROW, 1, 200, headers.length)
        .setFontFamily(T.FONT_FAMILY)
        .setFontSize(10)
        .setVerticalAlignment('middle');
      widths.forEach(function (w, i) { sheet.setColumnWidth(i + 1, w); });
      protectWarningRange(sheet.getRange(Config.LAYOUT.LOG_HEADER_ROW, 1, 1, headers.length), 'Audit log header');
    }
  }

  function applyStatusConditionalFormatting(sheet, statusRangeA1, alertRangeA1) {
    const statusRange = sheet.getRange(statusRangeA1);
    const alertRange = sheet.getRange(alertRangeA1);

    const rules = [
      SpreadsheetApp.newConditionalFormatRule()
        .whenTextEqualTo(Config.STATUS.COMPLETED)
        .setBackground(T.GREEN_BG).setFontColor(T.GREEN_FG).setBold(true)
        .setRanges([statusRange]).build(),
      SpreadsheetApp.newConditionalFormatRule()
        .whenTextEqualTo(Config.STATUS.DUE_TODAY)
        .setBackground(T.YELLOW_BG).setFontColor(T.YELLOW_FG).setBold(true)
        .setRanges([statusRange]).build(),
      SpreadsheetApp.newConditionalFormatRule()
        .whenTextEqualTo(Config.STATUS.PENDING)
        .setBackground(T.YELLOW_BG).setFontColor(T.YELLOW_FG)
        .setRanges([statusRange]).build(),
      SpreadsheetApp.newConditionalFormatRule()
        .whenTextEqualTo(Config.STATUS.OVERDUE)
        .setBackground(T.RED_BG).setFontColor(T.RED_FG).setBold(true)
        .setRanges([statusRange]).build(),
      SpreadsheetApp.newConditionalFormatRule()
        .whenTextEqualTo(Config.STATUS.ESCALATED)
        .setBackground(T.ORANGE_BG).setFontColor(T.ORANGE_FG).setBold(true)
        .setRanges([statusRange]).build(),
      SpreadsheetApp.newConditionalFormatRule()
        .whenTextEqualTo(Config.ALERT_STATUS.MANAGER_ACKED)
        .setBackground(T.GREEN_BG).setFontColor(T.GREEN_FG).setBold(true)
        .setRanges([alertRange]).build(),
      SpreadsheetApp.newConditionalFormatRule()
        .whenTextEqualTo(Config.ALERT_STATUS.MANAGER_ALERTED)
        .setBackground(T.RED_BG).setFontColor(T.RED_FG).setBold(true)
        .setRanges([alertRange]).build(),
      SpreadsheetApp.newConditionalFormatRule()
        .whenTextEqualTo(Config.ALERT_STATUS.ESCALATED)
        .setBackground(T.ORANGE_BG).setFontColor(T.ORANGE_FG).setBold(true)
        .setRanges([alertRange]).build()
    ];

    sheet.setConditionalFormatRules(rules);
  }

  function applyAlternatingBanding(sheet, startRow, numRows, numCols) {
    const range = sheet.getRange(startRow, 1, numRows, numCols);
    if (typeof range.applyRowBanding === 'function' && typeof SpreadsheetApp.BandingTheme !== 'undefined') {
      range.applyRowBanding(SpreadsheetApp.BandingTheme.LIGHT_GREY, false, false);
    }
  }

  function protectWarningRange(range, description) {
    if (typeof range.protect === 'function') {
      const protection = range.protect();
      protection.setDescription(description);
      protection.setWarningOnly(true);
    }
  }

  function removeExistingBandings(sheet) {
    if (typeof sheet.getBandings === 'function') {
      sheet.getBandings().forEach(function (b) {
        b.remove();
      });
    }
  }

  function removeExistingProtections(sheet) {
    if (typeof sheet.getProtections === 'function' && typeof SpreadsheetApp.ProtectionType !== 'undefined') {
      sheet.getProtections(SpreadsheetApp.ProtectionType.RANGE).forEach(function (p) {
        p.remove();
      });
    }
  }

  function removeExistingCharts(sheet) {
    if (typeof sheet.getCharts === 'function') {
      sheet.getCharts().forEach(function (c) {
        sheet.removeChart(c);
      });
    }
  }

  function addEmployeeStatusChart(sheet) {
    if (typeof sheet.newChart !== 'function' || typeof Charts === 'undefined') return;
    const chart = sheet.newChart()
      .setChartType(Charts.ChartType.COLUMN)
      .addRange(sheet.getRange('A7:A11'))
      .addRange(sheet.getRange('C7:E11'))
      .addRange(sheet.getRange('G7:G11'))
      .setNumHeaders(1)
      .setMergeStrategy(Charts.ChartMergeStrategy.MERGE_COLUMNS)
      .setOption('title', 'Employee-Wise Task Status')
      .setOption('legend', { position: 'bottom' })
      .setOption('colors', ['#EAB308', '#DC2626', '#EA580C', '#16A34A'])
      .setPosition(4, 14, 16, 0)
      .build();
    sheet.insertChart(chart);
  }

  return {
    initializeWorkbook,
    resetRuntimeStateForTest
  };
})();
