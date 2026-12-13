BATTLE FACE - Tom's campaign (three.js)
1) .glb files go into "module" (weapon, solider, transport, prop, extra/item) as listed in models.js. .mp3 files go into "sound".
2) Run RUN-GAME.bat (Windows) or RUN-GAME.sh (Mac/Linux); needs Python; opens http://localhost:8000.
3) Main menu: Play, Missions, Profile, Settings, Controls, Credits, Exit. 22 missions.
4) When embedded in Fuzz, the game uses the authenticated Fuzz parent bridge for public profile display and session telemetry; standalone/offline play remains local.
5) In a Fuzz-authenticated session, choose ONLINE MULTIPLAYER to matchmake, create a room, or join by code. Hold Tab during play to view room players and their online status.
