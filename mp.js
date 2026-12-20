/* Battle Face - multiplayer client.
 *
 * Runs inside the Fuzz game-player iframe. Every backend call goes through the
 * Fuzz bridge (postMessage to the parent). The Fuzz bearer token never reaches
 * this page. Room traffic uses the WebSocket URL Fuzz returns for a one-time ticket.
 *
 * Offline (not inside Fuzz, or not signed in): multiplayer is disabled and the
 * single-player game keeps working unchanged.
 *
 * The identity (id, nickname) is for display only. The server authenticates the
 * player from the Fuzz session, never from this page.
 */
(function () {
  'use strict';

  var REQUEST_TIMEOUT_MS = 15000;
  var POSITION_INTERVAL_MS = 100;   // 10 Hz; server allows 20 messages/s per socket
  var STATE_INTERVAL_MS = 250;      // 4 Hz: yaw / alive
  var RECONNECT_MAX = 5;
  var RESPAWN_MS = 3000;
  var ARENA_HALF = 150;             // arena spans -150..150 (map boundary MB is 180)

  var pending = {};
  var seq = 0;
  var lastPosSent = 0;
  var lastStateSent = 0;
  var ticketTimer = null;
  var parentOrigin = '*';
  try { if (document.referrer) parentOrigin = new URL(document.referrer).origin; } catch (e) { /* keep '*' */ }

  var MP = {
    active: false,        // a multiplayer match is running
    profile: null,        // { id, nickname } - display only
    room: null,           // public room object from the server
    roomId: null,
    myId: null,
    ws: null,
    retries: 0,
    intentionalClose: false,
    dying: false,
    remotes: {},          // playerId -> { group, label, target, yaw, name, alive }
    status: ''
  };

  function englishOr(text, fallback) {
    text = String(text == null ? '' : text);
    return (text === '' || /[^\x00-\x7F]/.test(text)) ? fallback : text;
  }

  function inFuzz() { return !!window.parent && window.parent !== window; }
  function isOnline() { return inFuzz() && !!(MP.profile && MP.profile.id); }

  /* ---------- Fuzz bridge ---------- */

  function request(action, extra) {
    return new Promise(function (resolve, reject) {
      if (!inFuzz()) return reject(new Error('Multiplayer works only inside Fuzz'));
      if (!isOnline()) return reject(new Error('Sign in to Fuzz to use multiplayer'));
      var requestId = 'bf' + (++seq) + '_' + Date.now();
      var timer = setTimeout(function () {
        delete pending[requestId];
        reject(new Error('Fuzz did not respond. Try again.'));
      }, REQUEST_TIMEOUT_MS);
      pending[requestId] = { resolve: resolve, reject: reject, timer: timer };
      // Only these keys are sent. Never add a token, userId or telegram id here.
      var message = { type: 'fuzz:multiplayer:request', requestId: requestId, action: action };
      if (extra && extra.roomId) message.roomId = String(extra.roomId).slice(0, 128);
      window.parent.postMessage(message, parentOrigin);
    });
  }

  window.addEventListener('message', function (event) {
    if (!inFuzz() || event.source !== window.parent) return;
    var data = event.data;
    if (!data || typeof data !== 'object') return;
    if (data.type === 'fuzz:identity') {
      var p = data.profile || {};
      MP.profile = p.id ? { id: String(p.id), nickname: String(p.nickname || 'Player').slice(0, 32) } : null;
      renderUserBar();
      refreshLobby();
      return;
    }
    if (data.type === 'fuzz:multiplayer:response') {
      var entry = pending[data.requestId];
      if (!entry) return;
      clearTimeout(entry.timer);
      delete pending[data.requestId];
      if (data.success) entry.resolve(data.data);
      else entry.reject(new Error(englishOr(data.error, 'Request failed. Try again.')));
    }
  });

  /* ---------- Lobby panel ---------- */

  var panel = document.createElement('div');
  panel.id = 'mpPanel';
  panel.style.cssText = 'position:fixed;inset:0;z-index:80;display:none;align-items:center;justify-content:center;background:rgba(5,8,5,.92);font-family:Arial,sans-serif;color:#e3ecd9';
  panel.innerHTML =
    '<div style="background:#0c120c;border:1px solid #6b7a63;padding:22px 26px;width:min(620px,92vw);max-height:86vh;display:flex;flex-direction:column">' +
    '<h2 style="margin:0 0 6px;color:#f0b429;letter-spacing:4px">MULTIPLAYER</h2>' +
    '<div id="mpStatus" style="min-height:22px;margin-bottom:12px;opacity:.9"></div>' +
    '<div id="mpActions" style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px"></div>' +
    '<div id="mpRooms" style="overflow:auto;flex:1;min-height:80px"></div>' +
    '<div style="margin-top:14px"><button id="mpBack" type="button">BACK</button></div></div>';
  document.body.appendChild(panel);

  function btn(label, onClick, primary) {
    var b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.style.cssText = 'padding:9px 16px;letter-spacing:2px;font-weight:bold;cursor:pointer;border:1px solid #6b7a63;background:' +
      (primary ? '#f0b429' : '#141a14') + ';color:' + (primary ? '#111' : '#e3ecd9');
    b.onclick = onClick;
    return b;
  }

  function setStatus(text) {
    MP.status = text;
    var el = document.getElementById('mpStatus');
    if (el) el.textContent = text;
  }

  function refreshLobby() {
    var actions = document.getElementById('mpActions');
    if (!actions) return;
    actions.innerHTML = '';
    var online = isOnline();
    if (!inFuzz()) setStatus('Offline: multiplayer works only inside Fuzz. Single-player still works.');
    else if (!online) setStatus('Sign in to Fuzz. Multiplayer needs an account.');
    else if (!MP.room) setStatus('Fuzz account: ' + MP.profile.nickname + '. Choose a server.');
    actions.appendChild(btn('MATCHMAKE', matchmake, true));
    actions.appendChild(btn('SERVERS', openServers));
    actions.appendChild(btn('PRIVATE JOIN', openPrivateJoin));
    actions.appendChild(btn('CREATE SERVER (PRO)', openCreateServer));
    actions.appendChild(btn('LEAVE', function () { leaveRoom(false); }));
    [].forEach.call(actions.querySelectorAll('button'), function (b) {
      if (b.textContent !== 'LEAVE') b.disabled = !online;
    });
    if (online && !MP.room) listRooms();
  }

  function renderRooms(rooms) {
    var box = document.getElementById('mpRooms');
    if (!box) return;
    box.innerHTML = '';
    if (!rooms.length) {
      box.textContent = 'No open servers. Press MATCHMAKE or CREATE SERVER.';
      return;
    }
    rooms.forEach(function (room) {
      var row = document.createElement('div');
      row.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 0;border-bottom:1px solid #1d241d';
      var info = document.createElement('span');
      info.textContent = 'Code ' + room.code + ' · ' + room.players.length + ' / ' + room.maxPlayers;
      row.appendChild(info);
      row.appendChild(btn('JOIN', function () { joinRoom(room.id); }));
      box.appendChild(row);
    });
  }

  function listRooms() {
    if (!isOnline()) return;
    request('rooms:list').then(function (data) {
      renderRooms((data && data.rooms) || []);
    }).catch(function (e) { setStatus(e.message); });
  }

  function matchmake() { request('rooms:matchmake').then(enterRoom).catch(function (e) { setStatus(e.message); }); }
  function createRoom() { request('rooms:create').then(enterRoom).catch(function (e) { setStatus(e.message); }); }
  function joinRoom(id) {
    request('rooms:join', { roomId: id }).then(enterRoom).catch(function (e) { setStatus(e.message); });
  }

  function enterRoom(data) {
    var room = data && data.room;
    if (!room || !room.id) return setStatus('Server data is missing');
    MP.room = room;
    MP.roomId = room.id;
    MP.myId = MP.profile.id;
    setStatus('Connecting to server ' + room.code + '...');
    connectTicket();
  }

  function connectTicket() {
    request('rooms:ticket', { roomId: MP.roomId }).then(function (t) {
      if (!t || !t.websocketUrl) throw new Error('WebSocket manzili kelmadi');
      connect(t.websocketUrl);
    }).catch(function (e) { setStatus(e.message); });
  }

  /* ---------- WebSocket ---------- */

  function connect(url) {
    closeSocket();
    MP.intentionalClose = false;
    if (!/^wss?:\/\//.test(url)) { setStatus('Server returned an invalid connection address'); return; }
    if (location.protocol === 'https:' && url.indexOf('ws://') === 0) { setStatus('Blocked: insecure ws:// connection on an https page'); return; }
    var ws;
    try { ws = new WebSocket(url); } catch (e) { setStatus('Cannot open connection: ' + englishOr(e.message, 'unknown error')); return; }
    MP.ws = ws;
    ws.onopen = function () { setStatus('Connected. Waiting for other players...'); };
    ws.onmessage = function (event) { handleMessage(event.data); };
    ws.onerror = function () { setStatus('Connection error'); };
    ws.onclose = function () {
      if (ws !== MP.ws) return;
      MP.ws = null;
      if (MP.intentionalClose || !MP.roomId) return;
      if (MP.retries < RECONNECT_MAX) {
        MP.retries++;
        setStatus('Connection lost, reconnecting (' + MP.retries + '/' + RECONNECT_MAX + ')');
        clearTimeout(ticketTimer);
        ticketTimer = setTimeout(connectTicket, 1000 * MP.retries);
      } else {
        setStatus('Connection lost. You left the server.');
        leaveRoom(true);
      }
    };
  }

  function closeSocket() {
    if (MP.ws) {
      MP.intentionalClose = true;
      try { MP.ws.close(1000, 'client leave'); } catch (e) { /* already closed */ }
      MP.ws = null;
    }
  }

  function sendWs(obj) {
    if (MP.ws && MP.ws.readyState === 1) MP.ws.send(JSON.stringify(obj));
  }

  function handleMessage(raw) {
    var msg;
    try { msg = JSON.parse(raw); } catch (e) { return; }
    if (!msg || typeof msg !== 'object') return;
    switch (msg.type) {
      case 'snapshot':
        MP.retries = 0;
        MP.room = msg.room || MP.room;
        (MP.room.players || []).forEach(function (p) {
          if (p.id !== MP.myId) ensureRemote(p.id, p.name, (msg.positions || {})[p.id], p.online !== false);
        });
        if (!MP.active) startMatch();
        setStatus('Server ' + MP.room.code + ' · ' + MP.room.players.length + ' / ' + MP.room.maxPlayers + ' players');
        break;
      case 'player_joined':
        if (msg.player && msg.player.id !== MP.myId) ensureRemote(msg.player.id, msg.player.name, null, true);
        setStatus('New player: ' + (msg.player && msg.player.name));
        break;
      case 'player_left':
        if (msg.player && MP.remotes[msg.player.id]) setRemoteOnline(msg.player.id, false);
        break;
      case 'position':
        if (msg.playerId !== MP.myId && MP.remotes[msg.playerId] && msg.position) {
          MP.remotes[msg.playerId].target = msg.position;
        }
        break;
      case 'state':
        onRemoteState(msg.playerId, msg.payload);
        break;
      case 'error':
        setStatus(englishOr(msg.error, 'The server rejected the request'));
        break;
      default:
        break;
    }
  }

  function onRemoteState(id, payload) {
    var r = MP.remotes[id];
    if (!r || !payload || typeof payload !== 'object') return;
    if (typeof payload.yaw === 'number') r.yaw = payload.yaw;
    if (typeof payload.alive === 'boolean') {
      r.alive = payload.alive;
      r.group.visible = payload.alive;
    }
  }

  /* ---------- Remote players in the 3D world ---------- */

  function ensureRemote(id, name, pos, online) {
    if (MP.remotes[id]) {
      setRemoteOnline(id, online);
      if (pos) MP.remotes[id].target = pos;
      return MP.remotes[id];
    }
    var label = document.createElement('div');
    label.style.cssText = 'position:fixed;pointer-events:none;transform:translate(-50%,-100%);font-family:Arial,sans-serif;font-size:13px;font-weight:bold;letter-spacing:2px;color:#5ab0ff;text-shadow:0 1px 3px #000;display:none;z-index:3';
    label.textContent = String(name || 'PLAYER').slice(0, 24);
    document.body.appendChild(label);
    var start = pos || { x: 0, y: 0, z: 0 };
    var group = mkNPC('', 0x3a5a7a, start.x || 0, start.z || 0);
    group.position.y = start.y || 0;
    var r = { group: group, label: label, target: { x: start.x || 0, y: start.y || 0, z: start.z || 0 }, yaw: 0, name: name, alive: true };
    MP.remotes[id] = r;
    setRemoteOnline(id, online);
    return r;
  }

  function setRemoteOnline(id, online) {
    var r = MP.remotes[id];
    if (!r) return;
    r.online = online;
    r.group.visible = online && r.alive;
    if (!online) r.label.style.display = 'none';
  }

  function removeAllRemotes() {
    Object.keys(MP.remotes).forEach(function (id) {
      var r = MP.remotes[id];
      if (r.group.parent) r.group.parent.remove(r.group);
      if (r.label.parentNode) r.label.parentNode.removeChild(r.label);
    });
    MP.remotes = {};
  }

  /* ---------- Match ---------- */

  function spawnPoint() {
    for (var i = 0; i < 40; i++) {
      var x = (Math.random() * 2 - 1) * (ARENA_HALF - 20);
      var z = (Math.random() * 2 - 1) * (ARENA_HALF - 20);
      if (!blocked(x, z, 1)) return { x: x, z: z };
    }
    return { x: 0, z: 0 };
  }

  function startArena() {
    nw(0xb8c9d6, 420);                 // clears the world; sets state = "play"
    MB = ARENA_HALF + 30;
    pg(ARENA_HALF * 2 + 20, ARENA_HALF * 2 + 20, 0x5b6b4a);
    var wall = new THREE.MeshLambertMaterial({ color: 0x6b6b66 });
    var crate = new THREE.MeshLambertMaterial({ color: 0x7a5a32 });
    box(0, -ARENA_HALF, ARENA_HALF * 2, 4, 5, wall);
    box(0, ARENA_HALF, ARENA_HALF * 2, 4, 5, wall);
    box(-ARENA_HALF, 0, 4, ARENA_HALF * 2, 5, wall);
    box(ARENA_HALF, 0, 4, ARENA_HALF * 2, 5, wall);
    for (var i = 0; i < 60; i++) {
      var x = (Math.random() * 2 - 1) * (ARENA_HALF - 10);
      var z = (Math.random() * 2 - 1) * (ARENA_HALF - 10);
      if (Math.abs(x) < 10 && Math.abs(z) < 10) continue;
      box(x, z, 2 + Math.random() * 4, 2 + Math.random() * 4, 1.5 + Math.random() * 2.5, crate);
    }
    var sp = spawnPoint();
    pinit(sp.x, 0, sp.z, {});
    total = 0;
    kills = 0;
    enemiesOff();
  }

  function enemiesOff() {
    en = [];
    vehs = [];
  }

  function startMatch() {
    MP.active = true;
    panel.style.display = 'none';
    startArena();
    Object.keys(MP.remotes).forEach(function (id) { world.add(MP.remotes[id].group); });
    upd();
    sub('Multiplayer: server ' + MP.room.code + '. No enemies here. Move with the other players.');
  }

  function leaveRoom(silent) {
    var roomId = MP.roomId;
    closeSocket();
    clearTimeout(ticketTimer);
    if (roomId && isOnline()) request('rooms:leave', { roomId: roomId }).catch(function () {});
    MP.room = null;
    MP.roomId = null;
    MP.myId = null;
    MP.retries = 0;
    MP.dying = false;
    MP.active = false;
    removeAllRemotes();
    if (!silent) refreshLobby();
    else setStatus('You left the server.');
  }

  MP.onDeath = function () {
    if (!MP.active || MP.dying) return;
    MP.dying = true;
    state = 'respawn';
    P.hp = 0;
    sub('You were killed. Respawning in ' + Math.round(RESPAWN_MS / 1000) + ' seconds.');
    sendWs({ type: 'state', payload: { alive: false } });
    setTimeout(function () {
      if (!MP.active) return;
      var sp = spawnPoint();
      pinit(sp.x, 0, sp.z, {});
      state = 'play';
      MP.dying = false;
      sendWs({ type: 'state', payload: { alive: true, hp: 100 } });
      sub('Respawned.');
    }, RESPAWN_MS);
  };

  /* Called every frame from game.js (only once per frame, after movement). */
  MP.frame = function (dt, now) {
    if (!MP.active) return;
    if (state === 'play' && MP.ws && MP.ws.readyState === 1) {
      if (now - lastPosSent >= POSITION_INTERVAL_MS) {
        lastPosSent = now;
        sendWs({ type: 'position', position: { x: P.x, y: P.y, z: P.z } });
      }
      if (now - lastStateSent >= STATE_INTERVAL_MS) {
        lastStateSent = now;
        sendWs({ type: 'state', payload: { yaw: P.yaw, alive: P.hp > 0, hp: Math.round(P.hp) } });
      }
    }
    var k = Math.min(1, dt * 12);
    var v = new THREE.Vector3();
    Object.keys(MP.remotes).forEach(function (id) {
      var r = MP.remotes[id];
      var g = r.group.position, t = r.target;
      g.x += (t.x - g.x) * k;
      g.y += (t.y - g.y) * k;
      g.z += (t.z - g.z) * k;
      r.group.rotation.y = r.yaw;
      if (!r.online || !r.alive) { r.label.style.display = 'none'; return; }
      v.set(g.x, g.y + 2.7, g.z).project(C);
      if (v.z > 1 || v.z < -1) { r.label.style.display = 'none'; return; }
      r.label.style.left = ((v.x + 1) / 2 * window.innerWidth) + 'px';
      r.label.style.top = ((1 - v.y) / 2 * window.innerHeight) + 'px';
      r.label.style.display = 'block';
    });
  };

  /* ---------- Popups: servers table, private join, create server (PRO) ---------- */

  var popup = document.createElement('div');
  popup.id = 'mpPopup';
  popup.style.cssText = 'position:fixed;inset:0;z-index:90;display:none;align-items:center;justify-content:center;background:rgba(0,0,0,.6);font-family:Arial,sans-serif;color:#e3ecd9';
  popup.innerHTML = '<div id="mpPopBox" style="background:#0c120c;border:1px solid #f0b429;padding:20px 24px;width:min(560px,92vw);max-height:84vh;overflow:auto"></div>';
  document.body.appendChild(popup);

  function showPopup(title, buildBody) {
    var box = document.getElementById('mpPopBox');
    box.innerHTML = '';
    var h = document.createElement('h3');
    h.textContent = title;
    h.style.cssText = 'margin:0 0 12px;color:#f0b429;letter-spacing:3px';
    box.appendChild(h);
    var body = document.createElement('div');
    box.appendChild(body);
    buildBody(body);
    var close = btn('CLOSE', function () { popup.style.display = 'none'; });
    close.style.marginTop = '14px';
    box.appendChild(close);
    popup.style.display = 'flex';
  }

  function note(text) {
    var n = document.createElement('div');
    n.style.cssText = 'opacity:.8;font-size:13px;margin:6px 0;line-height:1.5';
    n.textContent = text;
    return n;
  }

  function serverTable(rooms, onJoin) {
    var wrap = document.createElement('table');
    wrap.style.cssText = 'width:100%;border-collapse:collapse;font-size:14px';
    wrap.innerHTML = '<tr style="color:#f0b429;text-align:left"><th>CODE</th><th>PLAYERS</th><th>STATUS</th><th></th></tr>';
    if (!rooms.length) {
      var empty = document.createElement('tr');
      empty.innerHTML = '<td colspan="4" style="padding:10px 0;opacity:.7">No open servers right now.</td>';
      wrap.appendChild(empty);
    }
    rooms.forEach(function (room) {
      var tr = document.createElement('tr');
      tr.style.borderTop = '1px solid #1d241d';
      tr.innerHTML = '<td style="padding:7px 0">' + room.code + '</td><td>' + room.players.length + ' / ' + room.maxPlayers +
        '</td><td>' + (room.status || 'waiting') + '</td><td></td>';
      tr.lastChild.appendChild(btn('JOIN', function () { onJoin(room); }));
      wrap.appendChild(tr);
    });
    return wrap;
  }

  function openServers() {
    showPopup('SERVERS', function (body) {
      var status = note('Loading...');
      body.appendChild(status);
      request('rooms:list').then(function (data) {
        status.remove();
        body.appendChild(serverTable((data && data.rooms) || [], function (room) {
          popup.style.display = 'none';
          joinRoom(room.id);
        }));
      }).catch(function (e) { status.textContent = e.message; });
    });
  }

  function openPrivateJoin() {
    showPopup('PRIVATE JOIN', function (body) {
      body.appendChild(note('Enter the server code the host gave you.'));
      var input = document.createElement('input');
      input.type = 'text';
      input.maxLength = 12;
      input.placeholder = 'CODE';
      input.style.cssText = 'width:100%;padding:10px;font-size:18px;letter-spacing:4px;text-transform:uppercase;background:#100b0a;color:#fff;border:1px solid #6b7a63';
      body.appendChild(input);
      var msg = note('');
      body.appendChild(msg);
      var go = btn('JOIN', function () {
        var code = input.value.trim().toUpperCase();
        if (!code) { msg.textContent = 'Enter a code.'; return; }
        // The room list includes waiting rooms; match the code locally, then join by room id.
        request('rooms:list').then(function (data) {
          var room = ((data && data.rooms) || []).filter(function (r) { return r.code === code; })[0];
          if (!room) { msg.textContent = 'No server with this code.'; return; }
          popup.style.display = 'none';
          joinRoom(room.id);
        }).catch(function (e) { msg.textContent = e.message; });
      }, true);
      go.style.marginTop = '10px';
      body.appendChild(go);
      input.focus();
    });
  }

  function openCreateServer() {
    showPopup('CREATE SERVER (PRO)', function (body) {
      body.appendChild(note('Only PRO accounts can host a server. Server settings are not saved on the backend yet, so this form is a preview. Creating a room now uses the default settings.'));
      var fields = [
        ['Map', ['Arena (original)']],
        ['Max players', ['2', '4', '8', '16', '32']],
        ['Mode', ['Free for all (players)', 'Team vs team (players)', 'Bots (max 4, no teams)']],
        ['Bot difficulty', ['Easy', 'Normal', 'Hard']],
        ['Team', ['Team A', 'Team B', 'Spectator']],
        ['Starting money', ['1000', '2500', '5000']]
      ];
      fields.forEach(function (f) {
        var row = document.createElement('div');
        row.style.cssText = 'margin:8px 0';
        row.innerHTML = '<div style="margin-bottom:4px">' + f[0] + '</div>';
        var sel = document.createElement('select');
        sel.disabled = true;
        f[1].forEach(function (opt) { var o = document.createElement('option'); o.textContent = opt; sel.appendChild(o); });
        sel.style.cssText = 'width:100%;padding:8px;background:#100b0a;color:#fff;border:1px solid #6b7a63';
        row.appendChild(sel);
        body.appendChild(row);
      });
      var go = btn('CREATE', function () { createRoom(); popup.style.display = 'none'; });
      go.style.marginTop = '10px';
      body.appendChild(go);
    });
  }

  MP.lobby = function () {
    panel.style.display = 'flex';
    refreshLobby();
  };
  document.getElementById('mpBack').onclick = function () { panel.style.display = 'none'; };

  MP.leave = leaveRoom;


  /* ---------- Main menu: signed-in name, modes, Backpack, Achievements ---------- */

  var userBar = document.createElement('div');
  userBar.id = 'mpUserBar';
  userBar.style.cssText = 'position:absolute;left:0;right:0;bottom:14px;text-align:center;font-family:Arial,sans-serif;font-size:13px;letter-spacing:2px;color:#e3ecd9;opacity:.85;pointer-events:none';
  mmEl.appendChild(userBar);

  // Story mode uses the Battle Face character name. The Fuzz account name is used only in multiplayer (lobby).
  var PLAYER_CHARACTER = 'Tom';
  function renderUserBar() {
    userBar.textContent = 'STORY · PLAYING AS ' + PLAYER_CHARACTER.toUpperCase();
  }

  // Achievements are computed from local stats (see game STAT). Pure function, testable.
  var ACHIEVEMENTS = [
    { id: 'first-blood', name: 'First Blood', desc: 'Eliminate your first enemy', check: function (s) { return s.kills >= 1; } },
    { id: 'ten-down', name: 'Ten Down', desc: 'Eliminate 10 enemies', check: function (s) { return s.kills >= 10; } },
    { id: 'fifty-down', name: 'Fifty Down', desc: 'Eliminate 50 enemies', check: function (s) { return s.kills >= 50; } },
    { id: 'first-objective', name: 'Objective Complete', desc: 'Complete a mission', check: function (s) { return Object.keys(s.missions || {}).length >= 1; } },
    { id: 'half-campaign', name: 'Halfway There', desc: 'Complete 10 missions', check: function (s) { return Object.keys(s.missions || {}).length >= 10; } },
    { id: 'never-quit', name: 'Never Quit', desc: 'Fall 10 times and keep going', check: function (s) { return s.deaths >= 10; } }
  ];
  MP._achievements = function (stat) {
    return ACHIEVEMENTS.map(function (a) { return { id: a.id, name: a.name, desc: a.desc, unlocked: !!a.check(stat || {}) }; });
  };

  function openBackpack() {
    showPopup('BACKPACK', function (body) {
      body.appendChild(note('Choose a skin for each weapon. Skins you do not own are not shown. Reload the game after changing skins.'));
      if (!window.Skins) { body.appendChild(note('Skin system not loaded.')); return; }
      var owned = Skins._owned();
      var models = [
        ['ak', 'AK-47'], ['m4', 'M4A1'], ['pistol', 'M9 Pistol'], ['sniper', 'M24 Sniper'], ['smg', 'MP7 SMG'], ['spas', 'SPAS-12']
      ];
      models.forEach(function (m) {
        var row = document.createElement('div');
        row.style.cssText = 'margin:8px 0';
        row.innerHTML = '<div style="margin-bottom:4px">' + m[1] + '</div>';
        var sel = document.createElement('select');
        sel.style.cssText = 'width:100%;padding:8px;background:#100b0a;color:#fff;border:1px solid #6b7a63';
        var none = document.createElement('option');
        none.value = ''; none.textContent = 'Default';
        sel.appendChild(none);
        owned.filter(function (sk) { return Skins.WEAPON_MAP[sk.data.weapon].model === m[0]; }).forEach(function (sk) {
          var o = document.createElement('option');
          o.value = sk.id; o.textContent = sk.data.name + ' (' + sk.data.rarity + ')';
          sel.appendChild(o);
        });
        sel.value = Skins.loadout()[m[0]] || '';
        sel.onchange = function () { Skins.setLoadout(m[0], sel.value || null); };
        row.appendChild(sel);
        body.appendChild(row);
      });
      if (!owned.length) body.appendChild(note('You do not own any skins yet. Buy skins in Fuzz; they appear here automatically.'));
    });
  }

  function openAchievements() {
    showPopup('ACHIEVEMENTS', function (body) {
      var list = MP._achievements(window.STAT || {});
      var done = list.filter(function (a) { return a.unlocked; }).length;
      body.appendChild(note(done + ' / ' + list.length + ' unlocked. Progress is saved on this device.'));
      list.forEach(function (a) {
        var row = document.createElement('div');
        row.style.cssText = 'padding:9px 0;border-bottom:1px solid #1d241d;opacity:' + (a.unlocked ? '1' : '.5');
        row.innerHTML = '<b style="color:' + (a.unlocked ? '#f0b429' : '#e3ecd9') + '">' + (a.unlocked ? '\u2713 ' : '\u2022 ') + a.name + '</b><div style="font-size:13px;opacity:.8">' + a.desc + '</div>';
        body.appendChild(row);
      });
    });
  }

  function addMenuButton(label, onClick) {
    var b = document.createElement('button');
    b.textContent = label;
    b.style.cssText = 'padding:13px 22px;font-size:17px;letter-spacing:5px;text-align:left;background:#141a14;color:#e3ecd9;border:1px solid #6b7a63;cursor:pointer;font-weight:bold';
    b.onclick = onClick;
    document.getElementById('mmb').appendChild(b);
  }

  // Menu: PLAY becomes STORY (players vs bots missions); MULTIPLAYER stays; add BACKPACK and ACHIEVEMENTS.
  [].forEach.call(document.querySelectorAll('#mmb button'), function (b) {
    if (b.textContent === 'PLAY') b.textContent = 'STORY';
  });
  addMenuButton('BACKPACK', openBackpack);
  addMenuButton('ACHIEVEMENTS', openAchievements);
  renderUserBar();

  // Test hooks (no effect on gameplay)
  MP._request = request;
  MP._handleMessage = handleMessage;
  MP._pending = pending;

  window.MP = MP;
})();
