/**
 * Renders the Employee Single-Point Pending Tasks view with employee filter,
 * inline Ticket ID submission, and 1-Click Daily WhatsApp Check-In controls.
 */
window.PendingViewComponent = (function () {
  function render(container, state, handlers) {
    if (!container) return;

    const filter = state.employeeFilter || 'ALL';
    const allRows = state.pendingRows || [];
    const employees = ['ALL'].concat(
      Array.from(new Set((state.masterRows || []).map(function (t) { return t['Assigned To']; }).filter(Boolean)))
    );

    const visibleRows = filter === 'ALL'
      ? allRows
      : allRows.filter(function (r) { return r['Assigned To'] === filter; });

    const filterOptions = employees.map(function (emp) {
      const label = emp === 'ALL' ? 'All Team Members' : emp;
      const selected = emp === filter ? ' selected' : '';
      return '<option value="' + escapeAttr(emp) + '"' + selected + '>' + escapeHtml(label) + '</option>';
    }).join('');

    const rowsHtml = visibleRows.length === 0
      ? '<tr><td colspan="9" class="empty-cell">No tasks in the active queue for this filter.</td></tr>'
      : visibleRows.map(function (r) {
          const isCompleted = r['Status'] === Config.STATUS.COMPLETED;
          const isTicket = r['Required Proof'] === Config.PROOF_TYPE.TICKET_ID;
          const statusClass = statusBadgeClass(r['Status']);
          const alertClass = alertBadgeClass(r['Alert / Ack Status']);

          let actionCell = '';
          if (isCompleted) {
            actionCell =
              '<div class="done-proof">' +
                '<span class="proof-val">' + escapeHtml(r['Ticket ID / Proof']) + '</span>' +
                '<span class="meta-sub">' + escapeHtml(r['Completed By'] + ' • ' + r['Completed At']) + '</span>' +
              '</div>';
          } else if (isTicket) {
            actionCell =
              '<form class="inline-complete-form" data-cycle-id="' + escapeAttr(r['Cycle ID']) + '" data-assignee="' + escapeAttr(r['Assigned To']) + '">' +
                '<input type="text" class="ticket-input" placeholder="Enter Ticket ID (e.g. TKT-1042)" required minlength="2" />' +
                '<button type="submit" class="btn btn-primary btn-sm">Complete</button>' +
              '</form>';
          } else {
            actionCell =
              '<form class="inline-complete-form" data-cycle-id="' + escapeAttr(r['Cycle ID']) + '" data-assignee="' + escapeAttr(r['Assigned To']) + '">' +
                '<input type="text" class="ticket-input" placeholder="Optional WA summary (or 1-click)" />' +
                '<button type="submit" class="btn btn-teal btn-sm">1-Click WA Done</button>' +
              '</form>';
          }

          return (
            '<tr>' +
              '<td class="mono muted">' + escapeHtml(r['Cycle ID']) + '</td>' +
              '<td><div class="task-title">' + escapeHtml(r['Task Name']) + '</div></td>' +
              '<td>' + escapeHtml(r['Assigned To']) + '</td>' +
              '<td><span class="chip">' + escapeHtml(r['Frequency']) + '</span></td>' +
              '<td class="mono">' + escapeHtml(formatDateStr(r['Due Date']) + ' ' + r['Due Time']) + '</td>' +
              '<td><span class="badge ' + statusClass + '">' + escapeHtml(r['Status']) + '</span></td>' +
              '<td>' + escapeHtml(r['Required Proof']) + '</td>' +
              '<td>' + actionCell + '</td>' +
              '<td><span class="badge ' + alertClass + '">' + escapeHtml(r['Alert / Ack Status']) + '</span></td>' +
            '</tr>'
          );
        }).join('');

    container.innerHTML =
      '<div class="panel-header">' +
        '<div>' +
          '<h2>Pending Tasks</h2>' +
        '</div>' +
        '<div class="panel-controls">' +
          '<label class="inline-label">Filter Employee:' +
            '<select id="employeeFilterSelect" class="select-input">' + filterOptions + '</select>' +
          '</label>' +
        '</div>' +
      '</div>' +
      '<div class="table-wrap">' +
        '<table>' +
          '<thead>' +
            '<tr>' +
              '<th>Cycle ID</th>' +
              '<th>Task</th>' +
              '<th>Assigned To</th>' +
              '<th>Frequency</th>' +
              '<th>Due Cutoff</th>' +
              '<th>Status</th>' +
              '<th>Required Proof</th>' +
              '<th>Single-Point Completion Input</th>' +
              '<th>Alert / Ack</th>' +
            '</tr>' +
          '</thead>' +
          '<tbody>' + rowsHtml + '</tbody>' +
        '</table>' +
      '</div>';

    const selectEl = container.querySelector('#employeeFilterSelect');
    if (selectEl) {
      selectEl.addEventListener('change', function (e) {
        handlers.onEmployeeFilterChange(e.target.value);
      });
    }

    container.querySelectorAll('.inline-complete-form').forEach(function (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        const cycleId = form.getAttribute('data-cycle-id');
        const assignee = form.getAttribute('data-assignee');
        const input = form.querySelector('.ticket-input');
        handlers.onCompleteTask(cycleId, input ? input.value : '', assignee);
      });
    });
  }

  function statusBadgeClass(status) {
    if (status === Config.STATUS.COMPLETED) return 'badge-green';
    if (status === Config.STATUS.DUE_TODAY) return 'badge-blue';
    if (status === Config.STATUS.OVERDUE) return 'badge-amber';
    if (status === Config.STATUS.ESCALATED) return 'badge-red';
    return 'badge-slate';
  }

  function alertBadgeClass(alertStatus) {
    if (alertStatus === Config.ALERT_STATUS.MANAGER_ACKED) return 'badge-green';
    if (alertStatus === Config.ALERT_STATUS.MANAGER_ALERTED) return 'badge-amber';
    if (alertStatus === Config.ALERT_STATUS.ESCALATED) return 'badge-red';
    return 'badge-slate';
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

  return { render: render };
})();
