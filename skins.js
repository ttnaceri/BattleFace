/* Battle Face - skin system (skins only; mods are not loaded).
 * Skins live in skins/<id>/skin.json. A skin is applied ONLY if the player owns it.
 * Ownership comes from the Fuzz inventory through the Fuzz bridge (action "inventory:skins").
 * Offline or without that action: no skins are applied, default weapons are used.
 */
(function () {
  'use strict';

  var RARITIES = ['Common', 'Uncommon', 'Rare', 'Epic', 'Legendary'];
  // Skin "weapon" name -> in-game weapon key (WMDL) and sound key (SND.fire / wkey)
  var WEAPON_MAP = {
    'AK-47': { model: 'ak', sound: 'ak' },
    'M4A1': { model: 'm4', sound: 'm4' },
    'M9 Pistol': { model: 'pistol', sound: 'pistol' },
    'M24 Sniper': { model: 'sniper', sound: 'sniper' },
    'MP7 SMG': { model: 'smg', sound: 'smg' },
    'SPAS-12': { model: 'spas', sound: 'spas' },
    'Combat Knife': { model: 'knife', sound: null },
    'RPG-7': { model: 'rpg', sound: null }
  };
  var ALLOWED = ['id', 'name', 'weapon', 'rarity', 'game-price', 'description', 'texture', 'model',
    'weapon_image', 'sound_effects', 'game'];
  var SAFE_FILE = /^[A-Za-z0-9_.-]{1,80}$/;

  var skins = [];          // all valid skins: { id, folder, data }
  var owned = [];          // ids the player owns (from Fuzz)
  var applied = {};        // weapon key -> skin id

  function safeFile(name) { return typeof name === 'string' && SAFE_FILE.test(name) && name.indexOf('..') < 0; }

  /* Pure validator for skin.json. Returns { ok, error, value }. */
  function validate(raw) {
    function bad(m) { return { ok: false, error: m }; }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return bad('skin.json must be an object');
    for (var k in raw) if (ALLOWED.indexOf(k) < 0) return bad('unknown field "' + k + '"');
    if (typeof raw.name !== 'string' || !raw.name.trim() || raw.name.length > 60) return bad('name: 1-60 chars');
    if (!(raw.weapon in WEAPON_MAP)) return bad('weapon must be one of: ' + Object.keys(WEAPON_MAP).join(', '));
    if (RARITIES.indexOf(raw.rarity) < 0) return bad('rarity must be one of: ' + RARITIES.join(', '));
    if (raw.game !== 'Battle Face') return bad('game must be "Battle Face"');
    if (raw['game-price'] !== undefined && (typeof raw['game-price'] !== 'number' || raw['game-price'] < 0)) return bad('game-price must be a number >= 0');
    if (raw.description !== undefined && (typeof raw.description !== 'string' || raw.description.length > 300)) return bad('description: up to 300 chars');
    for (var f of ['texture', 'model', 'weapon_image']) {
      if (raw[f] !== undefined && !safeFile(raw[f])) return bad(f + ' must be a plain file name');
    }
    var se = raw.sound_effects;
    if (se !== undefined) {
      if (!se || typeof se !== 'object') return bad('sound_effects must be an object');
      for (var sk in se) if (['fire', 'reload', 'equip'].indexOf(sk) < 0) return bad('sound "' + sk + '" is not allowed');
      for (var sk2 in se) if (!safeFile(se[sk2])) return bad('sound file for ' + sk2 + ' must be a plain file name');
    }
    return { ok: true, value: raw };
  }

  /* Loads skins/index.json and each skins/<id>/skin.json. */
  function load() {
    return fetch('skins/index.json', { cache: 'no-store' }).then(function (r) { return r.json(); }).catch(function () { return []; })
      .then(function (folders) {
        if (!Array.isArray(folders)) folders = [];
        return Promise.all(folders.map(function (id) {
          if (!safeFile(id)) return null;
          return fetch('skins/' + id + '/skin.json', { cache: 'no-store' }).then(function (r) {
            if (!r.ok) throw new Error('HTTP ' + r.status);
            return r.json();
          }).then(function (raw) {
            var v = validate(raw);
            if (!v.ok) { console.warn('skin ' + id + ': ' + v.error); return null; }
            return { id: id, folder: 'skins/' + id + '/', data: v.value };
          }).catch(function (e) { console.warn('skin ' + id + ': ' + e.message); return null; });
        }));
      }).then(function (list) {
        skins = list.filter(Boolean);
        return skins;
      });
  }

  /* Asks Fuzz which skins the signed-in player owns. Falls back to none. */
  function syncOwned() {
    if (!window.MP || typeof window.MP._request !== 'function') { owned = []; return Promise.resolve(owned); }
    return window.MP._request('inventory:skins').then(function (data) {
      owned = Array.isArray(data && data.skins) ? data.skins.map(function (s) { return String(s.id || s); }) : [];
      return owned;
    }).catch(function () { owned = []; return owned; });
  }

  function setOwnedForTest(ids) { owned = ids.slice(); }

  function ownedSkins() {
    return skins.filter(function (s) { return owned.indexOf(s.id) >= 0; });
  }

  function loadSoundOverride(path, sndKey) {
    if (!sndKey || !window.SND || typeof SA === 'undefined' || typeof SOK === 'undefined') return;
    var a = new Audio();
    a.preload = 'auto';
    a.addEventListener('canplaythrough', function () { SOK[path] = 1; }, { once: true });
    a.src = path;
    SA[path] = a;
    SND.fire[sndKey] = path;
  }

  /* Applies owned skins to the in-game weapons. Call once models are ready. */
  var LOADOUT_KEY = 'bfloadout';
  function loadout() {
    try { return JSON.parse(localStorage.getItem(LOADOUT_KEY) || '{}'); } catch (e) { return {}; }
  }
  function setLoadout(model, skinId) {
    var m = loadout();
    if (skinId) m[model] = skinId; else delete m[model];
    try { localStorage.setItem(LOADOUT_KEY, JSON.stringify(m)); } catch (e) { /* private mode */ }
  }
  // The skin the player picked for a weapon model, only if they still own it.
  function chosenFor(model) {
    var pick = loadout()[model];
    return ownedSkins().filter(function (s) { return WEAPON_MAP[s.data.weapon].model === model; })
      .filter(function (s) { return s.id === pick; })[0] || null;
  }

  function apply() {
    Object.keys(WEAPON_MAP).map(function (k) { return WEAPON_MAP[k].model; }).forEach(function (model) {
      var s = chosenFor(model);
      if (!s || applied[model] === s.id) return;
      var map = WEAPON_MAP[s.data.weapon];
      applied[map.model] = s.id;
      var se = s.data.sound_effects || {};
      if (se.fire && map.sound) loadSoundOverride(s.folder + se.fire, map.sound);
      if (s.data.texture && typeof THREE !== 'undefined' && typeof WMDL !== 'undefined' && WMDL[map.model]) {
        new THREE.TextureLoader().load(s.folder + s.data.texture, function (tex) {
          tex.encoding = THREE.sRGBEncoding;
          WMDL[map.model].traverse(function (o) {
            if (o.isMesh && o.material) {
              (Array.isArray(o.material) ? o.material : [o.material]).forEach(function (m) { m.map = tex; m.needsUpdate = true; });
            }
          });
        }, undefined, function () { console.warn('skin texture missing: ' + s.data.texture); });
      }
    });
  }

  window.Skins = {
    validate: validate, load: load, syncOwned: syncOwned, apply: apply,
    _setOwnedForTest: setOwnedForTest, _skins: function () { return skins; }, _applied: applied,
    _owned: function () { return ownedSkins(); }, loadout: loadout, setLoadout: setLoadout, chosenFor: chosenFor,
    WEAPON_MAP: WEAPON_MAP
  };
})();
