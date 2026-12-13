(function () {
  "use strict";

  const parentOrigin = document.referrer ? (() => {
    try { return new URL(document.referrer).origin; } catch (_) { return null; }
  })() : null;

  const badge = document.createElement("div");
  badge.id = "fuzz-status";
  badge.style.cssText = "position:fixed;right:12px;bottom:12px;z-index:100;display:none;padding:7px 10px;border-radius:4px;background:#111c;color:#fff;font:12px Arial";
  document.addEventListener("DOMContentLoaded", () => document.body.appendChild(badge));

  function setStatus(text, online) {
    badge.textContent = text;
    badge.style.display = "block";
    badge.style.border = online ? "1px solid #43b581" : "1px solid #ed5555";
  }

  function updateNetworkStatus() {
    const embedded = Boolean(parentOrigin && window.self !== window.parent);
    setStatus(!embedded ? "Local mode" : navigator.onLine ? "Internet available" : "Offline - local play", embedded && navigator.onLine);
  }
  window.addEventListener("online", updateNetworkStatus);
  window.addEventListener("offline", updateNetworkStatus);

  function request(action, payload) {
    return new Promise((resolve, reject) => {
      if (!parentOrigin || window.self === window.parent) {
        reject(new Error("Fuzz bridge mavjud emas"));
        return;
      }
      const requestId = crypto.randomUUID();
      const timer = setTimeout(() => reject(new Error("Fuzz so‘rovi vaqti tugadi")), 15000);
      function receive(event) {
        if (event.origin !== parentOrigin || event.source !== window.parent) return;
        const data = event.data;
        if (data?.type !== "fuzz:multiplayer:response" || data.requestId !== requestId) return;
        clearTimeout(timer);
        window.removeEventListener("message", receive);
        if (data.success) resolve(data.data);
        else reject(new Error(data.error || "Fuzz xatosi"));
      }
      window.addEventListener("message", receive);
      window.parent.postMessage({ type: "fuzz:multiplayer:request", action, requestId, ...payload }, parentOrigin);
    });
  }

  let sessionId = null;
  let sessionTimer = null;

  async function startSession(gameId, mode, version) {
    sessionId = crypto.randomUUID();
    try {
      await postSession("/start", { gameId, sessionId, mode, version });
      setStatus("Fuzz account connected", true);
    } catch (error) {
      sessionId = null;
      setStatus(navigator.onLine ? "Fuzz login unavailable - local play" : "Offline - local play", false);
      console.warn("[Fuzz] Session tracking unavailable; continuing locally.", error.message);
      return;
    }
    if (sessionTimer) clearInterval(sessionTimer);
    sessionTimer = setInterval(async () => {
      if (!navigator.onLine || !sessionId) return;
      try {
        await postSession("/heartbeat", { sessionId });
      } catch (error) {
        setStatus("Fuzz connection lost - local play", false);
        console.warn("[Fuzz] Session heartbeat failed.", error.message);
      }
    }, 30000);
  }

  async function endSession(result, score) {
    if (!sessionId) return;
    try {
      await postSession("/end", { sessionId, result, score });
    } catch (error) {
      console.warn("[Fuzz] Session end could not be synchronized.", error.message);
    }
    sessionId = null;
    if (sessionTimer) clearInterval(sessionTimer);
    sessionTimer = null;
  }

  function postSession(path, body) {
    if (!parentOrigin || window.self === window.parent) return Promise.reject(new Error("Fuzz bridge mavjud emas"));
    const action = path === "/start"
      ? "fuzz:session:start"
      : path === "/heartbeat"
        ? "fuzz:session:heartbeat"
        : "fuzz:session:end";
    return fuzzRequest(action, body);
  }

  function fuzzRequest(action, payload) {
    return request(action, payload);
  }

  let multiplayerRoom = null;
  let multiplayerSocket = null;
  let reconnectTimer = null;
  let leaveRequested = false;

  function dispatchMultiplayer(data) {
    window.dispatchEvent(new CustomEvent("fuzz:multiplayer", { detail: data }));
  }

  async function connectToRoom(room) {
    multiplayerRoom = room;
    leaveRequested = false;
    const ticketData = await request("rooms:ticket", { roomId: room.id });
    const socket = new WebSocket(ticketData.websocketUrl);
    multiplayerSocket = socket;
    socket.addEventListener("open", () => {
      setStatus(`Online room ${room.code}`, true);
      dispatchMultiplayer({ type: "connected", room });
    });
    socket.addEventListener("message", (event) => {
      if (typeof event.data !== "string" || event.data.length > 13000) return;
      try { dispatchMultiplayer(JSON.parse(event.data)); } catch (_) {}
    });
    socket.addEventListener("close", () => {
      if (multiplayerSocket !== socket) return;
      multiplayerSocket = null;
      dispatchMultiplayer({ type: "disconnected" });
      if (!leaveRequested && multiplayerRoom) {
        setStatus("Online room disconnected; reconnecting...", false);
        reconnectTimer = setTimeout(() => {
          connectToRoom(multiplayerRoom).catch(() => {
            setStatus("Online room reconnect failed", false);
          });
        }, 3000);
      }
    });
    socket.addEventListener("error", () => setStatus("Online connection error", false));
  }

  async function joinMultiplayer(action, roomCode) {
    if (!window.FuzzIntegration.isInFuzz || !navigator.onLine) {
      throw new Error("Online multiplayer requires an online Fuzz session");
    }
    const joined = await request(action, roomCode ? { roomId: roomCode } : {});
    await connectToRoom(joined.room);
    return joined.room;
  }

  async function leaveMultiplayer() {
    leaveRequested = true;
    if (reconnectTimer) clearTimeout(reconnectTimer);
    reconnectTimer = null;
    if (multiplayerSocket) multiplayerSocket.close(1000, "Leaving room");
    const room = multiplayerRoom;
    multiplayerRoom = null;
    window.FuzzIntegration.multiplayerRoom = null;
    if (room) await request("rooms:leave", { roomId: room.id });
    dispatchMultiplayer({ type: "left" });
    updateNetworkStatus();
  }

  function sendPosition(position) {
    if (multiplayerSocket?.readyState !== WebSocket.OPEN) return;
    multiplayerSocket.send(JSON.stringify({ type: "position", position }));
  }

  window.FuzzIntegration = {
    isInFuzz: Boolean(parentOrigin && window.self !== window.parent),
    isOnline: () => navigator.onLine,
    request,
    startSession,
    endSession,
    joinMultiplayer,
    leaveMultiplayer,
    sendPosition,
    multiplayerRoom: null,
  };

  const onlineButton = document.getElementById("online");
  if (onlineButton) {
    onlineButton.style.display = "block";
    if (!window.FuzzIntegration.isInFuzz) {
      onlineButton.textContent = "MULTIPLAYER · FUZZ LOGIN";
      onlineButton.addEventListener("click", () => {
        window.alert("Multiplayer o‘ynash uchun Battle Face’ni Fuzz akkauntingiz orqali oching.");
      });
    }
  }

  if (parentOrigin && window.self !== window.parent) {
    window.addEventListener("message", (event) => {
      if (event.origin !== parentOrigin || event.source !== window.parent) return;
      if (event.data?.type === "fuzz:identity" && event.data.profile) {
        const id = typeof event.data.profile.id === "string" ? event.data.profile.id : "";
        const nickname = typeof event.data.profile.nickname === "string"
          ? event.data.profile.nickname.slice(0, 40)
          : "";
        if (id || nickname) {
          window.FuzzIntegration.profile = { id, nickname: nickname || "Player" };
          const callsign = document.getElementById("pn");
          if (callsign) callsign.textContent = nickname || "Player";
        }
      }
      if (event.data?.type === "fuzz:break-menu" && typeof event.data.paused === "boolean") {
        window.dispatchEvent(new CustomEvent("fuzz:pause", { detail: { paused: event.data.paused } }));
      }
    });

    if (onlineButton) {
      onlineButton.addEventListener("click", async () => {
        try {
          if (multiplayerRoom) {
            await leaveMultiplayer();
            onlineButton.textContent = "ONLINE MULTIPLAYER";
            return;
          }
          const choice = window.prompt("Type M to matchmake, C to create a room, or J to join by code.", "M");
          if (!choice) return;
          const normalized = choice.trim().toUpperCase();
          const action = normalized === "C" ? "rooms:create" : normalized === "J" ? "rooms:join" : "rooms:matchmake";
          const roomCode = normalized === "J" ? window.prompt("Enter room code:") : "";
          if (normalized === "J" && !roomCode) return;
          const room = await joinMultiplayer(action, roomCode);
          window.FuzzIntegration.multiplayerRoom = room;
          onlineButton.textContent = `LEAVE ROOM ${room.code}`;
        } catch (error) {
          window.alert(error.message || "Could not connect to multiplayer");
        }
      });
    }
  }

  updateNetworkStatus();
})();
