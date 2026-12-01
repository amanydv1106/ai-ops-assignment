/**
 * Renders Task Master (recurring schedules), Completion Log, Escalation Log,
 * Email Outbox list, and Automated 8-Test Verification Results.
 */
window.LogsAndMasterViewComponent = (function () {
  function renderMaster(container, state) {
    if (!container) return;
    const rows = state.masterRows || [];
    const body = rows.map(function (t) {
      return (
        '<tr>' +
          '<td class="mono muted">' + escapeHtml(t['Task ID']) + '</td>' +
          '<td><strong>' + escapeHtml(t['Task Name']) + '</strong></td>' +
          '<td>' + escapeHtml(t['Assigned To']) + '</td>' +
          '<td><span class="chip">' + escapeHtml(t['Frequency']) + '</span></td>' +
          '<td class="mono">' + escapeHtml(t['Due Time']) + '</td>' +
          '<td>' + escapeHtml(t['Proof Type']) + '</td>' +
          '<td class="mono"><strong>' + escapeHtml(formatDateStr(t['Next Due Date'])) + '</strong></td>' +
          '<td class="mono muted">' + escapeHtml(t['Last Completed At'] || '—') + '</td>' +
          '<td>' + escapeHtml(t['Last Proof / Ticket ID'] || '—') + '</td>' +
          '<td class="mono">' + escapeHtml(t['Alert Delay (Hrs)']) + 'h / ' + escapeHtml(t['Escalation Delay (Hrs)']) + 'h</td>' +
        '</tr>'
      );
    }).join('');

    container.innerHTML =
      '<div class="panel-header"><div><h2>Recurring Task Master</h2></div></div>' +
      '<div class="table-wrap"><table>' +
        '<thead><tr><th>ID</th><th>Task Name</th><th>Owner</th><th>Frequency</th><th>Cutoff</th><th>Proof</th><th>Next Due Date</th><th>Last Completed</th><th>Last Proof</th><th>Alert / Esc SLA</th></tr></thead>' +
        '<tbody>' + body + '</tbody>' +
      '</table></div>';
  }

  function renderLogsAndEmails(container, state, handlers) {
    if (!container) return;
    const compRows = (state.completionRows || []).slice().reverse();
    const escRows = (state.escalationRows || []).slice().reverse();
    const emails = state.emails || [];

    const compHtml = compRows.length === 0
      ? '<tr><td colspan="6" class="empty-cell">No completions logged yet.</td></tr>'
      : compRows.map(function (c) {
          return (
            '<tr>' +
              '<td class="mono muted">' + escapeHtml(c['Cycle ID']) + '</td>' +
              '<td><strong>' + escapeHtml(c['Task Name']) + '</strong></td>' +
              '<td>' + escapeHtml(c['Completed By']) + '</td>' +
              '<td class="mono">' + escapeHtml(c['Completed At']) + '</td>' +
              '<td><span class="proof-val">' + escapeHtml(c['Ticket ID / Proof']) + '</span></td>' +
              '<td><span class="badge ' + (c['SLA Status'] === 'On Time' ? 'badge-green' : 'badge-amber') + '">' + escapeHtml(c['SLA Status']) + '</span></td>' +
            '</tr>'
          );
        }).join('');

    const escHtml = escRows.length === 0
      ? '<tr><td colspan="5" class="empty-cell">No alerts, acknowledgements, or escalations recorded yet.</td></tr>'
      : escRows.map(function (e) {
          const ev = e['Event Type'];
          let cls = 'badge-slate';
          if (ev === Config.EVENT_TYPE.MANAGER_ALERT) cls = 'badge-amber';
          if (ev === Config.EVENT_TYPE.LEADERSHIP_ESCALATION) cls = 'badge-red';
          if (ev === Config.EVENT_TYPE.MANAGER_ACK || ev === Config.EVENT_TYPE.RESOLVED_AFTER_ALERT) cls = 'badge-green';
          return (
            '<tr>' +
              '<td class="mono muted">' + escapeHtml(e['Timestamp']) + '</td>' +
              '<td><span class="badge ' + cls + '">' + escapeHtml(ev) + '</span></td>' +
              '<td><strong>' + escapeHtml(e['Task Name']) + '</strong> (' + escapeHtml(e['Assigned To']) + ')</td>' +
              '<td class="muted">' + escapeHtml(e['Recipients']) + '</td>' +
              '<td>' + escapeHtml(e['Details / SLA Reason']) + '</td>' +
            '</tr>'
          );
        }).join('');

    const mailHtml = emails.length === 0
      ? '<div class="empty-box">No emails dispatched yet.</div>'
      : emails.map(function (m) {
          const isEsc = m.subject.indexOf('[ESCALATION]') !== -1;
          return (
            '<div class="mail-item">' +
              '<div>' +
                '<span class="badge ' + (isEsc ? 'badge-red' : 'badge-amber') + '">' + (isEsc ? 'Leadership Escalation' : 'Manager Alert') + '</span> ' +
                '<strong>' + escapeHtml(m.subject) + '</strong>' +
                '<div class="meta-sub">To: ' + escapeHtml(m.to) + (m.cc ? ' • CC: ' + escapeHtml(m.cc) : '') + ' • ' + escapeHtml(m.sentAt) + '</div>' +
              '</div>' +
              '<button class="btn btn-outline btn-sm preview-mail-btn" data-mail-id="' + escapeAttr(m.id) + '">Inspect Email HTML</button>' +
            '</div>'
          );
        }).join('');

    container.innerHTML =
      '<div class="panel-section">' +
        '<h3>Dispatched Email Outbox (Live HTML Previews)</h3>' +
        '<div class="mail-list">' + mailHtml + '</div>' +
      '</div>' +
      '<div class="two-col" style="margin-top:20px;">' +
        '<div class="sub-card">' +
          '<h3>Completion Audit Log</h3>' +
          '<div class="table-wrap"><table>' +
            '<thead><tr><th>Cycle ID</th><th>Task</th><th>By</th><th>At</th><th>Proof</th><th>SLA</th></tr></thead>' +
            '<tbody>' + compHtml + '</tbody>' +
          '</table></div>' +
        '</div>' +
        '<div class="sub-card">' +
          '<h3>Escalation & Review Audit Log</h3>' +
          '<div class="table-wrap"><table>' +
            '<thead><tr><th>Time</th><th>Event</th><th>Task</th><th>Recipients</th><th>Details</th></tr></thead>' +
            '<tbody>' + escHtml + '</tbody>' +
          '</table></div>' +
        '</div>' +
      '</div>';

    container.querySelectorAll('.preview-mail-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        handlers.onPreviewEmail(btn.getAttribute('data-mail-id'));
      });
    });
  }

  function renderTestResults(container, summary, handlers) {
    if (!container) return;
    const header =
      '<div class="panel-header">' +
        '<div>' +
          '<h2>Verification Tests (Tests 1–8)</h2>' +
        '</div>' +
        '<button id="runTestsBtn" class="btn btn-primary">Run All 8 Verification Tests</button>' +
      '</div>';

    let body = '<div class="empty-box">Click <strong>Run All 8 Verification Tests</strong> to run.</div>';
    if (summary) {
      const rowsHtml = summary.results.map(function (r) {
        return (
          '<tr>' +
            '<td class="mono"><strong>' + escapeHtml(r.id) + '</strong></td>' +
            '<td><strong>' + escapeHtml(r.name) + '</strong></td>' +
            '<td><span class="badge ' + (r.status === 'PASS' ? 'badge-green' : 'badge-red') + '">' + escapeHtml(r.status) + '</span></td>' +
            '<td class="mono">' + r.durationMs + 'ms</td>' +
            '<td>' + escapeHtml(r.evidence) + '</td>' +
          '</tr>'
        );
      }).join('');

      body =
        '<div class="test-summary-banner">' +
          '<strong>Result: ' + summary.passed + ' / ' + summary.total + ' Tests Passed</strong>' +
        '</div>' +
        '<div class="table-wrap"><table>' +
          '<thead><tr><th>Test</th><th>Scenario</th><th>Result</th><th>Time</th><th>Observed Evidence</th></tr></thead>' +
          '<tbody>' + rowsHtml + '</tbody>' +
        '</table></div>';
    }

    container.innerHTML = header + body;
    const btn = container.querySelector('#runTestsBtn');
    if (btn) {
      btn.addEventListener('click', handlers.onRunAllTests);
    }
  }

  function formatDateStr(val) {
    if (val instanceof Date) return Utilities.formatDate(val, 'Asia/Kolkata', 'yyyy-MM-dd');
    return String(val || '').slice(0, 10);
  }

  function escapeHtml(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function escapeAttr(s) {
    return escapeHtml(s).replace(/"/g, '&quot;');
  }

  return {
    renderMaster: renderMaster,
    renderLogsAndEmails: renderLogsAndEmails,
    renderTestResults: renderTestResults
  };
})();
