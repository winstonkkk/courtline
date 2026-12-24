/*
 * server/services/live.js
 * Extra feature: live updates with Server-Sent Events (SSE). Every signed-in
 * browser keeps one GET /api/live connection open; when someone comments,
 * likes, books, or an admin edits data, the server pushes a small message
 * and the other browsers update without reloading.
 */
const clients = new Set();

export function addClient(req, res, user) {
  res.set({
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders();
  res.write('retry: 4000\n\n');
  const client = { res, userId: String(user._id) };
  clients.add(client);
  send(client, 'hello', { online: clients.size });
  const heartbeat = setInterval(() => res.write(': keep-alive\n\n'), 25000);
  req.on('close', () => {
    clearInterval(heartbeat);
    clients.delete(client);
  });
}

function send(client, type, data) {
  client.res.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`);
}

/** Push an event to every connected browser (optionally skipping one user). */
export function broadcast(type, data, { exceptUserId } = {}) {
  for (const client of clients) {
    if (exceptUserId && client.userId === String(exceptUserId)) continue;
    try {
      send(client, type, data);
    } catch {
      clients.delete(client);
    }
  }
}

/** Close the streams of a deleted user. */
export function disconnectUser(userId) {
  for (const client of clients) {
    if (client.userId === String(userId)) {
      send(client, 'session-ended', {});
      client.res.end();
      clients.delete(client);
    }
  }
}

export const onlineCount = () => clients.size;
