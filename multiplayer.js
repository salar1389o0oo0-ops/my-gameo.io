/* CITY DRIVE Online — lightweight WebSocket multiplayer client. */
export class MultiplayerManager {
  constructor({ THREE, scene, getLocalState, getVehicleTemplate, onSettings, onRoomState }) {
    this.THREE = THREE;
    this.scene = scene;
    this.getLocalState = getLocalState;
    this.getVehicleTemplate = getVehicleTemplate;
    this.onSettings = onSettings;
    this.onRoomState = onRoomState;
    this.socket = null;
    this.roomCode = '';
    this.selfId = '';
    this.spawnSlot = 0;
    this.isHost = false;
    this.settings = { policeEnabled: true, trafficDensity: 'normal', timeOfDay: 'day', maxPlayers: 8 };
    this.players = new Map();
    this.lastSendAt = 0;
    this.lastSettingsSignature = '';
    this.intentionalClose = false;
    this.bindUi();
    this.restorePreferences();
  }

  el(id) { return document.getElementById(id); }

  restorePreferences() {
    try {
      const server = localStorage.getItem('city-drive-online-server');
      const name = localStorage.getItem('city-drive-online-name');
      if (server && this.el('online-server-url')) this.el('online-server-url').value = server;
      if (name && this.el('online-player-name')) this.el('online-player-name').value = name;
    } catch (_) { /* Private browsing may disable localStorage. */ }
  }

