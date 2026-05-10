(function () {
  var PROJECT_ID = document.currentScript.getAttribute('data-project');
  var ENDPOINT = document.currentScript.getAttribute('data-endpoint');
  if (!PROJECT_ID || !ENDPOINT) return;

  function send(data) {
    fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(
        Object.assign({ project_id: PROJECT_ID, url: location.href }, data)
      ),
    }).catch(function () {});
  }

  function sig(msg, stack) {
    return ((msg || '') + ((stack || '').split('\n')[1] || ''))
      .replace(/[^a-zA-Z0-9]/g, '')
      .slice(0, 40);
  }

  window.onerror = function (msg, src, line, col, err) {
    send({
      error_message: String(msg),
      error_stack: err ? err.stack : src + ':' + line,
      error_signature: sig(String(msg), err ? err.stack : ''),
    });
  };

  window.addEventListener('unhandledrejection', function (e) {
    var err = e.reason;
    var msg = err instanceof Error ? err.message : String(err);
    send({
      error_message: 'Unhandled rejection: ' + msg,
      error_stack: err instanceof Error ? err.stack : '',
      error_signature: sig(msg, err instanceof Error ? err.stack : ''),
    });
  });
})();
