/**
 * Web App HTTP handler for:
 * 1) 1-Click Manager Acknowledgement links embedded in Manager Alert emails (?action=ack)
 * 2) 1-Click Daily Check-In mobile view for WhatsApp daily updates (?action=checkin)
 */
const WebAppHandler = (function () {
  function handleGet(e) {
    const params = (e && e.parameter) || {};
    const action = String(params.action || 'checkin').toLowerCase();

    if (action === 'ack') {
      return renderAckResponse(params);
    }
    return renderDailyCheckInPage(params);
  }

  function renderAckResponse(params) {
    const cycleId = String(params.cycleId || '').trim();
    const token = String(params.token || '').trim();
    const template = HtmlService.createTemplateFromFile('AckPage');

    if (!cycleId || !EscalationService.verifyAckToken(cycleId, token)) {
      template.ok = false;
      template.heading = 'Invalid or Expired Acknowledgement Link';
      template.message = 'The verification token could not be validated. Please acknowledge directly in the Manager Dashboard sheet.';
      template.details = cycleId ? 'Cycle ID: ' + cycleId : '';
      template.sheetUrl = getSheetUrl();
      return template.evaluate().setTitle('Allo Ops — Manager Acknowledgement');
    }

    const result = EscalationService.acknowledgeCycle(cycleId, 'Operations Manager (Email Link)', 'Acknowledged via 1-Click Email');
    if (!result.ok) {
      template.ok = false;
      template.heading = 'Cycle Not Found';
      template.message = result.error || 'Unable to locate this cycle.';
      template.details = 'Cycle ID: ' + cycleId;
      template.sheetUrl = getSheetUrl();
      return template.evaluate().setTitle('Allo Ops — Manager Acknowledgement');
    }

    template.ok = true;
    template.heading = result.alreadyAcknowledged ? 'Already Acknowledged' : 'Acknowledgement Recorded';
    template.message = result.alreadyAcknowledged
      ? 'This task alert was already acknowledged earlier.'
      : 'Thank you. Your review has been logged in the Manager Dashboard and Escalation Log.';
    template.details = result.taskName + ' (' + result.cycleId + ') • ' + result.acknowledgedAt;
    template.sheetUrl = getSheetUrl();
    return template.evaluate().setTitle('Allo Ops — Manager Acknowledgement');
  }

  function renderDailyCheckInPage(params) {
    const template = HtmlService.createTemplateFromFile('DailyCheckIn');
    template.preselectedTaskId = String(params.taskId || '').trim();
    template.tasksJson = JSON.stringify(TaskService.getOpenDailyTasks());
    template.sheetUrl = getSheetUrl();
    return template.evaluate()
      .setTitle('Allo Ops — Daily Update Check-In')
      .addMetaTag('viewport', 'width=device-width, initial-scale=1');
  }

  function submitDailyCheckIn(cycleId, summaryNote) {
    const proof = String(summaryNote || '').trim() || 'WhatsApp group update confirmed (1-Click Check-In)';
    return TaskService.completeTaskByCycleId(cycleId, proof, null, '1-Click Daily Check-In');
  }

  function getSheetUrl() {
    try {
      return SheetRepository.getSpreadsheet().getUrl();
    } catch (e) {
      return '';
    }
  }

  return {
    handleGet,
    submitDailyCheckIn
  };
})();

function doGet(e) {
  return WebAppHandler.handleGet(e);
}

function submitDailyCheckIn(cycleId, summaryNote) {
  return WebAppHandler.submitDailyCheckIn(cycleId, summaryNote);
}