  bindUi() {
    this.el('online-open-button')?.addEventListener('click', () => this.open());
    this.el('online-start-button')?.addEventListener('click', () => this.open());
    this.el('online-close-button')?.addEventListener('click', () => this.close());
    this.el('multiplayer-menu')?.addEventListener('click', (event) => {
      if (event.target === this.el('multiplayer-menu')) this.close();
    });
    this.el('online-create-button')?.addEventListener('click', () => this.createRoom());
    this.el('online-join-button')?.addEventListener('click', () => this.joinRoom());
    this.el('online-apply-settings')?.addEventListener('click', () => this.applySettings());
    this.el('online-leave-button')?.addEventListener('click', () => this.leaveRoom());
    this.el('online-copy-code')?.addEventListener('click', () => this.copyRoomCode());
    this.el('online-room-code-input')?.addEventListener('input', (event) => {
      event.target.value = String(event.target.value || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    });
  }

  open() {
    const panel = this.el('multiplayer-menu');
    if (!panel) return;
    panel.classList.add('visible');
    panel.setAttribute('aria-hidden', 'false');
    this.setStatus(this.roomCode ? `اتاق ${this.roomCode} فعال است.` : 'برای ساخت یا ورود به اتاق، نشانی سرور را وارد کن.');
    this.renderRoom();
  }

  close() {
    const panel = this.el('multiplayer-menu');
    panel?.classList.remove('visible');
    panel?.setAttribute('aria-hidden', 'true');
  }

  setStatus(message, isError = false) {
    const status = this.el('online-status');
    if (!status) return;
    status.textContent = message;
    status.dataset.state = isError ? 'error' : 'normal';
  }

  getConnectionUrl() {
    const field = this.el('online-server-url');
    const value = String(field?.value || '').trim().replace(/\/+$/, '');
    if (!/^wss?:\/\//i.test(value)) {
      throw new Error('نشانی سرور باید با ws:// یا wss:// شروع شود.');
    }
    try { localStorage.setItem('city-drive-online-server', value); } catch (_) { /* no-op */ }
    return value;
  }

  getPlayerName() {
    const name = String(this.el('online-player-name')?.value || '').trim().replace(/[<>]/g, '').slice(0, 18);
    if (name.length < 2) throw new Error('نام بازیکن باید حداقل ۲ حرف باشد.');
    try { localStorage.setItem('city-drive-online-name', name); } catch (_) { /* no-op */ }
    return name;
  }

  readSettings() {
    return {
      policeEnabled: Boolean(this.el('online-police')?.checked),
      trafficDensity: this.el('online-traffic')?.value || 'normal',
      timeOfDay: this.el('online-time')?.value || 'day',
      maxPlayers: Math.min(8, Math.max(2, Number(this.el('online-max-players')?.value || 8)))
    };
  }

  connectAndSend(payload) {
    if (this.socket && this.socket.readyState <= WebSocket.OPEN) {
      this.setStatus('ارتباط آنلاین از قبل برقرار است.', true);
      return;
    }
    let url;
    try { url = this.getConnectionUrl(); } catch (error) { this.setStatus(error.message, true); return; }
    this.intentionalClose = false;
    this.setStatus('در حال اتصال به سرور اتاق...');
    const createButton = this.el('online-create-button');
    const joinButton = this.el('online-join-button');
    if (createButton) createButton.disabled = true;
    if (joinButton) joinButton.disabled = true;
    let socket;
    try { socket = new WebSocket(url); } catch (error) {
      this.setStatus(`اتصال ساخته نشد: ${error.message}`, true);
      this.setActionButtons(false);
      return;
    }
    this.socket = socket;
    const timeout = window.setTimeout(() => {
      if (socket.readyState === WebSocket.CONNECTING) {
        socket.close();
        this.setStatus('سرور پاسخ نداد؛ نشانی و وضعیت سرور را بررسی کن.', true);
      }
    }, 10000);
    socket.addEventListener('open', () => {
      window.clearTimeout(timeout);
      if (socket !== this.socket) return;
      socket.send(JSON.stringify(payload));
      this.setStatus('به سرور وصل شد؛ در انتظار پاسخ اتاق...');
    });
    socket.addEventListener('message', (event) => {
      if (socket !== this.socket) return;
      let message;
      try { message = JSON.parse(event.data); } catch (_) { return; }
      this.handleMessage(message);
    });
    socket.addEventListener('error', () => {
      if (socket === this.socket) this.setStatus('خطای شبکه؛ سرور آنلاین در دسترس نیست.', true);
    });
    socket.addEventListener('close', () => {
      window.clearTimeout(timeout);
      if (socket !== this.socket) return;
      const hadRoom = Boolean(this.roomCode);
      this.socket = null;
      this.roomCode = '';
      this.selfId = '';
      this.spawnSlot = 0;
      this.isHost = false;
      this.clearRemotePlayers();
      this.renderRoom();
      this.setActionButtons(false);
      if (!this.intentionalClose && hadRoom) this.setStatus('ارتباط با اتاق قطع شد. برای بازی دوباره وصل شو.', true);
      else if (!this.intentionalClose) this.setStatus('اتصال به سرور بسته شد.', true);
    });
  }

  createRoom() {
    if (this.roomCode) { this.setStatus('ابتدا از اتاق فعلی خارج شو.', true); return; }
    let name;
    try { name = this.getPlayerName(); this.getConnectionUrl(); } catch (error) { this.setStatus(error.message, true); return; }
    this.connectAndSend({ type: 'create', name, vehicle: this.getLocalState().vehicle, settings: this.readSettings() });
  }

  joinRoom() {
    if (this.roomCode) { this.setStatus('ابتدا از اتاق فعلی خارج شو.', true); return; }
    let name;
    try { name = this.getPlayerName(); this.getConnectionUrl(); } catch (error) { this.setStatus(error.message, true); return; }
    const code = String(this.el('online-room-code-input')?.value || '').trim().toUpperCase();
    if (code.length !== 6) { this.setStatus('کد اتاق باید ۶ حرف یا عدد داشته باشد.', true); return; }
    this.connectAndSend({ type: 'join', roomCode: code, name, vehicle: this.getLocalState().vehicle });
  }

  applySettings() {
    if (!this.roomCode || !this.isHost || !this.socket || this.socket.readyState !== WebSocket.OPEN) {
      this.setStatus('فقط سازندهٔ اتاق می‌تواند نقشه را تغییر دهد.', true);
      return;
    }
    const settings = this.readSettings();
    this.socket.send(JSON.stringify({ type: 'settings', settings }));
    this.setStatus('تنظیمات نقشه برای همهٔ بازیکن‌ها ارسال شد.');
  }

  leaveRoom() {
    this.intentionalClose = true;
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      try { this.socket.send(JSON.stringify({ type: 'leave' })); } catch (_) { /* no-op */ }
    }
    this.socket?.close(1000, 'leave-room');
    this.socket = null;
    this.roomCode = '';
    this.selfId = '';
    this.spawnSlot = 0;
    this.isHost = false;
    this.clearRemotePlayers();
    this.renderRoom();
    this.setActionButtons(false);
    this.setStatus('از اتاق خارج شدی.');
  }

