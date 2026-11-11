#!/usr/bin/env node
// GENERATED-FILE AUTHOR: bowels-features.
// Emits Decayed_Reality_BP/feature_rules/bowels_registration.json and Decayed_Reality_BP/features/bowels/**/*.json
// for the fast native C++ feature-based generator of custom dimension decayed:bowels across all 9 Wither Storm scale tiers (s0..s8).
//   node tools/gen/bowels-features.mjs           regenerate all outputs
//   node tools/gen/bowels-features.mjs --check   exit 1 if any committed output is missing, modified, or extra

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const FORMAT_VERSION = "1.21.40";
const NS = "decayed";
const FEATURE_DIR = "Decayed_Reality_BP/features/bowels";
const RULE_PATH = "Decayed_Reality_BP/feature_rules/bowels_registration.json";

export const BOWELS_TIERS = [
  { tier: 0, key: "s0", R: 14, CEIL_BASE: 82, CEIL_DOME: 4, ALLOW_POOLS: 0, NECROTIC: 0 },
  { tier: 1, key: "s1", R: 26, CEIL_BASE: 87, CEIL_DOME: 6, ALLOW_POOLS: 0, NECROTIC: 0 },
  { tier: 2, key: "s2", R: 42, CEIL_BASE: 95, CEIL_DOME: 9, ALLOW_POOLS: 1, NECROTIC: 0 },
  { tier: 3, key: "s3", R: 38, CEIL_BASE: 92, CEIL_DOME: 8, ALLOW_POOLS: 1, NECROTIC: 1 },
  { tier: 4, key: "s4", R: 72, CEIL_BASE: 108, CEIL_DOME: 14, ALLOW_POOLS: 1, NECROTIC: 0 },
  { tier: 5, key: "s5", R: 128, CEIL_BASE: 120, CEIL_DOME: 18, ALLOW_POOLS: 1, NECROTIC: 0 },
  { tier: 6, key: "s6", R: 192, CEIL_BASE: 132, CEIL_DOME: 24, ALLOW_POOLS: 2, NECROTIC: 0 },
  { tier: 7, key: "s7", R: 272, CEIL_BASE: 144, CEIL_DOME: 28, ALLOW_POOLS: 2, NECROTIC: 0 },
  { tier: 8, key: "s8", R: 416, CEIL_BASE: 156, CEIL_DOME: 32, ALLOW_POOLS: 2, NECROTIC: 0 }
];

function createEmitter() {
  const files = new Map();

  function addFeature(relName, featureType, body) {
    if (relName.includes("null")) {
      throw new Error(`Forbidden substring in feature identifier: ${relName}`);
    }
    const id = `${NS}:bowels/${relName}`;
    const repoRelPath = `${FEATURE_DIR}/${relName}.json`;
    const doc = {
      format_version: FORMAT_VERSION,
      [featureType]: {
        description: { identifier: id },
        ...body
      }
    };
    if (files.has(repoRelPath)) {
      throw new Error(`Duplicate feature path emitted: ${repoRelPath}`);
    }
    files.set(repoRelPath, doc);
    return id;
  }

  function scatter(relName, placesFeature, distribution) {
    if (typeof distribution.iterations === "string") {
      const stmts = distribution.iterations.split(";").filter((s) => s.trim().length > 0).length;
      if (stmts >= 55) {
        throw new Error(`Molang statement count ${stmts} in ${relName} exceeds 55-statement limit`);
      }
    }
    return addFeature(relName, "minecraft:scatter_feature", {
      places_feature: placesFeature,
      distribution: {
        iterations: distribution.iterations,
        coordinate_eval_order: distribution.coordinate_eval_order ?? "xzy",
        x: distribution.x ?? 0,
        y: distribution.y ?? 0,
        z: distribution.z ?? 0
      }
    });
  }

  function gate(relName, conditionExpr, placesFeature) {
    return scatter(`gates/${relName}`, placesFeature, {
      iterations: `(${conditionExpr}) ? 1 : 0`,
      coordinate_eval_order: "xzy",
      x: 0,
      y: 0,
      z: 0
    });
  }

  function columnRun(relName, placesFeature, startExpr, countExpr) {
    return scatter(relName, placesFeature, {
      iterations: `t.column_y = (${startExpr}) - 1; return math.max(0, ${countExpr});`,
      coordinate_eval_order: "xzy",
      x: 0,
      y: "t.column_y = t.column_y + 1; return t.column_y;",
      z: 0
    });
  }

  function aggregate(relName, featureIds, firstSuccess = false) {
    return addFeature(relName, "minecraft:aggregate_feature", {
      ...(firstSuccess ? { early_out: "first_success" } : {}),
      features: featureIds
    });
  }

  function singleBlock(relName, placesBlock, mayReplace) {
    return addFeature(`blocks/${relName}`, "minecraft:single_block_feature", {
      places_block: placesBlock,
      enforce_placement_rules: false,
      enforce_survivability_rules: false,
      ...(mayReplace ? { may_replace: mayReplace } : {})
    });
  }

  function setRaw(repoRelPath, doc) {
    files.set(repoRelPath, doc);
  }

  return { files, scatter, gate, columnRun, aggregate, singleBlock, setRaw };
}

