/**
 * Renders the HTML email preview modal and intercepts 1-Click "Acknowledge" button clicks
 * inside the email so reviewers can test the full Email -> Ack flow live.
 */
window.EmailPreviewModal = (function () {
  function open(email, onAckLinkClicked) {
    const modal = document.getElementById('emailModal');
    const meta = document.getElementById('emailModalMeta');
    const frame = document.getElementById('emailModalBody');
    if (!modal || !meta || !frame || !email) return;

    meta.innerHTML =
      '<div><strong>Subject:</strong> ' + escapeHtml(email.subject) + '</div>' +
      '<div><strong>To:</strong> ' + escapeHtml(email.to) + (email.cc ? ' &nbsp;|&nbsp; <strong>CC:</strong> ' + escapeHtml(email.cc) : '') + '</div>' +
      '<div><strong>Sent:</strong> ' + escapeHtml(email.sentAt) + '</div>';

    frame.innerHTML = email.htmlBody;
    frame.querySelectorAll('a[href]').forEach(function (link) {
      link.addEventListener('click', function (e) {
        const href = link.getAttribute('href') || '';
        if (href.indexOf('action=ack') !== -1) {
          e.preventDefault();
          const qs = href.split('?')[1] || '';
          const params = new URLSearchParams(qs);
          onAckLinkClicked(params.get('cycleId'), params.get('token'));
          close();
        } else if (href.indexOf('#') === 0) {
          e.preventDefault();
          close();
        }
      });
    });

    modal.classList.add('open');
  }

  function close() {
    const modal = document.getElementById('emailModal');
    if (modal) modal.classList.remove('open');
  }

  function escapeHtml(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  return { open: open, close: close };
})();