  copyRoomCode() {
    if (!this.roomCode) return;
    const text = this.roomCode;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(() => this.setStatus(`کد ${text} کپی شد؛ برای دوستت بفرست.`))
        .catch(() => this.setStatus(`کد اتاق: ${text}`));
    } else this.setStatus(`کد اتاق: ${text}`);
  }

  handleMessage(message) {
    if (message.type === 'error') {
      this.setStatus(message.message || 'خطای سرور اتاق.', true);
      this.setActionButtons(false);
      if (!this.roomCode) this.socket?.close(1008, 'room-error');
      return;
    }
    if (message.type === 'created' || message.type === 'joined') {
      this.roomCode = String(message.roomCode || '');
      this.selfId = String(message.selfId || '');
      this.spawnSlot = Math.max(0, Math.min(7, Number(message.spawnSlot) || 0));
      this.isHost = Boolean(message.isHost);
      this.settings = this.normalizeSettings(message.settings);
      this.applySettingsToControls();
      this.setStatus(message.type === 'created' ? 'اتاق ساخته شد؛ کد را برای دوستانت بفرست.' : 'به اتاق وصل شدی؛ منتظر دوستانت باش.');
      this.syncPlayers(Array.isArray(message.players) ? message.players : []);
      this.renderRoom(message.players || []);
      this.applyServerSettings(this.settings);
      return;
    }
    if (message.type === 'snapshot') {
      if (message.settings) {
        const normalized = this.normalizeSettings(message.settings);
        const signature = JSON.stringify(normalized);
        if (signature !== this.lastSettingsSignature) {
          this.settings = normalized;
          this.lastSettingsSignature = signature;
          this.applySettingsToControls();
          this.applyServerSettings(normalized);
        }
      }
      this.syncPlayers(Array.isArray(message.players) ? message.players : []);
      this.renderRoom(message.players || []);
      return;
    }
    if (message.type === 'hostChanged') {
      this.isHost = message.hostId === this.selfId;
      this.setStatus(this.isHost ? 'سازندهٔ اتاق شدی؛ تنظیمات نقشه در اختیار توست.' : 'مدیریت اتاق به بازیکن دیگری منتقل شد.');
      this.renderRoom(message.players || []);
    }
    if (message.type === 'roomClosed') {
      this.setStatus('سازنده اتاق را بسته است.', true);
      this.leaveRoom();
    }
  }

  normalizeSettings(value = {}) {
    const trafficValues = ['none', 'light', 'normal', 'heavy'];
    const timeValues = ['day', 'sunset', 'night'];
    return {
      policeEnabled: value.policeEnabled !== false,
      trafficDensity: trafficValues.includes(value.trafficDensity) ? value.trafficDensity : 'normal',
      timeOfDay: timeValues.includes(value.timeOfDay) ? value.timeOfDay : 'day',
      maxPlayers: Math.max(2, Math.min(8, Number(value.maxPlayers) || 8))
    };
  }

  applyServerSettings(settings) {
    this.onSettings?.(settings);
  }

  applySettingsToControls() {
    const map = this.settings;
    if (this.el('online-police')) this.el('online-police').checked = map.policeEnabled;
    if (this.el('online-traffic')) this.el('online-traffic').value = map.trafficDensity;
    if (this.el('online-time')) this.el('online-time').value = map.timeOfDay;
    if (this.el('online-max-players')) this.el('online-max-players').value = String(map.maxPlayers);
    const controls = ['online-police', 'online-traffic', 'online-time', 'online-max-players', 'online-apply-settings'];
    controls.forEach((id) => { if (this.el(id)) this.el(id).disabled = this.roomCode ? !this.isHost : id === 'online-apply-settings'; });
  }

  renderRoom(players = []) {
    const active = Boolean(this.roomCode);
    const actions = this.el('online-actions');
    const room = this.el('online-room-panel');
    if (actions) actions.hidden = active;
    if (room) room.hidden = !active;
    if (this.el('online-room-code')) this.el('online-room-code').textContent = this.roomCode || '------';
    if (this.el('online-host-note')) this.el('online-host-note').textContent = this.isHost ? 'تو میزبان اتاقی؛ تنظیمات نقشه را انتخاب کن.' : 'تنظیمات نقشه را فقط میزبان تغییر می‌دهد.';
    this.applySettingsToControls();
    const list = this.el('online-player-list');
    if (list) {
      list.replaceChildren();
      players.forEach((player) => {
        const item = document.createElement('li');
        const name = document.createElement('span');
        name.textContent = player.name || 'راننده';
        const role = document.createElement('small');
        role.textContent = player.id === (this.isHost ? this.selfId : this.hostIdFrom(players)) ? 'میزبان' : (player.id === this.selfId ? 'تو' : 'بازیکن');
        item.append(name, role);
        list.append(item);
      });
    }
    const count = this.el('online-player-count');
    if (count) count.textContent = `${players.length} / ${this.settings.maxPlayers} بازیکن`;
    this.onRoomState?.({ active, isHost: this.isHost, roomCode: this.roomCode, players, settings: this.settings });
  }

  hostIdFrom(players) {
    return players.find((player) => player.isHost)?.id || '';
  }

  setActionButtons(connected) {
    if (this.el('online-create-button')) this.el('online-create-button').disabled = connected;
    if (this.el('online-join-button')) this.el('online-join-button').disabled = connected;
  }

  createRemotePlayer(player) {
    const THREE = this.THREE;
    const group = new THREE.Group();
    group.name = `online-player-${player.id}`;
    const template = this.getVehicleTemplate?.(player.vehicle);
    if (template?.clone) {
      const model = template.clone(true);
      model.traverse((object) => {
        if (!object.isMesh) return;
        object.castShadow = false;
        object.receiveShadow = false;
      });
      group.add(model);
    } else {
      const body = new THREE.Mesh(new THREE.BoxGeometry(1.95, 0.72, 4.25), new THREE.MeshStandardMaterial({ color: player.color || 0x4e9ecb, metalness: 0.35, roughness: 0.36 }));
      body.position.y = 0.62;
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.72, 1.9), new THREE.MeshStandardMaterial({ color: 0x172b3b, metalness: 0.22, roughness: 0.23 }));
      cabin.position.set(0, 1.28, 0.1);
      group.add(body, cabin);
      const wheelMaterial = new THREE.MeshStandardMaterial({ color: 0x11151b, roughness: 0.9 });
      for (const x of [-1.02, 1.02]) for (const z of [-1.36, 1.36]) {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.28, 12), wheelMaterial);
        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(x, 0.37, z);
        group.add(wheel);
      }
    }
    const labelCanvas = document.createElement('canvas');
    labelCanvas.width = 512;
    labelCanvas.height = 96;
    const ctx = labelCanvas.getContext('2d');
    ctx.fillStyle = 'rgba(5,11,18,.78)';
    ctx.beginPath(); ctx.roundRect(4, 4, 504, 88, 18); ctx.fill();
    ctx.strokeStyle = player.color || '#8bd5ff'; ctx.lineWidth = 4; ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.font = 'bold 42px Tahoma,Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(player.name || 'راننده').slice(0, 18), 256, 49);
    const texture = new THREE.CanvasTexture(labelCanvas);
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
    sprite.position.set(0, 4.0, 0);
    sprite.scale.set(8.5, 1.6, 1);
    group.add(sprite);
    this.scene.add(group);
    return { id: player.id, name: String(player.name || 'راننده'), group, labelTexture: texture, target: new THREE.Vector3(), targetYaw: 0, lastSeen: performance.now(), active: false, vehicle: player.vehicle };
  }

  syncPlayers(players) {
    const activeIds = new Set();
    for (const player of players) {
      if (!player?.id || player.id === this.selfId) continue;
      activeIds.add(player.id);
      let remote = this.players.get(player.id);
      if (!remote || remote.vehicle !== player.vehicle) {
        if (remote) this.removeRemotePlayer(player.id);
        remote = this.createRemotePlayer(player);
        this.players.set(player.id, remote);
      }
      remote.name = String(player.name || remote.name || 'راننده');
      const state = player.state || {};
      if (![state.x, state.z, state.yaw].every((number) => Number.isFinite(Number(number)))) continue;
      remote.target.set(Number(state.x), 0.025, Number(state.z));
      remote.targetYaw = Number(state.yaw);
      remote.lastSeen = performance.now();
      remote.active = state.active !== false;
      remote.group.visible = remote.active;
    }
    for (const id of this.players.keys()) if (!activeIds.has(id)) this.removeRemotePlayer(id);
  }

  removeRemotePlayer(id) {
    const remote = this.players.get(id);
    if (!remote) return;
    this.scene.remove(remote.group);
    remote.group.traverse((object) => {
      if (object.isSprite && object.material) {
        object.material.map?.dispose?.();
        object.material.dispose?.();
      }
    });
    this.players.delete(id);
  }

  clearRemotePlayers() {
    for (const id of [...this.players.keys()]) this.removeRemotePlayer(id);
  }

  update(dt, now = performance.now()) {
    if (this.socket?.readyState === WebSocket.OPEN && this.roomCode && now - this.lastSendAt >= 80) {
      this.lastSendAt = now;
      const state = this.getLocalState?.() || {};
      try {
        this.socket.send(JSON.stringify({ type: 'state', state: {
          x: Number(state.x) || 0,
          z: Number(state.z) || 0,
          yaw: Number(state.yaw) || 0,
          speed: Math.max(-100, Math.min(100, Number(state.speed) || 0)),
          vehicle: String(state.vehicle || 'compact'),
          active: Boolean(state.active)
        } }));
      } catch (_) { /* A closed socket is handled by its close event. */ }
    }
    const blend = 1 - Math.exp(-12 * Math.min(dt, 0.1));
    for (const remote of this.players.values()) {
      if (now - remote.lastSeen > 5000) { remote.group.visible = false; continue; }
      if (!remote.active) { remote.group.visible = false; continue; }
      remote.group.visible = true;
      remote.group.position.lerp(remote.target, blend);
      let delta = remote.targetYaw - remote.group.rotation.y;
      delta = Math.atan2(Math.sin(delta), Math.cos(delta));
      remote.group.rotation.y += delta * blend;
    }
  }

  getSpawnPosition() {
    if (!this.selfId) return null;
    return { x: -114, z: 15 + (this.spawnSlot - 3.5) * 7.5 };
  }

  getRemotePlayers() {
    return [...this.players.values()].filter((player) => player.active && player.group.visible).map((player) => ({
      id: player.id, name: player.name, x: player.group.position.x, z: player.group.position.z
    }));
  }
}
