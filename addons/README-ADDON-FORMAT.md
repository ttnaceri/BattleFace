# Battle Face addons

Each addon is one folder inside `addons/` with an `addon.json` file.
After adding or removing a folder, run `BUILD-ADDONS-INDEX.ps1` (Windows), then reload the game.
Open **MULTIPLAYER -> ADDONS** to enable or disable them. Invalid addons are listed as INVALID and are never applied.

## addon.json (schema 1)

| field     | type   | rules |
|-----------|--------|-------|
| schema    | number | must be `1` |
| id        | string | 3-40 chars, `a-z 0-9 -`, unique |
| name      | string | 1-40 chars |
| version   | string | `1.0.0` form |
| type      | string | `weapon` or `hud` |
| target    | string | weapon only: `rifle`, `pistol`, `sniper`, `smg`, `shotgun`, `rpg` (hud: `hud`) |
| changes   | object | only the keys listed below; any other key makes the addon invalid |

Weapon `changes` (all optional, at least one required):
- `damage` 1-200 (body damage per bullet)
- `headshot` 1-400 (headshot damage)
- `magazine` 1-200 (rounds per magazine)
- `fireRateMs` 30-2000 (milliseconds between shots)
- `auto` true/false (automatic fire)

HUD `changes` (at least one required):
- `accentColor` `#rrggbb` (labels and the player name)
- `crosshairColor` `#rrggbb`

Unknown fields are rejected on purpose: an addon cannot run code, load URLs or touch anything outside these values.

## Example
```json
{
  "schema": 1,
  "id": "example-heavy-rifle",
  "name": "Heavy Rifle (example)",
  "version": "1.0.0",
  "type": "weapon",
  "target": "rifle",
  "changes": { "damage": 22, "headshot": 66, "magazine": 40, "fireRateMs": 110 }
}
```

## Prompt for an AI to write a new addon

Copy this, then describe the mod you want at the end:

> You write addons for Battle Face. An addon is one JSON file, `addon.json`, and nothing else.
> Output ONLY the JSON object, no explanation, no markdown fences.
> Required keys: schema (always 1), id (lowercase letters, digits and dashes, 3-40 chars), name (max 40 chars), version (x.y.z), type ("weapon" or "hud"), target, changes.
> For type "weapon", target is one of rifle, pistol, sniper, smg, shotgun, rpg. Allowed changes: damage (1-200), headshot (1-400), magazine (1-200), fireRateMs (30-2000), auto (true/false). At least one change is required.
> For type "hud", target is "hud". Allowed changes: accentColor and crosshairColor, both #rrggbb. At least one is required.
> Do not add any other keys. Do not use values outside these ranges.
> Mod I want: <describe it here>

Ask for a weapon example to check the output: `schema`, one weapon target, and only allowed changes.
