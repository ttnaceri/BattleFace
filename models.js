// Models are loaded from the "module" folder (sub-folders: weapon, solider, transport, prop, extra/item).
// h = height in metres (people), len = length in metres, rotY = extra rotation (radians), dy = vertical offset.
const MODEL_DIR="module";
const MODEL_CFG={
 sniper:{file:"weapon/thermal_sniper_rifle.glb",len:1.0},
 m4:{file:"weapon/m4_commando.glb",len:.72},
 ak:{file:"weapon/ak47-optimized.glb",len:.78},
 smg:{file:"weapon/smg_model.glb",len:.5},
 rpg:{file:"weapon/hand-held_portable_grenade_launcherrpg.glb",len:.9,rotY:Math.PI},
 pistol:{file:"weapon/scifi_pistol_fx20.glb",len:.26,dy:-.17},
 spas:{file:"weapon/combat_shotgun_franchi_spas_12.glb",len:.9,rotY:Math.PI},
 knife:{file:"weapon/combat_knife.glb",len:.3},
 flare:{file:"weapon/flare_gun.glb",len:.26,rotY:Math.PI},
 bullet:{file:"extra/item/bullet_caliber_9x19.glb",len:.12},
 soldier:{file:"solider/elite_federation_soldier.glb",h:1.9},
 makarov:{file:"solider/vladimir_makarov.glb",h:1.9},
 shepherd:{file:"solider/general_shepherd.glb",h:1.9},
 mask:{file:"solider/ghost_mask.glb",h:.42},
 boat:{file:"transport/hacker-craft_runabout.glb",len:6},
 sdkfz:{file:"transport/sdkfz_222.glb",len:5},
 humvee:{file:"transport/low_poly_humvee_free.glb",len:4.8},
 apc:{file:"transport/military_apc.glb",len:7},
 btr:{file:"transport/btr-82at_apc__russian_army_warno_mod.glb",len:7.7},
 tank:{file:"transport/c1_ariete_italian_mbt.glb",len:9.7},
 truck:{file:"transport/fmtv_m1085a_6x6_cargo_truck.glb",len:8},
 snowmobile:{file:"transport/ski_patrol_snowmobile_medpoly.glb",len:3},
 mh6:{file:"transport/mh-6_little_bird_low_poly.glb",len:10},
 tiger:{file:"transport/eurocopter_tiger_attack_helicopter.glb",len:14},
 c17:{file:"transport/c-17_globemaster_iii__low_poly_3d_aircraft.glb",len:36},
 f111:{file:"transport/f-111f_aardvark_with_gbu-10.glb",len:15},
 carrier:{file:"prop/gerald_ford_aircraft_carrier.glb",len:330,dy:-27},
 water:{file:"prop/ocean__water_perfect_loop.glb",len:1},
 night:{file:"prop/night_sky_visible_spectrum_monochromatic.glb",len:1}
};
