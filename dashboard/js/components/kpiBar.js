/**
 * Renders the top KPI summary cards and current SLA stage timeline indicator.
 */
window.KpiBarComponent = (function () {
  function render(container, state) {
    if (!container) return;
    const rows = state.pendingRows || [];
    const totalActive = rows.length;
    const dueToday = rows.filter(function (r) { return r['Status'] === Config.STATUS.DUE_TODAY; }).length;
    const overdue = rows.filter(function (r) { return r['Status'] === Config.STATUS.OVERDUE; }).length;
    const escalated = rows.filter(function (r) { return r['Status'] === Config.STATUS.ESCALATED; }).length;
    const completed = rows.filter(function (r) { return r['Status'] === Config.STATUS.COMPLETED; }).length;
    const totalLogged = (state.completionRows || []).length;
    const emailsCount = (state.emails || []).length;

    const cards = [
      { label: 'Active Queue', value: totalActive, tone: 'indigo' },
      { label: 'Due Today', value: dueToday, tone: 'blue' },
      { label: 'Overdue', value: overdue, tone: 'amber' },
      { label: 'Escalated', value: escalated, tone: 'red' },
      { label: 'Logged Completions', value: totalLogged, tone: 'green' },
      { label: 'Dispatched Emails', value: emailsCount, tone: 'teal' }
    ];

    container.innerHTML = cards.map(function (c) {
      return (
        '<div class="kpi-card kpi-' + c.tone + '">' +
          '<div class="kpi-label">' + escapeHtml(c.label) + '</div>' +
          '<div class="kpi-value">' + c.value + '</div>' +
        '</div>'
      );
    }).join('');
  }

  function escapeHtml(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  return { render: render };
})();