function buildStage0Molang(tierSpec) {
  const r = `${tierSpec.R}.0`;
  const hasSanctum = tierSpec.tier >= 5 ? 1 : 0;
  return [
    "t.column_y = 44;",
    "t.lx = math.mod(math.mod(v.worldx, 8192) + 8192, 8192) - 4210;",
    "t.lz = math.mod(math.mod(v.worldz, 8192) + 8192, 8192) - 4128;",
    "t.dist = math.sqrt(t.lx * t.lx + t.lz * t.lz);",
    "v.n1 = q.noise(v.worldx * 0.031 + 17.3, v.worldz * 0.031 - 41.7);",
    "v.rx = 0.8 * v.worldx + 0.6 * v.worldz;",
    "v.rz = (-0.6) * v.worldx + 0.8 * v.worldz;",
    "v.n2 = q.noise(v.rx * 0.067 - 23.1, v.rz * 0.067 + 59.4);",
    "v.n3 = q.noise(v.worldx * 0.14 + 7.5, v.worldz * 0.14 + 13.9);",
    "t.in_corridor = (math.abs(t.lx) <= 5.5 || math.abs(t.lz) <= 5.5) ? 1 : 0;",
    "t.in_sanctum = (t.dist <= 13.0) ? 1 : 0;",
    "t.wx = t.lx + 114;",
    "t.wz = t.lz + 32;",
    `t.in_sanctum_pit = (${hasSanctum} == 1 && ((t.wx >= 0 && t.wx <= 228 && t.wz >= 20 && t.wz <= 43) || (t.wx >= 88 && t.wx <= 135 && t.wz >= 6 && t.wz <= 56))) ? 1 : 0;`,
    `t.in_sanctum_spire = (${hasSanctum} == 1 && t.wx >= 92 && t.wx <= 131 && t.wz >= 14 && t.wz <= 59) ? 1 : 0;`,
    `t.wall_r = ${r} * (0.86 + 0.18 * v.n1 + 0.08 * v.n2) + (t.in_corridor ? 4.0 : 0.0);`,
    "t.inside = (t.dist < t.wall_r) ? 1 : 0;",
    "t.rim_dist = t.dist - t.wall_r;",
    "t.has_shell = (t.rim_dist <= 5.0) ? 1 : 0;",
    "t.edge = math.clamp((t.wall_r - t.dist) / 8.0, 0.0, 1.0);",
    "t.rib_wave = math.sin(t.dist * 24.0 + v.n2 * 45.0);",
    `t.necrotic = ${tierSpec.NECROTIC};`,
    "return 1;"
  ].join(" ");
}

