/**
 * Coordinates the interactive Operations Dashboard against the production .gs services.
 */
window.DashboardApp = (function () {
  const state = {
    employeeFilter: 'ALL',
    activeTab: 'overview',
    lastTestSummary: null,
    bannerNotice: null
  };

  function boot() {
    initializeFreshDemo();
    bindGlobalControls();
    renderAll();
  }

  function initializeFreshDemo() {
    GasRuntime.resetWorkbookStore();
    AppClock.set(new Date(2026, 11, 1, 10, 0, 0)); // Tue Dec 1, 2026 10:00 AM
    SetupService.initializeWorkbook(true);

    // Configure demo Gmail recipients and Web App URL for live email previews
    SheetRepository.setSetting('MANAGER_EMAIL', 'manager@gmail.com');
    SheetRepository.setSetting('LEADERSHIP_EMAIL', 'leadership@gmail.com');
    SheetRepository.setSetting('WEB_APP_URL', 'https://ops.example.local/exec');
    SheetRepository.setSetting('EMAIL_NOTIFICATIONS_ENABLED', 'TRUE');

    // Align Task Master anchor dates to simulated start date 2026-12-01
    const masterTable = SheetRepository.readTable(Config.SHEETS.TASK_MASTER, Config.LAYOUT.MASTER_HEADER_ROW);
    masterTable.rows.forEach(function (r) {
      SheetRepository.updateRowFields(Config.SHEETS.TASK_MASTER, Config.LAYOUT.MASTER_HEADER_ROW, r._rowNumber, {
        'Start Date': '2026-12-01',
        'Next Due Date': '2026-12-01'
      });
    });

    // Clear initial wall-clock rows and sync for simulated clock
    const pendingSheet = SheetRepository.getSheet(Config.SHEETS.PENDING_TASKS);
    const lastRow = pendingSheet.getLastRow();
    if (lastRow >= Config.LAYOUT.PENDING_DATA_START_ROW) {
      pendingSheet.getRange(
        Config.LAYOUT.PENDING_DATA_START_ROW,
        1,
        lastRow - Config.LAYOUT.PENDING_DATA_START_ROW + 1,
        Config.HEADERS.PENDING_TASKS.length
      ).clearContent();
    }
    CycleService.syncCycles(AppClock.now());
  }

  function readSnapshot() {
    return {
      employeeFilter: state.employeeFilter,
      pendingRows: SheetRepository.readTable(Config.SHEETS.PENDING_TASKS, Config.LAYOUT.PENDING_HEADER_ROW).rows,
      managerQueueRows: SheetRepository.readTable(Config.SHEETS.MANAGER_DASHBOARD, Config.LAYOUT.DASHBOARD_QUEUE_HEADER_ROW).rows,
      masterRows: SheetRepository.readTable(Config.SHEETS.TASK_MASTER, Config.LAYOUT.MASTER_HEADER_ROW).rows,
      completionRows: SheetRepository.readTable(Config.SHEETS.COMPLETION_LOG, Config.LAYOUT.LOG_HEADER_ROW).rows,
      escalationRows: SheetRepository.readTable(Config.SHEETS.ESCALATION_LOG, Config.LAYOUT.LOG_HEADER_ROW).rows,
      emails: GasRuntime.getEmails()
    };
  }

  function showNotice(type, text) {
    state.bannerNotice = { type: type, text: text };
    renderNotice();
  }

  function renderNotice() {
    const el = document.getElementById('actionToast');
    if (!el) return;
    if (!state.bannerNotice) {
      el.style.display = 'none';
      return;
    }
    el.style.display = 'flex';
    el.className = 'toast-banner toast-' + state.bannerNotice.type;
    el.querySelector('.toast-text').textContent = state.bannerNotice.text;
  }

  function renderClock() {
    const el = document.getElementById('simClockValue');
    if (!el) return;
    const now = AppClock.now();
    const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    el.textContent = dayNames[now.getDay()] + ', ' + Utilities.formatDate(now, 'Asia/Kolkata', 'yyyy-MM-dd HH:mm');
  }

  function renderAll() {
    const snap = readSnapshot();
    renderClock();
    renderNotice();

    KpiBarComponent.render(document.getElementById('kpiContainer'), snap);

    PendingViewComponent.render(document.getElementById('pendingContainer'), snap, {
      onEmployeeFilterChange: function (emp) {
        state.employeeFilter = emp;
        renderAll();
      },
      onCompleteTask: handleCompleteTask
    });

    ManagerViewComponent.render(document.getElementById('managerContainer'), snap, {
      onAcknowledge: handleAcknowledge
    });

    LogsAndMasterViewComponent.renderMaster(document.getElementById('masterContainer'), snap);
    LogsAndMasterViewComponent.renderLogsAndEmails(document.getElementById('logsContainer'), snap, {
      onPreviewEmail: function (mailId) {
        const email = snap.emails.find(function (m) { return m.id === mailId; });
        EmailPreviewModal.open(email, handleEmailAckClick);
      }
    });
    LogsAndMasterViewComponent.renderTestResults(document.getElementById('testsContainer'), state.lastTestSummary, {
      onRunAllTests: handleRunTests
    });

    updateTabVisibility();
  }

  function updateTabVisibility() {
    document.querySelectorAll('.tab-btn').forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-tab') === state.activeTab);
    });
    document.querySelectorAll('.tab-panel').forEach(function (panel) {
      const key = panel.getAttribute('data-panel');
      const show = state.activeTab === 'overview'
        ? (key === 'pending' || key === 'manager' || key === 'logs')
        : key === state.activeTab;
      panel.style.display = show ? 'block' : 'none';
    });
  }

  function handleCompleteTask(cycleId, proofText, assignee) {
    const res = TaskService.completeTaskByCycleId(
      cycleId,
      proofText,
      assignee,
      'Dashboard Single-Point View',
      AppClock.now()
    );
    if (!res.ok) {
      showNotice('err', res.message || res.error || 'Could not complete task.');
    } else if (res.alreadyCompleted) {
      showNotice('info', 'Cycle ' + cycleId + ' is already completed (duplicate prevented).');
    } else {
      showNotice('ok', 'Completed "' + res.taskName + '" (' + res.proofValue + '). Next cycle scheduled for ' + res.nextDueDate + '.');
    }
    renderAll();
  }

  function handleAcknowledge(cycleId) {
    const res = EscalationService.acknowledgeCycle(cycleId, 'Operations Manager', 'Acknowledged in Manager Dashboard', AppClock.now());
    if (res.ok) {
      showNotice('ok', 'Manager review acknowledged for "' + res.taskName + '" at ' + res.acknowledgedAt + '.');
    } else {
      showNotice('err', res.error || 'Acknowledge failed.');
    }
    renderAll();
  }

  function handleEmailAckClick(cycleId, token) {
    if (!EscalationService.verifyAckToken(cycleId, token)) {
      showNotice('err', 'Invalid HMAC acknowledgement token.');
      return;
    }
    const res = EscalationService.acknowledgeCycle(cycleId, 'Operations Manager (Email Link)', '1-Click Email Ack', AppClock.now());
    if (res.ok) {
      showNotice('ok', '1-Click Email Ack recorded for "' + res.taskName + '".');
    }
    renderAll();
  }

  function advanceAndEvaluate(hours, days) {
    if (hours) AppClock.addHours(hours);
    if (days) AppClock.addDays(days);
    const syncRes = CycleService.syncCycles(AppClock.now());
    const slaRes = EscalationService.evaluateSLAs(AppClock.now());
    showNotice(
      'info',
      'Clock: ' + Utilities.formatDate(AppClock.now(), 'Asia/Kolkata', 'yyyy-MM-dd HH:mm') +
      ' | Spawned: ' + syncRes.spawnedCount +
      ' | Manager Alerts: ' + slaRes.managerAlertsTriggered +
      ' | Leadership Escalations: ' + slaRes.leadershipEscalationsTriggered
    );
    renderAll();
  }

  function handleRunTests() {
    state.lastTestSummary = TestSuite.runAllTests();
    // Re-align demo clock & anchor dates cleanly after TestSuite restores workbook
    initializeFreshDemo();
    showNotice('ok', 'Verification complete: ' + state.lastTestSummary.passed + '/' + state.lastTestSummary.total + ' tests passed.');
    state.activeTab = 'tests';
    renderAll();
  }

  function bindGlobalControls() {
    document.querySelectorAll('.tab-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.activeTab = btn.getAttribute('data-tab');
        updateTabVisibility();
      });
    });

    document.getElementById('btnAdd1h').addEventListener('click', function () { advanceAndEvaluate(1, 0); });
    document.getElementById('btnAdd4h').addEventListener('click', function () { advanceAndEvaluate(4, 0); });
    document.getElementById('btnAdd1d').addEventListener('click', function () { advanceAndEvaluate(0, 1); });
    document.getElementById('btnAdd7d').addEventListener('click', function () { advanceAndEvaluate(0, 7); });
    document.getElementById('btnRunSla').addEventListener('click', function () { advanceAndEvaluate(0, 0); });
    document.getElementById('btnResetDemo').addEventListener('click', function () {
      state.lastTestSummary = null;
      initializeFreshDemo();
      showNotice('info', 'Demo workbook reset to Tue 2026-12-01 10:00 (4 active cycles ready).');
      renderAll();
    });

    const closeBtn = document.getElementById('closeEmailModal');
    if (closeBtn) closeBtn.addEventListener('click', EmailPreviewModal.close);
    const modal = document.getElementById('emailModal');
    if (modal) {
      modal.addEventListener('click', function (e) {
        if (e.target === modal) EmailPreviewModal.close();
      });
    }

    const closeToast = document.getElementById('closeToast');
    if (closeToast) {
      closeToast.addEventListener('click', function () {
        state.bannerNotice = null;
        renderNotice();
      });
    }
  }

  return { boot: boot };
})();

document.addEventListener('DOMContentLoaded', function () {
  DashboardApp.boot();
});
