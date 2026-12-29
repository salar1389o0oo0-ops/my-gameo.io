'use strict';

const http = require('node:http');
const crypto = require('node:crypto');
const { WebSocketServer, WebSocket } = require('ws');

const PORT = Number(process.env.PORT || 10000);
const MAX_MESSAGE_BYTES = 8192;
const STATE_INTERVAL_MS = 60;
const MAX_PLAYERS_HARD_LIMIT = 8;
const rooms = new Map();
const sockets = new Set();
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const server = http.createServer((request, response) => {
  const path = new URL(request.url, `http://${request.headers.host || 'localhost'}`).pathname;
  if (path === '/health' || path === '/') {
    response.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    response.end(JSON.stringify({ ok: true, service: 'city-drive-multiplayer', rooms: rooms.size, connectedClients: sockets.size }));
    return;
  }
  response.writeHead(404, { 'content-type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify({ error: 'not_found' }));
});

const wss = new WebSocketServer({ server, maxPayload: MAX_MESSAGE_BYTES, perMessageDeflate: false });

function send(socket, payload) {
  if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(payload));
}

function sanitizeName(value) {
  const name = String(value || '').replace(/[<>\u0000-\u001f]/g, '').trim().slice(0, 18);
  return name.length >= 2 ? name : null;
}

function sanitizeVehicle(value) {
  const allowed = new Set(['compact', 'sedan', 'sports', 'race', 'rally']);
  return allowed.has(String(value)) ? String(value) : 'compact';
}

function sanitizeSettings(value = {}, fallback = null) {
  const source = value && typeof value === 'object' ? value : {};
  const trafficValues = new Set(['none', 'light', 'normal', 'heavy']);
  const timeValues = new Set(['day', 'sunset', 'night']);
  return {
    policeEnabled: typeof source.policeEnabled === 'boolean' ? source.policeEnabled : (fallback?.policeEnabled ?? true),
    trafficDensity: trafficValues.has(source.trafficDensity) ? source.trafficDensity : (fallback?.trafficDensity || 'normal'),
    timeOfDay: timeValues.has(source.timeOfDay) ? source.timeOfDay : (fallback?.timeOfDay || 'day'),
    maxPlayers: Math.min(MAX_PLAYERS_HARD_LIMIT, Math.max(2, Number.parseInt(source.maxPlayers, 10) || fallback?.maxPlayers || 8))
  };
}

function newRoomCode() {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    let code = '';
    for (let index = 0; index < 6; index += 1) code += CODE_CHARS[crypto.randomInt(CODE_CHARS.length)];
    if (!rooms.has(code)) return code;
  }
  throw new Error('Unable to allocate a unique room code');
}

function safeState(value = {}, previous = {}) {
  const source = value && typeof value === 'object' ? value : {};
  const finite = (key, fallback, min, max) => {
    const parsed = Number(source[key]);
    return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
  };
  return {
    x: finite('x', previous.x || 0, -850, 850),
    z: finite('z', previous.z || 0, -850, 850),
    yaw: finite('yaw', previous.yaw || 0, -Math.PI * 4, Math.PI * 4),
    speed: finite('speed', previous.speed || 0, -100, 100),
    vehicle: sanitizeVehicle(source.vehicle || previous.vehicle),
    active: source.active === true
  };
}

function roomForSocket(socket) {
  if (!socket.roomCode) return null;
  return rooms.get(socket.roomCode) || null;
}

function snapshot(room) {
  return {
    type: 'snapshot',
    roomCode: room.code,
    hostId: room.hostId,
    settings: room.settings,
    players: [...room.players.values()].map((player) => ({
      id: player.id,
      name: player.name,
      vehicle: player.vehicle,
      color: player.color,
      spawnSlot: player.spawnSlot,
      isHost: player.id === room.hostId,
      state: player.state
    }))
  };
}

function broadcastRoom(room, exceptSocket = null) {
  const payload = JSON.stringify(snapshot(room));
  for (const player of room.players.values()) {
    if (player.socket !== exceptSocket && player.socket.readyState === WebSocket.OPEN) player.socket.send(payload);
  }
}

function detachPlayer(socket, { notify = true } = {}) {
  const room = roomForSocket(socket);
  if (!room) return;
  const player = room.players.get(socket.playerId);
  room.players.delete(socket.playerId);
  socket.roomCode = '';
  socket.playerId = '';

  if (room.players.size === 0) {
    rooms.delete(room.code);
    return;
  }

  if (room.hostId === player?.id) {
    const nextHost = room.players.values().next().value;
    room.hostId = nextHost.id;
    if (notify) {
      for (const member of room.players.values()) send(member.socket, {
        type: 'hostChanged', hostId: room.hostId, players: [...room.players.values()].map((entry) => ({
          id: entry.id, name: entry.name, vehicle: entry.vehicle, color: entry.color, spawnSlot: entry.spawnSlot, isHost: entry.id === room.hostId, state: entry.state
        }))
      });
    }
  }
  if (notify) broadcastRoom(room);
}

