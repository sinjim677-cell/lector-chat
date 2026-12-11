// Servidor local: se conecta al chat de TikTok LIVE y reenvía los mensajes a la web.
const express = require('express');
const http = require('http');
const path = require('path');
const { WebSocketServer } = require('ws');
const { WebcastPushConnection } = require('tiktok-live-connector');

const PORT = process.env.PORT || 3000;
const app = express();
app.get('/', (_req, res) => res.sendFile(path.join(__dirname, 'index.html')));

const server = http.createServer(app);
const wss = new WebSocketServer({ server });

let connection = null;

function broadcast(data) {
  const msg = JSON.stringify(data);
  wss.clients.forEach((c) => c.readyState === 1 && c.send(msg));
}

function stop() {
  if (connection) {
    try { connection.disconnect(); } catch (_) {}
    connection.removeAllListeners();
    connection = null;
  }
}

async function start(username) {
  stop();
  broadcast({ type: 'status', state: 'connecting', text: `Conectando a @${username}…` });

  const conn = new WebcastPushConnection(username);
  connection = conn;

  conn.on('chat', (d) => {
    broadcast({
      type: 'chat',
      user: d.nickname || d.uniqueId,
      uniqueId: d.uniqueId,
      text: d.comment,
    });
  });
  conn.on('streamEnd', () =>
    broadcast({ type: 'status', state: 'off', text: 'El directo ha terminado.' }));
  conn.on('disconnected', () =>
    broadcast({ type: 'status', state: 'off', text: 'Desconectado.' }));
  conn.on('error', (e) => console.error('Error TikTok:', e?.message || e));

  try {
    await conn.connect();
    broadcast({ type: 'status', state: 'on', text: `Conectado al directo de @${username}` });
  } catch (e) {
    console.error(e);
    broadcast({
      type: 'status',
      state: 'off',
      text: `No se pudo conectar. Comprueba que @${username} está en directo ahora mismo.`,
    });
  }
}

wss.on('connection', (ws) => {
  ws.on('message', (raw) => {
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (m.type === 'connect' && m.username) {
      start(String(m.username).replace(/^@/, '').trim());
    } else if (m.type === 'disconnect') {
      stop();
      broadcast({ type: 'status', state: 'off', text: 'Desconectado.' });
    }
  });
});

server.listen(PORT, () => console.log(`Listo: abre http://localhost:${PORT}`));