function buildStage1Molang(tierSpec) {
  const r = `${tierSpec.R}.0`;
  const ceilBase = `${tierSpec.CEIL_BASE}.0`;
  const ceilDome = `${tierSpec.CEIL_DOME}.0`;
  const allowPools = `${tierSpec.ALLOW_POOLS}`;
  return [
    "t.chamber_floor = (t.in_sanctum == 1 || t.in_corridor == 1) ? 70 : math.floor(70.0 + (v.n1 * 3.5 + v.n2 * 2.0) * (1.0 - t.in_corridor) + (1.0 - t.edge) * 3.0);",
    "t.rim_top = math.floor(78.0 + 10.0 * math.max(0.0, 1.0 - t.rim_dist / 5.0) + v.n2 * 2.0);",
    "t.floor_y = (t.in_sanctum_pit == 1) ? 63 : ((t.inside == 1) ? t.chamber_floor : ((t.has_shell == 1) ? t.rim_top : 48));",
    `t.chamber_ceil = math.max(t.chamber_floor + 6, math.floor(75.0 + (${ceilBase} + ${ceilDome} * (1.0 - math.clamp(t.dist / ${r}, 0.0, 1.0)) - 75.0) * math.sqrt(t.edge) - ((t.rib_wave > 0.65) ? 3.0 : 0.0) + v.n2 * 2.5));`,
    "t.ceil_y = (t.in_sanctum_spire == 1) ? 63 : ((t.inside == 1) ? t.chamber_ceil : t.rim_top);",
    "t.shell_top = (t.in_sanctum_spire == 1) ? 63 : ((t.inside == 1) ? (t.ceil_y + 4) : t.rim_top);",
    `t.has_pool = (t.in_sanctum_pit == 0 && t.in_sanctum_spire == 0 && t.inside == 1 && ${allowPools} > 0 && t.in_sanctum == 0 && t.in_corridor == 0 && t.edge > 0.35 && t.chamber_floor <= 67) ? ${allowPools} : 0;`,
    "t.ortho = 2.0 * v.n1 - 3.5 * v.n2;",
    "t.pool_acid = (t.has_pool == 2) ? ((t.ortho > (-0.35)) ? 1 : 0) : ((t.has_pool == 1 && t.necrotic == 0 && t.ortho > 0.35) ? 1 : 0);",
    "t.pool_top = (t.has_pool > 0) ? 68 : t.floor_y;",
    "t.rib_col = (t.in_sanctum_pit == 0 && t.in_sanctum_spire == 0 && t.inside == 1 && t.in_sanctum == 0 && t.in_corridor == 0 && t.has_pool == 0 && t.edge > 0.25 && t.dist > 18.0 && t.rib_wave > 0.86 && v.n3 > 0.42) ? 1 : 0;",
    "t.m_val = v.n1 * 0.55 + v.n2 * 0.35 + v.n3 * 0.25;",
    "t.mat_std = (t.m_val < (-0.2)) ? 2 : ((t.m_val < (-0.09)) ? 3 : ((t.m_val < 0.05) ? 0 : ((t.m_val < 0.16) ? 1 : ((t.m_val < 0.25) ? 4 : 5))));",
    "t.mat_nec = (t.m_val < (-0.14)) ? 2 : ((t.m_val < 0.05) ? 3 : ((t.m_val < 0.14) ? 0 : ((t.m_val < 0.21) ? 1 : ((t.m_val < 0.27) ? 4 : 5))));",
    "t.mat = (t.necrotic == 1) ? t.mat_nec : t.mat_std;",
    "t.d_val = v.n2 * 0.65 - v.n3 * 0.55;",
    "t.debris = (t.d_val < (-0.2)) ? 0 : ((t.d_val < (-0.06)) ? 1 : ((t.d_val < 0.06) ? 2 : ((t.d_val < 0.2) ? 3 : 4)));",
    "t.dk_val = v.n1 * 0.65 - v.n2 * 0.65;",
    "t.decor_kind = (t.dk_val < (-0.22)) ? 0 : ((t.dk_val < (-0.11)) ? 1 : ((t.dk_val < (-0.02)) ? 2 : ((t.dk_val < 0.06) ? 3 : ((t.dk_val < 0.15) ? 4 : ((t.dk_val < 0.25) ? 5 : 6)))));",
    "t.ceil_decor_kind = (v.n2 > 0.14) ? 0 : ((v.n2 > 0.02) ? 1 : ((v.n2 > (-0.10)) ? 2 : ((v.n2 > (-0.22)) ? 3 : 4)));",
    "t.nerve_vein = (math.abs(v.n1 - v.n2 * 0.7) < 0.055 && v.n3 > 0.0) ? ((v.n3 > 0.22) ? 2 : 1) : 0;",
    "t.decor_ok = (t.in_sanctum_pit == 0 && t.in_sanctum_spire == 0 && t.inside == 1 && t.in_sanctum == 0 && t.in_corridor == 0 && t.has_pool == 0 && t.rib_col == 0 && t.mat != 5 && v.n3 > 0.34) ? 1 : 0;",
    "t.ceil_decor_ok = (t.in_sanctum_spire == 0 && t.inside == 1 && t.rib_col == 0 && (t.ceil_y - t.pool_top) >= 5 && t.mat != 5 && v.n3 < (-0.33)) ? 1 : 0;",
    "return 1;"
  ].join(" ");
}

