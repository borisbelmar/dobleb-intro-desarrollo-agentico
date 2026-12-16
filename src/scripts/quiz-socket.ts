import type { ClientMsg, ServerMsg } from '../quiz/protocol';

/** WebSocket a /ws con reconexión. Al volver a la pestaña (celular que despierta) reconecta sin esperar. */
export function connectQuiz(on: { open: () => void; message: (m: ServerMsg) => void; status?: (up: boolean) => void }) {
  const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
  let ws: WebSocket;
  let delay = 500;
  let timer: number | undefined;

  const open = () => {
    clearTimeout(timer);
    ws = new WebSocket(url);
    ws.onopen = () => {
      delay = 500;
      on.status?.(true);
      on.open();
    };
    ws.onmessage = (e) => on.message(JSON.parse(e.data));
    ws.onclose = () => {
      on.status?.(false);
      timer = window.setTimeout(open, delay);
      delay = Math.min(delay * 2, 5000);
    };
  };
  addEventListener('visibilitychange', () => {
    if (!document.hidden && ws.readyState === WebSocket.CLOSED) open();
  });
  open();

  return {
    send(m: ClientMsg) {
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m));
    },
  };
}
