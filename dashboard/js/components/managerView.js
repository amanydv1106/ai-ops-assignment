/**
 * Renders the Manager Visibility Team Matrix and Overdue/Escalated Attention Queue
 * with 1-click Manager Acknowledgement controls.
 */
window.ManagerViewComponent = (function () {
  function render(container, state, handlers) {
    if (!container) return;

    const masterRows = state.masterRows || [];
    const pendingRows = state.pendingRows || [];
    const completionRows = state.completionRows || [];
    const queueRows = state.managerQueueRows || [];

    const teamMembers = [];
    const seen = {};
    masterRows.forEach(function (t) {
      const name = t['Assigned To'];
      if (name && !seen[name]) {
        seen[name] = true;
        teamMembers.push({ name: name, email: t['Assignee Email'] || '' });
      }
    });

    const teamRowsHtml = teamMembers.map(function (m) {
      const due = pendingRows.filter(function (r) { return r['Assigned To'] === m.name && r['Status'] === Config.STATUS.DUE_TODAY; }).length;
      const overdue = pendingRows.filter(function (r) { return r['Assigned To'] === m.name && r['Status'] === Config.STATUS.OVERDUE; }).length;
      const escalated = pendingRows.filter(function (r) { return r['Assigned To'] === m.name && r['Status'] === Config.STATUS.ESCALATED; }).length;
      const completed = completionRows.filter(function (r) { return r['Assigned To'] === m.name; }).length;
      const needsAttention = (overdue + escalated) > 0;

      return (
        '<tr>' +
          '<td><strong>' + escapeHtml(m.name) + '</strong></td>' +
          '<td class="muted">' + escapeHtml(m.email) + '</td>' +
          '<td class="num">' + due + '</td>' +
          '<td class="num">' + overdue + '</td>' +
          '<td class="num">' + escalated + '</td>' +
          '<td class="num">' + completed + '</td>' +
          '<td><span class="badge ' + (needsAttention ? 'badge-red' : 'badge-green') + '">' +
            (needsAttention ? 'Action Needed' : 'On Track') +
          '</span></td>' +
        '</tr>'
      );
    }).join('');

    const queueHtml = queueRows.length === 0
      ? '<tr><td colspan="7" class="empty-cell">No overdue, alerted, or escalated tasks requiring manager review right now.</td></tr>'
      : queueRows.map(function (q) {
          const isAcked = q['Manager Ack'] === true || Boolean(q['Ack Timestamp']);
          const statusCls = q['Status'] === Config.STATUS.ESCALATED ? 'badge-red' : 'badge-amber';

          return (
            '<tr>' +
              '<td class="mono muted">' + escapeHtml(q['Cycle ID']) + '</td>' +
              '<td><strong>' + escapeHtml(q['Task Name']) + '</strong></td>' +
              '<td>' + escapeHtml(q['Assigned To']) + '</td>' +
              '<td class="mono">' + escapeHtml(q['Hours Overdue']) + 'h</td>' +
              '<td><span class="badge ' + statusCls + '">' + escapeHtml(q['Status']) + '</span></td>' +
              '<td>' + escapeHtml(q['Alert / Ack Status']) + '</td>' +
              '<td>' +
                (isAcked
                  ? '<span class="badge badge-green">Ack\'d • ' + escapeHtml(q['Ack Timestamp']) + '</span>'
                  : '<button class="btn btn-teal btn-sm ack-btn" data-cycle-id="' + escapeAttr(q['Cycle ID']) + '">Acknowledge Review</button>') +
              '</td>' +
            '</tr>'
          );
        }).join('');

    container.innerHTML =
      '<div class="two-col">' +
        '<div class="sub-card">' +
          '<h3>Team Workload &amp; SLA Status</h3>' +
          '<div class="table-wrap">' +
            '<table>' +
              '<thead><tr><th>Member</th><th>Email</th><th class="num">Due</th><th class="num">Overdue</th><th class="num">Escalated</th><th class="num">Completed</th><th>State</th></tr></thead>' +
              '<tbody>' + teamRowsHtml + '</tbody>' +
            '</table>' +
          '</div>' +
        '</div>' +
        '<div class="sub-card">' +
          '<h3>Manager Attention Queue</h3>' +
          '<div class="table-wrap">' +
            '<table>' +
              '<thead><tr><th>Cycle ID</th><th>Task</th><th>Owner</th><th>Overdue</th><th>Status</th><th>Alert State</th><th>Manager Review</th></tr></thead>' +
              '<tbody>' + queueHtml + '</tbody>' +
            '</table>' +
          '</div>' +
        '</div>' +
      '</div>';

    container.querySelectorAll('.ack-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        handlers.onAcknowledge(btn.getAttribute('data-cycle-id'));
      });
    });
  }

  function escapeHtml(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function escapeAttr(s) {
    return escapeHtml(s).replace(/"/g, '&quot;');
  }

  return { render: render };
})();