function joinExistingRoom(socket, data) {
  const code = String(data.roomCode || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  const room = rooms.get(code);
  if (!room) return send(socket, { type: 'error', message: 'اتاقی با این کد پیدا نشد.' });
  if (room.players.size >= room.settings.maxPlayers) return send(socket, { type: 'error', message: 'ظرفیت این اتاق تکمیل شده است.' });
  const name = sanitizeName(data.name);
  if (!name) return send(socket, { type: 'error', message: 'نام بازیکن باید حداقل ۲ حرف باشد.' });
  const id = crypto.randomUUID();
  const player = {
    id,
    name,
    vehicle: sanitizeVehicle(data.vehicle),
    color: `#${crypto.randomInt(0x333333, 0xeeeeee).toString(16).padStart(6, '0')}`,
    spawnSlot: (() => { const used = new Set([...room.players.values()].map((entry) => entry.spawnSlot)); for (let slot = 0; slot < MAX_PLAYERS_HARD_LIMIT; slot += 1) if (!used.has(slot)) return slot; return 0; })(),
    socket,
    lastStateAt: 0,
    state: { x: 0, z: 0, yaw: 0, speed: 0, vehicle: sanitizeVehicle(data.vehicle), active: false }
  };
  room.players.set(id, player);
  socket.roomCode = room.code;
  socket.playerId = id;
  send(socket, { type: 'joined', roomCode: room.code, selfId: id, spawnSlot: player.spawnSlot, isHost: false, hostId: room.hostId, settings: room.settings, players: [...room.players.values()].map((entry) => ({
    id: entry.id, name: entry.name, vehicle: entry.vehicle, color: entry.color, spawnSlot: entry.spawnSlot, isHost: entry.id === room.hostId, state: entry.state
  })) });
  broadcastRoom(room, socket);
}

function createRoom(socket, data) {
  if (socket.roomCode) detachPlayer(socket);
  const name = sanitizeName(data.name);
  if (!name) return send(socket, { type: 'error', message: 'نام بازیکن باید حداقل ۲ حرف داشته باشد.' });
  const code = newRoomCode();
  const id = crypto.randomUUID();
  const vehicle = sanitizeVehicle(data.vehicle);
  const settings = sanitizeSettings(data.settings);
  const player = {
    id,
    name,
    vehicle,
    color: `#${crypto.randomInt(0x333333, 0xeeeeee).toString(16).padStart(6, '0')}`,
    spawnSlot: 0,
    socket,
    lastStateAt: 0,
    state: { x: 0, z: 0, yaw: 0, speed: 0, vehicle, active: false }
  };
  const room = { code, hostId: id, settings, players: new Map([[id, player]]), createdAt: Date.now() };
  rooms.set(code, room);
  socket.roomCode = code;
  socket.playerId = id;
  send(socket, { type: 'created', roomCode: code, selfId: id, isHost: true, hostId: id, settings, players: [{
    id, name, vehicle, color: player.color, spawnSlot: player.spawnSlot, isHost: true, state: player.state
  }] });
}

function handleMessage(socket, raw) {
  let data;
  try { data = JSON.parse(raw.toString()); } catch (_) { return send(socket, { type: 'error', message: 'پیام ارسالی معتبر نیست.' }); }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return;

  if (data.type === 'create') return createRoom(socket, data);
  if (data.type === 'join') return joinExistingRoom(socket, data);
  if (data.type === 'leave') return detachPlayer(socket);

  const room = roomForSocket(socket);
  const player = room?.players.get(socket.playerId);
  if (!room || !player) return send(socket, { type: 'error', message: 'ابتدا وارد یک اتاق شو.' });

  if (data.type === 'state') {
    const now = Date.now();
    if (now - player.lastStateAt < STATE_INTERVAL_MS) return;
    player.lastStateAt = now;
    player.state = safeState(data.state, player.state);
    player.vehicle = player.state.vehicle;
    broadcastRoom(room, socket);
    return;
  }

  if (data.type === 'settings') {
    if (room.hostId !== player.id) return send(socket, { type: 'error', message: 'فقط میزبان اتاق می‌تواند تنظیمات نقشه را تغییر دهد.' });
    room.settings = sanitizeSettings(data.settings, room.settings);
    broadcastRoom(room);
  }
}

wss.on('connection', (socket) => {
  socket.isAlive = true;
  socket.roomCode = '';
  socket.playerId = '';
  sockets.add(socket);
  socket.on('pong', () => { socket.isAlive = true; });
  socket.on('message', (message) => handleMessage(socket, message));
  socket.on('close', () => {
    detachPlayer(socket);
    sockets.delete(socket);
  });
  socket.on('error', () => {
    detachPlayer(socket);
    sockets.delete(socket);
  });
  send(socket, { type: 'hello', protocol: 1 });
});

const heartbeat = setInterval(() => {
  for (const socket of wss.clients) {
    if (!socket.isAlive) {
      socket.terminate();
      continue;
    }
    socket.isAlive = false;
    socket.ping();
  }
}, 25000);

server.listen(PORT, '0.0.0.0', () => {
  console.log(`CITY DRIVE multiplayer server listening on 0.0.0.0:${PORT}`);
});

function shutdown() {
  clearInterval(heartbeat);
  for (const room of rooms.values()) for (const player of room.players.values()) send(player.socket, { type: 'roomClosed' });
  wss.close(() => server.close(() => process.exit(0)));
  setTimeout(() => process.exit(0), 5000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