export function build() {
  const E = createEmitter();

  // 1. Leaf single_block_feature definitions (100% registry-safe blocks verified against Decayed_Reality_BP/blocks & vanilla)
  const bAir = E.singleBlock("air", "minecraft:air");
  const bStormFleshA = E.singleBlock("storm_flesh_a", {
    name: "decayed:storm_flesh_a",
    states: { "minecraft:block_face": "up" }
  });
  const bStormFleshE = E.singleBlock("storm_flesh_e", {
    name: "decayed:storm_flesh_e",
    states: { "minecraft:block_face": "up" }
  });
  const bStormFleshF = E.singleBlock("storm_flesh_f", {
    name: "decayed:storm_flesh_f",
    states: { "minecraft:block_face": "up" }
  });
  const bBleedingMost = E.singleBlock("bleeding_storm_flesh_most", {
    name: "decayed:bleeding_storm_flesh",
    states: { "decayed:bloodness": "most" }
  });
  const bBleedingFilled = E.singleBlock("bleeding_storm_flesh_filled", {
    name: "decayed:bleeding_storm_flesh",
    states: { "decayed:bloodness": "filled" }
  });
  const bBurnedFlesh = E.singleBlock("burned_storm_flesh", "decayed:burned_storm_flesh");
  const bHardenedFlesh = E.singleBlock("hardened_storm_flesh", "decayed:hardened_storm_flesh");
  const bWitherSlime = E.singleBlock("wither_slime", "decayed:wither_slime");
  const bWitheredStone = E.singleBlock("withered_stone", "decayed:withered_stone");
  const bWitheredCobble = E.singleBlock("withered_cobblestone", "decayed:withered_cobblestone");
  const bWitheredSand = E.singleBlock("withered_compressed_sand", "decayed:withered_compressed_sand");
  const bWitheredTiles = E.singleBlock("withered_tiles", "decayed:withered_tiles");
  const bWitheredPlanks = E.singleBlock("withered_planks", "decayed:withered_planks");
  const bWitheredFleshBlock = E.singleBlock("withered_flesh_block", "decayed:withered_flesh_block");

  const bMeatPillar = E.singleBlock("meat_pillar_middle", {
    name: "decayed:meat_pillar_middle",
    states: { "minecraft:block_face": "up" }
  });
  const bMeatPillarTop = E.singleBlock(
    "meat_pillar_top",
    {
      name: "decayed:meat_pillar_top",
      states: { "minecraft:block_face": "up" }
    },
    ["minecraft:air"]
  );
  const bMeatPillarTopDown = E.singleBlock(
    "meat_pillar_top_down",
    {
      name: "decayed:meat_pillar_top",
      states: { "minecraft:block_face": "down" }
    },
    ["minecraft:air"]
  );
  const bBoneBlock = E.singleBlock("withered_bone_block", {
    name: "decayed:withered_bone_block",
    states: { "minecraft:block_face": "up" }
  });

  const fluidSourceStates = {
    "decayed:fluid_amount": 8,
    "decayed:fluid_falling": false,
    "decayed:fluid_covered": false,
    "decayed:fluid_shaped": false
  };
  const bStormedBlood = E.singleBlock("stormed_blood", {
    name: "decayed:stormed_blood",
    states: fluidSourceStates
  });
  const bStomachAcid = E.singleBlock("stormed_stomach_acid", {
    name: "decayed:stormed_stomach_acid",
    states: fluidSourceStates
  });

  const bStalagmiteFloor = E.singleBlock(
    "withered_stalagmite_floor",
    {
      name: "decayed:withered_stalagmite",
      states: { "minecraft:block_face": "up", "decayed:segment": "tip" }
    },
    ["minecraft:air"]
  );
  const bStalagmiteCeil = E.singleBlock(
    "withered_stalagmite_ceiling",
    {
      name: "decayed:withered_stalagmite",
      states: { "minecraft:block_face": "down", "decayed:segment": "tip" }
    },
    ["minecraft:air"]
  );
  const bCrimsonFungus = E.singleBlock("crimson_fungus", "minecraft:crimson_fungus", ["minecraft:air"]);
  const bCrimsonRoots = E.singleBlock("crimson_roots", "minecraft:crimson_roots", ["minecraft:air"]);
  const bWeepingVines = E.singleBlock("weeping_vines", "minecraft:weeping_vines", ["minecraft:air"]);
  const bWitheredMushroom = E.singleBlock("withered_mushroom", "decayed:withered_mushroom", ["minecraft:air"]);
  const bWitheredMushroomModelNorth = E.singleBlock(
    "withered_mushroom_model_north",
    {
      name: "decayed:withered_mushroom_model",
      states: { "minecraft:cardinal_direction": "north" }
    },
    ["minecraft:air"]
  );
  const bWitheredMushroomModelSouth = E.singleBlock(
    "withered_mushroom_model_south",
    {
      name: "decayed:withered_mushroom_model",
      states: { "minecraft:cardinal_direction": "south" }
    },
    ["minecraft:air"]
  );
  const bTwistedMushroomFloor = E.singleBlock(
    "twisted_withered_mushroom_floor",
    {
      name: "decayed:twisted_withered_mushroom",
      states: { "minecraft:block_face": "up" }
    },
    ["minecraft:air"]
  );
  const bTwistedMushroomCeil = E.singleBlock(
    "twisted_withered_mushroom_ceiling",
    {
      name: "decayed:twisted_withered_mushroom",
      states: { "minecraft:block_face": "down" }
    },
    ["minecraft:air"]
  );
  const bBleedingNode = E.singleBlock(
    "bleeding_flesh_node",
    {
      name: "decayed:bleeding_storm_flesh",
      states: { "decayed:bloodness": "filled" }
    },
    ["minecraft:air"]
  );

  // 2. Column-hoisted subfloor & rim fill (Y = 49 .. t.floor_y - 1; sanctum band fills Y = 49 .. 63)
  // Decision is made ONCE per column instead of at every Y voxel, dispatching straight to single_block_feature.
  const subStart = "49";
  const subCount = "(t.has_shell == 1) ? ((t.in_sanctum_pit == 1) ? 15 : (t.floor_y - 49)) : 0";
  const subColRun = (suffix, blockId) => E.columnRun(`sub_col_${suffix}`, blockId, subStart, subCount);

  const pickSubfloor = E.aggregate(
    "pick_subfloor",
    [
      E.gate("sub_col_vein", "t.mat == 2 || t.nerve_vein == 2 || (t.necrotic == 1 && v.n3 > 0.28)", subColRun("vein", bBleedingFilled)),
      E.gate("sub_col_necrotic", "t.mat == 3 || (t.necrotic == 1 && v.n2 < (-0.1))", subColRun("necrotic", bBurnedFlesh)),
      E.gate("sub_col_debris_stone", "t.mat == 4 && t.debris == 0", subColRun("stone", bWitheredStone)),
      E.gate("sub_col_debris_cobble", "t.mat == 4 && t.debris == 1", subColRun("cobble", bWitheredCobble)),
      E.gate("sub_col_debris_sand", "t.mat == 4 && t.debris == 2", subColRun("sand", bWitheredSand)),
      E.gate("sub_col_debris_tiles", "t.mat == 4 && t.debris == 3", subColRun("tiles", bWitheredTiles)),
      E.gate("sub_col_debris_planks", "t.mat == 4", subColRun("planks", bWitheredPlanks)),
      E.gate("sub_col_sinew_e", "t.mat == 1 && v.n3 > 0.0", subColRun("sinew_e", bStormFleshE)),
      E.gate("sub_col_sinew_f", "t.mat == 1", subColRun("sinew_f", bStormFleshF)),
      E.gate("sub_col_visceral", "t.mat == 5", subColRun("visceral", bWitheredFleshBlock)),
      subColRun("flesh_a", bStormFleshA)
    ],
    true
  );

  // 3. Digested debris picker for 1-block road/floor top layer
  const pickDebris = E.aggregate(
    "pick_debris",
    [
      E.gate("debris_stone", "t.debris == 0", bWitheredStone),
      E.gate("debris_cobble", "t.debris == 1", bWitheredCobble),
      E.gate("debris_sand", "t.debris == 2", bWitheredSand),
      E.gate("debris_tiles", "t.debris == 3", bWitheredTiles),
      bWitheredPlanks
    ],
    true
  );

  // 4. Walkable Sanctum & Cardinal Arterial Highway Surface Picker
  const pickRoadTop = E.aggregate(
    "pick_road_top",
    [
      E.gate("road_sanctum_inner", "t.in_sanctum == 1 && t.dist <= 6.5", bWitheredTiles),
      E.gate("road_sanctum_outer", "t.in_sanctum == 1", bHardenedFlesh),
      E.gate("road_necrotic", "t.necrotic == 1 && v.n3 > 0.0", bBurnedFlesh),
      E.gate("road_debris", "t.mat == 4", pickDebris),
      E.gate("road_flesh", "t.mat == 1 || t.mat == 0", bWitheredFleshBlock),
      bHardenedFlesh
    ],
    true
  );

  // 5. Cavern Floor Top Picker (Y = t.floor_y, skipped when t.has_shell == 0 or t.in_sanctum_band == 1)
  const pickFloorTop = E.aggregate(
    "pick_floor_top",
    [
      E.gate("top_outer_seal", "t.inside == 0", bHardenedFlesh),
      E.gate("top_road", "t.in_sanctum == 1 || t.in_corridor == 1", pickRoadTop),
      E.gate("top_pool_bed_necrotic", "t.has_pool > 0 && t.necrotic == 1", bBurnedFlesh),
      E.gate("top_pool_bed", "t.has_pool > 0", bHardenedFlesh),
      E.gate("top_nerve_vein", "t.nerve_vein == 2 && t.mat != 4 && t.mat != 5", bBleedingFilled),
      E.gate("top_nerve_glow", "t.nerve_vein == 1 && t.mat != 4 && t.mat != 5", bBleedingMost),
      E.gate("top_bleeding_filled", "t.mat == 2 && v.n3 > 0.15", bBleedingFilled),
      E.gate("top_bleeding_most", "t.mat == 2", bBleedingMost),
      E.gate("top_burned", "t.mat == 3", bBurnedFlesh),
      E.gate("top_debris", "t.mat == 4", pickDebris),
      E.gate("top_slime", "t.mat == 5", bWitherSlime),
      E.gate("top_flesh_e", "t.mat == 1 && v.n3 > 0.0", bStormFleshE),
      E.gate("top_flesh_f", "t.mat == 1", bStormFleshF),
      E.gate("top_withered_flesh", "v.n2 > 0.22", bWitheredFleshBlock),
      bStormFleshA
    ],
    true
  );

  // 6. Pool Fluid Picker (Y = t.floor_y + 1 .. t.pool_top when t.has_pool > 0)
  const pickPoolFluid = E.aggregate(
    "pick_pool_fluid",
    [
      E.gate("pool_acid", "t.pool_acid == 1", bStomachAcid),
      bStormedBlood
    ],
    true
  );

  // 7. Rib / Meat Pillar Picker (Y = t.floor_y + 1 .. t.ceil_y - 1 when t.rib_col == 1)
  const pickRibPillar = E.aggregate(
    "pick_rib_pillar",
    [
      E.gate(
        "rib_bone_joint",
        "v.worldy <= (t.floor_y + 2) || v.worldy >= (t.ceil_y - 2) || v.n1 > 0.25",
        bBoneBlock
      ),
      bMeatPillar
    ],
    true
  );

  // 8. Column-hoisted Ceiling Skin (Y = t.ceil_y) + Thin 4-Block Carapace (Y = t.ceil_y + 1 .. t.ceil_y + 4)
  const pickCeilSkin = E.aggregate(
    "pick_ceil_skin",
    [
      E.gate("ceil_rib_arch", "t.rib_wave > 0.65", bBoneBlock),
      E.gate("ceil_nerve_vein", "t.nerve_vein == 2 && t.mat != 4", bBleedingFilled),
      E.gate("ceil_nerve_glow", "t.nerve_vein == 1 && t.mat != 4", bBleedingMost),
      E.gate("ceil_bleeding_filled", "t.mat == 2 && v.n3 > 0.15", bBleedingFilled),
      E.gate("ceil_bleeding_most", "t.mat == 2 || (t.necrotic == 1 && v.n3 > 0.2)", bBleedingMost),
      E.gate("ceil_burned", "t.mat == 3", bBurnedFlesh),
      E.gate("ceil_debris", "t.mat == 4", pickDebris),
      E.gate("ceil_flesh_f", "t.mat == 1 && v.n3 > 0.0", bStormFleshF),
      E.gate("ceil_flesh_e", "t.mat == 1", bStormFleshE),
      bStormFleshA
    ],
    true
  );

  const ceilCrustStart = "t.ceil_y + 1";
  const ceilCrustCount = "(t.inside == 1 && t.in_sanctum_spire == 0) ? 4 : 0";
  const ceilColRun = (suffix, blockId) => E.columnRun(`ceil_col_${suffix}`, blockId, ceilCrustStart, ceilCrustCount);

  const pickCeilCrust = E.aggregate(
    "pick_ceil_crust",
    [
      E.gate("ceil_col_burned", "t.mat == 3", ceilColRun("burned", bBurnedFlesh)),
      E.gate("ceil_col_flesh_e", "t.mat == 1", ceilColRun("flesh_e", bStormFleshE)),
      E.gate("ceil_col_flesh_a", "t.mat == 0 || t.mat == 2", ceilColRun("flesh_a", bStormFleshA)),
      ceilColRun("hardened", bHardenedFlesh)
    ],
    true
  );

  // 9. Floor & Ceiling Decor Pickers (using 100% registry-safe glowing & organic blocks)
  const pickDecorFloor = E.aggregate(
    "pick_decor_floor",
    [
      E.gate("decor_stalagmite", "t.decor_kind == 0", bStalagmiteFloor),
      E.gate("decor_withered_mushroom", "t.decor_kind == 1", bWitheredMushroom),
      E.gate("decor_pillar", "t.decor_kind == 2", bMeatPillarTop),
      E.gate("decor_mushroom_model_n", "t.decor_kind == 3 && v.n1 > 0.0", bWitheredMushroomModelNorth),
      E.gate("decor_mushroom_model_s", "t.decor_kind == 3", bWitheredMushroomModelSouth),
      E.gate("decor_twisted_mushroom", "t.decor_kind == 4", bTwistedMushroomFloor),
      E.gate("decor_bleeding_node", "t.decor_kind == 5", bBleedingNode),
      E.gate("decor_fungus", "v.n1 > 0.0", bCrimsonFungus),
      bCrimsonRoots
    ],
    true
  );

  const pickDecorCeiling = E.aggregate(
    "pick_decor_ceiling",
    [
      E.gate("ceil_decor_stalactite", "t.ceil_decor_kind == 0", bStalagmiteCeil),
      E.gate("ceil_decor_twisted_mushroom", "t.ceil_decor_kind == 1", bTwistedMushroomCeil),
      E.gate("ceil_decor_bleeding_node", "t.ceil_decor_kind == 2", bBleedingNode),
      E.gate("ceil_decor_pillar", "t.ceil_decor_kind == 3", bMeatPillarTopDown),
      bWeepingVines
    ],
    true
  );

  // 10. Shared Vertical Column Sequence (NO air writes on fresh void chunks!)
  const placeSentinelFloor = E.scatter("place_sentinel_floor", bHardenedFlesh, {
    iterations: 1,
    coordinate_eval_order: "xzy",
    x: 0,
    y: 44,
    z: 0
  });
  const runBasalCrust = E.columnRun("run_basal_crust", bHardenedFlesh, "45", "(t.has_shell == 1) ? 4 : 0");
  const placeFloorTop = E.scatter("place_floor_top", pickFloorTop, {
    iterations: "(t.has_shell == 1 && t.in_sanctum_pit == 0) ? 1 : 0",
    coordinate_eval_order: "xzy",
    x: 0,
    y: "t.floor_y",
    z: 0
  });
  const runPool = E.columnRun(
    "run_pool",
    pickPoolFluid,
    "t.floor_y + 1",
    "(t.has_pool > 0) ? (t.pool_top - t.floor_y) : 0"
  );
  const runRibPillar = E.columnRun(
    "run_rib_pillar",
    pickRibPillar,
    "t.floor_y + 1",
    "(t.rib_col == 1) ? (t.ceil_y - t.floor_y - 1) : 0"
  );
  const placeCeilSkin = E.scatter("place_ceil_skin", pickCeilSkin, {
    iterations: "(t.inside == 1 && t.in_sanctum_spire == 0) ? 1 : 0",
    coordinate_eval_order: "xzy",
    x: 0,
    y: "t.ceil_y",
    z: 0
  });
  const decorFloor = E.scatter("decor_floor", pickDecorFloor, {
    iterations: "(t.decor_ok == 1) ? 1 : 0",
    coordinate_eval_order: "xzy",
    x: 0,
    y: "t.floor_y + 1",
    z: 0
  });
  const decorCeiling = E.scatter("decor_ceiling", pickDecorCeiling, {
    iterations: "(t.ceil_decor_ok == 1) ? 1 : 0",
    coordinate_eval_order: "xzy",
    x: 0,
    y: "t.ceil_y - 1",
    z: 0
  });

  const fillFeature = E.aggregate("fill", [
    placeSentinelFloor,
    runBasalCrust,
    pickSubfloor,
    placeFloorTop,
    runPool,
    runRibPillar,
    placeCeilSkin,
    pickCeilCrust,
    decorFloor,
    decorCeiling
  ]);

  // Separate upgrade-only cavity air carver (used ONLY when upgrading an already-generated chunk to a higher tier)
  const runCavityAir = E.columnRun(
    "run_cavity_air",
    bAir,
    "t.pool_top + 1",
    "(t.inside == 1 && t.in_sanctum_spire == 0) ? (t.ceil_y - t.pool_top - 1) : 0"
  );

  // 11. Scale Tier Entry Points: chunk_s0..chunk_s8 + upgrade-only carve_s0..carve_s8
  const tierEntryIds = [];
  for (const tierSpec of BOWELS_TIERS) {
    const s0 = buildStage0Molang(tierSpec);
    const s1 = buildStage1Molang(tierSpec);

    const stage1Id = E.scatter(`col_${tierSpec.key}_stage1`, fillFeature, {
      iterations: s1,
      coordinate_eval_order: "xzy",
      x: 0,
      y: 0,
      z: 0
    });
    const stage0Id = E.scatter(`col_${tierSpec.key}_stage0`, stage1Id, {
      iterations: s0,
      coordinate_eval_order: "xzy",
      x: 0,
      y: 0,
      z: 0
    });
    const chunkId = E.scatter(`chunk_${tierSpec.key}`, stage0Id, {
      iterations: 256,
      coordinate_eval_order: "xzy",
      x: { distribution: "fixed_grid", extent: [0, 15] },
      y: 0,
      z: { distribution: "fixed_grid", extent: [0, 15] }
    });
    tierEntryIds.push(chunkId);

    const carveStage1Id = E.scatter(`carve_${tierSpec.key}_stage1`, runCavityAir, {
      iterations: s1,
      coordinate_eval_order: "xzy",
      x: 0,
      y: 0,
      z: 0
    });
    const carveStage0Id = E.scatter(`carve_${tierSpec.key}_stage0`, carveStage1Id, {
      iterations: s0,
      coordinate_eval_order: "xzy",
      x: 0,
      y: 0,
      z: 0
    });
    const carveId = E.scatter(`carve_${tierSpec.key}`, carveStage0Id, {
      iterations: 256,
      coordinate_eval_order: "xzy",
      x: { distribution: "fixed_grid", extent: [0, 15] },
      y: 0,
      z: { distribution: "fixed_grid", extent: [0, 15] }
    });
    tierEntryIds.push(carveId);
  }

  // 12. Registration aggregate & registration-only feature rule hook
  const registerAllId = E.aggregate("register_all", tierEntryIds);
  E.setRaw(RULE_PATH, {
    format_version: FORMAT_VERSION,
    "minecraft:feature_rules": {
      description: {
        identifier: `${NS}:bowels_registration`,
        places_feature: registerAllId
      },
      conditions: {
        placement_pass: "first_pass",
        "minecraft:biome_filter": [
          {
            test: "has_biome_tag",
            operator: "==",
            value: "decayed_bowels_registration_only"
          }
        ]
      },
      distribution: {
        iterations: 1,
        coordinate_eval_order: "xzy",
        x: 0,
        y: 0,
        z: 0
      }
    }
  });

  const sorted = {};
  for (const k of [...E.files.keys()].sort()) {
    sorted[k] = E.files.get(k);
  }
  return sorted;
}

