BATTLE FACE - Tom's campaign (three.js)
1) .glb files go into "module" (weapon, solider, transport, prop, extra/item) as listed in models.js. .mp3 files go into "sound".
2) Run RUN-GAME.bat (Windows) or RUN-GAME.sh (Mac/Linux); needs Python; opens http://localhost:8000.
3) Main menu: Play, Missions, Profile, Settings, Controls, Credits, Exit. 22 missions.

MULTIPLAYER (Fuzz)
------------------
Multiplayer works only when the game runs inside the Fuzz game player (iframe). Outside Fuzz, the
menu's MULTIPLAYER lobby says "Offline" and the single-player game works as before.

How it connects:
- The game talks to Fuzz with postMessage only ("fuzz:multiplayer:request" / "fuzz:multiplayer:response").
  The Fuzz token never reaches the game. The server takes the player identity from the Fuzz session.
- Fuzz identity (id, nickname) is for display only.
- Admin must add this game's exact origin (the URL where the game is hosted) in
  Admin -> Multiplayer backends -> allowed origins, or the WebSocket is refused.
- Room size comes from the server (MULTIPLAYER_MAX_PLAYERS in the backend); the game does not hard-code it.

What is synced in this version:
- Room join/leave/matchmaking, reconnect (up to 5 tries, new ticket each time).
- Player positions (10 Hz), yaw/alive (4 Hz), names above friends (blue).
- Multiplayer matches use a shared arena with no enemies. Death = respawn after 3 seconds.

Not yet synced (next step): shooting damage between players, kills, enemy AI, mission progress.
Damage from clients would be client-trusted, which the Fuzz docs say must be documented.

Tests (optional, needs Node.js):
  cd tests && npm install && npm test

LOBBY (v3)
----------
MULTIPLAYER -> SERVERS      table of open servers (code, players, status), JOIN.
MULTIPLAYER -> PRIVATE JOIN enter the server code from the host, then JOIN.
MULTIPLAYER -> CREATE SERVER (PRO) preview form. Not active yet: PRO status and server settings
                            (map, mode, bots, teams, money) need Fuzz/backend support first.
MULTIPLAYER -> ADDONS       enable or disable JSON addons from the addons/ folder.
Addons: see addons/README-ADDON-FORMAT.md. Run BUILD-ADDONS-INDEX.ps1 after adding a folder.
