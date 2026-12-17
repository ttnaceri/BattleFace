# Battle Face - skin inventory contract (for the Fuzz backend)

Battle Face applies only skins the signed-in player owns. It asks Fuzz for that list through the
existing game bridge. Nothing else is needed from Fuzz for skins.

## Bridge request (game -> Fuzz)
The game posts this to the parent window:
```json
{ "type": "fuzz:multiplayer:request", "requestId": "<string>", "action": "inventory:skins" }
```
The game sends no user id, token or other fields. Fuzz must take the user from the authenticated session.

## Bridge response (Fuzz -> game)
```json
{ "type": "fuzz:multiplayer:response", "requestId": "<same>", "success": true,
  "data": { "skins": [ { "id": "firedancer" }, { "id": "..." } ] } }
```
- `id` must equal a folder name in the game's `skins/` folder (e.g. `firedancer`).
- Return only skins the user owns in the inventory (status owned / equipped, not sold or expired).
- Return at most 200 entries. Errors: `success: false` with a short `error` text.

## Backend rules
1. Read the user from the authenticated Fuzz session only. Never from the request.
2. Ownership check is server-side. The game trusts this list only for display of cosmetic skins.
3. Do not return prices, tokens, emails or other personal data in this response.
4. Add the action to the bridge allow-list. The game sends only the request shape above.
5. Keep the response small and cacheable for about 60 seconds.

## What the game does with it
- Owned skins with a matching weapon are applied (texture, fire/reload sound).
- Skins a player does not own are never loaded.
- Skins do not change damage, speed or any gameplay value.
- Offline (not inside Fuzz) or on error: no skins, default weapons.

## Mods
Mods (weapon/vehicle stat files such as `weapons/ak-47.json`) are not loaded by the game yet.
Those JSON files are reference data for future work only.