function serialize(doc) {
  return JSON.stringify(doc, null, 2) + "\n";
}

function walkJsonFiles(absDir, out = []) {
  if (!fs.existsSync(absDir)) return out;
  for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
    const full = path.join(absDir, entry.name);
    if (entry.isDirectory()) walkJsonFiles(full, out);
    else if (entry.name.endsWith(".json")) out.push(full);
  }
  return out;
}

function toPosixRel(absPath) {
  return path.relative(REPO_ROOT, absPath).split(path.sep).join("/");
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) {
  const files = build();
  const expectedRelSet = new Set(Object.keys(files));
  const existingBowlsAbs = walkJsonFiles(path.join(REPO_ROOT, FEATURE_DIR));

  if (process.argv.includes("--dump")) {
    process.stdout.write(JSON.stringify(files));
  } else if (process.argv.includes("--check")) {
    const stale = [];
    for (const [relPath, doc] of Object.entries(files)) {
      const absPath = path.join(REPO_ROOT, relPath);
      if (!fs.existsSync(absPath) || fs.readFileSync(absPath, "utf8") !== serialize(doc)) {
        stale.push(relPath);
      }
    }
    for (const absPath of existingBowlsAbs) {
      const relPath = toPosixRel(absPath);
      if (!expectedRelSet.has(relPath)) stale.push(relPath);
    }
    for (const p of stale) console.error(`bowels-features: out of date: ${p}`);
    if (stale.length > 0) {
      console.error("bowels-features: stale. Run: node tools/gen/bowels-features.mjs");
      process.exitCode = 1;
    } else {
      console.log(`bowels-features: ${Object.keys(files).length} files up to date`);
    }
  } else {
    for (const absPath of existingBowlsAbs) {
      const relPath = toPosixRel(absPath);
      if (!expectedRelSet.has(relPath)) fs.rmSync(absPath, { force: true });
    }
    for (const [relPath, doc] of Object.entries(files)) {
      const absPath = path.join(REPO_ROOT, relPath);
      fs.mkdirSync(path.dirname(absPath), { recursive: true });
      fs.writeFileSync(absPath, serialize(doc), "utf8");
    }
    console.log(`bowels-features: wrote ${Object.keys(files).length} files`);
  }
}
