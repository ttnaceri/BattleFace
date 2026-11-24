// Put the .glb files into the "models" folder with EXACTLY these names.
// h = height in metres (people), len = length in metres, rotY = extra rotation (radians), dy = vertical offset.
// Optimized files (gltf-transform optimize: Draco / Meshopt / WebP) are supported.
const MODEL_CFG={
 sniper:{file:"thermal_sniper_rifle.glb",len:1.0},
 m4:{file:"m4_commando.glb",len:.72},
 ak:{file:"ak47.glb",len:.78},
 smg:{file:"smg_model.glb",len:.5},
 rpg:{file:"hand-held_portable_grenade_launcherrpg.glb",len:.9,rotY:Math.PI},
 pistol:{file:"scifi_pistol_fx20.glb",len:.26,dy:-.17},
 spas:{file:"combat_shotgun_franchi_spas_12.glb",len:.9,rotY:Math.PI},
 knife:{file:"combat_knife.glb",len:.3},
 flare:{file:"flare_gun.glb",len:.26,rotY:Math.PI},
 bullet:{file:"bullet_caliber_9x19.glb",len:.12},
 soldier:{file:"elite_federation_soldier.glb",h:1.9},
 makarov:{file:"vladimir_makarov.glb",h:1.9},
 shepherd:{file:"general_shepherd.glb",h:1.9},
 mask:{file:"ghost_mask.glb",h:.42},
 boat:{file:"hacker-craft_runabout.glb",len:6},
 sdkfz:{file:"sdkfz_222.glb",len:5},
 humvee:{file:"low_poly_humvee_free.glb",len:4.8},
 apc:{file:"military_apc.glb",len:7},
 btr:{file:"btr-82at_apc__russian_army_warno_mod.glb",len:7.7},
 tank:{file:"c1_ariete_italian_mbt.glb",len:9.7},
 truck:{file:"fmtv_m1085a_6x6_cargo_truck.glb",len:8},
 snowmobile:{file:"ski_patrol_snowmobile_medpoly.glb",len:3},
 mh6:{file:"mh-6_little_bird_low_poly.glb",len:10},
 tiger:{file:"eurocopter_tiger_attack_helicopter.glb",len:14},
 c17:{file:"c-17_globemaster_iii__low_poly_3d_aircraft.glb",len:36},
 f111:{file:"f-111f_aardvark_with_gbu-10.glb",len:15},
 carrier:{file:"gerald_ford_aircraft_carrier.glb",len:330,dy:-27},
 water:{file:"ocean__water_perfect_loop.glb",len:1},
 night:{file:"night_sky_visible_spectrum_monochromatic.glb",len:1}
};
