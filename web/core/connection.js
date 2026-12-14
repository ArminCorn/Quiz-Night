// WebSocket connection to the server, with automatic reconnect.
//
// After every change the server sends the complete state (view) for the
// respective role. The windows keep no game state themselves.

export function connect(role, { onState, onError, onStatus, onSettings, onCheck } = {}) {
  let ws = null;
  let attempt = 0;

  function open() {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    ws = new WebSocket(`${proto}://${location.host}/ws`);

    ws.addEventListener('open', () => {
      attempt = 0;
      ws.send(JSON.stringify({ t: 'hello', role }));
      onStatus?.(true);
    });

    ws.addEventListener('message', (event) => {
      let msg;
      try {
        msg = JSON.parse(event.data);
      } catch {
        return;
      }
      if (msg.t === 'state') onState?.(msg);
      else if (msg.t === 'settings') onSettings?.(msg);
      else if (msg.t === 'check') onCheck?.(msg);
      else if (msg.t === 'error') onError?.(msg.message);
    });

    ws.addEventListener('close', () => {
      onStatus?.(false);
      const delay = Math.min(250 * 2 ** attempt, 3000);
      attempt += 1;
      setTimeout(open, delay);
    });
  }

  open();

  return {
    /** Send a raw message (e.g. { t: 'settings', … }). */
    raw(message) {
      if (ws?.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(message));
        return true;
      }
      onError?.('No connection to the server.');
      return false;
    },
    /** Send an action to the server. scope: 'core' | 'format' */
    send(scope, name, payload = {}) {
      if (ws?.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ t: 'action', scope, name, payload }));
        return true;
      }
      onError?.('No connection to the server.');
      return false;
    },
  };
}
