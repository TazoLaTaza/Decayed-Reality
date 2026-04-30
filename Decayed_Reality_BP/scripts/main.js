// src/lightBlock.js
import { system, world } from "@minecraft/server";
var BLOCK_CHECK_INTERVAL = 4;
var PORTAL_DELAY = 80;
var PORTAL_TARGET = { x: 100124.5, y: 270, z: 2.5 };
var OVERWORLD;
system.run(() => {
  OVERWORLD = world.getDimension("overworld");
});
var INTERACT_COOLDOWN = 4;
var BLUE_FIRE_COOLDOWN = 20;
var portalCooldown = /* @__PURE__ */ new Set();
var blueFireCooldown = /* @__PURE__ */ new Set();
var lampCooldown = /* @__PURE__ */ new Set();
var IGNITE_MAP = /* @__PURE__ */ new Map([
  ["decayed:formidibomb", "misc:primed_formidibomb"],
  ["decayed:super_tnt", "misc:primed_supertnt"]
]);
var LAMP_IDS = /* @__PURE__ */ new Set([
  "minecraftstorymode:redstone_lamp_blue",
  "minecraftstorymode:redstone_lamp_green",
  "minecraftstorymode:redstone_lamp_orange",
  "minecraftstorymode:redstone_lamp_purple",
  "minecraftstorymode:redstone_lamp_red",
  "minecraftstorymode:redstone_lamp_yellow"
]);
function applyBlueFire(player) {
  try {
    player.setOnFire(BLUE_FIRE_COOLDOWN, true);
  } catch {
  }
}
function toggleLampState(block) {
  if (!LAMP_IDS.has(block.typeId)) return;
  const perm = block.permutation;
  const powered = perm.getState("block:powered");
  if (typeof powered !== "boolean") return;
  try {
    block.setPermutation(perm.withState("block:powered", !powered));
    block.dimension.playSound("random.lever_click", block.location, { pitch: 1, volume: powered ? 0.5 : 0.6 });
  } catch {
  }
}
system.runInterval(() => {
  for (const player of world.getPlayers()) {
    if (!player?.isValid) continue;
    let block;
    try {
      block = player.dimension.getBlock(player.location);
    } catch {
      continue;
    }
    if (!block) continue;
    if (block.typeId === "decayed:sky_city_portal_x" && !portalCooldown.has(player.id)) {
      portalCooldown.add(player.id);
      try {
        player.addEffect("nausea", 100, { amplifier: 0, showParticles: true });
      } catch {
      }
      system.runTimeout(() => {
        try {
          player.teleport(PORTAL_TARGET, { dimension: OVERWORLD, keepVelocity: false });
        } catch {
        }
        try {
          player.runCommand("camera @s fade time 0 5 1 color 1 1 1");
          player.runCommand("title @a times 1 100 10");
          player.runCommand("title @s title \xA76Entering \xA73\xA7lSky City\xA7r");
          player.runCommand("title @s actionbar Tip: \xA72Don't \xA74Fall!\xA7r");
        } catch {
        }
        portalCooldown.delete(player.id);
      }, PORTAL_DELAY);
    }
    if (block.typeId === "decayed:blue_fire_block" && !blueFireCooldown.has(player.id)) {
      blueFireCooldown.add(player.id);
      applyBlueFire(player);
      system.runTimeout(() => blueFireCooldown.delete(player.id), BLUE_FIRE_COOLDOWN);
    }
  }
}, BLOCK_CHECK_INTERVAL);
world.afterEvents.itemStartUseOn.subscribe(({ source: player, block, itemStack }) => {
  if (!player?.isValid || !block || !itemStack) return;
  if (itemStack.typeId === "minecraft:flint_and_steel") {
    const primed = IGNITE_MAP.get(block.typeId);
    if (primed) {
      const p = block.location;
      try {
        block.setType("minecraft:air");
        block.dimension.spawnEntity(primed, { x: p.x + 0.5, y: p.y, z: p.z + 0.5 });
      } catch {
      }
      return;
    }
  }
  if (!LAMP_IDS.has(block.typeId) || lampCooldown.has(player.id)) return;
  lampCooldown.add(player.id);
  toggleLampState(block);
  system.runTimeout(() => lampCooldown.delete(player.id), INTERACT_COOLDOWN);
});

// src/mobflee.js
import { system as system2, world as world2 } from "@minecraft/server";
var TICK_RATE = 4;
var CACHE_TICKS = 50;
var CLEANUP_TICKS = 600;
var BASE_FLEE_STRENGTH = 0.35;
var RANDOM_SWAY = 0.15;
var RANDOM_OFFSET_STRENGTH = 0.25;
var GRAVITY_FIX = -0.2;
var FALL_SPEED = -0.45;
var BASE_RADIUS_DRAGON = 100;
var BASE_RADIUS_WITHER = 35;
var FLEE_DISTANCE_MIN = 55;
var FLEE_DISTANCE_MAX = 70;
var OBSTACLE_CHECK_INTERVAL = 10;
var DRAGON_VARIANT_IGNORE = /* @__PURE__ */ new Set([0, 13, 14, 15]);
var OVERWORLD2;
system2.run(() => {
  OVERWORLD2 = world2.getDimension("overworld");
});
var FLYING_MOBS = /* @__PURE__ */ new Set(["minecraft:phantom", "minecraft:bat", "minecraft:allay", "minecraft:vex", "minecraft:parrot", "minecraft:bee", "minecraft:ghast"]);
var IMMUNE_MOBS = /* @__PURE__ */ new Set(["minecraft:enderman", "minecraft:armor_stand", "decayed:thrown_elixir", "minecraft:happy_ghast", "minecraft:iron_golem", "minecraft:wolf", "minecraft:warden"]);
var NON_SOLID = /* @__PURE__ */ new Set(["minecraft:air", "minecraft:water", "minecraft:flowing_water", "minecraft:grass", "minecraft:short_grass", "minecraft:tall_grass", "minecraft:fern", "minecraft:large_fern", "minecraft:snow_layer", "minecraft:carpet", "minecraft:dandelion", "minecraft:poppy", "minecraft:red_flower", "minecraft:yellow_flower"]);
var fleeNoise = /* @__PURE__ */ new Map();
var lastDir = /* @__PURE__ */ new Map();
var cachedThreats = [];
var lastCacheTick = -1;
var lastCleanupTick = -1;
var isValid = (e) => {
  try {
    return !!e?.isValid;
  } catch {
    return false;
  }
};
var clamp = (v, a, b3) => v < a ? a : v > b3 ? b3 : v;
function refreshThreatCaches() {
  cachedThreats = [];
  try {
    for (const d of OVERWORLD2.getEntities({ type: "minecraft:ender_dragon" })) {
      if (!isValid(d)) continue;
      const variant3 = d.getComponent("minecraft:variant")?.value ?? 0;
      if (DRAGON_VARIANT_IGNORE.has(variant3)) continue;
      cachedThreats.push({ entityRef: d, type: "dragon", variant: variant3, baseRadius: BASE_RADIUS_DRAGON, radiusScale: 3 });
    }
  } catch {
  }
  try {
    for (const w of OVERWORLD2.getEntities({ type: "decayed:commanded_wither" })) {
      if (!isValid(w)) continue;
      const variant3 = w.getComponent("minecraft:mark_variant")?.value ?? 0;
      cachedThreats.push({ entityRef: w, type: "wither", variant: variant3, baseRadius: BASE_RADIUS_WITHER, radiusScale: 0.5 });
    }
  } catch {
  }
}
function cleanupMaps() {
  const keep = /* @__PURE__ */ new Set();
  for (const t of cachedThreats) {
    if (!isValid(t.entityRef)) continue;
    try {
      const tl = t.entityRef.location;
      for (const m of OVERWORLD2.getEntities({ families: ["mob"], location: tl, maxDistance: t.baseRadius + t.variant * t.radiusScale + 10 })) {
        if (m?.id) keep.add(m.id);
      }
    } catch {
    }
  }
  for (const id of fleeNoise.keys()) if (!keep.has(id)) fleeNoise.delete(id);
  for (const id of lastDir.keys()) if (!keep.has(id)) lastDir.delete(id);
}
function processThreat(threat, tick3) {
  if (!isValid(threat.entityRef)) return;
  const threatLoc = threat.entityRef.location;
  const threatRadius = threat.baseRadius + threat.variant * threat.radiusScale;
  const threatRadiusSq = threatRadius * threatRadius;
  const baseFlee = FLEE_DISTANCE_MIN + Math.random() * (FLEE_DISTANCE_MAX - FLEE_DISTANCE_MIN);
  const fleeDistance = threat.type === "dragon" ? (baseFlee + threat.variant * 2) * 3 : baseFlee + threat.variant * 0.5;
  const fleeDistanceSq = fleeDistance * fleeDistance;
  let nearbyMobs = [];
  try {
    nearbyMobs = OVERWORLD2.getEntities({ families: ["mob"], location: threatLoc, maxDistance: threatRadius });
  } catch {
    return;
  }
  for (const mob of nearbyMobs) {
    try {
      if (!isValid(mob) || IMMUNE_MOBS.has(mob.typeId)) continue;
      const mLoc = mob.location;
      const dx = mLoc.x - threatLoc.x, dy = mLoc.y - threatLoc.y, dz = mLoc.z - threatLoc.z;
      const distSq = dx * dx + dy * dy + dz * dz;
      if (distSq > threatRadiusSq || distSq >= fleeDistanceSq) continue;
      const invDist = 1 / Math.sqrt(distSq || 1);
      let dirx = dx * invDist;
      let dirz = dz * invDist;
      let noise = fleeNoise.get(mob.id);
      if (!noise) {
        noise = { x: (Math.random() - 0.5) * RANDOM_OFFSET_STRENGTH, z: (Math.random() - 0.5) * RANDOM_OFFSET_STRENGTH };
        fleeNoise.set(mob.id, noise);
      }
      dirx += noise.x + (Math.random() - 0.5) * RANDOM_SWAY;
      dirz += noise.z + (Math.random() - 0.5) * RANDOM_SWAY;
      const inv = 1 / Math.sqrt(dirx * dirx + dirz * dirz || 1);
      dirx *= inv;
      dirz *= inv;
      const isFlying = FLYING_MOBS.has(mob.typeId);
      let vertical = isFlying ? clamp(0.12 + (Math.random() - 0.5) * 0.05, 0, 0.35) : GRAVITY_FIX;
      const hash4 = mob.id.charCodeAt(mob.id.length - 1) | 0;
      if (!isFlying && (tick3 + hash4) % OBSTACLE_CHECK_INTERVAL === 0) {
        try {
          const fx = mLoc.x + dirx * 0.6, fz = mLoc.z + dirz * 0.6;
          const front = OVERWORLD2.getBlock({ x: fx, y: mLoc.y, z: fz });
          const above = OVERWORLD2.getBlock({ x: fx, y: mLoc.y + 1, z: fz });
          const below = OVERWORLD2.getBlock({ x: Math.floor(mLoc.x), y: Math.floor(mLoc.y) - 1, z: Math.floor(mLoc.z) });
          if (front && !NON_SOLID.has(front.typeId) && above?.typeId === "minecraft:air") vertical = 0.5;
          if (!below || below.typeId === "minecraft:air") vertical = FALL_SPEED;
        } catch {
        }
      }
      const prev = lastDir.get(mob.id);
      if (!prev || Math.abs(prev.x - dirx) > 0.35 || Math.abs(prev.z - dirz) > 0.35) {
        try {
          mob.clearVelocity();
        } catch {
        }
        lastDir.set(mob.id, { x: dirx, z: dirz });
      }
      mob.applyImpulse({ x: dirx * BASE_FLEE_STRENGTH, y: vertical, z: dirz * BASE_FLEE_STRENGTH });
      if ((tick3 + hash4) % 3 === 0) {
        const yaw = Math.atan2(-dirx, dirz) * (180 / Math.PI);
        mob.setRotation({ x: mob.getRotation().x, y: yaw });
      }
    } catch {
    }
  }
}
system2.runInterval(() => {
  const tick3 = system2.currentTick;
  if (tick3 - lastCacheTick >= CACHE_TICKS) {
    lastCacheTick = tick3;
    refreshThreatCaches();
  }
  if (tick3 - lastCleanupTick >= CLEANUP_TICKS) {
    lastCleanupTick = tick3;
    cleanupMaps();
  }
  if (!cachedThreats.length) return;
  processThreat(cachedThreats[0], tick3);
}, TICK_RATE);

// src/shake.js
import { system as system4, world as world4 } from "@minecraft/server";

// src/systems/cache.js
import { system as system3, world as world3 } from "@minecraft/server";
var DIMENSIONS = null;
function getDimensions() {
  if (!DIMENSIONS || DIMENSIONS.length === 0) {
    DIMENSIONS = ["overworld", "nether", "the_end"].map((id) => {
      try {
        return world3.getDimension(id);
      } catch {
        return null;
      }
    }).filter(Boolean);
  }
  return DIMENSIONS;
}
var _overworld = null;
function getOverworld() {
  if (!_overworld) try {
    _overworld = world3.getDimension("overworld");
  } catch {
  }
  return _overworld;
}
var cache = {
  players: [],
  dragons: [],
  commandedWithers: [],
  stormHeads: [],
  s_r2: [],
  s_l2: [],
  directionHelpers: [],
  shakingClusters: []
};
var ENTITY_QUERIES = [
  ["dragons", { type: "minecraft:ender_dragon" }],
  ["commandedWithers", { type: "decayed:commanded_wither" }],
  ["stormHeads", { type: "decayed:storm_head" }],
  ["s_r2", { tags: ["s_r2"] }],
  ["s_l2", { tags: ["s_l2"] }],
  ["directionHelpers", { tags: ["direction"] }]
];
system3.runInterval(() => {
  try {
    cache.players = world3.getPlayers();
  } catch {
    cache.players = [];
  }
  const dims = getDimensions();
  const next = Object.fromEntries(ENTITY_QUERIES.map(([k]) => [k, []]));
  for (const dim of dims) {
    for (const [key, query] of ENTITY_QUERIES) {
      try {
        next[key].push(...dim.getEntities(query));
      } catch {
      }
    }
  }
  for (const [key] of ENTITY_QUERIES) cache[key] = next[key];
}, 20);

// src/shake.js
var TREMOR_INTERVAL = 160;
var STORM_RADIUS = 120;
var STAGE_MED = 55;
var STAGE_VIOLENT = 28;
var TIMER_SLOW = 380;
var TIMER_MED = 290;
var TIMER_VIOLENT = 180;
var SHAKE_SLOW = 0.09;
var SHAKE_MED = 0.17;
var SHAKE_VIOLENT = 0.28;
var PARTICLE_RADIUS = 2.2;
var PARTICLES_PER_TICK = 6;
var OVERHEAD_SCAN = 24;
var r2Storm = STORM_RADIUS * STORM_RADIUS;
var r2Med = STAGE_MED * STAGE_MED;
var r2Violent = STAGE_VIOLENT * STAGE_VIOLENT;
var tremorTimers = /* @__PURE__ */ new Map();
function isUnderground(player) {
  try {
    const dim = player.dimension;
    const px = Math.floor(player.location.x), py = Math.floor(player.location.y), pz = Math.floor(player.location.z);
    for (let i3 = 1; i3 <= OVERHEAD_SCAN; i3++) {
      const b3 = dim.getBlock({ x: px, y: py + i3, z: pz });
      if (b3 && !b3.isAir && !b3.isLiquid) return true;
    }
  } catch {
  }
  return false;
}
function applyTremor(player, intensity, underground) {
  try {
    player.runCommand(`camerashake add @s ${intensity} 3 positional`);
  } catch {
  }
  try {
    if (underground) {
      player.runCommand("playsound ambient.world.rumble @s ~ ~ ~ 1 1");
      player.runCommand("playsound bowels.ambient @s ~ ~ ~ 0.6 1");
    } else {
      player.runCommand("playsound ambient.world.rumble @s ~ ~ ~ 0.1 1.3");
    }
  } catch {
  }
  if (!underground) return;
  for (let i3 = 0; i3 < PARTICLES_PER_TICK; i3++) {
    try {
      const l = player.location;
      getOverworld()?.spawnParticle("decayed:falling_ash", {
        x: l.x + (Math.random() - 0.5) * PARTICLE_RADIUS,
        y: l.y + 1 + Math.random() * 1.4,
        z: l.z + (Math.random() - 0.5) * PARTICLE_RADIUS
      });
    } catch {
    }
  }
}
system4.runInterval(() => {
  const alive = /* @__PURE__ */ new Set();
  const players = world4.getPlayers();
  for (const p of players) if (p?.isValid) alive.add(p.id);
  for (const id of tremorTimers.keys()) if (!alive.has(id)) tremorTimers.delete(id);
  const storm = (cache.dragons || []).find((d) => {
    try {
      return d?.isValid && d.getComponent("minecraft:type_family")?.hasTypeFamily("main_wither_storm");
    } catch {
      return false;
    }
  });
  if (!storm) return;
  const s = storm.location;
  for (const p of players) {
    if (!p?.isValid) continue;
    const l = p.location;
    const dx = l.x - s.x, dy = l.y - s.y, dz = l.z - s.z;
    const d24 = dx * dx + dy * dy + dz * dz;
    if (d24 > r2Storm) continue;
    let timerMax = TIMER_SLOW;
    let intensity = SHAKE_SLOW;
    if (d24 <= r2Med) {
      timerMax = TIMER_MED;
      intensity = SHAKE_MED;
    }
    if (d24 <= r2Violent) {
      timerMax = TIMER_VIOLENT;
      intensity = SHAKE_VIOLENT;
    }
    const id = p.id;
    const timer = (tremorTimers.get(id) ?? 0) + TREMOR_INTERVAL;
    if (timer >= timerMax) {
      applyTremor(p, intensity, isUnderground(p));
      tremorTimers.set(id, 0);
    } else tremorTimers.set(id, timer);
  }
}, TREMOR_INTERVAL);

// src/amulet.js
import { world as world5, system as system5, EquipmentSlot, Player } from "@minecraft/server";

// src/utils/Vec3.js
var Vec3 = class _Vec3 {
  constructor(vector) {
    this.x = vector.x;
    this.y = vector.y;
    this.z = vector.z;
  }
  // Add another vector to this vector
  add(vec) {
    const result = {
      x: this.x + vec.x,
      y: this.y + vec.y,
      z: this.z + vec.z
    };
    return new _Vec3(result);
  }
  // Subtract another vector from this vector
  subtract(vec) {
    const result = {
      x: this.x - vec.x,
      y: this.y - vec.y,
      z: this.z - vec.z
    };
    return new _Vec3(result);
  }
  // Multiply this vector by a scalar value
  multiply(scalar) {
    const result = {
      x: this.x * scalar,
      y: this.y * scalar,
      z: this.z * scalar
    };
    return new _Vec3(result);
  }
  // Divide this vector by a scalar value
  divide(scalar) {
    if (scalar === 0) {
      throw new Error("Cannot divide by zero");
    }
    const result = {
      x: this.x / scalar,
      y: this.y / scalar,
      z: this.z / scalar
    };
    return new _Vec3(result);
  }
  // Calculate the magnitude (length) of the vector
  magnitude() {
    return Math.sqrt(this.x ** 2 + this.y ** 2 + this.z ** 2);
  }
  // Normalize the vector (make it unit length)
  normalize() {
    const length = this.magnitude();
    if (length === 0) {
      return new _Vec3({ x: 0, y: 0, z: 0 });
    }
    return this.divide(length);
  }
  // Calculate the dot product with another vector
  dot(vec) {
    return this.x * vec.x + this.y * vec.y + this.z * vec.z;
  }
  // Calculate the cross product with another vector
  cross(vec) {
    const result = {
      x: this.y * vec.z - this.z * vec.y,
      y: this.z * vec.x - this.x * vec.z,
      z: this.x * vec.y - this.y * vec.x
    };
    return new _Vec3(result);
  }
  // Calculate the distance between this vector and another vector
  distanceTo(vec) {
    const dx = this.x - vec.x;
    const dy = this.y - vec.y;
    const dz = this.z - vec.z;
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }
  // Return a string representation of the vector
  toString() {
    return `Vec3(${this.x}, ${this.y}, ${this.z})`;
  }
  // Static method to create a Vec3 from another Vec3-like object
  static fromObject(obj4) {
    const result = {
      x: obj4.x || 0,
      y: obj4.y || 0,
      z: obj4.z || 0
    };
    return new _Vec3(result);
  }
};

// src/amulet.js
var AMULET_ITEM = "decayed:amulet";
world5.afterEvents.itemUse.subscribe(({ source, itemStack }) => {
  if (source.isSneaking && itemStack.typeId === AMULET_ITEM) {
    const equipment = source.getComponent("inventory").container;
    const swap = itemStack.getDynamicProperty("decayed:swap");
    const cooldown = itemStack.getComponent("cooldown");
    if (cooldown.getCooldownTicksRemaining(source) > 0)
      return;
    source.dimension.playSound("amulet.click", source.location, { pitch: 2 });
    cooldown.startCooldown(source);
    switch (swap) {
      default:
        itemStack.setDynamicProperty("decayed:swap", 0);
        break;
      // red
      case 0:
        itemStack.setDynamicProperty("decayed:swap", 1);
        break;
      // white
      case 1:
        itemStack.setDynamicProperty("decayed:swap", 2);
        break;
      // green
      case 2:
        itemStack.setDynamicProperty("decayed:swap", void 0);
        break;
    }
    equipment.setItem(source.selectedSlotIndex, itemStack);
    let swapProperty = itemStack.getDynamicProperty("decayed:swap");
    if (swapProperty === void 0)
      swapProperty = 0;
    else
      swapProperty = swapProperty + 1;
    source.setProperty("decayed:swap", swapProperty);
  }
});
function makeId() {
  let result = "";
  const characters = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefjhijklmnopqrstuvwxyz0123456789";
  const charactersLength = characters.length;
  for (let i3 = 0; i3 < 32; i3++) {
    result += characters.charAt(Math.floor(Math.random() * charactersLength));
  }
  return result;
}
world5.beforeEvents.playerInteractWithEntity.subscribe((data) => {
  const { itemStack, player, target } = data;
  const family = target.getComponent("type_family");
  if (!player.isSneaking && itemStack?.typeId === "decayed:amulet") {
    if (!family || target.typeId === "minecraft:ender_dragon" || target instanceof Player)
      return;
    const families = [
      "command_block",
      "wither_storm_head",
      "inanimate"
    ];
    for (const typeFamily of families) {
      if (family.hasTypeFamily(typeFamily))
        return;
    }
    data.cancel = true;
    if (!itemStack.getDynamicProperty("decayed:amulet_type")) {
      const random = makeId();
      itemStack.setDynamicProperty("decayed:amulet_type", random);
      system5.run(() => {
        switch (itemStack.getDynamicProperty("decayed:swap")) {
          default:
            target.setDynamicProperty(`decayed:cyan_target_${random}`, true);
            break;
          // cyan
          case 0:
            target.setDynamicProperty(`decayed:red_target_${random}`, true);
            break;
          // red
          case 1:
            target.setDynamicProperty(`decayed:white_target_${random}`, true);
            break;
          // white
          case 2:
            target.setDynamicProperty(`decayed:green_target_${random}`, true);
            break;
        }
        player.getComponent("equippable").setEquipment(EquipmentSlot.Mainhand, itemStack);
      });
    } else {
      const random = itemStack.getDynamicProperty("decayed:amulet_type");
      const entities = player.dimension.getEntities().filter((e) => e !== target);
      system5.run(() => {
        if (!target.getDynamicProperty(`decayed:cyan_target_${random}`) && !target.getDynamicProperty(`decayed:red_target_${random}`) && !target.getDynamicProperty(`decayed:white_target_${random}`) && !target.getDynamicProperty(`decayed:green_target_${random}`)) {
          player.playSound("beacon.deactivate", { volume: 0.3, pitch: 2 });
          switch (itemStack.getDynamicProperty("decayed:swap")) {
            default:
              {
                entities.forEach((entity) => entity.setDynamicProperty(`decayed:cyan_target_${random}`, void 0));
                target.setDynamicProperty(`decayed:cyan_target_${random}`, true);
              }
              ;
              break;
            // cyan
            case 0:
              {
                entities.forEach((entity) => entity.setDynamicProperty(`decayed:red_target_${random}`, void 0));
                target.setDynamicProperty(`decayed:red_target_${random}`, true);
              }
              ;
              break;
            // red
            case 1:
              {
                entities.forEach((entity) => entity.setDynamicProperty(`decayed:white_target_${random}`, void 0));
                target.setDynamicProperty(`decayed:white_target_${random}`, true);
              }
              ;
              break;
            // white
            case 2:
              {
                entities.forEach((entity) => entity.setDynamicProperty(`decayed:green_target_${random}`, void 0));
                target.setDynamicProperty(`decayed:green_target_${random}`, true);
              }
              ;
              break;
          }
        } else {
          player.playSound("amulet.click");
          const colors = [
            "cyan",
            "red",
            "white",
            "green"
          ];
          for (const color of colors) {
            target.setDynamicProperty(`decayed:${color}_target_${random}`, void 0);
          }
        }
      });
    }
  } else
    return;
});
function getNearestEntity(entity, target) {
  if (!target)
    return 0;
  const eLoc = entity.location, tLoc = target.location;
  let nearestDistance = Infinity;
  const distance = new Vec3(eLoc).distanceTo(tLoc);
  if (distance < nearestDistance) {
    nearestDistance = Math.floor(distance);
  }
  return nearestDistance;
}
function amuletGlare(itemStack, player, storm, entities) {
  const pLoc = player.location;
  const viewDir = player.getViewDirection();
  const random = itemStack.getDynamicProperty("decayed:amulet_type");
  const equipment = player.getComponent("equippable").getEquipment(EquipmentSlot.Mainhand)?.getDynamicProperty("decayed:amulet_type");
  function glare(entity, color) {
    if (!entity) {
      if (equipment === random)
        player.resetProperty(`decayed:${color}_glare`);
    } else {
      const eLoc = entity.location;
      const direction = new Vec3({
        x: eLoc.x - pLoc.x,
        y: eLoc.y - pLoc.y,
        z: eLoc.z - pLoc.z
      });
      const mag = direction.magnitude();
      if (mag === 0)
        return;
      const dot3 = direction.dot(viewDir) / mag;
      if (equipment === random) {
        if (dot3 > 0)
          player.setProperty(`decayed:${color}_glare`, dot3);
        else
          player.resetProperty(`decayed:${color}_glare`);
      }
    }
  }
  function getEntityByColor(color) {
    const dynamicKey = `decayed:${color}_target_${random}`;
    return entities.find((entity) => entity.getDynamicProperty(dynamicKey));
  }
  const glareCollection = [
    { entity: storm, color: "blue" },
    { entity: getEntityByColor("cyan"), color: "cyan" },
    { entity: getEntityByColor("red"), color: "red" },
    { entity: getEntityByColor("white"), color: "white" },
    { entity: getEntityByColor("green"), color: "green" }
  ];
  for (const { entity, color } of glareCollection) {
    glare(entity, color);
  }
  if (!player.isSneaking)
    return;
  const formatColors = {
    cyan: "\xA73",
    red: "\xA7c",
    white: "\xA77",
    green: "\xA7a"
  };
  const colorKeys = ["cyan", "red", "white", "green"];
  function getDisplayName(entity, color) {
    if (!entity)
      return color.charAt(0).toUpperCase() + color.slice(1);
    if (entity instanceof Player)
      return entity.name;
    return `entity.${entity.typeId.replace("minecraft:", "")}.name`;
  }
  const stormName = storm ? "Wither Storm" : "Blue";
  const rawtext = [
    { text: "\xA79" },
    { translate: stormName },
    { text: `: ${getNearestEntity(player, storm)}
` }
  ];
  for (const color of colorKeys) {
    const entity = getEntityByColor(color);
    const name = getDisplayName(entity, color);
    const distance = getNearestEntity(player, entity);
    rawtext.push({ text: formatColors[color] });
    rawtext.push({ translate: name });
    rawtext.push({ text: `: ${distance}${color === "green" ? "" : "\n"}` });
  }
  player.onScreenDisplay.setActionBar({ rawtext });
}
system5.runInterval(() => {
  const players = world5.getAllPlayers();
  players.forEach((player) => {
    const pLoc = player.location;
    const entities = player.dimension.getEntities({ location: pLoc });
    const itemStack = player.getComponent("equippable").getEquipment(EquipmentSlot.Mainhand);
    const storm = entities.find((entity) => entity.typeId === "decayed:commanded_wither" || entity.typeId === "minecraft:ender_dragon" && entity.getComponent("type_family")?.hasTypeFamily("wither_storm"));
    if (itemStack?.typeId === AMULET_ITEM) {
      amuletGlare(itemStack, player, storm, entities);
      let swapProperty = itemStack.getDynamicProperty("decayed:swap");
      if (swapProperty === void 0)
        swapProperty = 0;
      else
        swapProperty = swapProperty + 1;
      player.setProperty("decayed:swap", swapProperty);
    }
  });
}, 1);

// src/SpawningStructures.js
import { system as system6, BlockPermutation, world as world6 } from "@minecraft/server";
var AIR_PERM;
system6.run(() => {
  AIR_PERM = BlockPermutation.resolve("minecraft:air");
});
var SKULL_ID = "minecraft:wither_skeleton_skull";
var CORE_IDS = ["minecraft:command_block", "decayed:command_block"];
var SOUL_SAND_ID = "minecraft:soul_sand";
function isCore(block) {
  return !!block && CORE_IDS.includes(block.typeId);
}
function isSoulSand(block) {
  return !!block && block.typeId === SOUL_SAND_ID;
}
function isSkull(block) {
  return !!block && block.typeId === SKULL_ID;
}
function clearBlock(block) {
  if (!block) return;
  try {
    block.setPermutation(AIR_PERM);
  } catch {
  }
}
function tryBuildStormAtCore(coreBlock, player) {
  if (!coreBlock || !coreBlock.dimension) return false;
  if (!isCore(coreBlock)) return false;
  const dim = coreBlock.dimension;
  const centerAbove = coreBlock.above();
  const centerBelow = coreBlock.below();
  if (!centerBelow) return false;
  if (!isSoulSand(centerBelow)) return false;
  const westBlock = coreBlock.west();
  const eastBlock = coreBlock.east();
  const northBlock = coreBlock.north();
  const southBlock = coreBlock.south();
  const westAbove = westBlock?.above();
  const eastAbove = eastBlock?.above();
  const northAbove = northBlock?.above();
  const southAbove = southBlock?.above();
  const centerAboveIsSkull = isSkull(centerAbove);
  const eastWestValid = centerAboveIsSkull && isSkull(westAbove) && isSkull(eastAbove) && isSoulSand(westBlock) && isSoulSand(eastBlock);
  const northSouthValid = centerAboveIsSkull && isSkull(northAbove) && isSkull(southAbove) && isSoulSand(northBlock) && isSoulSand(southBlock);
  if (!eastWestValid && !northSouthValid) return false;
  const spawnLoc = centerBelow.location;
  let entity;
  try {
    player.runCommand(
      "execute as @e[type=player,r=60] run music play music.commanded_born_theme 1 1"
    );
  } catch {
  }
  try {
    entity = dim.spawnEntity("decayed:commanded_wither", spawnLoc);
  } catch (e) {
    console.error("Failed to spawn commanded wither:", e);
    return false;
  }
  try {
    clearBlock(coreBlock);
    clearBlock(centerBelow);
    clearBlock(centerAbove);
    if (eastWestValid) {
      clearBlock(westBlock);
      clearBlock(eastBlock);
      clearBlock(westAbove);
      clearBlock(eastAbove);
    }
    if (northSouthValid) {
      clearBlock(northBlock);
      clearBlock(southBlock);
      clearBlock(northAbove);
      clearBlock(southAbove);
    }
  } catch (e) {
    console.error("Error clearing Wither Storm structure blocks:", e);
  }
  try {
    if (player && player.dimension === dim) {
      entity.teleport(entity.location, { facingLocation: player.location });
    }
  } catch {
  }
  try {
    dim.createExplosion(entity.location, 1);
  } catch {
  }
  return true;
}
function getCandidateCoresFromPlacedBlock(block) {
  const cores = /* @__PURE__ */ new Set();
  if (!block) return cores;
  if (isSkull(block)) {
    const below = block.below();
    if (below) cores.add(below);
    const westBelow = block.west()?.below();
    if (westBelow) cores.add(westBelow);
    const eastBelow = block.east()?.below();
    if (eastBelow) cores.add(eastBelow);
    const northBelow = block.north()?.below();
    if (northBelow) cores.add(northBelow);
    const southBelow = block.south()?.below();
    if (southBelow) cores.add(southBelow);
  }
  if (isCore(block)) {
    cores.add(block);
    const above = block.above();
    if (isSkull(above)) {
      const belowAbove = above.below();
      if (belowAbove) cores.add(belowAbove);
    }
  }
  return cores;
}
world6.afterEvents.playerPlaceBlock.subscribe((event) => {
  const { block, player } = event;
  try {
    if (!block) return;
    const isRelevant = isSkull(block) || isCore(block);
    if (!isRelevant) return;
    const cores = getCandidateCoresFromPlacedBlock(block);
    for (const core of cores) {
      if (tryBuildStormAtCore(core, player)) {
        return;
      }
    }
  } catch (e) {
    console.error("Error in Wither Storm multiblock handler:", e);
  }
});

// src/customComponents/Items.js
import { system as system7, world as world7, BlockTypes } from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";
world7.afterEvents.itemStartUseOn.subscribe((event) => {
  const item = event.itemStack;
  const block = event.block;
  const dimension = event.source.dimension;
  if (!block || !item)
    return;
  if (item.typeId === "decayed:ore_pile" && block.typeId === "decayed:storymode_crafting_table") {
    const facing = block.permutation.getState("minecraft:block_face");
    const location = block.location;
    const targetBlock = dimension.getBlock(location);
    if (!targetBlock)
      return;
    targetBlock.setType(BlockTypes.get("decayed:crafting_table_items"));
    const updatedBlock = dimension.getBlock(location);
    const permutation = updatedBlock.permutation;
    if (facing !== void 0) {
      try {
        const updated = permutation.withState("minecraft:block_face", facing);
        updatedBlock.setPermutation(updated);
      } catch (e) {
        console.warn("Could not apply facing:", facing, e);
      }
    }
    item.amount -= 1;
  }
});
world7.afterEvents.itemUse.subscribe((event) => {
  const { itemStack: item, source } = event;
  if (item.typeId == "decayed:tp_storm") {
    source.runCommand("tp @e[type=ender_dragon] @p");
    source.runCommand("tp @e[type=decayed:storm_head] @p");
    source.runCommand("tp @e[type=decayed:commanded_wither] @p");
    source.runCommand("ride @e[type=decayed:storm_head] start_riding @e[type=ender_dragon,c=1]");
  }
});
world7.afterEvents.itemUse.subscribe((event) => {
  const { itemStack: item, source } = event;
  if (item.typeId == "decayed:resolve_lag") {
    source.runCommand("kill @e[type=item]");
    source.runCommand("kill @e[family=block]");
    source.runCommand("kill @e[type=decayed:cluster]");
    source.runCommand("kill @e[family=projectile]");
    source.runCommand("kill @e[type=falling_block]");
    world7.sendMessage({ rawtext: [{ text: "\xA7a<!>\xA7r The lag has been fixed!" }] });
  }
});
world7.afterEvents.itemUse.subscribe((event) => {
  const { itemStack: item, source } = event;
  if (item.typeId == "decayed:place_storm_beacon") {
    source.runCommand("summon decayed:powered_beacon");
  }
});
var { afterEvents } = world7;
afterEvents.itemCompleteUse.subscribe((event) => {
  const { itemStack: item, source } = event;
  if (item.typeId == "decayed:raw_storm_flesh") {
    source.addEffect("nausea", 15 * 20, {
      amplifier: 1
    });
    source.addEffect("weakness", 30 * 20, {
      amplifier: 1
    });
    source.addEffect("wither", 5 * 20, {
      amplifier: 1
    });
  }
  if (item.typeId == "decayed:withered_flesh") {
    source.addEffect("nausea", 15 * 20, {
      amplifier: 1
    });
    source.addEffect("wither", 5 * 20, {
      amplifier: 1
    });
  }
  if (item.typeId == "decayed:raw_storm_flesh") {
    source.addEffect("nausea", 15 * 20, {
      amplifier: 1
    });
    source.addEffect("weakness", 30 * 20, {
      amplifier: 1
    });
    source.addEffect("wither", 5 * 20, {
      amplifier: 1
    });
  }
  if (item.typeId == "decayed:withered_human_eye") {
    source.addEffect("nausea", 15 * 20, {
      amplifier: 1
    });
    source.addEffect("strength", 30 * 20, {
      amplifier: 1
    });
    source.addEffect("wither", 2 * 20, {
      amplifier: 1
    });
  }
  if (item.typeId == "decayed:storm_tendril") {
    source.addEffect("nausea", 5 * 20, {
      amplifier: 1
    });
    source.addEffect("speed", 10 * 20, {
      amplifier: 2
    });
    source.addEffect("wither", 5 * 20, {
      amplifier: 1
    });
  }
  if (item.typeId == "decayed:decayed_queso") {
    source.addEffect("wither", 5 * 20, {
      amplifier: 1
    });
  }
  if (item.typeId == "decayed:withered_spider_eye") {
    source.addEffect("nausea", 5 * 20, {
      amplifier: 1
    });
    source.addEffect("poison", 10 * 20, {
      amplifier: 1
    });
    source.addEffect("wither", 5 * 20, {
      amplifier: 1
    });
  }
});
world7.afterEvents.itemUse.subscribe((event) => {
  const { source: player, itemStack } = event;
  if (itemStack?.typeId !== "decayed:command_block")
    return;
  const targets = player.getEntitiesFromViewDirection({
    maxDistance: 15
  });
  const target = targets.find((t) => t.entity.id !== player.id)?.entity;
  if (!target)
    return;
  const protectedEntities = [
    "decayed:storm_head",
    "minecraft:ender_dragon",
    "decayed:direction_helper",
    "decayed:cluster"
  ];
  if (protectedEntities.includes(target.typeId))
    return;
  target.remove();
  system7.runTimeout(() => {
    player.runCommand("playsound block.command_block.disappear @a[r=15]");
    player.runCommand("camera @a[r=15] fade time 0 0.5 1 color 255 255 255");
  });
});
world7.afterEvents.itemStartUseOn.subscribe((eventData) => {
  const player = eventData.source;
  const block = eventData.block;
  const item = eventData.itemStack;
  const blockPos = block.location;
  const dimension = block.dimension;
  eventData.cancel = true;
  if (!block || !item) {
    return;
  }
  if (item.typeId === "decayed:command_block" && block.typeId === "minecraft:tnt") {
    eventData.cancel = true;
    player.runCommand("playsound block.command_block_resonates @a[r=32]");
    player.runCommand("camera @a[r=30] fade time 0 0.5 1 color 255 255 255");
    block.setType("decayed:super_tnt");
  }
});
world7.afterEvents.playerSpawn.subscribe(({ initialSpawn }) => {
  if (!initialSpawn)
    return;
  system7.runTimeout(() => {
    console.info("Items.js LOADED SUCCESSULLY");
  }, 60);
});

// src/customComponents/commandBlock.js
import { world as world8, system as system8 } from "@minecraft/server";
var BLOCK_ID = "decayed:command_block";
var VISUAL_ID = "decayed:command_block_visuals";
var CMD_INDEX = /* @__PURE__ */ new Map();
function posKey(pos) {
  return `${Math.floor(pos.x)}|${Math.floor(pos.y)}|${Math.floor(pos.z)}`;
}
function addToIndex(dimension, pos) {
  try {
    const dimId = dimension.id;
    let m = CMD_INDEX.get(dimId);
    if (!m) {
      m = /* @__PURE__ */ new Map();
      CMD_INDEX.set(dimId, m);
    }
    m.set(posKey(pos), { x: Math.floor(pos.x), y: Math.floor(pos.y), z: Math.floor(pos.z) });
  } catch {
  }
}
function removeFromIndex(dimension, pos) {
  try {
    const dimId = dimension.id;
    const m = CMD_INDEX.get(dimId);
    if (!m) return;
    m.delete(posKey(pos));
    if (!m.size) CMD_INDEX.delete(dimId);
  } catch {
  }
}
function hasVisual(dimension, loc) {
  return dimension.getEntities({
    type: VISUAL_ID,
    location: { x: loc.x + 0.5, y: loc.y, z: loc.z + 0.5 },
    maxDistance: 0.6
  }).length > 0;
}
function stormAllowsScan() {
  const dragons = cache.dragons || [];
  if (dragons.length === 0) return true;
  for (const d of dragons) {
    if (d?.isValid && d.hasTag("cmd_scan")) {
      return true;
    }
  }
  return false;
}
world8.afterEvents.playerPlaceBlock.subscribe((ev) => {
  const { block, dimension } = ev;
  if (block.typeId !== BLOCK_ID) return;
  const loc = block.location;
  if (hasVisual(dimension, loc)) return;
  try {
    dimension.spawnEntity(VISUAL_ID, {
      x: loc.x + 0.5,
      y: loc.y,
      z: loc.z + 0.5
    });
    addToIndex(dimension, loc);
  } catch {
  }
});
world8.afterEvents.playerBreakBlock.subscribe((ev) => {
  const { block, dimension } = ev;
  if (!block) return;
  if (block.typeId !== BLOCK_ID) return;
  const loc = block.location;
  removeFromIndex(dimension, loc);
  try {
    const visuals = dimension.getEntities({ type: VISUAL_ID, location: { x: loc.x + 0.5, y: loc.y, z: loc.z + 0.5 }, maxDistance: 0.6 });
    for (const v of visuals) {
      try {
        v.triggerEvent?.("instant_despawn");
      } catch {
      }
    }
  } catch {
  }
});
world8.afterEvents.explosion.subscribe((ev) => {
  try {
    const impacted = ev.getImpactedBlocks();
    if (!impacted || !impacted.length) return;
    for (const b3 of impacted) {
      try {
        if (b3 && b3.typeId === BLOCK_ID && ev.dimension) {
          removeFromIndex(ev.dimension, b3.location ?? b3);
        }
      } catch {
      }
    }
  } catch {
  }
});
system8.runInterval(() => {
  if (!stormAllowsScan()) return;
  const players = cache.players || [];
  if (!players.length) return;
  const playersByDim = /* @__PURE__ */ new Map();
  for (const p of players) {
    if (!p?.isValid) continue;
    const id = p.dimension.id;
    if (!playersByDim.has(id)) playersByDim.set(id, []);
    playersByDim.get(id).push(p);
  }
  const R2 = 16;
  const RY = 4;
  for (const [dimId, playersInDim] of playersByDim) {
    const index = CMD_INDEX.get(dimId);
    if (!index || !index.size) continue;
    const dim = playersInDim[0].dimension;
    for (const pos of index.values()) {
      let near = false;
      for (const pl of playersInDim) {
        const l = pl.location;
        const dx = Math.abs(l.x - pos.x);
        const dy = Math.abs(l.y - pos.y);
        const dz = Math.abs(l.z - pos.z);
        if (dx <= R2 && dy <= RY && dz <= R2) {
          near = true;
          break;
        }
      }
      if (!near) continue;
      let block;
      try {
        block = dim.getBlock(pos);
      } catch {
        continue;
      }
      if (!block || block.typeId !== BLOCK_ID) {
        removeFromIndex(dim, pos);
        try {
          const visuals = dim.getEntities({ type: VISUAL_ID, location: { x: pos.x + 0.5, y: pos.y, z: pos.z + 0.5 }, maxDistance: 0.6 });
          for (const v of visuals) try {
            v.triggerEvent?.("instant_despawn");
          } catch {
          }
        } catch {
        }
        continue;
      }
      if (hasVisual(dim, pos)) continue;
      try {
        dim.spawnEntity(VISUAL_ID, { x: pos.x + 0.5, y: pos.y, z: pos.z + 0.5 });
      } catch {
      }
    }
  }
}, 20);

// src/customComponents/blockComponents.js
import { EquipmentSlot as EquipmentSlot3, system as system10, world as world9 } from "@minecraft/server";

// src/jukebox/jukeboxManager.js
import { EquipmentSlot as EquipmentSlot2, EntityEquippableComponent, GameMode, system as system9, ItemStack, BlockInventoryComponent } from "@minecraft/server";

// src/jukebox/musicDiscs.js
var artistNames;
(function(artistNames2) {
  artistNames2["C418"] = "C418";
  artistNames2["Lena_Raine"] = "Lena Raine";
  artistNames2["Samuel_Aberg"] = "Samuel \xC5berg";
  artistNames2["Aaron_Cherof"] = "Aaron Cherof";
  artistNames2["Antimo_and_Welles"] = "Antimo & Welles";
})(artistNames || (artistNames = {}));
var musicDiscs = {
  "minecraft:music_disc_13": {
    musicName: "13",
    artist: artistNames.C418,
    sound: {
      volume: 1,
      id: "record.13",
      tickLength: 3580
    }
  },
  "minecraft:music_disc_cat": {
    musicName: "cat",
    artist: artistNames.C418,
    sound: {
      volume: 1,
      id: "record.cat",
      tickLength: 3700
    }
  },
  "minecraft:music_disc_blocks": {
    musicName: "blocks",
    artist: artistNames.C418,
    sound: {
      volume: 1,
      id: "record.blocks",
      tickLength: 6960
    }
  },
  "minecraft:music_disc_chirp": {
    musicName: "chirp",
    artist: artistNames.C418,
    sound: {
      volume: 1,
      id: "record.chirp",
      tickLength: 3740
    }
  },
  "minecraft:music_disc_far": {
    musicName: "far",
    artist: artistNames.C418,
    sound: {
      volume: 1,
      id: "record.far",
      tickLength: 3540
    }
  },
  "minecraft:music_disc_mall": {
    musicName: "mall",
    artist: artistNames.C418,
    sound: {
      volume: 1,
      id: "record.mall",
      tickLength: 3980
    }
  },
  "minecraft:music_disc_mellohi": {
    musicName: "mellohi",
    artist: artistNames.C418,
    sound: {
      volume: 1,
      id: "record.mellohi",
      tickLength: 1980
    }
  },
  "minecraft:music_disc_stal": {
    musicName: "stal",
    artist: artistNames.C418,
    sound: {
      volume: 1,
      id: "record.stal",
      tickLength: 3060
    }
  },
  "minecraft:music_disc_strad": {
    musicName: "strad",
    artist: artistNames.C418,
    sound: {
      volume: 1,
      id: "record.strad",
      tickLength: 3800
    }
  },
  "minecraft:music_disc_ward": {
    musicName: "ward",
    artist: artistNames.C418,
    sound: {
      volume: 1,
      id: "record.ward",
      tickLength: 5080
    }
  },
  "minecraft:music_disc_11": {
    musicName: "11",
    artist: artistNames.C418,
    sound: {
      volume: 1,
      id: "record.11",
      tickLength: 1460
    }
  },
  "minecraft:music_disc_wait": {
    musicName: "wait",
    artist: artistNames.C418,
    sound: {
      volume: 1,
      id: "record.wait",
      tickLength: 4800
    }
  },
  "minecraft:music_disc_otherside": {
    musicName: "otherside",
    artist: artistNames.Lena_Raine,
    sound: {
      volume: 1,
      id: "record.otherside",
      tickLength: 3960
    }
  },
  "minecraft:music_disc_5": {
    musicName: "5",
    artist: artistNames.Samuel_Aberg,
    sound: {
      volume: 1,
      id: "record.5",
      tickLength: 3600
    }
  },
  "minecraft:music_disc_pigstep": {
    musicName: "Pigstep",
    artist: artistNames.Lena_Raine,
    sound: {
      volume: 1,
      id: "record.pigstep",
      tickLength: 3e3
    }
  },
  "minecraft:music_disc_relic": {
    musicName: "Relic",
    artist: artistNames.Aaron_Cherof,
    sound: {
      volume: 1,
      id: "record.relic",
      tickLength: 4400
    }
  },
  "minecraft:music_disc_creator": {
    musicName: "Creator",
    artist: artistNames.Lena_Raine,
    sound: {
      volume: 1,
      id: "record.creator",
      tickLength: 3560
    }
  },
  "minecraft:music_disc_creator_music_box": {
    musicName: "Creator (Music Box)",
    artist: artistNames.Lena_Raine,
    sound: {
      volume: 1,
      id: "record.creator_music_box",
      tickLength: 4400
    }
  },
  "minecraft:music_disc_precipice": {
    musicName: "Precipice",
    artist: artistNames.Aaron_Cherof,
    sound: {
      volume: 1,
      id: "record.precipice",
      tickLength: 4400
    }
  },
  "decayed:record_104_credits": {
    musicName: "104 Credits",
    artist: artistNames.Antimo_and_Welles,
    sound: {
      volume: 0.75,
      id: "record.104_credits",
      tickLength: 3480
    }
  },
  "decayed:record_spider": {
    musicName: "Spiders!",
    artist: artistNames.Antimo_and_Welles,
    sound: {
      volume: 0.75,
      id: "record.spiders",
      tickLength: 3060
    }
  },
  "decayed:record_order_of_the_stone": {
    musicName: "The Order Of The Stone",
    artist: artistNames.Antimo_and_Welles,
    sound: {
      volume: 0.75,
      id: "record.order_of_the_stone",
      tickLength: 2820
    }
  },
  "decayed:record_endercon_dj": {
    musicName: "Endercon DJ",
    artist: artistNames.Antimo_and_Welles,
    sound: {
      volume: 0.75,
      id: "record.endercon_dj",
      tickLength: 1720
    }
  },
  "decayed:record_ocelot_mob": {
    musicName: "Ocelot Mob",
    artist: artistNames.Antimo_and_Welles,
    sound: {
      volume: 0.75,
      id: "record.ocelot",
      tickLength: 2480
    }
  },
  "decayed:record_command_block": {
    musicName: "Command Block",
    artist: artistNames.Antimo_and_Welles,
    sound: {
      volume: 1,
      id: "record.command_block",
      tickLength: 2360
    }
  },
  "decayed:record_chicken_farm": {
    musicName: "Automatic Chicken Farm",
    artist: artistNames.Antimo_and_Welles,
    sound: {
      volume: 0.75,
      id: "record.automatic_chicken_farm",
      tickLength: 1420
    }
  },
  "decayed:record_witherstorm": {
    musicName: "Witherstorm Theme",
    artist: artistNames.Antimo_and_Welles,
    sound: {
      volume: 0.75,
      id: "music.commanded_born_theme",
      tickLength: 3600
    }
  }
};

// src/utils/randomNumbers.js
function randomWholeNum(min, max) {
  const maxPlus1 = max + 1;
  let result = Math.random() * (max - min) + min;
  return Math.round(result);
}
function randomNum(min, max) {
  return Math.random() * (max - min) + min;
}

// src/jukebox/jukeboxManager.js
var JukeboxStates;
(function(JukeboxStates2) {
  JukeboxStates2["Playing_Disc"] = "moremusicdiscs:playing_disc";
  JukeboxStates2["Vanilla_Disc_1"] = "moremusicdiscs:vanilla_disc_1";
  JukeboxStates2["Vanilla_Disc_2"] = "moremusicdiscs:vanilla_disc_2";
  JukeboxStates2["Custom_Disc_1"] = "moremusicdiscs:custom_disc_1";
})(JukeboxStates || (JukeboxStates = {}));
var states = [
  JukeboxStates.Vanilla_Disc_1,
  JukeboxStates.Vanilla_Disc_2,
  JukeboxStates.Custom_Disc_1
];
var HopperLocations;
(function(HopperLocations2) {
  HopperLocations2["Up"] = "up";
  HopperLocations2["North"] = "north";
  HopperLocations2["South"] = "south";
  HopperLocations2["East"] = "east";
  HopperLocations2["West"] = "west";
})(HopperLocations || (HopperLocations = {}));
var playingJukeboxes = {};
var jukeboxManager = class _jukeboxManager {
  static tick(block, dimension) {
    const center = block.center();
    const players = this.getPlayersInRadius(center, dimension, 40);
    if (!players[0])
      return;
    const isPlayingDisc = block.permutation.getState(JukeboxStates.Playing_Disc);
    if (isPlayingDisc) {
      if (!playingJukeboxes[`${block.dimension.id}.${JSON.stringify(block.location)}`]) {
        block.setPermutation(block.permutation.withState(JukeboxStates.Playing_Disc, false));
        const discData2 = this.getPlayingDisc(block.permutation);
        if (discData2)
          this.stopSoundInRadius(discData2.data.sound.id, block.location, block.dimension, 100);
      }
      return;
    }
    const discData = this.getPlayingDisc(block.permutation);
    if (discData) {
      const hopper = this.getOutputHopper(block);
      if (!hopper)
        return;
      const inv = this.getInventory(hopper);
      if (!inv)
        return;
      if (!inv.container)
        return;
      if (inv.container.emptySlotsCount <= 0)
        return;
      const item = new ItemStack(discData.id, 1);
      inv.container.addItem(item);
      this.clearDisc(block);
    } else {
      const hoppers = this.getConnectedHoppers(block, dimension);
      if (!hoppers[0])
        return;
      let found = false;
      for (const hopper of hoppers) {
        if (found)
          return;
        const inv = this.getInventory(hopper);
        if (!inv)
          continue;
        if (!inv.container)
          continue;
        for (let i3 = 0; i3 < inv.container.size; i3++) {
          if (found)
            return;
          const item = inv.container.getItem(i3);
          if (!item)
            continue;
          const disc = musicDiscs[item.typeId];
          if (!disc)
            continue;
          this.playDisc(block, dimension, disc, item.typeId);
          inv.container.setItem(i3, void 0);
          found = true;
        }
      }
    }
  }
  static getInventory(block) {
    const inv = block.getComponent(BlockInventoryComponent.componentId);
    return inv;
  }
  static interactWithJukebox(block, player) {
    const dimension = block.dimension;
    const disc = this.getPlayingDisc(block.permutation);
    const center = block.center();
    if (!disc) {
      const mainhand = player.getComponent(EntityEquippableComponent.componentId).getEquipmentSlot(EquipmentSlot2.Mainhand);
      if (!mainhand)
        return;
      const item = mainhand.getItem();
      if (!item)
        return;
      const discdata = musicDiscs[item.typeId];
      if (!discdata)
        return;
      if (player.getGameMode() != GameMode.creative)
        mainhand.setItem();
      this.playDisc(block, dimension, discdata, item.typeId);
    } else {
      this.stopSoundInRadius(disc.data.sound.id, center, dimension, 100);
      const item = new ItemStack(disc.id, 1);
      const itemEntity = this.spawnItemAnywhere(item, { x: center.x, y: center.y + 0.5, z: center.z }, block.dimension);
      itemEntity.applyImpulse({ x: randomNum(-0.2, 0.2), y: 0.2, z: randomNum(-0.2, 0.2) });
      this.clearDisc(block);
      delete playingJukeboxes[`${block.dimension.id}.${JSON.stringify(block.location)}`];
    }
  }
  static getConnectedHoppers(mainblock, dimension) {
    const blockLoc = mainblock.location;
    const hoppers = [];
    const directions = [HopperLocations.Up, HopperLocations.North, HopperLocations.South, HopperLocations.East, HopperLocations.West];
    for (const dir of directions) {
      let loc = void 0;
      switch (dir) {
        case HopperLocations.Up:
          loc = { x: 0, y: 1, z: 0 };
          break;
        case HopperLocations.North:
          loc = { x: 0, y: 0, z: -1 };
          break;
        case HopperLocations.South:
          loc = { x: 0, y: 0, z: 1 };
          break;
        case HopperLocations.East:
          loc = { x: 1, y: 0, z: 0 };
          break;
        case HopperLocations.West:
          loc = { x: -1, y: 0, z: 0 };
          break;
      }
      let block = void 0;
      if (loc == void 0)
        continue;
      try {
        block = dimension.getBlock({ x: blockLoc.x + loc.x, y: blockLoc.y + loc.y, z: blockLoc.z + loc.z });
      } catch {
      }
      if (!block)
        continue;
      if (block.typeId != "minecraft:hopper")
        continue;
      let connectedValue = void 0;
      const facing = block.permutation.getState("facing_direction");
      switch (facing) {
        case 0:
          connectedValue = HopperLocations.Up;
          break;
        case 3:
          connectedValue = HopperLocations.North;
          break;
        case 2:
          connectedValue = HopperLocations.South;
          break;
        case 4:
          connectedValue = HopperLocations.East;
          break;
        case 5:
          connectedValue = HopperLocations.West;
          break;
      }
      if (connectedValue == void 0)
        continue;
      if (connectedValue != dir)
        continue;
      hoppers.push(block);
    }
    return hoppers;
  }
  static getOutputHopper(block) {
    let hopper = void 0;
    try {
      hopper = block.below(1);
    } catch {
    }
    if (!hopper)
      return void 0;
    if (hopper.typeId != "minecraft:hopper")
      return void 0;
    return hopper;
  }
  static playDisc(block, dimension, discdata, discName) {
    const center = block.center();
    const location = block.location;
    playingJukeboxes[`${block.dimension.id}.${JSON.stringify(block.location)}`] = true;
    dimension.playSound(discdata.sound.id, center, { volume: discdata.sound.volume });
    this.setDisc(block, discName);
    this.getPlayersInRadius(center, dimension, 20).forEach((player) => {
      player.onScreenDisplay.setActionBar(`\xA7dNow Playing: ${discdata.musicName} - ${discdata.artist}`);
    });
    this.playNotes(block.location, dimension, discName);
    let canceled = false;
    let tick3 = 0;
    const interval = system9.runInterval(() => {
      tick3++;
      if (tick3 * 10 > discdata.sound.tickLength) {
        system9.clearRun(interval);
        return;
      }
      let newBlock = void 0;
      try {
        newBlock = dimension.getBlock(location);
      } catch {
      }
      if (!newBlock)
        return;
      if (newBlock.typeId != this.jukeboxID) {
        canceled = true;
        system9.clearRun(interval);
        return;
      }
      const newdiscdata = this.getPlayingDisc(newBlock.permutation);
      if (!newdiscdata) {
        canceled = true;
        system9.clearRun(interval);
        return;
      }
      if (newdiscdata.id != discName) {
        canceled = true;
        system9.clearRun(interval);
        return;
      }
    }, 10);
    system9.runTimeout(() => {
      if (canceled)
        return;
      let newBlock = void 0;
      try {
        newBlock = dimension.getBlock(location);
      } catch {
      }
      if (!newBlock)
        return;
      if (newBlock.typeId != this.jukeboxID)
        return;
      const newdiscdata = this.getPlayingDisc(newBlock.permutation);
      if (!newdiscdata)
        return;
      if (newdiscdata.id != discName)
        return;
      newBlock.setPermutation(newBlock.permutation.withState(JukeboxStates.Playing_Disc, false));
      delete playingJukeboxes[`${block.dimension.id}.${JSON.stringify(block.location)}`];
      this.stopSoundInRadius(newdiscdata.data.sound.id, center, dimension, 100);
    }, discdata.sound.tickLength);
  }
  static breakJukebox(data) {
    const { block, dimension, player, destroyedBlockPermutation } = data;
    const playingDisc = this.getPlayingDisc(data.destroyedBlockPermutation);
    if (!playingDisc)
      return;
    const item = new ItemStack(playingDisc.id, 1);
    const center = block.center();
    const itemEntity = this.spawnItemAnywhere(item, { x: center.x, y: center.y, z: center.z }, block.dimension);
    itemEntity.applyImpulse({ x: randomNum(-0.2, 0.2), y: 0.2, z: randomNum(-0.2, 0.2) });
    this.stopSoundInRadius(playingDisc.data.sound.id, center, block.dimension, 100);
  }
  static stopSoundInRadius(soundID, location, dimension, radius) {
    const players = this.getPlayersInRadius(location, dimension, 100);
    for (const player of players) {
      if (player.isValid)
        player.runCommand(`stopsound @s  ${soundID}`);
    }
  }
  static getPlayingDisc(permutation) {
    let disc = void 0;
    for (const state of states) {
      const data = permutation.getState(state);
      if (data != "none") {
        disc = { id: data, data: musicDiscs[data] };
        break;
      }
    }
    return disc;
  }
  static getPlayersInRadius(location, dimension, radius) {
    let players = [];
    players = dimension.getEntities({ location, maxDistance: radius, type: "minecraft:player" });
    return players;
  }
  static spawnItemAnywhere(item, location, dimension) {
    const itemEntity = dimension.spawnItem(item, { x: location.x, y: 100, z: location.z });
    itemEntity.teleport(location);
    return itemEntity;
  }
  static clearDisc(block) {
    block.setPermutation(block.permutation.withState("moremusicdiscs:playing_disc", false));
    for (const state of states) {
      block.setPermutation(block.permutation.withState(state, "none"));
    }
  }
  static setDisc(block, id) {
    for (const state of states) {
      block.setPermutation(block.permutation.withState("moremusicdiscs:playing_disc", true));
      try {
        block.setPermutation(block.permutation.withState(state, id));
      } catch {
      }
    }
  }
  static playNotes(location, dimension, playingID) {
    function tick3() {
      const players = _jukeboxManager.getPlayersInRadius(location, dimension, 30);
      if (players[0] != void 0) {
        let block = void 0;
        try {
          block = dimension.getBlock(location);
        } catch {
        }
        if (block == void 0)
          return;
        const isPlayingDisc = block.permutation.getState(JukeboxStates.Playing_Disc);
        if (!isPlayingDisc)
          return;
        if (block.typeId != _jukeboxManager.jukeboxID)
          return;
        const playingDisc = _jukeboxManager.getPlayingDisc(block.permutation);
        if (!playingDisc)
          return;
        if (playingDisc.id != playingID)
          return;
        const center = block.center();
        try {
          dimension.spawnParticle("minecraft:note_particle", { x: center.x, y: center.y + 0.6, z: center.z });
        } catch {
        }
      }
      let randomtick = randomWholeNum(10, 20);
      system9.runTimeout(() => {
        tick3();
      }, randomtick);
    }
    tick3();
  }
};
jukeboxManager.jukeboxID = "moremusicdiscs:jukebox";

// src/customComponents/blockComponents.js
var fireTimers = /* @__PURE__ */ new Map();
var blockComponents = [
  {
    id: "moremusicdiscs:jukebox",
    data: {
      onPlayerInteract: (data) => {
        jukeboxManager.interactWithJukebox(data.block, data.player);
      },
      onPlayerDestroy: (data) => {
        jukeboxManager.breakJukebox(data);
      }
      //onPlace: data => { }
    }
  },
  {
    id: "decayed:redstone_heart",
    data: {
      onTick(event) {
        const block = event.block;
        const dim = block.dimension;
        const cx = block.location.x;
        const cy = block.location.y;
        const cz = block.location.z;
        dim.runCommand(
          `execute positioned ${cx} ${cy} ${cz} run function redstone_heart_function`
        );
      }
    }
  },
  {
    id: "decayed:potion",
    data: {
      onPlayerInteract(event) {
        try {
          const { player, block } = event;
          if (!player || !block) return;
          const blockId = block.typeId;
          const potionGiveCommands = {
            "decayed:ivor_command_potion": "give @s decayed:elixir",
            "decayed:ivor_empty_potion": "give @s potion 1 0",
            // Water Bottle
            // Vanilla-effect potions
            "decayed:ivor_instan_health_potion": "give @s potion 1 21",
            // Healing
            "decayed:ivor_invisibility_potion": "give @s potion 1 7",
            // Invisibility
            "decayed:ivor_poison_potion": "give @s potion 1 25",
            // Poison
            "decayed:ivor_regeneration_potion": "give @s potion 1 28",
            // Regeneration
            "decayed:ivor_slowfall_potion": "give @s potion 1 40",
            // Slow Falling
            "decayed:ivor_speed_potion": "give @s potion 1 14"
            // Swiftness
          };
          const cmd2 = potionGiveCommands[blockId];
          if (!cmd2) return;
          block.setType("minecraft:air");
          player.runCommand(cmd2);
        } catch (err) {
          console.warn("Potion component error:", err);
        }
      }
    }
  },
  {
    id: "decayed:fire",
    data: {
      onTick: (data) => {
        const entities = data.block.dimension.getEntitiesAtBlockLocation(data.block.location);
        entities.forEach((entity) => {
          if (entity.typeId === "minecraft:item") {
            const itemId = entity.getComponent("item").itemStack.typeId;
            if (itemId.includes("ancient_debris") || itemId.includes("netherite"))
              return;
            entity.remove();
            return;
          }
          entity.setOnFire(7);
        });
      }
    }
  },
  {
    id: "decayed:explosive_destroy",
    data: {
      onPlayerDestroy(event) {
        try {
          const block = event.block;
          const dim = block.dimension;
          const x = block.location.x + 0.5;
          const y = block.location.y + 0.5;
          const z = block.location.z + 0.5;
          dim.spawnParticle("decayed:fbomb_smoke_spawn_small", { x, y, z });
          dim.spawnParticle("decayed:command_block_shockwave", { x, y, z });
          dim.runCommand(
            `camerashake add @a[r=10] 0.3 2 positional`
          );
          dim.runCommand(
            `playsound block.command_block_death @a ${x} ${y} ${z} 1 1`
          );
        } catch (e) {
          console.warn("decayed:explosive_destroy error:", e);
        }
      }
    }
  },
  {
    id: "decayed:burned_storm_flesh",
    data: {
      onTick(event) {
        try {
          const block = event.block;
          const dim = block.dimension;
          const x = block.location.x;
          const y = block.location.y;
          const z = block.location.z;
          const key = `${x},${y},${z}`;
          let timer = fireTimers.get(key) ?? 0;
          timer++;
          fireTimers.set(key, timer);
          if (Math.random() < 0.03) {
            dim.spawnParticle("decayed:burned_meat", {
              x: x + 0.5,
              y: y + 0.7,
              z: z + 0.5
            });
          }
        } catch (e) {
          console.warn("decayed:fire_behavior error:", e);
        }
      }
    }
  },
  {
    id: "decayed:fire_behavior",
    data: {
      onTick(event) {
        try {
          const block = event.block;
          const dim = block.dimension;
          const x = block.location.x;
          const y = block.location.y;
          const z = block.location.z;
          const key = `${x},${y},${z}`;
          const below = dim.getBlock({ x, y: y - 1, z });
          if (!below || below.typeId === "minecraft:air") {
            fireTimers.delete(key);
            block.setType("minecraft:air");
            return;
          }
          let timer = fireTimers.get(key) ?? 0;
          timer++;
          fireTimers.set(key, timer);
          const lifetime = 20 + Math.floor(Math.random() * 11);
          if (timer >= lifetime) {
            fireTimers.delete(key);
            block.setType("minecraft:air");
            return;
          }
          if (Math.random() < 0.1) {
            dim.spawnParticle("decayed:fire_smoke", {
              x: x + 0.5,
              y: y + 0.7,
              z: z + 0.5
            });
          }
          if (Math.random() < 0.03) {
            dim.runCommand(
              `playsound fire.fire @a ${x + 0.5} ${y + 0.7} ${z + 0.5} 1 1`
            );
          }
        } catch (e) {
          console.warn("decayed:fire_behavior error:", e);
        }
      }
    }
  }
];
system10.beforeEvents.startup.subscribe((data) => {
  for (const comp of blockComponents) {
    data.blockComponentRegistry.registerCustomComponent(comp.id, comp.data);
  }
});

// src/customComponents/bounciness.js
import { system as system11, world as world10 } from "@minecraft/server";
var NO_FALL_TAG = "nakerdev:bounciness.noFallDamage";
var BOUNCY_TAG = "nakerdev:bouncy";
var PROP = "nakerdev:bounciness_multiplier";
var PLAYER_INTERVAL = 20;
var RAY_CHECK_EVERY = 3;
var bouncinessComponent = {
  onEntityFallOn: ({ entity, block, fallDistance }) => {
    const tags = block.permutation.getTags();
    let b3 = -1, reduction = 2, limit;
    for (const tag of tags) {
      if (tag.startsWith("nakerdev:bounciness_")) b3 = Number(tag.split("_")[1]);
      else if (tag.startsWith("nakerdev:bounciness.reduction_")) reduction = Number(tag.split("_")[1]);
      else if (tag.startsWith("nakerdev:bounciness.impulseLimit_")) limit = Number(tag.split("_")[1]);
    }
    if (b3 < 0 || entity.isSneaking) return;
    const multiplier = entity.getDynamicProperty(PROP) ?? 1;
    const dist = limit !== void 0 ? Math.min(limit, fallDistance) : fallDistance;
    const vertical = dist * b3 / multiplier / 12;
    try {
      entity.applyKnockback(0, 0, 0, vertical);
    } catch {
    }
    try {
      entity.setDynamicProperty(PROP, fallDistance < 2 ? 1 : multiplier * reduction);
    } catch {
    }
  }
};
system11.beforeEvents.startup.subscribe((ev) => {
  ev.blockComponentRegistry.registerCustomComponent("nakerdev:bounciness", bouncinessComponent);
});
system11.runInterval(() => {
  const players = world10.getPlayers();
  const tick3 = system11.currentTick;
  for (const player of players) {
    if (!player?.isValid) continue;
    const loc = player.location;
    const dim = player.dimension;
    let below;
    try {
      below = dim.getBlock({ x: loc.x, y: loc.y - 1, z: loc.z });
    } catch {
      below = null;
    }
    if (below?.isSolid && !below.permutation.hasTag(BOUNCY_TAG)) {
      try {
        player.setDynamicProperty(PROP, 1);
      } catch {
      }
    }
    const hash4 = player.id?.charCodeAt?.(0) ?? 0;
    if ((tick3 + hash4) % RAY_CHECK_EVERY !== 0) continue;
    let hit;
    try {
      hit = dim.getBlockFromRay(loc, { x: 0, y: -1, z: 0 }, { maxDistance: 100 })?.block;
    } catch {
      hit = null;
    }
    try {
      player.triggerEvent(hit?.permutation?.hasTag(NO_FALL_TAG) ? "nakerdev:remove_fall_damage" : "nakerdev:add_fall_damage");
    } catch {
    }
  }
}, PLAYER_INTERVAL);

// src/customComponents/guidebook.js
import { world as world12, Player as Player2 } from "@minecraft/server";
import { ActionFormData as ActionFormData2, ModalFormData, MessageFormData } from "@minecraft/server-ui";

// src/customComponents/config.js
import { system as system12, world as world11 } from "@minecraft/server";
var OWNER_TAG = "decayed:config_owner";
var PREFIX = "dr_cfg";
var META = "dr_cfgn:";
var CHUNK = 220;
var MAX_PARTS = 60;
var mem = null;
var dirty = false;
var ownerRef = null;
var lastScan = -999999;
function getPlayers() {
  try {
    return world11.getAllPlayers();
  } catch {
    return [];
  }
}
function isValid2(e) {
  return e && e.isValid;
}
function findOwnerOnline() {
  const players = getPlayers();
  for (const p of players) {
    try {
      if (p.hasTag(OWNER_TAG)) return p;
    } catch {
    }
  }
  return null;
}
function ensureOwner(player) {
  ownerRef = findOwnerOnline();
  if (ownerRef) return ownerRef;
  if (player && isValid2(player)) {
    try {
      player.addTag(OWNER_TAG);
    } catch {
    }
    ownerRef = player;
    mem = readConfigFromOwner(ownerRef);
    return ownerRef;
  }
  return null;
}
function readConfigFromOwner(owner) {
  if (!isValid2(owner)) return {};
  let tags = [];
  try {
    tags = owner.getTags();
  } catch {
    return {};
  }
  let expected = 0;
  for (const t of tags) {
    if (t.startsWith(META)) {
      const n3 = Number(t.slice(META.length));
      if (Number.isFinite(n3) && n3 > 0) expected = n3;
      break;
    }
  }
  const parts = [];
  for (const t of tags) {
    if (!t.startsWith(PREFIX)) continue;
    if (t.startsWith(META)) continue;
    const sep = t.indexOf(":");
    if (sep < 0) continue;
    const head = t.slice(0, sep);
    const idxStr = head.slice(PREFIX.length);
    const idx = Number(idxStr);
    if (!Number.isFinite(idx)) continue;
    parts.push([idx, t.slice(sep + 1)]);
  }
  if (!parts.length) return {};
  parts.sort((a, b3) => a[0] - b3[0]);
  if (expected > 0) parts.length = Math.min(parts.length, expected);
  const raw = parts.map((p) => p[1]).join("");
  try {
    const obj4 = JSON.parse(raw);
    return obj4 && typeof obj4 === "object" ? obj4 : {};
  } catch {
    return {};
  }
}
function clearOldTags(owner) {
  let tags = [];
  try {
    tags = owner.getTags();
  } catch {
    return;
  }
  for (const t of tags) {
    if (t.startsWith(PREFIX)) {
      try {
        owner.removeTag(t);
      } catch {
      }
    }
  }
}
function writeConfigToOwner(owner, obj4) {
  if (!isValid2(owner)) return;
  let raw = "{}";
  try {
    raw = JSON.stringify(obj4 ?? {});
  } catch {
    raw = "{}";
  }
  clearOldTags(owner);
  const parts = Math.min(MAX_PARTS, Math.ceil(raw.length / CHUNK));
  try {
    owner.addTag(`${META}${parts}`);
  } catch {
  }
  for (let i3 = 0; i3 < parts; i3++) {
    const chunk = raw.slice(i3 * CHUNK, (i3 + 1) * CHUNK);
    try {
      owner.addTag(`${PREFIX}${i3}:${chunk}`);
    } catch {
    }
  }
}
function load() {
  if (mem) return mem;
  ownerRef = findOwnerOnline();
  mem = ownerRef ? readConfigFromOwner(ownerRef) : {};
  return mem;
}
function trySave() {
  if (!dirty) return;
  ownerRef = ownerRef && isValid2(ownerRef) ? ownerRef : findOwnerOnline();
  if (!ownerRef) return;
  writeConfigToOwner(ownerRef, mem ?? {});
  dirty = false;
}
system12.runInterval(() => {
  const t = system12.currentTick;
  if (t - lastScan > 40) {
    lastScan = t;
    ownerRef = ownerRef && isValid2(ownerRef) ? ownerRef : findOwnerOnline();
    if (ownerRef && !mem) mem = readConfigFromOwner(ownerRef);
  }
  trySave();
}, 20);
var Config = {
  ensureOwner,
  // call this from guidebook when opening
  isOwner(player) {
    try {
      return !!player?.hasTag?.(OWNER_TAG);
    } catch {
      return false;
    }
  },
  get(k, f) {
    const o = load();
    return Object.prototype.hasOwnProperty.call(o, k) ? o[k] : f;
  },
  has(k) {
    const o = load();
    return Object.prototype.hasOwnProperty.call(o, k);
  },
  set(k, v) {
    const o = load();
    o[k] = v;
    mem = o;
    dirty = true;
  },
  resetPrefix(prefix) {
    const o = load();
    let changed = false;
    for (const k of Object.keys(o)) {
      if (k.startsWith(prefix)) {
        delete o[k];
        changed = true;
      }
    }
    if (changed) {
      mem = o;
      dirty = true;
    }
  }
};

// src/customComponents/guidebook.js
world12.afterEvents.itemUse.subscribe((ev) => {
  const p = ev.source, it = ev.itemStack;
  if (!(p instanceof Player2) || !it) return;
  if (it.typeId === "decayed:ivor_guide_book") {
    Config.ensureOwner(p);
    FormMain(p);
  }
});
var icon = (p) => p;
var backHint = () => "\xA78(Back returns to the previous page.)\xA7r";
var boolMark = (c) => c ? "\xA7aCUSTOM\xA7r" : "\xA7fdefault\xA7r";
var num = (k, d) => {
  const v = Config.get(k, d), n3 = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n3) ? n3 : d;
};
var int = (k, d) => Math.floor(num(k, d));
var has = (k) => Config.has?.(k) === true;
function notifyPlayerSaved(player, text = "Config saved") {
  try {
    player.runCommand(`titleraw @s actionbar {"rawtext":[{"text":"\xA7a${text}\xA7r"}]}`);
  } catch {
  }
}
function FormMain(player) {
  const form = new ActionFormData2().title("\xA76Decayed Reality V2\xA7r\n\xA7fGuide Book\xA7r").body(
    "\xA7fWelcome!\xA7r\nThis book explains Decayed Reality systems and lets you tune gameplay settings.\n\n\xA78Tip: Config values are overrides. If you never change something, code defaults are used.\xA7r\n\n" + backHint()
  ).button("\xA7fInfo / Lore\xA7r", icon("textures/guide/info_lore")).button("\xA7fGameplay Basics\xA7r", icon("textures/guide/gameplay")).button("\xA7eConfig / Tuning\xA7r", icon("textures/guide/settings")).button("\xA7fCredits\xA7r", icon("textures/guide/credits"));
  form.show(player).then((r) => {
    if (r.canceled) return;
    if (r.selection === 0) return FormInfo(player);
    if (r.selection === 1) return FormGameplay(player);
    if (r.selection === 2) return FormConfigMain(player);
    if (r.selection === 3) return FormCredits(player);
  }).catch(() => {
  });
}
function FormInfo(player) {
  const form = new ActionFormData2().title("\xA76Decayed Reality V2\xA7r\n\xA7fInfo\xA7r").body(
    "\xA7fDecayed Reality\xA7r is a Minecraft Story Mode AU add-on by the Decayed Team, part of \xA7eBroken Secrets\n\nExpect lore, secrets, structures, and (of course) the Wither Storm!\n\n" + backHint()
  ).button("\xA7fStructures\xA7r", icon("textures/guide/decayed_structures")).button("\xA7fWither Storm\xA7r", icon("textures/guide/decayed_ws")).button("\xA7fDecayed Team\xA7r", icon("textures/guide/decayed_team")).button("\xA7fBack\xA7r", icon("textures/guide/back"));
  form.show(player).then((r) => {
    if (r.canceled || r.selection === 3) return FormMain(player);
    if (r.selection === 0) return FormStructures(player);
    if (r.selection === 1) return FormWS(player);
    if (r.selection === 2) return FormCredits(player);
  }).catch(() => {
  });
}
function FormGameplay(player) {
  const form = new ActionFormData2().title("\xA76Gameplay Basics\xA7r").body(
    "\xA7fThe Storm is an entity in constant evolution, actively adapting to your playstyle.\xA7r\n\xA77But how do you summon it?\xA7r\n\n\xA7fIt resides in \xA76Endertown\xA7f, a structure located at the very beginning of the world.\xA7r\n\xA77More precisely, at coordinates \xA7eX: 0 \xA77and \xA7eZ: 0\xA77.\xA7r\n\n\xA7fAt first glance, Endertown is a peaceful village where calm reigns.\xA7r\n\xA7cHowever, your purpose lies in its destruction.\xA7r\n\n\xA7fAt the center of the village stands a \xA7eyellow dome\xA7f.\xA7r\n\xA7fEnter it, descend into the basement, and activate the hidden lever.\xA7r\n\xA7fThis reveals the \xA76Wither's Totem\xA7f, the altar.\xA7r\n\xA7fThere, you must place the \xA7elast missing head\xA7f to begin the ritual.\xA7r\n\n\xA7fOnce summoned, you are given access to a \xA7dpink elixir\xA7f.\xA7r\n\xA7fThis is an \xA7eemergency item\xA7f capable of defeating the Storm at any moment.\xA7r\n\xA7fYou only need to aim it at the \xA76Command Block\xA7f.\xA7r\n\n\xA7cFailing to do so may allow the Storm to shield itself!\xA7r\n\xA7fIf that happens, you will be forced to search far more dangerous methods.\xA7r\n\n\xA7fThe \xA7eFirst method\xA7f involves explosives, but not just any kind.\xA7r\n\xA7fYou must craft a \xA76Super TNT\xA7f, empowered by relics of the \xA7eOrder of the Stone\xA7f.\xA7r\n\xA77A legendary group of heroes whose whereabouts are now unknown.\xA7r\n\n\xA7fAfter crafting the Super TNT, it must be upgraded once more.\xA7r\n\xA7fSurround it with gunpowder to create the \xA7cFormidibomb\xA7f.\xA7r\n\xA7cThis Dynamite will place itself automatically due to its instability.\xA7r\n\xA7cYou will have only \xA7e10 seconds\xA7c to escape the crafting site.\xA7r\n\n\xA74The resulting explosion is catastrophic.\xA7r\n\xA7fPowerful enough to destroy the Storm itself.\xA7r\n\n\xA7fAs a \xA7esecond option\xA7f, there are \xA75Endermen\xA7f.\xA7r\n\xA7fMysterious beings that originate from the End.\xA7r\n\xA7fThey are capable of damaging the Storm's mass.\xA7r\n\xA7fThis allows it to be worn down slowly over time.\xA7r\n\n\xA77Finding them, however, may not be as simple as it sounds.\xA7r\n\n\xA7eClusters and Evolution\xA7r\n\xA7fClusters are the Storm's fuel.\xA7r\n\xA7fThey are blocks absorbed by the \xA76Command Block\xA7f.\xA7r\n\xA7fThis process strengthens the Storm and accelerates its evolution.\xA7r\n\n\xA7cLeft unchecked, this growth becomes devastating in the long term.\xA7r\n\n" + backHint()
  ).button("\xA7fBack\xA7r", icon("textures/guide/back"));
  form.show(player).then((r) => {
    if (!r.canceled) FormMain(player);
  }).catch(() => {
  });
}
function FormStructures(player) {
  const form = new ActionFormData2().title("\xA76Structures\xA7r").body("\xA7fTwo major structures:\xA7r\n\u2022 EnderTown\n\u2022 SkyCity\n\n" + backHint()).button("\xA7fEnderTown\xA7r", icon("textures/guide/endertown")).button("\xA7fSkyCity\xA7r", icon("textures/guide/skycity")).button("\xA7fBack\xA7r", icon("textures/guide/back"));
  form.show(player).then((r) => {
    if (r.canceled || r.selection === 2) return FormInfo(player);
    if (r.selection === 0) return FormEndertown(player);
    if (r.selection === 1) return FormSkyCity(player);
  }).catch(() => {
  });
}
function FormEndertown(player) {
  new MessageFormData().title("\xA76EnderTown\xA7r").body(
    "\xA7fEnderTown is a civil settlement where peace reigns.\xA7r\n\xA7fShops, houses, hidden loot, and forgotten secrets lie within its streets.\xA7r\n\n\xA77At first glance, it appears calm and untouched.\xA7r\n\xA7cBut beneath its silence, something waits.\xA7r\n\n\xA7fLocated around \xA7eX: 0 \xA7fand \xA7eZ: 0\xA7f.\xA7r"
  ).button1("\xA7fClose\xA7r").button2("\xA7fBack\xA7r").show(player).then((r) => {
    if (!r.canceled && r.selection === 1) FormStructures(player);
  }).catch(() => {
  });
}
function FormSkyCity(player) {
  new MessageFormData().title("\xA76SkyCity\xA7r").body(
    "\xA7fA paradise beyond the clouds.\xA7r\n\xA77Reaching it requires preparation and rare materials.\xA7r\n\n\xA7fBuild a portal using \xA7fQuartz\xA7f and \xA76Gold\xA7f.\xA7r\n\xA7fIgnite it with an \xA7dEnchanted Flint and Steel\xA7f.\xA7r\n\xA77Crafted from \xA7bDiamond Blocks\xA77 and \xA7fFlint and Steel\xA77.\xA7r\n\n\xA78Coming in Version 3.\xA7r"
  ).button1("\xA7fClose\xA7r").button2("\xA7fBack\xA7r").show(player).then((r) => {
    if (!r.canceled && r.selection === 1) FormStructures(player);
  }).catch(() => {
  });
}
function FormWS(player) {
  new MessageFormData().title("\xA76Wither Storm\xA7r").body(
    "\xA7fThe Wither Storm is the central threat of \xA76Decayed Reality\xA7f.\xA7r\n\xA7fIt is not a normal creature, but a force that reshapes the world.\xA7r\n\n\xA7fIt begins as a \xA78Wither fused with a Command Block\xA7f.\xA7r\n\xA7fFrom there, it grows by consuming Blocks, Structures, and Mobs.\xA7r\n\n\xA7cAs it evolves, it becomes more aggressive and destructive.\xA7r\n\xA7fTentacles emerge, and powerful \xA7eTractor Beams\xA7f\xA7r\n\xA7fThese beams are capable of abducting mobs and players.\xA7r\n\n\xA77Ignoring it only hastens the world's decay.\xA7r"
  ).button1("\xA7fClose\xA7r").button2("\xA7fBack\xA7r").show(player).then((r) => {
    if (!r.canceled && r.selection === 1) FormInfo(player);
  }).catch(() => {
  });
}
function FormCredits(player) {
  new MessageFormData().title("\xA76Decayed Team\xA7r").body(
    "\xA7fWho is the Decayed Team?\xA7r\n\xA77We are a group of developers and friends dedicated to bringing\n\xA77Minecraft Story Mode inspired content to Minecraft Bedrock!\xA7r\n\n\xA7fOur projects primarily revolve around the \xA76Wither Storm\xA7f,\n\xA7fwith multiple Add-Ons exploring its behavior, evolution, and impact.\xA7r\n\n\xA7eDevelopment Team\xA7r\n\xA7fCreator: \xA7eTazo!\xA7r\n\xA7fLead Developers: \xA7eTazo! \xA7fand \xA7eArthurTheBg\xA7r\n\xA7fMusic Remixing: \xA7eKorkeus\xA7f, \xA77formerly Amulet\xA7r\n\xA7fCoders: \xA7eArthurTheBg\xA7f, \xA7eTazo!\xA7f, \xA7eRefracted\xA7f, \xA7eMakerAdam\xA7f, \xA7ePersom\xA7f, \xA7eSpud!\xA7r\n\xA7fModeling and Art: \xA7eDoofus\xA7f, \xA7easdfg1114\xA7f, \xA7eMarioBigFan\xA7f, \xA7eTainted\xA7f, \xA7eSpud!\xA7f, \xA7ewitherstorm 0.0\xA7f, \xA7eTazo!\xA7r\n\xA7fTexturing and Animation: \xA7eArthurTheBg\xA7f, \xA7eNeonCactus\xA7f, \xA7ePandaboii\xA7f, \xA7eTainted\xA7f, \xA7eSpud\xA7r\n\n\xA77Former Previous Members\xA7r\n\xA77XDTS23, BibiBoy, FireSG, Shagster\xA7r\n\n\xA7fWe have been developing since \xA7e2022\xA7f and we do not plan on stopping ;D\xA7r\n\n\xA7dJoin our Discord\xA7r\n\xA7fdiscord.gg/th5nJ2Q8Ve\xA7r\n\xA77News, community events, and development updates!\xA7r\n\n\xA78decayed-team.com\xA7r"
  ).button1("\xA7fClose\xA7r").button2("\xA7fBack\xA7r").show(player).then((r) => {
    if (!r.canceled && r.selection === 1) FormMain(player);
  }).catch(() => {
  });
}
function FormConfigMain(player) {
  const form = new ActionFormData2().title("\xA7eConfig / Tuning\xA7r").body(
    "These settings override script defaults.\nIf you reset, you go back to whatever the code's default currently is.\n\n" + backHint()
  ).button("\xA7bBeam (Tractor Beam)\xA7r", icon("textures/guide/beam")).button("\xA7dCluster Pull (Vortex)\xA7r", icon("textures/guide/clusters")).button("\xA7cTentacles (Shockwaves)\xA7r", icon("textures/guide/tentacles")).button("\xA79Wither Storm Flight\xA7r", icon("textures/guide/storm_flight")).button("\xA7cWither Storm Behavior\xA7r", icon("textures/guide/storm_behavior")).button("\xA7dWither Storm Learning Ai\xA7r", icon("textures/guide/storm_learning")).button("\xA7bMechanics\xA7r", icon("textures/guide/mechanics")).button("\xA7fBack\xA7r", icon("textures/guide/back"));
  form.show(player).then((r) => {
    if (r.canceled) return;
    if (r.selection === 0) return FormBeamConfigHub(player);
    if (r.selection === 1) return FormClusterPullHub(player);
    if (r.selection === 2) return FormTentacleConfigHub(player);
    if (r.selection === 3) return FormFlightConfigHub(player);
    if (r.selection === 4) return FormWSBehaviorHub(player);
    if (r.selection === 5) return FormStormLearningAIHub(player);
    if (r.selection === 6) return FormMechanicsHub(player);
    if (r.selection === 7) return FormMain(player);
  }).catch(() => {
  });
}
function FormMechanicsHub(player) {
  const form = new ActionFormData2().title("\xA7bMechanics\xA7r").body(
    "Gameplay mechanics that are not part of the Wither Storm brain itself.\n\n" + backHint()
  ).button("\xA76Formidibomb\xA7r", icon("textures/guide/formidibomb")).button("\xA7aWorld Tweaks\xA7r", icon("textures/guide/world_tweaks")).button("\xA7fBack\xA7r", icon("textures/guide/back"));
  form.show(player).then((r) => {
    if (r.canceled || r.selection === 2) return FormConfigMain(player);
    if (r.selection === 0) return FormFormidibombHub(player);
    if (r.selection === 1) return FormWorldTweaksHub(player);
  }).catch(() => {
  });
}
function worldTweaksSummaryLines() {
  const mark = (k) => boolMark(has(k)), onOff = (x) => x ? "\xA7aON\xA7r" : "\xA7cOFF\xA7r";
  const en = Config.get("worldtweaks.enabled", true) !== false;
  const cacheT = num("worldtweaks.cache_refresh", 20);
  const cbEn = Config.get("worldtweaks.command_block_visuals.enabled", true) !== false;
  const cbT = num("worldtweaks.command_block_visuals.interval", 10);
  const btEn = Config.get("worldtweaks.build_target.enabled", true) !== false;
  const btT = num("worldtweaks.build_target.interval", 10);
  const btSpawn = num("worldtweaks.build_target.spawn_interval", 10);
  const pbEn = Config.get("worldtweaks.powered_beacon.enabled", true) !== false;
  const pbT = num("worldtweaks.powered_beacon.interval", 20);
  const fdEn = Config.get("worldtweaks.flesh_deposit_impulse.enabled", true) !== false;
  const fdLat = num("worldtweaks.flesh_deposit_impulse.lateral", 1.7);
  const fdUp = num("worldtweaks.flesh_deposit_impulse.upward", 0.6);
  const psbEn = Config.get("worldtweaks.piston_stone_breaker.enabled", true) !== false;
  const psbT = num("worldtweaks.piston_stone_breaker.interval", 10);
  const psbR = num("worldtweaks.piston_stone_breaker.radius", 4);
  const psbY = num("worldtweaks.piston_stone_breaker.y_range", 2);
  const jbEn = Config.get("worldtweaks.jukebox_replace.enabled", true) !== false;
  const jbT = num("worldtweaks.jukebox_replace.interval", 20);
  return [
    `\xA7fEnabled\xA7r: ${onOff(en)}  ${mark("worldtweaks.enabled")}`,
    `\xA7fCache refresh\xA7r: ${cacheT}t  ${mark("worldtweaks.cache_refresh")}`,
    "",
    `\xA7eCommand Block Visuals Cleanup\xA7r: ${onOff(cbEn)}  ${mark("worldtweaks.command_block_visuals.enabled")}`,
    `  interval=${cbT}t  ${mark("worldtweaks.command_block_visuals.interval")}`,
    "",
    `\xA7eBuild Target + Build Spawns\xA7r: ${onOff(btEn)}  ${mark("worldtweaks.build_target.enabled")}`,
    `  interval=${btT}t  ${mark("worldtweaks.build_target.interval")}`,
    `  spawn_interval=${btSpawn}t  ${mark("worldtweaks.build_target.spawn_interval")}`,
    "",
    `\xA7ePowered Beacon Spawn\xA7r: ${onOff(pbEn)}  ${mark("worldtweaks.powered_beacon.enabled")}`,
    `  interval=${pbT}t  ${mark("worldtweaks.powered_beacon.interval")}`,
    "",
    `\xA7eFlesh Deposit Impulse\xA7r: ${onOff(fdEn)}  ${mark("worldtweaks.flesh_deposit_impulse.enabled")}`,
    `  lateral=${fdLat}  ${mark("worldtweaks.flesh_deposit_impulse.lateral")}`,
    `  upward=${fdUp}  ${mark("worldtweaks.flesh_deposit_impulse.upward")}`,
    "",
    `\xA7ePiston Stone Breaker\xA7r: ${onOff(psbEn)}  ${mark("worldtweaks.piston_stone_breaker.enabled")}`,
    `  interval=${psbT}t  ${mark("worldtweaks.piston_stone_breaker.interval")}`,
    `  radius=${psbR}  ${mark("worldtweaks.piston_stone_breaker.radius")}`,
    `  y_range=\xB1${psbY}  ${mark("worldtweaks.piston_stone_breaker.y_range")}`,
    "",
    `\xA7eJukebox Replace\xA7r: ${onOff(jbEn)}  ${mark("worldtweaks.jukebox_replace.enabled")}`,
    `  interval=${jbT}t  ${mark("worldtweaks.jukebox_replace.interval")}`
  ].join("\n");
}
function FormWorldTweaksHub(player) {
  const form = new ActionFormData2().title("\xA7aWorld Tweaks\xA7r").body(
    "World-side utilities & QoL mechanics.\n\n\xA7fCurrent values\xA7r\n" + worldTweaksSummaryLines() + "\n\n" + backHint()
  ).button("\xA7aEdit\xA7r", icon("textures/guide/edit")).button("\xA7cReset (World Tweaks)\xA7r", icon("textures/guide/reset")).button("\xA7fBack\xA7r", icon("textures/guide/back"));
  form.show(player).then((r) => {
    if (r.canceled || r.selection === 2) return FormMechanicsHub(player);
    if (r.selection === 0) return FormWorldTweaksEdit(player);
    if (r.selection === 1) {
      Config.resetPrefix("worldtweaks.");
      return FormWorldTweaksHub(player);
    }
  }).catch(() => {
  });
}
function FormWorldTweaksEdit(player) {
  new ModalFormData().title("\xA7aWorld Tweaks \u2014 Settings\xA7r").toggle("Enabled (master switch)", Config.get("worldtweaks.enabled", true) !== false).slider("Cache refresh interval (ticks)", 5, 200, 1, num("worldtweaks.cache_refresh", 20)).toggle("Command Block Visuals cleanup", Config.get("worldtweaks.command_block_visuals.enabled", true) !== false).slider("...interval (ticks)", 1, 200, 1, num("worldtweaks.command_block_visuals.interval", 10)).toggle("Build Target + Build Spawns", Config.get("worldtweaks.build_target.enabled", true) !== false).slider("...logic interval (ticks)", 1, 200, 1, num("worldtweaks.build_target.interval", 10)).slider("...spawn interval cap (ticks)", 1, 200, 1, num("worldtweaks.build_target.spawn_interval", 10)).toggle("Powered Beacon spawn", Config.get("worldtweaks.powered_beacon.enabled", true) !== false).slider("...interval (ticks)", 5, 200, 1, num("worldtweaks.powered_beacon.interval", 20)).toggle("Flesh deposit impulse", Config.get("worldtweaks.flesh_deposit_impulse.enabled", true) !== false).slider("...lateral strength", 0, 5, 0.1, num("worldtweaks.flesh_deposit_impulse.lateral", 1.7)).slider("...upward strength", 0, 5, 0.1, num("worldtweaks.flesh_deposit_impulse.upward", 0.6)).toggle("Piston stone breaker", Config.get("worldtweaks.piston_stone_breaker.enabled", true) !== false).slider("...interval (ticks)", 1, 200, 1, num("worldtweaks.piston_stone_breaker.interval", 10)).slider("...radius", 1, 16, 1, num("worldtweaks.piston_stone_breaker.radius", 4)).slider("...Y range (\xB1)", 0, 16, 1, num("worldtweaks.piston_stone_breaker.y_range", 2)).toggle("Replace minecraft:jukebox item", Config.get("worldtweaks.jukebox_replace.enabled", true) !== false).slider("...interval (ticks)", 5, 200, 1, num("worldtweaks.jukebox_replace.interval", 20)).show(player).then((r) => {
    if (r.canceled) return FormWorldTweaksHub(player);
    const v = r.formValues;
    Config.set("worldtweaks.enabled", !!v[0]);
    Config.set("worldtweaks.cache_refresh", Math.max(5, Math.floor(v[1])));
    Config.set("worldtweaks.command_block_visuals.enabled", !!v[2]);
    Config.set("worldtweaks.command_block_visuals.interval", Math.max(1, Math.floor(v[3])));
    Config.set("worldtweaks.build_target.enabled", !!v[4]);
    Config.set("worldtweaks.build_target.interval", Math.max(1, Math.floor(v[5])));
    Config.set("worldtweaks.build_target.spawn_interval", Math.max(1, Math.floor(v[6])));
    Config.set("worldtweaks.powered_beacon.enabled", !!v[7]);
    Config.set("worldtweaks.powered_beacon.interval", Math.max(5, Math.floor(v[8])));
    Config.set("worldtweaks.flesh_deposit_impulse.enabled", !!v[9]);
    Config.set("worldtweaks.flesh_deposit_impulse.lateral", Number(v[10]) || 1.7);
    Config.set("worldtweaks.flesh_deposit_impulse.upward", Number(v[11]) || 0.6);
    Config.set("worldtweaks.piston_stone_breaker.enabled", !!v[12]);
    Config.set("worldtweaks.piston_stone_breaker.interval", Math.max(1, Math.floor(v[13])));
    Config.set("worldtweaks.piston_stone_breaker.radius", Math.max(1, Math.floor(v[14])));
    Config.set("worldtweaks.piston_stone_breaker.y_range", Math.max(0, Math.floor(v[15])));
    Config.set("worldtweaks.jukebox_replace.enabled", !!v[16]);
    Config.set("worldtweaks.jukebox_replace.interval", Math.max(5, Math.floor(v[17])));
    return FormWorldTweaksHub(player);
  }).catch(() => {
  });
}
function formidibombSummaryLines() {
  const mark = (k) => boolMark(has(k)), onOff = (b3) => b3 ? "\xA7aON\xA7r" : "\xA7cOFF\xA7r";
  const interval = int("formidibomb.check_interval", 20);
  const radius = int("formidibomb.crafting_table_radius", 6);
  const yr = int("formidibomb.crafting_table_y_range", 4);
  const req = Config.get("formidibomb.survival.require_table", false) === true;
  const rm = Config.get("formidibomb.survival.remove_table", true) !== false;
  const boom = Config.get("formidibomb.non_survival.spawn_explosion_on_break", true) !== false;
  const dmg = int("formidibomb.non_survival.durability_per_check", 1);
  return [
    `\xA7fCheck Interval\xA7r: ${interval}t  ${mark("formidibomb.check_interval")}`,
    `\xA7fFind Crafting Table Radius\xA7r: ${radius}  ${mark("formidibomb.crafting_table_radius")}`,
    `\xA7fFind Crafting Table Y Range\xA7r: \xB1${yr}  ${mark("formidibomb.crafting_table_y_range")}`,
    "",
    `\xA7eSurvival\xA7r  require_table=${onOff(req)}  ${mark("formidibomb.survival.require_table")}`,
    `\xA7eSurvival\xA7r  remove_table=${onOff(rm)}  ${mark("formidibomb.survival.remove_table")}`,
    "",
    `\xA7bNon-Survival\xA7r  explosion_on_break=${onOff(boom)}  ${mark("formidibomb.non_survival.spawn_explosion_on_break")}`,
    `\xA7bNon-Survival\xA7r  durability_per_check=${dmg}  ${mark("formidibomb.non_survival.durability_per_check")}`
  ].join("\n");
}
function FormFormidibombHub(player) {
  const form = new ActionFormData2().title("\xA76Formidibomb\xA7r").body(
    "\xA7fWhat it does\xA7r\n\u2022 In Survival: primes a bomb near a crafting table (or at player, depending on config).\n\u2022 In non-survival: the item takes durability damage and can trigger an explosion entity on break.\n\n\xA7fCurrent values\xA7r\n" + formidibombSummaryLines() + "\n\n" + backHint()
  ).button("\xA7fEdit\xA7r", icon("textures/guide/edit")).button("\xA7cReset Formidibomb Overrides\xA7r", icon("textures/guide/reset")).button("\xA7fBack\xA7r", icon("textures/guide/back"));
  form.show(player).then((r) => {
    if (r.canceled || r.selection === 2) return FormMechanicsHub(player);
    if (r.selection === 0) return FormFormidibombEdit(player);
    if (r.selection === 1) {
      Config.resetPrefix("formidibomb.");
      return FormFormidibombHub(player);
    }
  }).catch(() => {
  });
}
function FormFormidibombEdit(player) {
  new ModalFormData().title("\xA76Formidibomb \u2014 Config\xA7r").slider("Check interval (ticks)", 1, 200, 1, num("formidibomb.check_interval", 20)).slider("Crafting table search radius", 1, 16, 1, num("formidibomb.crafting_table_radius", 6)).slider("Crafting table Y range (\xB1)", 0, 16, 1, num("formidibomb.crafting_table_y_range", 4)).toggle("Survival: require crafting table", Config.get("formidibomb.survival.require_table", false) === true).toggle("Survival: remove crafting table when used", Config.get("formidibomb.survival.remove_table", true) !== false).toggle("Non-survival: spawn explosion entity on break", Config.get("formidibomb.non_survival.spawn_explosion_on_break", true) !== false).slider("Non-survival: durability damage per check", 0, 10, 1, num("formidibomb.non_survival.durability_per_check", 1)).show(player).then((r) => {
    if (r.canceled) return FormFormidibombHub(player);
    const v = r.formValues;
    Config.set("formidibomb.check_interval", Math.max(1, Math.floor(v[0])));
    Config.set("formidibomb.crafting_table_radius", Math.max(1, Math.floor(v[1])));
    Config.set("formidibomb.crafting_table_y_range", Math.max(0, Math.floor(v[2])));
    Config.set("formidibomb.survival.require_table", !!v[3]);
    Config.set("formidibomb.survival.remove_table", !!v[4]);
    Config.set("formidibomb.non_survival.spawn_explosion_on_break", !!v[5]);
    Config.set("formidibomb.non_survival.durability_per_check", Math.max(0, Math.floor(v[6])));
    notifyPlayerSaved(player, "Formidibomb config saved");
    FormFormidibombHub(player);
  }).catch(() => FormFormidibombHub(player));
}
function beamSummaryLines() {
  const DEF9 = { maxDistance: 60, tickInterval: 2, coneDeg: 15, shortTicks: 4, longTicks: 6, baseRadius: 1, soundRadius: 40, pullAgg: 0.7, pullDef: -0.8, pullSiege: 0.4, siegeRadius: 2 };
  const read = (k, d) => Config.get(k, d), mark = (k) => boolMark(has(k));
  return [
    `\xA7fMax Distance\xA7r: ${read("beam.max_distance", DEF9.maxDistance)}  ${mark("beam.max_distance")}`,
    `\xA7fTick Interval\xA7r: ${read("beam.tick_interval", DEF9.tickInterval)}  ${mark("beam.tick_interval")}`,
    `\xA7fCone Angle\xA7r: ${read("beam.cone_deg", DEF9.coneDeg)}\xB0  ${mark("beam.cone_deg")}`,
    `\xA7fBreak (single)\xA7r: ${read("beam.short_ticks", DEF9.shortTicks)} ticks  ${mark("beam.short_ticks")}`,
    `\xA7fBreak (cluster)\xA7r: ${read("beam.long_ticks", DEF9.longTicks)} ticks  ${mark("beam.long_ticks")}`,
    `\xA7fBase Destroy Radius\xA7r: ${read("beam.base_radius", DEF9.baseRadius)}  ${mark("beam.base_radius")}`,
    `\xA7fSound Radius\xA7r: ${read("beam.sound_radius", DEF9.soundRadius)}  ${mark("beam.sound_radius")}`,
    "",
    `\xA7f(AI) Aggressive Pull\xA7r: ${read("beam.pull_aggressive", DEF9.pullAgg)}  ${mark("beam.pull_aggressive")}`,
    `\xA7f(AI) Defensive Repulse\xA7r: ${read("beam.pull_defensive", DEF9.pullDef)}  ${mark("beam.pull_defensive")}`,
    `\xA7f(AI) Siege Pull\xA7r: ${read("beam.pull_siege", DEF9.pullSiege)}  ${mark("beam.pull_siege")}`,
    `\xA7f(AI) Siege Destroy Radius\xA7r: ${read("beam.siege_radius", DEF9.siegeRadius)}  ${mark("beam.siege_radius")}`
  ].join("\n");
}
function clusterPullSummaryLines() {
  const mark = (k) => boolMark(has(k)), f2 = (v) => Number(v).toFixed(2);
  return [
    `\xA7fMax Distance\xA7r: ${int("clusterPull.max_distance", 140)}  ${mark("clusterPull.max_distance")}`,
    `\xA7fPull Base/Max\xA7r: ${f2(num("clusterPull.base_pull", 0.6))} / ${f2(num("clusterPull.max_pull", 0.8))}  ${mark("clusterPull.base_pull")}`,
    `\xA7fBeam Pull\xA7r: ${f2(num("clusterPull.beam_pull", 0.09))}  ${mark("clusterPull.beam_pull")}`,
    `\xA7fFar / Inner\xA7r: ${num("clusterPull.far_radius", 5)} / ${num("clusterPull.inner_radius", 2)}  ${mark("clusterPull.far_radius")}`,
    `\xA7fCollapse R / Range\xA7r: ${num("clusterPull.collapse_radius", 3)} / ${int("clusterPull.collapse_range", 10)}  ${mark("clusterPull.collapse_radius")}`,
    `\xA7fVertical Base\xA7r: ${f2(num("clusterPull.vertical_base", 0.05))}  ${mark("clusterPull.vertical_base")}`,
    `\xA7fEvent Horizon\xA7r: ${num("clusterPull.event_horizon", 2.5).toFixed(1)}  ${mark("clusterPull.event_horizon")}`,
    `\xA7fIntervals\xA7r: cache ${int("clusterPull.cache_interval", 8)}t  main ${int("clusterPull.main_interval", 3)}t  ${mark("clusterPull.cache_interval")}`
  ].join("\n");
}
function tentacleSummaryLines() {
  const mark = (k) => boolMark(has(k)), onOff = (b3) => b3 ? "\xA7aON\xA7r" : "\xA7cOFF\xA7r";
  const enabled = Config.get("tentacles.enabled", true) !== false;
  return [
    `\xA7fEnabled\xA7r: ${onOff(enabled)}  ${mark("tentacles.enabled")}`,
    `\xA7fCheck Interval\xA7r: ${int("tentacles.check_interval", 6)} ticks  ${mark("tentacles.check_interval")}`,
    `\xA7fReset to 0 after\xA7r: ${num("tentacles.reset_seconds", 5).toFixed(1)}s  ${mark("tentacles.reset_seconds")}`,
    `\xA7fA1/A2 Cooldown\xA7r: ${num("tentacles.cooldown_a12", 4).toFixed(1)}s  ${mark("tentacles.cooldown_a12")}`,
    `\xA7fGlobal Cooldown\xA7r: ${num("tentacles.cooldown_global", 6).toFixed(1)}s  ${mark("tentacles.cooldown_global")}`,
    `\xA7fB1/B2 Cooldown\xA7r: ${num("tentacles.cooldown_b", 15).toFixed(1)}s  ${mark("tentacles.cooldown_b")}`,
    `\xA7fMax repeat streak\xA7r: ${int("tentacles.max_repeat_streak", 2)}  ${mark("tentacles.max_repeat_streak")}`,
    "",
    `\xA7fA center / radii\xA7r: cR ${num("tentacles.a_center_radius", 22)}  main ${num("tentacles.a_radius_main", 26)}  bottom ${num("tentacles.a_radius_bottom", 25)}`,
    `\xA7fBelow bonus (A1/A2)\xA7r: +${num("tentacles.a_below_bonus", 14)}  ${mark("tentacles.a_below_bonus")}`,
    `\xA7fB center / radius\xA7r: cR ${num("tentacles.b_center_radius", 28)}  r ${num("tentacles.b_radius", 90)}`,
    `\xA7fVertical gate\xA7r: below ${num("tentacles.max_below", 110)} / above ${num("tentacles.max_above", 180)}`
  ].join("\n");
}
function FormBeamConfigHub(player) {
  const form = new ActionFormData2().title("\xA7bBeam (Tractor Beam)\xA7r").body(
    "\xA7fWhat it does\xA7r\nPulls entities in a cone in front of the Storm Head / Commanded Wither.\nIt can also break blocks and convert them into floating chunks.\n\n\xA7fAI Modes\xA7r\n\u2022 Aggressive: stronger pull\n\u2022 Defensive: repulsor (push away)\n\u2022 Siege: bigger destruction radius\n\n\xA7fCurrent values\xA7r\n" + beamSummaryLines() + "\n\n" + backHint()
  ).button("\xA7fEdit: Basic\xA7r", icon("textures/guide/basic")).button("\xA7fEdit: Advanced (AI)\xA7r", icon("textures/guide/advanced")).button("\xA7cReset Beam Overrides\xA7r", icon("textures/guide/reset")).button("\xA7fBack\xA7r", icon("textures/guide/back"));
  form.show(player).then((r) => {
    if (r.canceled || r.selection === 3) return FormConfigMain(player);
    if (r.selection === 0) return FormBeamBasic(player);
    if (r.selection === 1) return FormBeamAdvanced(player);
    if (r.selection === 2) {
      Config.resetPrefix("beam.");
      return FormBeamConfigHub(player);
    }
  }).catch(() => {
  });
}
function FormBeamBasic(player) {
  const DEF9 = { maxDistance: 60, tickInterval: 2, coneDeg: 15, shortTicks: 4, longTicks: 6, baseRadius: 1, soundRadius: 40 };
  new ModalFormData().title("\xA7bBeam Config \u2014 Basic\xA7r").slider("Max Beam Distance (blocks)", 10, 140, 1, num("beam.max_distance", DEF9.maxDistance)).slider("Tick Interval (lower=faster, heavier)", 1, 10, 1, num("beam.tick_interval", DEF9.tickInterval)).slider("Cone Angle (degrees)", 5, 45, 1, num("beam.cone_deg", DEF9.coneDeg)).slider("Break Block After (single) ticks", 2, 10, 1, num("beam.short_ticks", DEF9.shortTicks)).slider("Break Cluster After ticks", 3, 18, 1, num("beam.long_ticks", DEF9.longTicks)).slider("Base Destroy Radius", 0, 3, 1, num("beam.base_radius", DEF9.baseRadius)).slider("Activation Sound Radius", 5, 120, 1, num("beam.sound_radius", DEF9.soundRadius)).show(player).then((r) => {
    if (r.canceled) return FormBeamConfigHub(player);
    const v = r.formValues;
    Config.set("beam.max_distance", Math.floor(v[0]));
    Config.set("beam.tick_interval", Math.floor(v[1]));
    Config.set("beam.cone_deg", Math.floor(v[2]));
    Config.set("beam.short_ticks", Math.floor(v[3]));
    Config.set("beam.long_ticks", Math.floor(v[4]));
    Config.set("beam.base_radius", Math.floor(v[5]));
    Config.set("beam.sound_radius", Math.floor(v[6]));
    FormBeamConfigHub(player);
  }).catch(() => FormBeamConfigHub(player));
}
function FormBeamAdvanced(player) {
  const DEF9 = { pullAgg: 0.7, pullDef: -0.8, pullSiege: 0.4, siegeRadius: 2 };
  new ModalFormData().title("\xA7bBeam Config \u2014 Advanced (AI)\xA7r").slider("Aggressive Pull Strength", 0.1, 1.5, 0.05, num("beam.pull_aggressive", DEF9.pullAgg)).slider("Defensive Repulse Strength (negative pushes away)", -1.5, -0.1, 0.05, num("beam.pull_defensive", DEF9.pullDef)).slider("Siege Pull Strength", 0.1, 1.2, 0.05, num("beam.pull_siege", DEF9.pullSiege)).slider("Siege Destroy Radius", 1, 4, 1, num("beam.siege_radius", DEF9.siegeRadius)).show(player).then((r) => {
    if (r.canceled) return FormBeamConfigHub(player);
    const v = r.formValues;
    Config.set("beam.pull_aggressive", Number(v[0]));
    Config.set("beam.pull_defensive", Number(v[1]));
    Config.set("beam.pull_siege", Number(v[2]));
    Config.set("beam.siege_radius", Math.floor(v[3]));
    FormBeamConfigHub(player);
  }).catch(() => FormBeamConfigHub(player));
}
function FormClusterPullHub(player) {
  const form = new ActionFormData2().title("\xA7dCluster Pull (Vortex)\xA7r").body(
    "\xA7fWhat it does\xA7r\nPulls \xA7esheared clusters\xA7r into the storm core with a spiral + collapse.\nNear the core it switches to a singularity:\n\u2022 very close = eaten (remove)\n\u2022 close = hyper-gravity (hard collapse)\n\n\xA7fCurrent values\xA7r\n" + clusterPullSummaryLines() + "\n\n" + backHint()
  ).button("\xA7fEdit: Basic\xA7r", icon("textures/guide/basic")).button("\xA7fEdit: Advanced\xA7r", icon("textures/guide/advanced")).button("\xA7cReset ClusterPull Overrides\xA7r", icon("textures/guide/reset")).button("\xA7fBack\xA7r", icon("textures/guide/back"));
  form.show(player).then((r) => {
    if (r.canceled || r.selection === 3) return FormConfigMain(player);
    if (r.selection === 0) return FormClusterPullBasic(player);
    if (r.selection === 1) return FormClusterPullAdvanced(player);
    if (r.selection === 2) {
      Config.resetPrefix("clusterPull.");
      return FormClusterPullHub(player);
    }
  }).catch(() => {
  });
}
function FormClusterPullBasic(player) {
  new ModalFormData().title("\xA7dCluster Pull \u2014 Basic\xA7r").slider("Max pull distance", 16, 400, 1, num("clusterPull.max_distance", 140)).slider("Base pull", 0.05, 3, 0.05, num("clusterPull.base_pull", 0.6)).slider("Max pull clamp", 0.05, 4, 0.05, num("clusterPull.max_pull", 0.8)).slider("Beam pull (tag: beam)", 0, 4, 0.01, num("clusterPull.beam_pull", 0.09)).slider("Dragon mult (skin 1/3)", 0.1, 10, 0.1, num("clusterPull.dragon_mult", 4)).slider("Default mult", 0.1, 10, 0.1, num("clusterPull.default_mult", 1)).slider("Cache interval (ticks)", 1, 80, 1, num("clusterPull.cache_interval", 8)).slider("Main interval (ticks)", 1, 20, 1, num("clusterPull.main_interval", 3)).slider("Event horizon dist (remove)", 0.5, 10, 0.1, num("clusterPull.event_horizon", 2.5)).show(player).then((r) => {
    if (r.canceled) return FormClusterPullHub(player);
    const v = r.formValues;
    Config.set("clusterPull.max_distance", Math.floor(v[0]));
    Config.set("clusterPull.base_pull", Number(v[1]));
    Config.set("clusterPull.max_pull", Number(v[2]));
    Config.set("clusterPull.beam_pull", Number(v[3]));
    Config.set("clusterPull.dragon_mult", Number(v[4]));
    Config.set("clusterPull.default_mult", Number(v[5]));
    Config.set("clusterPull.cache_interval", Math.floor(v[6]));
    Config.set("clusterPull.main_interval", Math.floor(v[7]));
    Config.set("clusterPull.event_horizon", Number(v[8]));
    FormClusterPullHub(player);
  }).catch(() => FormClusterPullHub(player));
}
function FormClusterPullAdvanced(player) {
  new ModalFormData().title("\xA7dCluster Pull \u2014 Advanced\xA7r").slider("Far radius (wide orbit)", 1, 60, 0.5, num("clusterPull.far_radius", 5)).slider("Inner radius", 0.5, 40, 0.5, num("clusterPull.inner_radius", 2)).slider("Collapse radius", 0.5, 40, 0.5, num("clusterPull.collapse_radius", 3)).slider("Collapse range", 1, 120, 1, num("clusterPull.collapse_range", 10)).slider("Vertical base", 0, 1, 0.01, num("clusterPull.vertical_base", 0.05)).slider("Vertical max UP", -2, 2, 0.01, num("clusterPull.vert_max_up", 0.05)).slider("Vertical max DOWN", -6, 1, 0.01, num("clusterPull.vert_max_down", -0.22)).slider("Vertical smoothing", 0, 1, 0.01, num("clusterPull.vert_smooth", 0.12)).slider("Hyper start (boost begins)", 1, 40, 0.5, num("clusterPull.hyper_start", 8)).slider("Hyper orbit-kill (straight in)", 0.5, 30, 0.5, num("clusterPull.hyper_orbit_kill", 5)).slider("Hyper pull mult", 0.1, 10, 0.1, num("clusterPull.hyper_pull_mult", 1.5)).slider("Hyper vertical mult", 0.1, 10, 0.1, num("clusterPull.hyper_vert_mult", 1.5)).slider("Hyper extra pull mult (very close)", 0.1, 12, 0.1, num("clusterPull.hyper_extra_pull_mult", 1.8)).show(player).then((r) => {
    if (r.canceled) return FormClusterPullHub(player);
    const v = r.formValues, maxUp = Number(v[5]);
    let maxDown = Number(v[6]);
    if (maxDown > maxUp) maxDown = maxUp - 0.01;
    Config.set("clusterPull.far_radius", Number(v[0]));
    Config.set("clusterPull.inner_radius", Number(v[1]));
    Config.set("clusterPull.collapse_radius", Number(v[2]));
    Config.set("clusterPull.collapse_range", Math.floor(v[3]));
    Config.set("clusterPull.vertical_base", Number(v[4]));
    Config.set("clusterPull.vert_max_up", maxUp);
    Config.set("clusterPull.vert_max_down", maxDown);
    Config.set("clusterPull.vert_smooth", Number(v[7]));
    Config.set("clusterPull.hyper_start", Number(v[8]));
    Config.set("clusterPull.hyper_orbit_kill", Number(v[9]));
    Config.set("clusterPull.hyper_pull_mult", Number(v[10]));
    Config.set("clusterPull.hyper_vert_mult", Number(v[11]));
    Config.set("clusterPull.hyper_extra_pull_mult", Number(v[12]));
    FormClusterPullHub(player);
  }).catch(() => FormClusterPullHub(player));
}
function FormTentacleConfigHub(player) {
  const form = new ActionFormData2().title("\xA7cTentacles (Shockwaves)\xA7r").body(
    "\xA7fWhat it does\xA7r\nCreates rotating attack zones around the Wither Storm and triggers a tentacle shockwave when a player enters a zone.\n\n\xA7fRules\xA7r\n\u2022 After a trigger, the property resets to 0 after a few seconds.\n\u2022 A1/A2 are tuned to be easier when players are below the storm.\n\u2022 Variants 7\u201312 switch to B1/B2 (big zones) with a longer cooldown.\n\n\xA7fCurrent values\xA7r\n" + tentacleSummaryLines() + "\n\n" + backHint()
  ).button("\xA7fEdit: Basic\xA7r", icon("textures/guide/basic")).button("\xA7fEdit: Advanced (Areas)\xA7r", icon("textures/guide/advanced")).button("\xA7cReset Tentacle Overrides\xA7r", icon("textures/guide/reset")).button("\xA7fBack\xA7r", icon("textures/guide/back"));
  form.show(player).then((r) => {
    if (r.canceled || r.selection === 3) return FormConfigMain(player);
    if (r.selection === 0) return FormTentacleBasic(player);
    if (r.selection === 1) return FormTentacleAdvanced(player);
    if (r.selection === 2) {
      Config.resetPrefix("tentacles.");
      return FormTentacleConfigHub(player);
    }
  }).catch(() => {
  });
}
function FormTentacleBasic(player) {
  const enabled = Config.get("tentacles.enabled", true) !== false;
  new ModalFormData().title("\xA7cTentacles \u2014 Basic\xA7r").toggle("Enable tentacle attacks", enabled).slider("Check interval (ticks)", 1, 30, 1, num("tentacles.check_interval", 6)).slider("Reset-to-0 after (seconds)", 1, 12, 0.5, num("tentacles.reset_seconds", 5)).slider("A1/A2 cooldown (seconds)", 0.5, 12, 0.5, num("tentacles.cooldown_a12", 4)).slider("Global cooldown (seconds)", 1, 20, 0.5, num("tentacles.cooldown_global", 6)).slider("B1/B2 cooldown (seconds)", 5, 60, 1, num("tentacles.cooldown_b", 15)).slider("Max same-tentacle streak", 1, 6, 1, num("tentacles.max_repeat_streak", 2)).show(player).then((r) => {
    if (r.canceled) return FormTentacleConfigHub(player);
    const v = r.formValues;
    Config.set("tentacles.enabled", v[0] === true);
    Config.set("tentacles.check_interval", Math.floor(v[1]));
    Config.set("tentacles.reset_seconds", Number(v[2]));
    Config.set("tentacles.cooldown_a12", Number(v[3]));
    Config.set("tentacles.cooldown_global", Number(v[4]));
    Config.set("tentacles.cooldown_b", Number(v[5]));
    Config.set("tentacles.max_repeat_streak", Math.floor(v[6]));
    FormTentacleConfigHub(player);
  }).catch(() => FormTentacleConfigHub(player));
}
function FormTentacleAdvanced(player) {
  new ModalFormData().title("\xA7cTentacles \u2014 Advanced (Areas)\xA7r").slider("A center radius (blocks)", 1, 80, 1, num("tentacles.a_center_radius", 22)).slider("A radius (main) blocks", 1, 120, 1, num("tentacles.a_radius_main", 26)).slider("A radius (bottom) blocks", 1, 120, 1, num("tentacles.a_radius_bottom", 25)).slider("Below bonus (A1/A2)", 0, 80, 1, num("tentacles.a_below_bonus", 14)).slider("B center radius (blocks)", 1, 120, 1, num("tentacles.b_center_radius", 28)).slider("B radius (blocks)", 5, 200, 1, num("tentacles.b_radius", 90)).slider("Max below (vertical gate)", 0, 256, 1, num("tentacles.max_below", 110)).slider("Max above (vertical gate)", 0, 256, 1, num("tentacles.max_above", 180)).slider("Anchor offset deg (model fix)", 0, 360, 45, num("tentacles.anchor_offset_deg", 0)).show(player).then((r) => {
    if (r.canceled) return FormTentacleConfigHub(player);
    const v = r.formValues;
    Config.set("tentacles.a_center_radius", Math.floor(v[0]));
    Config.set("tentacles.a_radius_main", Math.floor(v[1]));
    Config.set("tentacles.a_radius_bottom", Math.floor(v[2]));
    Config.set("tentacles.a_below_bonus", Math.floor(v[3]));
    Config.set("tentacles.b_center_radius", Math.floor(v[4]));
    Config.set("tentacles.b_radius", Math.floor(v[5]));
    Config.set("tentacles.max_below", Math.floor(v[6]));
    Config.set("tentacles.max_above", Math.floor(v[7]));
    Config.set("tentacles.anchor_offset_deg", Math.floor(v[8]) % 360);
    FormTentacleConfigHub(player);
  }).catch(() => FormTentacleConfigHub(player));
}
function flightSummaryLines() {
  const mark = (k) => boolMark(has(k)), onOff = (b3) => b3 ? "\xA7aON\xA7r" : "\xA7cOFF\xA7r";
  const enabled = Config.get("flight.enabled", true) !== false;
  const aiEnabled = Config.get("flight.ai.enabled", true) !== false;
  return [
    `\xA7fEnabled\xA7r: ${onOff(enabled)}  ${mark("flight.enabled")}`,
    `\xA7fTick Interval\xA7r: ${int("flight.tick_interval", 2)}  ${mark("flight.tick_interval")}`,
    `\xA7fTerrain Scan Interval\xA7r: ${int("flight.terrain_scan_interval", 6)}  ${mark("flight.terrain_scan_interval")}`,
    `\xA7fGround Scan Radius\xA7r: ${int("flight.ground_scan_radius", 8)}  ${mark("flight.ground_scan_radius")}`,
    `\xA7fHover Period (ticks)\xA7r: ${int("flight.hover_period_ticks", 70)}  ${mark("flight.hover_period_ticks")}`,
    `\xA7fHover Base Amp\xA7r: ${num("flight.hover_base_amp", 1.23).toFixed(2)}  ${mark("flight.hover_base_amp")}`,
    `\xA7fHover Extra Amp\xA7r: ${num("flight.hover_extra_amp", 0.52).toFixed(2)}  ${mark("flight.hover_extra_amp")}`,
    `\xA7fSide Sway Amp\xA7r: ${num("flight.side_sway_amp", 2).toFixed(2)}  ${mark("flight.side_sway_amp")}`,
    "",
    `\xA7fLift Near/Mid/Far\xA7r: ${num("flight.lift_near", 0.5).toFixed(2)} / ${num("flight.lift_mid", 0.3).toFixed(2)} / ${num("flight.lift_far", 0.1).toFixed(2)}`,
    `\xA7fDrop Deep/Mid/Shallow\xA7r: ${num("flight.drop_deep", -0.5).toFixed(2)} / ${num("flight.drop_mid", -0.3).toFixed(2)} / ${num("flight.drop_shallow", -0.1).toFixed(2)}`,
    `\xA7fHuge Bias\xA7r: ${num("flight.huge_bias", 0.25).toFixed(2)}  ${mark("flight.huge_bias")}`,
    `\xA7fDevour Bias\xA7r: ${num("flight.devour_bias", 0.25).toFixed(2)}  ${mark("flight.devour_bias")}`,
    "",
    `\xA7fAI Biases Enabled\xA7r: ${onOff(aiEnabled)}  ${mark("flight.ai.enabled")}`,
    `\xA7fAI Aggressive Bias\xA7r: ${num("flight.ai.aggressive_bias", -0.1).toFixed(2)}  ${mark("flight.ai.aggressive_bias")}`,
    `\xA7fAI Defensive Bias\xA7r: ${num("flight.ai.defensive_bias", 0.08).toFixed(2)}  ${mark("flight.ai.defensive_bias")}`,
    `\xA7fAI Siege Bias\xA7r: ${num("flight.ai.siege_bias", 0.04).toFixed(2)}  ${mark("flight.ai.siege_bias")}`
  ].join("\n");
}
function FormFlightConfigHub(player) {
  const form = new ActionFormData2().title("\xA79Movement / Flight\xA7r").body(
    "\xA7fWhat it does\xA7r\nControls the Wither Storm's hovering/altitude adjustments and side sway.\n\n\xA78Performance tip: higher tick intervals + scan intervals = less lag.\xA7r\n\n\xA7fCurrent values\xA7r\n" + flightSummaryLines() + "\n\n" + backHint()
  ).button("\xA7fEdit: Basic\xA7r", icon("textures/guide/basic")).button("\xA7fEdit: Advanced (Movement)\xA7r", icon("textures/guide/advanced")).button("\xA7fEdit: AI Biases\xA7r", icon("textures/guide/ai_biases")).button("\xA7cReset Flight Overrides\xA7r", icon("textures/guide/reset")).button("\xA7fBack\xA7r", icon("textures/guide/back"));
  form.show(player).then((r) => {
    if (r.canceled || r.selection === 4) return FormConfigMain(player);
    if (r.selection === 0) return FormFlightBasic(player);
    if (r.selection === 1) return FormFlightAdvanced(player);
    if (r.selection === 2) return FormFlightAI(player);
    if (r.selection === 3) {
      Config.resetPrefix("flight.");
      return FormFlightConfigHub(player);
    }
  }).catch(() => {
  });
}
function FormFlightBasic(player) {
  const enabled = Config.get("flight.enabled", true) !== false;
  new ModalFormData().title("\xA79Flight \u2014 Basic\xA7r").toggle("Enable dynamic flight", enabled).slider("Tick Interval (lower=faster, heavier)", 1, 40, 1, num("flight.tick_interval", 2)).slider("Terrain Scan Interval (ticks)", 1, 80, 1, num("flight.terrain_scan_interval", 6)).slider("Ground Scan Radius (blocks)", 1, 12, 1, num("flight.ground_scan_radius", 8)).slider("Hover Period (ticks)", 10, 800, 5, num("flight.hover_period_ticks", 70)).slider("Hover Base Amp", 0, 4, 0.05, num("flight.hover_base_amp", 1.23)).slider("Hover Extra Amp (bigger variants)", 0, 4, 0.05, num("flight.hover_extra_amp", 0.52)).slider("Side Sway Amp (devour variants)", 0, 10, 0.1, num("flight.side_sway_amp", 2)).show(player).then((r) => {
    if (r.canceled) return FormFlightConfigHub(player);
    const v = r.formValues;
    Config.set("flight.enabled", !!v[0]);
    Config.set("flight.tick_interval", Math.floor(v[1]));
    Config.set("flight.terrain_scan_interval", Math.floor(v[2]));
    Config.set("flight.ground_scan_radius", Math.floor(v[3]));
    Config.set("flight.hover_period_ticks", Math.floor(v[4]));
    Config.set("flight.hover_base_amp", Number(v[5]));
    Config.set("flight.hover_extra_amp", Number(v[6]));
    Config.set("flight.side_sway_amp", Number(v[7]));
    FormFlightConfigHub(player);
  }).catch(() => FormFlightConfigHub(player));
}
function FormFlightAdvanced(player) {
  new ModalFormData().title("\xA79Flight \u2014 Advanced (Movement)\xA7r").slider("Lift Near (solid under -15)", 0, 2, 0.05, num("flight.lift_near", 0.5)).slider("Lift Mid (solid under -28)", 0, 2, 0.05, num("flight.lift_mid", 0.3)).slider("Lift Far (solid under -35)", 0, 2, 0.05, num("flight.lift_far", 0.1)).slider("Drop Deep (no solid under -55)", -2, 0, 0.05, num("flight.drop_deep", -0.5)).slider("Drop Mid (no solid under -48)", -2, 0, 0.05, num("flight.drop_mid", -0.3)).slider("Drop Shallow (else)", -2, 0, 0.05, num("flight.drop_shallow", -0.1)).slider("Huge Variant Bias (extra lift)", -2, 2, 0.05, num("flight.huge_bias", 0.25)).slider("Devour Variant Bias (extra lift)", -2, 2, 0.05, num("flight.devour_bias", 0.25)).show(player).then((r) => {
    if (r.canceled) return FormFlightConfigHub(player);
    const v = r.formValues;
    Config.set("flight.lift_near", Number(v[0]));
    Config.set("flight.lift_mid", Number(v[1]));
    Config.set("flight.lift_far", Number(v[2]));
    Config.set("flight.drop_deep", Number(v[3]));
    Config.set("flight.drop_mid", Number(v[4]));
    Config.set("flight.drop_shallow", Number(v[5]));
    Config.set("flight.huge_bias", Number(v[6]));
    Config.set("flight.devour_bias", Number(v[7]));
    FormFlightConfigHub(player);
  }).catch(() => FormFlightConfigHub(player));
}
function FormFlightAI(player) {
  const aiEnabled = Config.get("flight.ai.enabled", true) !== false;
  new ModalFormData().title("\xA79Flight \u2014 AI Biases\xA7r").toggle("Enable AI-based altitude bias", aiEnabled).slider("Aggressive Bias (add to Y delta)", -2, 2, 0.05, num("flight.ai.aggressive_bias", -0.1)).slider("Defensive Bias (add to Y delta)", -2, 2, 0.05, num("flight.ai.defensive_bias", 0.08)).slider("Siege Bias (add to Y delta)", -2, 2, 0.05, num("flight.ai.siege_bias", 0.04)).show(player).then((r) => {
    if (r.canceled) return FormFlightConfigHub(player);
    const v = r.formValues;
    Config.set("flight.ai.enabled", !!v[0]);
    Config.set("flight.ai.aggressive_bias", Number(v[1]));
    Config.set("flight.ai.defensive_bias", Number(v[2]));
    Config.set("flight.ai.siege_bias", Number(v[3]));
    FormFlightConfigHub(player);
  }).catch(() => FormFlightConfigHub(player));
}
function wsBehaviorSummaryLines() {
  const mark = (k) => boolMark(has(k)), onOff = (x) => x ? "\xA7aON\xA7r" : "\xA7cOFF\xA7r";
  return [
    `\xA7fEnabled\xA7r: ${onOff(Config.get("stormBehavior.enabled", true) !== false)}  ${mark("stormBehavior.enabled")}`,
    "",
    `\xA7bSide Orbit\xA7r: ${onOff(Config.get("stormBehavior.side.enabled", true) !== false)}  ${mark("stormBehavior.side.enabled")}`,
    `\xA7fSide Tick\xA7r: ${int("stormBehavior.side.tick_interval", 2)}  ${mark("stormBehavior.side.tick_interval")}`,
    `\xA7fAmp X/Y/Z\xA7r: ${num("stormBehavior.side.amp_x", 10).toFixed(1)} / ${num("stormBehavior.side.amp_y", 3.5).toFixed(1)} / ${num("stormBehavior.side.amp_z", 10).toFixed(1)}`,
    "",
    `\xA7dWave\xA7r: ${onOff(Config.get("stormBehavior.wave.enabled", true) !== false)}  ${mark("stormBehavior.wave.enabled")}`,
    `\xA7fStretch\xA7r: ${int("stormBehavior.wave.stretch", 6)}  ${mark("stormBehavior.wave.stretch")}`,
    `\xA7fTimeScale\xA7r: ${num("stormBehavior.wave.time_scale", 0.5).toFixed(2)}  ${mark("stormBehavior.wave.time_scale")}`,
    `\xA7fImmune (ticks)\xA7r: ${int("stormBehavior.wave.immune_ticks", 400)}  ${mark("stormBehavior.wave.immune_ticks")}`,
    `\xA7fYaw Drift Scale\xA7r: ${num("stormBehavior.wave.yaw_drift_scale", 2e-4).toFixed(6)}  ${mark("stormBehavior.wave.yaw_drift_scale")}`,
    "",
    `\xA7cPursue/Roam\xA7r: ${onOff(Config.get("stormBehavior.pursue.enabled", true) !== false)}  ${mark("stormBehavior.pursue.enabled")}`,
    `\xA7fTick\xA7r: ${int("stormBehavior.pursue.tick_interval", 2)}  ${mark("stormBehavior.pursue.tick_interval")}`,
    `\xA7fStop/Max\xA7r: ${num("stormBehavior.pursue.stop_distance", 20).toFixed(1)} / ${num("stormBehavior.pursue.max_distance", 90).toFixed(1)}`,
    `\xA7fRoam Radius/Speed\xA7r: ${num("stormBehavior.pursue.roam_radius", 64).toFixed(1)} / ${num("stormBehavior.pursue.roam_speed", 0.22).toFixed(2)}`,
    `\xA7fMove/RotSpeed\xA7r: ${num("stormBehavior.pursue.move_amount", 0.36).toFixed(2)} / ${num("stormBehavior.pursue.rotation_speed", 0.7).toFixed(2)}`,
    "",
    `\xA76Stalk/Drill\xA7r: ${onOff(Config.get("stormBehavior.stalk.enabled", true) !== false)}  ${mark("stormBehavior.stalk.enabled")}`,
    `\xA7fMax Check Dist\xA7r: ${num("stormBehavior.stalk.max_check_distance", 80).toFixed(0)}  ${mark("stormBehavior.stalk.max_check_distance")}`,
    `\xA7fCooldown (ticks)\xA7r: ${int("stormBehavior.stalk.cooldown_ticks", 80)}  ${mark("stormBehavior.stalk.cooldown_ticks")}`,
    `\xA7fExplosion Power\xA7r: ${num("stormBehavior.stalk.explosion_power", 4).toFixed(1)}  ${mark("stormBehavior.stalk.explosion_power")}`,
    "",
    `\xA7fStormAI Hooks\xA7r: ${onOff(Config.get("stormBehavior.ai.enabled", true) !== false)}  ${mark("stormBehavior.ai.enabled")}`,
    `\xA7fBias Scale / Alertness Scale\xA7r: ${num("stormBehavior.ai.rotation_bias_scale", 1).toFixed(2)} / ${num("stormBehavior.ai.alertness_scale", 0.5).toFixed(2)}`
  ].join("\n");
}
function FormWSBehaviorHub(player) {
  const form = new ActionFormData2().title("\xA7cWither Storm Behavior\xA7r").body(
    "Controls: severed side orbit, wave yaw drift, pursue/roam logic, stalking/drill taunts, and StormAI hooks.\n\n\xA7fCurrent values\xA7r\n" + wsBehaviorSummaryLines() + "\n\n" + backHint()
  ).button("\xA7fEdit: Global + Reset\xA7r", icon("textures/guide/edit")).button("\xA7bEdit: Side Orbit\xA7r", icon("textures/guide/edit")).button("\xA7dEdit: Wave\xA7r", icon("textures/guide/edit")).button("\xA7cEdit: Pursue / Roam\xA7r", icon("textures/guide/edit")).button("\xA76Edit: Stalk / Drill\xA7r", icon("textures/guide/edit")).button("\xA7cEdit: Combat / Dash\xA7r", icon("textures/guide/edit")).button("\xA7cEdit: Storm Destruction\xA7r", icon("textures/guide/edit")).button("\xA7fEdit: StormAI Hooks\xA7r", icon("textures/guide/edit")).button("\xA7fBack\xA7r", icon("textures/guide/back"));
  form.show(player).then((r) => {
    if (r.canceled || r.selection === 7) return FormConfigMain(player);
    if (r.selection === 0) return FormWSBehaviorGlobal(player);
    if (r.selection === 1) return FormWSBehaviorSide(player);
    if (r.selection === 2) return FormWSBehaviorWave(player);
    if (r.selection === 3) return FormWSBehaviorPursue(player);
    if (r.selection === 4) return FormWSBehaviorStalk(player);
    if (r.selection === 5) return FormWSCombatHub(player);
    if (r.selection === 6) return FormStormDestructionHub(player);
    if (r.selection === 7) return FormWSBehaviorAI(player);
  }).catch(() => {
  });
}
function FormWSBehaviorGlobal(player) {
  new ModalFormData().title("\xA7cWither Storm Behavior \u2014 Global\xA7r").toggle("Enable behavior system", Config.get("stormBehavior.enabled", true) !== false).toggle("Enable Side Orbit", Config.get("stormBehavior.side.enabled", true) !== false).toggle("Enable Wave", Config.get("stormBehavior.wave.enabled", true) !== false).toggle("Enable Pursue/Roam", Config.get("stormBehavior.pursue.enabled", true) !== false).toggle("Enable Stalk/Drill", Config.get("stormBehavior.stalk.enabled", true) !== false).toggle("Enable StormAI Hooks", Config.get("stormBehavior.ai.enabled", true) !== false).toggle("RESET ALL stormBehavior.* OVERRIDES (turn ON to reset)", false).show(player).then((r) => {
    if (r.canceled) return FormWSBehaviorHub(player);
    const v = r.formValues;
    Config.set("stormBehavior.enabled", !!v[0]);
    Config.set("stormBehavior.side.enabled", !!v[1]);
    Config.set("stormBehavior.wave.enabled", !!v[2]);
    Config.set("stormBehavior.pursue.enabled", !!v[3]);
    Config.set("stormBehavior.stalk.enabled", !!v[4]);
    Config.set("stormBehavior.ai.enabled", !!v[5]);
    if (v[6]) Config.resetPrefix("stormBehavior.");
    FormWSBehaviorHub(player);
  }).catch(() => FormWSBehaviorHub(player));
}
function FormWSBehaviorSide(player) {
  new ModalFormData().title("\xA7bSide Orbit (s_l / s_r)\xA7r").slider("Tick Interval", 1, 80, 1, num("stormBehavior.side.tick_interval", 2)).slider("Amp X", 0, 40, 0.5, num("stormBehavior.side.amp_x", 10)).slider("Amp Y", 0, 20, 0.5, num("stormBehavior.side.amp_y", 3.5)).slider("Amp Z", 0, 40, 0.5, num("stormBehavior.side.amp_z", 10)).slider("FX Base", 1e-3, 0.03, 1e-3, num("stormBehavior.side.fx_base", 6e-3)).slider("FX Range", 0, 0.03, 1e-3, num("stormBehavior.side.fx_range", 6e-3)).slider("FY Base", 1e-3, 0.03, 1e-3, num("stormBehavior.side.fy_base", 4e-3)).slider("FY Range", 0, 0.03, 1e-3, num("stormBehavior.side.fy_range", 4e-3)).slider("FZ Base", 1e-3, 0.03, 1e-3, num("stormBehavior.side.fz_base", 6e-3)).slider("FZ Range", 0, 0.03, 1e-3, num("stormBehavior.side.fz_range", 6e-3)).show(player).then((r) => {
    if (r.canceled) return FormWSBehaviorHub(player);
    const v = r.formValues;
    Config.set("stormBehavior.side.tick_interval", Math.floor(v[0]));
    Config.set("stormBehavior.side.amp_x", Number(v[1]));
    Config.set("stormBehavior.side.amp_y", Number(v[2]));
    Config.set("stormBehavior.side.amp_z", Number(v[3]));
    Config.set("stormBehavior.side.fx_base", Number(v[4]));
    Config.set("stormBehavior.side.fx_range", Number(v[5]));
    Config.set("stormBehavior.side.fy_base", Number(v[6]));
    Config.set("stormBehavior.side.fy_range", Number(v[7]));
    Config.set("stormBehavior.side.fz_base", Number(v[8]));
    Config.set("stormBehavior.side.fz_range", Number(v[9]));
    FormWSBehaviorHub(player);
  }).catch(() => FormWSBehaviorHub(player));
}
function FormWSBehaviorWave(player) {
  new ModalFormData().title("\xA7dWave\xA7r").slider("Stretch", 1, 40, 1, num("stormBehavior.wave.stretch", 6)).slider("Time Scale", 0.05, 2, 0.05, num("stormBehavior.wave.time_scale", 0.5)).slider("Immune Seconds (after spawn)", 0, 120, 1, int("stormBehavior.wave.immune_ticks", 400) / 20).slider("Yaw Drift Scale", 0, 2e-3, 5e-5, num("stormBehavior.wave.yaw_drift_scale", 2e-4)).show(player).then((r) => {
    if (r.canceled) return FormWSBehaviorHub(player);
    const v = r.formValues;
    Config.set("stormBehavior.wave.stretch", Math.floor(v[0]));
    Config.set("stormBehavior.wave.time_scale", Number(v[1]));
    Config.set("stormBehavior.wave.immune_ticks", Math.floor(v[2]) * 20);
    Config.set("stormBehavior.wave.yaw_drift_scale", Number(v[3]));
    FormWSBehaviorHub(player);
  }).catch(() => FormWSBehaviorHub(player));
}
function FormWSBehaviorPursue(player) {
  new ModalFormData().title("\xA7cPursue / Roam\xA7r").slider("Tick Interval", 1, 80, 1, num("stormBehavior.pursue.tick_interval", 2)).slider("Target Cache (ticks)", 1, 200, 1, num("stormBehavior.pursue.target_cache_ticks", 20)).slider("Stop Distance (XZ)", 0, 140, 1, num("stormBehavior.pursue.stop_distance", 20)).slider("Max Distance", 10, 220, 1, num("stormBehavior.pursue.max_distance", 90)).slider("Move Amount", 0, 2, 0.01, num("stormBehavior.pursue.move_amount", 0.36)).slider("Rotation Speed (deg/step)", 0, 10, 0.1, num("stormBehavior.pursue.rotation_speed", 0.7)).slider("Roam Radius", 0, 160, 1, num("stormBehavior.pursue.roam_radius", 64)).slider("Roam Speed", 0, 2, 0.01, num("stormBehavior.pursue.roam_speed", 0.22)).slider("Roam Radial Corr", 0, 0.2, 5e-3, num("stormBehavior.pursue.roam_radial_corr", 0.03)).slider("Rage Stop Distance", 0, 400, 1, num("stormBehavior.pursue.rage_stop_distance", 100)).slider("Force Chase Distance", 0, 400, 1, num("stormBehavior.pursue.force_chase_distance", 120)).show(player).then((r) => {
    if (r.canceled) return FormWSBehaviorHub(player);
    const v = r.formValues;
    Config.set("stormBehavior.pursue.tick_interval", Math.floor(v[0]));
    Config.set("stormBehavior.pursue.target_cache_ticks", Math.floor(v[1]));
    Config.set("stormBehavior.pursue.stop_distance", Number(v[2]));
    Config.set("stormBehavior.pursue.max_distance", Number(v[3]));
    Config.set("stormBehavior.pursue.move_amount", Number(v[4]));
    Config.set("stormBehavior.pursue.rotation_speed", Number(v[5]));
    Config.set("stormBehavior.pursue.roam_radius", Number(v[6]));
    Config.set("stormBehavior.pursue.roam_speed", Number(v[7]));
    Config.set("stormBehavior.pursue.roam_radial_corr", Number(v[8]));
    Config.set("stormBehavior.pursue.rage_stop_distance", Number(v[9]));
    Config.set("stormBehavior.pursue.force_chase_distance", Number(v[10]));
    FormWSBehaviorHub(player);
  }).catch(() => FormWSBehaviorHub(player));
}
function FormWSBehaviorStalk(player) {
  new ModalFormData().title("\xA76Stalk / Drill\xA7r").toggle("Enable stalking + drilling explosions", Config.get("stormBehavior.stalk.enabled", true) !== false).slider("Max Check Distance", 10, 160, 1, num("stormBehavior.stalk.max_check_distance", 80)).slider("Message Distance", 0, 160, 1, num("stormBehavior.stalk.message_distance", 60)).slider("Cooldown (ticks)", 0, 400, 1, num("stormBehavior.stalk.cooldown_ticks", 80)).slider("Explosion Power", 0, 10, 0.5, num("stormBehavior.stalk.explosion_power", 4)).toggle("Break blocks", Config.get("stormBehavior.stalk.breaks_blocks", true) !== false).toggle("Hold position while drilling", Config.get("stormBehavior.stalk.hold_while_drilling", true) !== false).slider("Stalk Turn Speed", 0.05, 2, 0.05, num("stormBehavior.stalk.turn_speed", 0.15)).show(player).then((r) => {
    if (r.canceled) return FormWSBehaviorHub(player);
    const v = r.formValues;
    Config.set("stormBehavior.stalk.enabled", !!v[0]);
    Config.set("stormBehavior.stalk.max_check_distance", Number(v[1]));
    Config.set("stormBehavior.stalk.message_distance", Number(v[2]));
    Config.set("stormBehavior.stalk.cooldown_ticks", Math.floor(v[3]));
    Config.set("stormBehavior.stalk.explosion_power", Number(v[4]));
    Config.set("stormBehavior.stalk.breaks_blocks", !!v[5]);
    Config.set("stormBehavior.stalk.hold_while_drilling", !!v[6]);
    Config.set("stormBehavior.stalk.turn_speed", Number(v[7]));
    FormWSBehaviorHub(player);
  }).catch(() => FormWSBehaviorHub(player));
}
function FormWSBehaviorAI(player) {
  new ModalFormData().title("\xA7fStormAI Hooks\xA7r").toggle("Use StormAI.rotationBias + alertness", Config.get("stormBehavior.ai.enabled", true) !== false).slider("Rotation Bias Scale", 0, 4, 0.05, num("stormBehavior.ai.rotation_bias_scale", 1)).slider("Alertness Scale", 0, 4, 0.05, num("stormBehavior.ai.alertness_scale", 0.5)).show(player).then((r) => {
    if (r.canceled) return FormWSBehaviorHub(player);
    const v = r.formValues;
    Config.set("stormBehavior.ai.enabled", !!v[0]);
    Config.set("stormBehavior.ai.rotation_bias_scale", Number(v[1]));
    Config.set("stormBehavior.ai.alertness_scale", Number(v[2]));
    FormWSBehaviorHub(player);
  }).catch(() => FormWSBehaviorHub(player));
}
function wsCombatSummaryLines() {
  const mark = (k) => boolMark(has(k)), onOff = (x) => x ? "\xA7aON\xA7r" : "\xA7cOFF\xA7r";
  return [
    `\xA7fEnabled\xA7r: ${onOff(Config.get("stormBehavior.combat.enabled", true) !== false)}  ${mark("stormBehavior.combat.enabled")}`,
    "",
    `\xA7cDash\xA7r: ${onOff(Config.get("stormBehavior.combat.dash.enabled", true) !== false)}  ${mark("stormBehavior.combat.dash.enabled")}`,
    `\xA77Tick\xA7r: ${int("stormBehavior.combat.dash.tick_interval", 4)}  ${mark("stormBehavior.combat.dash.tick_interval")}`,
    `\xA77Delay Min/Max\xA7r: ${int("stormBehavior.combat.dash.delay_min", 20)} / ${int("stormBehavior.combat.dash.delay_max", 70)}`,
    `\xA77Dur Min/Max\xA7r: ${int("stormBehavior.combat.dash.duration_min", 18)} / ${int("stormBehavior.combat.dash.duration_max", 28)}`,
    `\xA77Fwd Dur Min/Max\xA7r: ${int("stormBehavior.combat.dash.forward_duration_min", 30)} / ${int("stormBehavior.combat.dash.forward_duration_max", 45)}`,
    `\xA77Steps F/S\xA7r: ${num("stormBehavior.combat.dash.step_forward", 1.4).toFixed(2)} / ${num("stormBehavior.combat.dash.step_side", 1.6).toFixed(2)}`,
    `\xA77Sense Radius / Reuse\xA7r: ${int("stormBehavior.combat.dash.sense_radius", 20)} / ${int("stormBehavior.combat.dash.sense_reuse_ticks", 10)}`,
    "",
    `\xA7dSkull Shoot\xA7r: ${onOff(Config.get("stormBehavior.combat.skull.enabled", true) !== false)}  ${mark("stormBehavior.combat.skull.enabled")}`,
    `\xA77Speed\xA7r: ${num("stormBehavior.combat.skull.speed", 0.3).toFixed(2)}`,
    "",
    `\xA76Explosion Fire\xA7r: ${onOff(Config.get("stormBehavior.combat.fire.enabled", true) !== false)}  ${mark("stormBehavior.combat.fire.enabled")}`,
    `\xA77Radius\xA7r: ${int("stormBehavior.combat.fire.radius", 6)}`
  ].join("\n");
}
function FormWSCombatHub(player) {
  const form = new ActionFormData2().title("\xA7cWither Storm Combat\xA7r").body(
    "Dash logic (uses StormAI q_last_action), skull shooting, and explosion-fire replacement.\n\n\xA7fCurrent values\xA7r\n" + wsCombatSummaryLines() + "\n\n" + backHint()
  ).button("\xA7fEdit: Global + Reset\xA7r", icon("textures/guide/edit")).button("\xA7cEdit: Dash\xA7r", icon("textures/guide/edit")).button("\xA77Edit: Dash AI + StormAI Hooks\xA7r", icon("textures/guide/edit")).button("\xA7dEdit: Skull Shoot\xA7r", icon("textures/guide/edit")).button("\xA76Edit: Explosion Fire\xA7r", icon("textures/guide/edit")).button("\xA77Back\xA7r", icon("textures/guide/back"));
  form.show(player).then((r) => {
    if (r.canceled || r.selection === 5) return FormWSBehaviorHub(player);
    if (r.selection === 0) return FormWSCombatGlobal(player);
    if (r.selection === 1) return FormWSCombatDash(player);
    if (r.selection === 2) return FormWSCombatDashAI(player);
    if (r.selection === 3) return FormWSCombatSkull(player);
    if (r.selection === 4) return FormWSCombatFire(player);
  }).catch(() => {
  });
}
function FormWSCombatGlobal(player) {
  new ModalFormData().title("\xA7cCombat \u2014 Global\xA7r").toggle("Enable combat system", Config.get("stormBehavior.combat.enabled", true) !== false).toggle("Enable Dash", Config.get("stormBehavior.combat.dash.enabled", true) !== false).toggle("Enable Skull Shoot", Config.get("stormBehavior.combat.skull.enabled", true) !== false).toggle("Enable Explosion Fire", Config.get("stormBehavior.combat.fire.enabled", true) !== false).toggle("RESET ALL stormBehavior.combat.* OVERRIDES (turn ON to reset)", false).show(player).then((r) => {
    if (r.canceled) return FormWSCombatHub(player);
    const v = r.formValues;
    Config.set("stormBehavior.combat.enabled", !!v[0]);
    Config.set("stormBehavior.combat.dash.enabled", !!v[1]);
    Config.set("stormBehavior.combat.skull.enabled", !!v[2]);
    Config.set("stormBehavior.combat.fire.enabled", !!v[3]);
    if (v[4]) Config.resetPrefix("stormBehavior.combat.");
    FormWSCombatHub(player);
  }).catch(() => FormWSCombatHub(player));
}
function FormWSCombatDash(player) {
  new ModalFormData().title("\xA7cDash Settings\xA7r").slider("Dash Tick Interval", 1, 80, 1, num("stormBehavior.combat.dash.tick_interval", 4)).toggle("Require decayed:wither_has_target", Config.get("stormBehavior.combat.dash.require_target_event", true) !== false).toggle("Require gate component", Config.get("stormBehavior.combat.dash.require_gate_component", true) !== false).slider("Delay Min (ticks)", 0, 400, 1, num("stormBehavior.combat.dash.delay_min", 20)).slider("Delay Max (ticks)", 0, 800, 1, num("stormBehavior.combat.dash.delay_max", 70)).slider("Duration Min (ticks)", 1, 200, 1, num("stormBehavior.combat.dash.duration_min", 18)).slider("Duration Max (ticks)", 1, 300, 1, num("stormBehavior.combat.dash.duration_max", 28)).slider("Forward Dur Min", 1, 400, 1, num("stormBehavior.combat.dash.forward_duration_min", 30)).slider("Forward Dur Max", 1, 600, 1, num("stormBehavior.combat.dash.forward_duration_max", 45)).slider("Step Forward", 0, 4, 0.05, num("stormBehavior.combat.dash.step_forward", 1.4)).slider("Step Side", 0, 4, 0.05, num("stormBehavior.combat.dash.step_side", 1.6)).slider("Up Forward", 0, 1, 0.01, num("stormBehavior.combat.dash.up_forward", 0.2)).slider("Up Side", 0, 1, 0.01, num("stormBehavior.combat.dash.up_side", 0.2)).slider("Sense Radius", 1, 60, 1, num("stormBehavior.combat.dash.sense_radius", 20)).slider("Sense Reuse (ticks)", 0, 100, 1, num("stormBehavior.combat.dash.sense_reuse_ticks", 10)).slider("Forward Dot Threshold", -1, 1, 0.05, num("stormBehavior.combat.dash.forward_dot_threshold", 0.2)).slider("No-target Postpone (ticks)", 0, 200, 1, num("stormBehavior.combat.dash.no_target_postpone_ticks", 40)).show(player).then((r) => {
    if (r.canceled) return FormWSCombatHub(player);
    const v = r.formValues;
    Config.set("stormBehavior.combat.dash.tick_interval", Math.floor(v[0]));
    Config.set("stormBehavior.combat.dash.require_target_event", !!v[1]);
    Config.set("stormBehavior.combat.dash.require_gate_component", !!v[2]);
    Config.set("stormBehavior.combat.dash.delay_min", Math.floor(v[3]));
    Config.set("stormBehavior.combat.dash.delay_max", Math.floor(v[4]));
    Config.set("stormBehavior.combat.dash.duration_min", Math.floor(v[5]));
    Config.set("stormBehavior.combat.dash.duration_max", Math.floor(v[6]));
    Config.set("stormBehavior.combat.dash.forward_duration_min", Math.floor(v[7]));
    Config.set("stormBehavior.combat.dash.forward_duration_max", Math.floor(v[8]));
    Config.set("stormBehavior.combat.dash.step_forward", Number(v[9]));
    Config.set("stormBehavior.combat.dash.step_side", Number(v[10]));
    Config.set("stormBehavior.combat.dash.up_forward", Number(v[11]));
    Config.set("stormBehavior.combat.dash.up_side", Number(v[12]));
    Config.set("stormBehavior.combat.dash.sense_radius", Math.floor(v[13]));
    Config.set("stormBehavior.combat.dash.sense_reuse_ticks", Math.floor(v[14]));
    Config.set("stormBehavior.combat.dash.forward_dot_threshold", Number(v[15]));
    Config.set("stormBehavior.combat.dash.no_target_postpone_ticks", Math.floor(v[16]));
    FormWSCombatHub(player);
  }).catch(() => FormWSCombatHub(player));
}
function FormWSCombatDashAI(player) {
  new ModalFormData().title("\xA77Dash AI + StormAI Hooks\xA7r").toggle("Enable AI logic (q_last_action)", Config.get("stormBehavior.combat.dash.ai.enabled", true) !== false).slider("Aggressive Delay Min", 0, 400, 1, num("stormBehavior.combat.dash.ai.aggressive_delay_min", 10)).slider("Aggressive Delay Max", 0, 800, 1, num("stormBehavior.combat.dash.ai.aggressive_delay_max", 40)).slider("Siege Delay Min", 0, 800, 1, num("stormBehavior.combat.dash.ai.siege_delay_min", 60)).slider("Siege Delay Max", 0, 1600, 1, num("stormBehavior.combat.dash.ai.siege_delay_max", 120)).slider("Aggressive Force Forward Chance", 0, 1, 0.05, num("stormBehavior.combat.dash.ai.aggressive_force_forward_chance", 0.8)).toggle("Defensive converts Forward->Side", Config.get("stormBehavior.combat.dash.ai.defensive_convert_forward_to_side", true) !== false).slider("Siege Skip Chance", 0, 1, 0.05, num("stormBehavior.combat.dash.ai.siege_skip_chance", 0.8)).slider("Siege Skip Postpone (ticks)", 0, 200, 1, num("stormBehavior.combat.dash.ai.siege_skip_postpone_ticks", 40)).slider("StormAI alertness -> cooldown speed", 0, 1, 0.05, num("stormBehavior.combat.dash.ai.alertness_delay_scale", 0)).slider("StormAI alertness -> dash distance", 0, 2, 0.05, num("stormBehavior.combat.dash.ai.alertness_step_scale", 0)).slider("StormAI rotation bias -> prefer side", 0, 1, 0.05, num("stormBehavior.combat.dash.ai.rotation_bias_side_strength", 0)).show(player).then((r) => {
    if (r.canceled) return FormWSCombatHub(player);
    const v = r.formValues;
    Config.set("stormBehavior.combat.dash.ai.enabled", !!v[0]);
    Config.set("stormBehavior.combat.dash.ai.aggressive_delay_min", Math.floor(v[1]));
    Config.set("stormBehavior.combat.dash.ai.aggressive_delay_max", Math.floor(v[2]));
    Config.set("stormBehavior.combat.dash.ai.siege_delay_min", Math.floor(v[3]));
    Config.set("stormBehavior.combat.dash.ai.siege_delay_max", Math.floor(v[4]));
    Config.set("stormBehavior.combat.dash.ai.aggressive_force_forward_chance", Number(v[5]));
    Config.set("stormBehavior.combat.dash.ai.defensive_convert_forward_to_side", !!v[6]);
    Config.set("stormBehavior.combat.dash.ai.siege_skip_chance", Number(v[7]));
    Config.set("stormBehavior.combat.dash.ai.siege_skip_postpone_ticks", Math.floor(v[8]));
    Config.set("stormBehavior.combat.dash.ai.alertness_delay_scale", Number(v[9]));
    Config.set("stormBehavior.combat.dash.ai.alertness_step_scale", Number(v[10]));
    Config.set("stormBehavior.combat.dash.ai.rotation_bias_side_strength", Number(v[11]));
    FormWSCombatHub(player);
  }).catch(() => FormWSCombatHub(player));
}
function FormWSCombatSkull(player) {
  new ModalFormData().title("\xA7dSkull Shoot\xA7r").toggle("Enable skull shooting", Config.get("stormBehavior.combat.skull.enabled", true) !== false).slider("Speed", 0, 2, 0.05, num("stormBehavior.combat.skull.speed", 0.3)).slider("Pitch Min (deg)", -90, 90, 1, num("stormBehavior.combat.skull.pitch_min_deg", 45)).slider("Pitch Max (deg)", -90, 90, 1, num("stormBehavior.combat.skull.pitch_max_deg", 90)).show(player).then((r) => {
    if (r.canceled) return FormWSCombatHub(player);
    const v = r.formValues;
    Config.set("stormBehavior.combat.skull.enabled", !!v[0]);
    Config.set("stormBehavior.combat.skull.speed", Number(v[1]));
    Config.set("stormBehavior.combat.skull.pitch_min_deg", Number(v[2]));
    Config.set("stormBehavior.combat.skull.pitch_max_deg", Number(v[3]));
    FormWSCombatHub(player);
  }).catch(() => FormWSCombatHub(player));
}
function FormWSCombatFire(player) {
  new ModalFormData().title("\xA76Explosion Fire\xA7r").toggle("Enable explosion fire replace", Config.get("stormBehavior.combat.fire.enabled", true) !== false).slider("Radius", 0, 16, 1, num("stormBehavior.combat.fire.radius", 6)).show(player).then((r) => {
    if (r.canceled) return FormWSCombatHub(player);
    const v = r.formValues;
    Config.set("stormBehavior.combat.fire.enabled", !!v[0]);
    Config.set("stormBehavior.combat.fire.radius", Math.floor(v[1]));
    FormWSCombatHub(player);
  }).catch(() => FormWSCombatHub(player));
}
function stormDestructionSummaryLines() {
  const mark = (k) => boolMark(has(k)), onOff = (x) => x ? "\xA7aON\xA7r" : "\xA7cOFF\xA7r";
  return [
    `\xA7fEnabled\xA7r: ${onOff(Config.get("stormBehavior.destruction.enabled", true) !== false)}  ${mark("stormBehavior.destruction.enabled")}`,
    `\xA77Tick / ScanStep\xA7r: ${int("stormBehavior.destruction.tick_interval", 8)} / ${int("stormBehavior.destruction.scan_step", 2)}`,
    `\xA77MaxRadius\xA7r: ${int("stormBehavior.destruction.max_radius", 28)}  ${mark("stormBehavior.destruction.max_radius")}`,
    `\xA77Particle\xA7r: ${onOff(Config.get("stormBehavior.destruction.particle.enabled", true) !== false)}  chance=${num("stormBehavior.destruction.particle.chance", 0.25).toFixed(2)}`,
    "",
    `\xA7cClassic\xA7r r=${int("stormBehavior.destruction.groups.classic.radius", 14)} bites=${int("stormBehavior.destruction.groups.classic.max_bites", 4)} blob=${int("stormBehavior.destruction.groups.classic.blob_radius", 1)}`,
    `\xA7cHuge\xA7r r=${int("stormBehavior.destruction.groups.huge.radius", 21)} bites=${int("stormBehavior.destruction.groups.huge.max_bites", 6)} blob=${int("stormBehavior.destruction.groups.huge.blob_radius", 2)}`,
    `\xA7cDevour\xA7r r=${int("stormBehavior.destruction.groups.devour.radius", 28)} bites=${int("stormBehavior.destruction.groups.devour.max_bites", 3)} blob=${int("stormBehavior.destruction.groups.devour.blob_radius", 2)}`
  ].join("\n");
}
function FormStormDestructionHub(player) {
  const form = new ActionFormData2().title("\xA7cStorm Destruction\xA7r").body(
    "Terrain destruction: circular mask bites + down-scan + blob tearing.\nUses StormAI q_last_action, and optionally StormAI.alertness scaling.\n\n\xA7fCurrent values\xA7r\n" + stormDestructionSummaryLines() + "\n\n" + backHint()
  ).button("\xA7fEdit: Global + Reset\xA7r", icon("textures/guide/edit")).button("\xA7cEdit: Groups (Classic/Huge/Devour)\xA7r", icon("textures/guide/edit")).button("\xA77Edit: AI + StormAI Hooks\xA7r", icon("textures/guide/edit")).button("\xA76Edit: Filters + Perf\xA7r", icon("textures/guide/edit")).button("\xA77Back\xA7r", icon("textures/guide/back"));
  form.show(player).then((r) => {
    if (r.canceled || r.selection === 4) return FormWSBehaviorHub(player);
    if (r.selection === 0) return FormStormDestructionGlobal(player);
    if (r.selection === 1) return FormStormDestructionGroups(player);
    if (r.selection === 2) return FormStormDestructionAI(player);
    if (r.selection === 3) return FormStormDestructionFilters(player);
  }).catch(() => {
  });
}
function FormStormDestructionGlobal(player) {
  new ModalFormData().title("\xA7cStorm Destruction \u2014 Global\xA7r").toggle("Enable destruction", Config.get("stormBehavior.destruction.enabled", true) !== false).toggle("Overworld only", Config.get("stormBehavior.destruction.overworld_only", true) !== false).slider("Tick Interval", 1, 80, 1, num("stormBehavior.destruction.tick_interval", 8)).slider("Scan Step (Y)", 1, 16, 1, num("stormBehavior.destruction.scan_step", 2)).slider("Scan Start Offset (Y)", -64, 64, 1, num("stormBehavior.destruction.scan_start_offset", -10)).slider("Max Radius (mask)", 4, 64, 1, num("stormBehavior.destruction.max_radius", 28)).toggle("Particles", Config.get("stormBehavior.destruction.particle.enabled", true) !== false).slider("Particle chance", 0, 1, 0.05, num("stormBehavior.destruction.particle.chance", 0.25)).toggle("RESET stormBehavior.destruction.* OVERRIDES", false).show(player).then((r) => {
    if (r.canceled) return FormStormDestructionHub(player);
    const v = r.formValues;
    Config.set("stormBehavior.destruction.enabled", !!v[0]);
    Config.set("stormBehavior.destruction.overworld_only", !!v[1]);
    Config.set("stormBehavior.destruction.tick_interval", Math.floor(v[2]));
    Config.set("stormBehavior.destruction.scan_step", Math.floor(v[3]));
    Config.set("stormBehavior.destruction.scan_start_offset", Math.floor(v[4]));
    Config.set("stormBehavior.destruction.max_radius", Math.floor(v[5]));
    Config.set("stormBehavior.destruction.particle.enabled", !!v[6]);
    Config.set("stormBehavior.destruction.particle.chance", Number(v[7]));
    if (v[8]) Config.resetPrefix("stormBehavior.destruction.");
    notifyPlayerSaved(player, "Destruction settings saved");
    FormStormDestructionHub(player);
  }).catch(() => FormStormDestructionHub(player));
}
function FormStormDestructionGroups(player) {
  new ModalFormData().title("\xA7cGroups\xA7r").slider("Classic Radius", 4, 64, 1, num("stormBehavior.destruction.groups.classic.radius", 14)).slider("Classic Max Bites", 0, 40, 1, num("stormBehavior.destruction.groups.classic.max_bites", 4)).slider("Classic Blob Radius", 0, 6, 1, num("stormBehavior.destruction.groups.classic.blob_radius", 1)).slider("Huge Radius", 4, 64, 1, num("stormBehavior.destruction.groups.huge.radius", 21)).slider("Huge Max Bites", 0, 60, 1, num("stormBehavior.destruction.groups.huge.max_bites", 6)).slider("Huge Blob Radius", 0, 8, 1, num("stormBehavior.destruction.groups.huge.blob_radius", 2)).slider("Devour Radius", 4, 64, 1, num("stormBehavior.destruction.groups.devour.radius", 28)).slider("Devour Max Bites", 0, 60, 1, num("stormBehavior.destruction.groups.devour.max_bites", 3)).slider("Devour Blob Radius", 0, 10, 1, num("stormBehavior.destruction.groups.devour.blob_radius", 2)).show(player).then((r) => {
    if (r.canceled) return FormStormDestructionHub(player);
    const v = r.formValues;
    Config.set("stormBehavior.destruction.groups.classic.radius", Math.floor(v[0]));
    Config.set("stormBehavior.destruction.groups.classic.max_bites", Math.floor(v[1]));
    Config.set("stormBehavior.destruction.groups.classic.blob_radius", Math.floor(v[2]));
    Config.set("stormBehavior.destruction.groups.huge.radius", Math.floor(v[3]));
    Config.set("stormBehavior.destruction.groups.huge.max_bites", Math.floor(v[4]));
    Config.set("stormBehavior.destruction.groups.huge.blob_radius", Math.floor(v[5]));
    Config.set("stormBehavior.destruction.groups.devour.radius", Math.floor(v[6]));
    Config.set("stormBehavior.destruction.groups.devour.max_bites", Math.floor(v[7]));
    Config.set("stormBehavior.destruction.groups.devour.blob_radius", Math.floor(v[8]));
    notifyPlayerSaved(player, "Destruction groups saved");
    FormStormDestructionHub(player);
  }).catch(() => FormStormDestructionHub(player));
}
function FormStormDestructionAI(player) {
  new ModalFormData().title("\xA77AI + StormAI Hooks\xA7r").toggle("Enable AI modifiers (q_last_action)", Config.get("stormBehavior.destruction.ai.enabled", true) !== false).slider("Aggressive bites mult", 0, 3, 0.1, num("stormBehavior.destruction.ai.aggressive.bites_mult", 1.3)).slider("Defensive bites mult", 0, 3, 0.1, num("stormBehavior.destruction.ai.defensive.bites_mult", 0.5)).slider("Siege radius mult", 0, 3, 0.1, num("stormBehavior.destruction.ai.siege.radius_mult", 1.5)).slider("Siege bites mult", 0, 3, 0.1, num("stormBehavior.destruction.ai.siege.bites_mult", 1.5)).slider("Siege blob add", 0, 5, 1, num("stormBehavior.destruction.ai.siege.blob_add", 1)).toggle("Use StormAI.alertness scaling", Config.get("stormBehavior.destruction.ai.use_stormai", true) !== false).slider("Alertness -> radius scale", 0, 2, 0.05, num("stormBehavior.destruction.ai.alertness_radius_scale", 0)).slider("Alertness -> bites scale", 0, 4, 0.05, num("stormBehavior.destruction.ai.alertness_bites_scale", 0)).show(player).then((r) => {
    if (r.canceled) return FormStormDestructionHub(player);
    const v = r.formValues;
    Config.set("stormBehavior.destruction.ai.enabled", !!v[0]);
    Config.set("stormBehavior.destruction.ai.aggressive.bites_mult", Number(v[1]));
    Config.set("stormBehavior.destruction.ai.defensive.bites_mult", Number(v[2]));
    Config.set("stormBehavior.destruction.ai.siege.radius_mult", Number(v[3]));
    Config.set("stormBehavior.destruction.ai.siege.bites_mult", Number(v[4]));
    Config.set("stormBehavior.destruction.ai.siege.blob_add", Math.floor(v[5]));
    Config.set("stormBehavior.destruction.ai.use_stormai", !!v[6]);
    Config.set("stormBehavior.destruction.ai.alertness_radius_scale", Number(v[7]));
    Config.set("stormBehavior.destruction.ai.alertness_bites_scale", Number(v[8]));
    notifyPlayerSaved(player, "Destruction AI saved");
    FormStormDestructionHub(player);
  }).catch(() => FormStormDestructionHub(player));
}
function FormStormDestructionFilters(player) {
  new ModalFormData().title("\xA76Filters + Perf\xA7r").slider("Attempts per bite", 1, 80, 1, num("stormBehavior.destruction.attempts_per_bite", 20)).slider("Blob skip chance", 0, 1, 0.05, num("stormBehavior.destruction.blob_skip_chance", 0.25)).toggle("Eat obsidian", Config.get("stormBehavior.destruction.filters.eat_obsidian", false) !== false).toggle("Eat liquids", Config.get("stormBehavior.destruction.filters.eat_liquids", false) !== false).toggle("Eat bedrock", Config.get("stormBehavior.destruction.filters.eat_bedrock", false) !== false).toggle("Eat command blocks", Config.get("stormBehavior.destruction.filters.eat_command_blocks", false) !== false).toggle("Eat barrier", Config.get("stormBehavior.destruction.filters.eat_barrier", false) !== false).toggle("Eat structure blocks/void", Config.get("stormBehavior.destruction.filters.eat_structure_blocks", false) !== false).show(player).then((r) => {
    if (r.canceled) return FormStormDestructionHub(player);
    const v = r.formValues;
    Config.set("stormBehavior.destruction.attempts_per_bite", Math.floor(v[0]));
    Config.set("stormBehavior.destruction.blob_skip_chance", Number(v[1]));
    Config.set("stormBehavior.destruction.filters.eat_obsidian", !!v[2]);
    Config.set("stormBehavior.destruction.filters.eat_liquids", !!v[3]);
    Config.set("stormBehavior.destruction.filters.eat_bedrock", !!v[4]);
    Config.set("stormBehavior.destruction.filters.eat_command_blocks", !!v[5]);
    Config.set("stormBehavior.destruction.filters.eat_barrier", !!v[6]);
    Config.set("stormBehavior.destruction.filters.eat_structure_blocks", !!v[7]);
    notifyPlayerSaved(player, "Destruction filters saved");
    FormStormDestructionHub(player);
  }).catch(() => FormStormDestructionHub(player));
}
function stormLearningSummary() {
  const onOff = (x) => x ? "\xA7aON\xA7r" : "\xA7cOFF\xA7r", mark = (k) => boolMark(has(k));
  return [
    `\xA7fEnabled\xA7r: ${onOff(Config.get("stormBehavior.stormAI.enabled", true) !== false)}  ${mark("stormBehavior.stormAI.enabled")}`,
    `\xA77Decision interval\xA7r: ${int("stormBehavior.stormAI.decision_interval", 60)}  ${mark("stormBehavior.stormAI.decision_interval")}`,
    `\xA77LR / Discount\xA7r: ${num("stormBehavior.stormAI.learning_rate", 0.2).toFixed(2)} / ${num("stormBehavior.stormAI.discount_factor", 0.9).toFixed(2)}`,
    `\xA77Temp start/min\xA7r: ${num("stormBehavior.stormAI.start_temp", 2).toFixed(2)} / ${num("stormBehavior.stormAI.min_temp", 0.1).toFixed(2)}`,
    `\xA77Cooling\xA7r: ${num("stormBehavior.stormAI.cooling_rate", 0.995).toFixed(4)}`,
    "",
    `\xA7dAura\xA7r: ${onOff(Config.get("stormBehavior.stormAI.commanded_aura.enabled", true) !== false)}  r=${num("stormBehavior.stormAI.commanded_aura.base_radius", 3).toFixed(1)}`
  ].join("\n");
}
function FormStormLearningAIHub(player) {
  const form = new ActionFormData2().title("\xA7dStorm Learning Ai\xA7r").body(
    "Q-learning brain for the storm: decisions, rewards, skull steering, stuck fixes, and commanded wither aura.\n\n\xA7fCurrent values\xA7r\n" + stormLearningSummary() + "\n\n" + backHint()
  ).button("\xA7fGlobal + Reset\xA7r", icon("textures/guide/edit")).button("\xA7bLearning Params\xA7r", icon("textures/guide/edit")).button("\xA7aRewards / Shaping\xA7r", icon("textures/guide/edit")).button("\xA75Skulls (Homing)\xA7r", icon("textures/guide/edit")).button("\xA76Stuck System\xA7r", icon("textures/guide/edit")).button("\xA72Commanded Wither Aura\xA7r", icon("textures/guide/edit")).button("\xA77Back\xA7r", icon("textures/guide/back"));
  form.show(player).then((r) => {
    if (r.canceled || r.selection === 6) return FormWSBehaviorHub(player);
    if (r.selection === 0) return FormStormLearningAIGlobal(player);
    if (r.selection === 1) return FormStormLearningAILearning(player);
    if (r.selection === 2) return FormStormLearningAIRewards(player);
    if (r.selection === 3) return FormStormLearningAISkulls(player);
    if (r.selection === 4) return FormStormLearningAIStuck(player);
    if (r.selection === 5) return FormStormLearningAIAura(player);
  }).catch(() => {
  });
}
function FormStormLearningAIGlobal(player) {
  new ModalFormData().title("\xA7dStorm Learning Ai \u2014 Global\xA7r").toggle("Enable StormAI", Config.get("stormBehavior.stormAI.enabled", true) !== false).slider("Decision interval (ticks)", 1, 600, 1, num("stormBehavior.stormAI.decision_interval", 60)).slider("Stop distance (blocks)", 0, 200, 1, num("stormBehavior.stormAI.stop_distance", 50)).toggle("RESET stormBehavior.stormAI.* overrides", false).show(player).then((r) => {
    if (r.canceled) return FormStormLearningAIHub(player);
    const v = r.formValues;
    Config.set("stormBehavior.stormAI.enabled", !!v[0]);
    Config.set("stormBehavior.stormAI.decision_interval", Math.floor(v[1]));
    Config.set("stormBehavior.stormAI.stop_distance", Number(v[2]));
    if (v[3]) Config.resetPrefix("stormBehavior.stormAI.");
    FormStormLearningAIHub(player);
  }).catch(() => FormStormLearningAIHub(player));
}
function FormStormLearningAILearning(player) {
  new ModalFormData().title("\xA7bLearning Params\xA7r").slider("Learning rate (alpha)", 0, 1, 0.01, num("stormBehavior.stormAI.learning_rate", 0.2)).slider("Discount factor (gamma)", 0, 1, 0.01, num("stormBehavior.stormAI.discount_factor", 0.9)).slider("Start temperature", 0.01, 10, 0.01, num("stormBehavior.stormAI.start_temp", 2)).slider("Minimum temperature", 0.01, 5, 0.01, num("stormBehavior.stormAI.min_temp", 0.1)).slider("Cooling rate", 0.5, 0.99999, 1e-4, num("stormBehavior.stormAI.cooling_rate", 0.995)).show(player).then((r) => {
    if (r.canceled) return FormStormLearningAIHub(player);
    const v = r.formValues;
    Config.set("stormBehavior.stormAI.learning_rate", Number(v[0]));
    Config.set("stormBehavior.stormAI.discount_factor", Number(v[1]));
    Config.set("stormBehavior.stormAI.start_temp", Number(v[2]));
    Config.set("stormBehavior.stormAI.min_temp", Number(v[3]));
    Config.set("stormBehavior.stormAI.cooling_rate", Number(v[4]));
    FormStormLearningAIHub(player);
  }).catch(() => FormStormLearningAIHub(player));
}
function FormStormLearningAIRewards(player) {
  new ModalFormData().title("\xA7aRewards / Shaping\xA7r").slider("Damage dealt mult", 0, 10, 0.1, num("stormBehavior.stormAI.reward.damage_dealt_mult", 3)).slider("Damage taken mult", 0, 10, 0.1, num("stormBehavior.stormAI.reward.damage_taken_mult", 1)).slider("Boredom start ticks", 0, 600, 5, num("stormBehavior.stormAI.reward.boredom_start_ticks", 100)).slider("Boredom penalty", -10, 0, 0.1, num("stormBehavior.stormAI.reward.boredom_penalty", -2)).slider("Frustration cap", 0, 50, 1, num("stormBehavior.stormAI.reward.frustration_cap", 20)).slider("Frustration rate", 1, 50, 1, num("stormBehavior.stormAI.reward.frustration_rate", 10)).slider("Hint: aggressive close", -3, 3, 0.1, num("stormBehavior.stormAI.reward.hint_aggressive_close", 0.5)).slider("Hint: defensive survive", -3, 3, 0.1, num("stormBehavior.stormAI.reward.hint_defensive_hurt_survive", 1)).slider("Hint: defensive coward", -3, 3, 0.1, num("stormBehavior.stormAI.reward.hint_defensive_coward", -0.5)).slider("Hint: siege kite", -3, 3, 0.1, num("stormBehavior.stormAI.reward.hint_siege_kite", 0.2)).show(player).then((r) => {
    if (r.canceled) return FormStormLearningAIHub(player);
    const v = r.formValues;
    Config.set("stormBehavior.stormAI.reward.damage_dealt_mult", Number(v[0]));
    Config.set("stormBehavior.stormAI.reward.damage_taken_mult", Number(v[1]));
    Config.set("stormBehavior.stormAI.reward.boredom_start_ticks", Math.floor(v[2]));
    Config.set("stormBehavior.stormAI.reward.boredom_penalty", Number(v[3]));
    Config.set("stormBehavior.stormAI.reward.frustration_cap", Number(v[4]));
    Config.set("stormBehavior.stormAI.reward.frustration_rate", Number(v[5]));
    Config.set("stormBehavior.stormAI.reward.hint_aggressive_close", Number(v[6]));
    Config.set("stormBehavior.stormAI.reward.hint_defensive_hurt_survive", Number(v[7]));
    Config.set("stormBehavior.stormAI.reward.hint_defensive_coward", Number(v[8]));
    Config.set("stormBehavior.stormAI.reward.hint_siege_kite", Number(v[9]));
    FormStormLearningAIHub(player);
  }).catch(() => FormStormLearningAIHub(player));
}
function FormStormLearningAISkulls(player) {
  new ModalFormData().title("\xA75Skulls (Homing)\xA7r").slider("Tick mod (lower = more CPU)", 1, 20, 1, num("stormBehavior.stormAI.skulls.tick_mod", 2)).slider("Search radius", 1, 200, 1, num("stormBehavior.stormAI.skulls.search_radius", 30)).slider("Base homing", 0, 1, 0.01, num("stormBehavior.stormAI.skulls.base_homing", 0.06)).slider("Siege homing", 0, 1, 0.01, num("stormBehavior.stormAI.skulls.siege_homing", 0.12)).show(player).then((r) => {
    if (r.canceled) return FormStormLearningAIHub(player);
    const v = r.formValues;
    Config.set("stormBehavior.stormAI.skulls.tick_mod", Math.floor(v[0]));
    Config.set("stormBehavior.stormAI.skulls.search_radius", Number(v[1]));
    Config.set("stormBehavior.stormAI.skulls.base_homing", Number(v[2]));
    Config.set("stormBehavior.stormAI.skulls.siege_homing", Number(v[3]));
    FormStormLearningAIHub(player);
  }).catch(() => FormStormLearningAIHub(player));
}
function FormStormLearningAIStuck(player) {
  new ModalFormData().title("\xA76Stuck System\xA7r").slider("Check interval (ticks)", 1, 600, 1, num("stormBehavior.stormAI.stuck.check_interval", 80)).slider("Min dist\xB2 (below => stuck)", 0, 100, 0.5, num("stormBehavior.stormAI.stuck.min_dist_sq", 4)).slider("Unstick explosion radius", 0, 10, 0.5, num("stormBehavior.stormAI.stuck.explosion_radius", 2)).show(player).then((r) => {
    if (r.canceled) return FormStormLearningAIHub(player);
    const v = r.formValues;
    Config.set("stormBehavior.stormAI.stuck.check_interval", Math.floor(v[0]));
    Config.set("stormBehavior.stormAI.stuck.min_dist_sq", Number(v[1]));
    Config.set("stormBehavior.stormAI.stuck.explosion_radius", Number(v[2]));
    FormStormLearningAIHub(player);
  }).catch(() => FormStormLearningAIHub(player));
}
function FormStormLearningAIAura(player) {
  new ModalFormData().title("\xA72Commanded Wither Aura\xA7r").toggle("Enable aura", Config.get("stormBehavior.stormAI.commanded_aura.enabled", true) !== false).slider("Base radius", 0, 32, 0.5, num("stormBehavior.stormAI.commanded_aura.base_radius", 3)).slider("Tick interval", 1, 80, 1, num("stormBehavior.stormAI.commanded_aura.tick_interval", 10)).slider("Effect duration", 1, 200, 1, num("stormBehavior.stormAI.commanded_aura.effect_duration", 25)).slider("Amplifier (Wither I = 0)", 0, 4, 1, num("stormBehavior.stormAI.commanded_aura.effect_amplifier", 0)).slider("Disable if variant == ", -1, 10, 1, num("stormBehavior.stormAI.commanded_aura.disable_if_variant", 1)).slider("Mark start", 0, 50, 1, num("stormBehavior.stormAI.commanded_aura.mark_start", 15)).slider("Mark scale per variant", 0, 0.25, 0.01, num("stormBehavior.stormAI.commanded_aura.mark_scale_per_variant", 0.05)).show(player).then((r) => {
    if (r.canceled) return FormStormLearningAIHub(player);
    const v = r.formValues;
    Config.set("stormBehavior.stormAI.commanded_aura.enabled", !!v[0]);
    Config.set("stormBehavior.stormAI.commanded_aura.base_radius", Number(v[1]));
    Config.set("stormBehavior.stormAI.commanded_aura.tick_interval", Math.floor(v[2]));
    Config.set("stormBehavior.stormAI.commanded_aura.effect_duration", Math.floor(v[3]));
    Config.set("stormBehavior.stormAI.commanded_aura.effect_amplifier", Math.floor(v[4]));
    Config.set("stormBehavior.stormAI.commanded_aura.disable_if_variant", Math.floor(v[5]));
    Config.set("stormBehavior.stormAI.commanded_aura.mark_start", Math.floor(v[6]));
    Config.set("stormBehavior.stormAI.commanded_aura.mark_scale_per_variant", Number(v[7]));
    FormStormLearningAIHub(player);
  }).catch(() => FormStormLearningAIHub(player));
}

// src/customComponents/onInteract.js
import { world as world13, system as system13 } from "@minecraft/server";
var interactionCooldown = /* @__PURE__ */ new Map();
system13.beforeEvents.startup.subscribe(({ blockComponentRegistry }) => {
  blockComponentRegistry.registerCustomComponent("kai:on_interact", {
    // Define the behavior when a player interacts with the slab
    onPlayerInteract: (event) => {
      const { block, player } = event;
      const centerBlock = block.center();
      const playerId = player?.id;
      if (!playerId)
        return;
      if (interactionCooldown.has(playerId)) {
        return;
      }
      const currentPermutation = block.permutation;
      const isPowered = currentPermutation.getState("block:powered");
      if (isPowered === false) {
        block.setPermutation(currentPermutation.withState("block:powered", true));
        player.runCommand("playsound random.lever_click @a[r=8] ~~~ 1 0.6 1");
      } else if (isPowered === true) {
        block.setPermutation(currentPermutation.withState("block:powered", false));
        player.runCommand("playsound random.lever_click @a[r=8] ~~~ 1 0.5 1");
      }
      interactionCooldown.set(playerId, true);
      system13.runTimeout(() => {
        interactionCooldown.delete(playerId);
      }, 2);
    }
  });
});

// src/customComponents/itemTriggers.js
import { world as world14, system as system14 } from "@minecraft/server";
system14.beforeEvents.startup.subscribe(({ itemComponentRegistry }) => {
  const register = (id, data) => itemComponentRegistry.registerCustomComponent(id, data);
  register("decayed_enchanted_command_book:trigger", {
    onUse: ({ source }) => {
      source?.sendMessage("The command book hums with power.");
    }
  });
});

// src/procedural/ws_proc_points.js
import { world as world15, system as system15 } from "@minecraft/server";
var SB;
var getSB = () => {
  if (!SB) try {
    SB = world15.scoreboard;
  } catch {
  }
  return SB;
};
var O_PP = "ws_pp";
var O_PR = "ws_pr";
var obj = (n3) => {
  const sb = getSB();
  if (!sb) return null;
  let o = sb.getObjective(n3);
  if (!o) try {
    o = sb.addObjective(n3, n3);
  } catch {
  }
  return o;
};
var sbGet = (e, n3) => {
  const o = obj(n3);
  if (!o || !e) return 0;
  try {
    return (o.getScore(e) ?? 0) | 0;
  } catch {
    return 0;
  }
};
var sbSet = (e, n3, v) => {
  const o = obj(n3);
  if (!o || !e) return;
  try {
    o.setScore(e, v | 0);
  } catch {
  }
};
var MAX_SCALE = 1073741823;
var hash = (s) => {
  let h = 2166136261;
  for (let i3 = 0; i3 < s.length; i3++) {
    h ^= s.charCodeAt(i3);
    h = Math.imul(h, 16777619);
  }
  return h | 0;
};
var ok = (e) => {
  try {
    return !!(e && e.isValid && e.isValid);
  } catch {
    return false;
  }
};
var hasFamily = (e, f) => {
  try {
    return e.getComponent("minecraft:type_family")?.hasTypeFamily(f) ?? false;
  } catch {
    return false;
  }
};
var d2 = (a, b3) => {
  const dx = a.x - b3.x, dy = a.y - b3.y, dz = a.z - b3.z;
  return dx * dx + dy * dy + dz * dz;
};
var cmd = (e, s) => {
  try {
    return e.runCommand ? e.runCommand(s) : e.runCommand(s);
  } catch {
  }
};
var tell = (p, msg) => cmd(p, `tellraw @s ${JSON.stringify({ rawtext: [{ text: msg }] })}`);
var setActive = (storm, on2) => {
  try {
    storm.setProperty("decayed:proc_active", !!on2);
  } catch {
  }
};
function findStormNear(src, maxDist = 1e3) {
  if (!ok(src)) return null;
  const dim = src.dimension, pos = src.location;
  if (!dim || !pos) return null;
  const maxD = maxDist * maxDist;
  let best = null, bestD = maxD;
  let list = [];
  try {
    list = dim.getEntities({ type: "minecraft:ender_dragon", location: pos, maxDistance: maxDist });
  } catch {
  }
  for (const e of list) {
    if (!ok(e) || !hasFamily(e, "main_wither_storm")) continue;
    const d = d2(pos, e.location);
    if (d < bestD) {
      bestD = d;
      best = e;
    }
  }
  return best;
}
function procReset(storm) {
  if (!ok(storm)) return;
  try {
    storm.setProperty("decayed:proc_scale_x", 0);
    storm.setProperty("decayed:proc_scale_y", 0);
    storm.setProperty("decayed:proc_scale_z", 0);
  } catch {
  }
  sbSet(storm, O_PP, 0);
  sbSet(storm, O_PR, 0);
  setActive(storm, false);
}
function procAdd(storm, pts) {
  if (!ok(storm)) return;
  pts |= 0;
  if (pts <= 0) return;
  let r = sbGet(storm, O_PR) | 0;
  if (!r) {
    r = hash(storm.id) ^ system15.currentTick | 0;
    if (!r) r = 123456789;
    sbSet(storm, O_PR, r);
  }
  let p = sbGet(storm, O_PP) | 0;
  let x = 0, y = 0, z = 0;
  try {
    x = (storm.getProperty("decayed:proc_scale_x") ?? 0) | 0;
    y = (storm.getProperty("decayed:proc_scale_y") ?? 0) | 0;
    z = (storm.getProperty("decayed:proc_scale_z") ?? 0) | 0;
  } catch {
  }
  for (let i3 = 0; i3 < pts; i3++) {
    r ^= r << 13;
    r ^= r >>> 17;
    r ^= r << 5;
    r |= 0;
    const u = (r >>> 0) / 4294967296;
    let mask = 0;
    if (u < 0.55) mask = 1 << (r >>> 24) % 3;
    else if (u < 0.9) {
      const a = (r >>> 24) % 3, b3 = (r >>> 16) % 3;
      mask = 1 << a | 1 << b3;
      if (mask === 1 << a) mask |= 1 << (a + 1) % 3;
    } else mask = 7;
    if (mask & 1) x = Math.min(MAX_SCALE, x + 1);
    if (mask & 2) y = Math.min(MAX_SCALE, y + 1);
    if (mask & 4) z = Math.min(MAX_SCALE, z + 1);
    p++;
  }
  sbSet(storm, O_PP, p);
  sbSet(storm, O_PR, r);
  try {
    storm.setProperty("decayed:proc_scale_x", x);
    storm.setProperty("decayed:proc_scale_y", y);
    storm.setProperty("decayed:proc_scale_z", z);
  } catch {
  }
  setActive(storm, true);
}
function procSet(storm, total) {
  total |= 0;
  if (total < 0) total = 0;
  procReset(storm);
  if (total > 0) procAdd(storm, total);
}
function runPointCmd(player, mode, amt) {
  const storm = findStormNear(player, 9999);
  if (!storm) {
    tell(player, "\xA7cNo Wither Storm found nearby.");
    return;
  }
  amt |= 0;
  if (mode === "start") {
    setActive(storm, true);
    if (sbGet(storm, O_PP) === 0) procAdd(storm, 1);
    tell(player, "\xA7aProc growth started.");
    return;
  }
  if (mode === "reset") {
    procSet(storm, 0);
    tell(player, "\xA7aProc growth reset.");
    return;
  }
  if (mode === "set") {
    if (amt > 5e3) amt = 5e3;
    procSet(storm, amt);
    tell(player, `\xA7aProc points set to ${amt}.`);
    return;
  }
  if (mode === "add") {
    if (amt < 1) amt = 1;
    if (amt > 99900) amt = 99900;
    procAdd(storm, amt);
    tell(player, `\xA7aAdded ${amt} proc point${amt === 1 ? "" : "s"}.`);
    return;
  }
}
function parseMsg(msg) {
  msg = (msg ?? "").trim();
  if (!msg) return { mode: "add", amt: 1 };
  const a = msg.split(/\s+/g);
  const m = (a[0] || "").toLowerCase();
  const n3 = parseInt(a[1] || "1", 10);
  if (m === "start") return { mode: "start", amt: 1 };
  if (m === "reset" || m === "off" || m === "stop") return { mode: "reset", amt: 0 };
  if (m === "set") return { mode: "set", amt: isNaN(n3) ? 0 : n3 };
  if (m === "add") return { mode: "add", amt: isNaN(n3) ? 1 : n3 };
  const k = parseInt(a[0], 10);
  return { mode: "add", amt: isNaN(k) ? 1 : k };
}
function hookScriptEvents() {
  let bus = null;
  try {
    bus = world15.afterEvents?.scriptEventReceive;
  } catch {
  }
  if (!bus) try {
    bus = world15.beforeEvents?.scriptEventReceive;
  } catch {
  }
  if (!bus) try {
    bus = system15.afterEvents?.scriptEventReceive;
  } catch {
  }
  if (!bus) try {
    bus = system15.beforeEvents?.scriptEventReceive;
  } catch {
  }
  if (bus && typeof bus.subscribe === "function") {
    bus.subscribe((ev) => {
      if (ev.id !== "decayed_storm:procedural_growth") return;
      const src = ev.sourceEntity;
      if (!ok(src) || src.typeId !== "minecraft:player") return;
      const { mode, amt } = parseMsg(ev.message);
      runPointCmd(src, mode, amt);
    });
    return true;
  }
  return false;
}
function hookTagFallback() {
  const PFX = "ws_proc_";
  system15.runInterval(() => {
    for (const p of world15.getPlayers()) {
      let tags = [];
      try {
        tags = p.getTags();
      } catch {
      }
      for (const t of tags) {
        if (!t.startsWith(PFX)) continue;
        let mode = null, amt = 0;
        if (t === "ws_proc_start") {
          mode = "start";
          amt = 1;
        } else if (t === "ws_proc_reset") {
          mode = "reset";
          amt = 0;
        } else if (t.startsWith("ws_proc_add_")) {
          mode = "add";
          amt = parseInt(t.substring(12), 10);
        } else if (t.startsWith("ws_proc_set_")) {
          mode = "set";
          amt = parseInt(t.substring(12), 10);
        } else continue;
        try {
          p.removeTag(t);
        } catch {
        }
        runPointCmd(p, mode, amt);
      }
    }
  }, 2);
}
if (!hookScriptEvents()) hookTagFallback();

// src/beam_functions/commanded_wither_beam.js
import { system as system16, GameMode as GameMode2 } from "@minecraft/server";
var DEF = { maxDistance: 130, tickInterval: 2, coneDeg: 15, pullMul: 1, raycastBack: 1, cmdMinMark: 10, cmdMaxMark: 999, cmdPitch: 15, cmdYOffset: 4, cmdForward: 0, cmdBack: 0, witherTicks: 60, witherAmp: 0, witherParticles: false, rayRadius: 1.35 };
var cfg = { ...DEF, cos: Math.cos(DEF.coneDeg * Math.PI / 180) };
var BEAM_MIN = 15;
var BEAM_MAX = 39;
var clamp2 = (n3, a, b3) => n3 < a ? a : n3 > b3 ? b3 : n3;
var clampi = (n3, a, b3) => Math.floor(clamp2(n3, a, b3));
var ok2 = (e) => e?.isValid;
var hashId = (id) => {
  let h = 2166136261;
  for (let i3 = 0; i3 < id.length; i3++) {
    h ^= id.charCodeAt(i3);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};
var dirFromRot = (r) => {
  const yaw = (r?.y ?? 0) * Math.PI / 180, pitch = (r?.x ?? 0) * Math.PI / 180, cp = Math.cos(pitch), sp = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw);
  return { x: -sy * cp, y: -sp, z: cy * cp };
};
var dot = (a, b3) => a.x * b3.x + a.y * b3.y + a.z * b3.z;
function reload() {
  cfg.maxDistance = clampi(Config.get("beam.max_distance", cfg.maxDistance), 10, 140);
  cfg.tickInterval = clampi(Config.get("beam.tick_interval", cfg.tickInterval), 1, 10);
  cfg.coneDeg = clampi(Config.get("beam.cone_deg", cfg.coneDeg), 2, 60);
  cfg.cos = Math.cos(cfg.coneDeg * Math.PI / 180);
  cfg.pullMul = clamp2(Config.get("beam.pull_mul", cfg.pullMul), 0.05, 5);
  cfg.raycastBack = clampi(Config.get("beam.raycast_back", cfg.raycastBack), 0, 16);
  cfg.cmdMinMark = clampi(Config.get("beam.cmd_min_mark", cfg.cmdMinMark), 0, 999);
  cfg.cmdMaxMark = clampi(Config.get("beam.cmd_max_mark", cfg.cmdMaxMark), 0, 999);
  if (cfg.cmdMaxMark < cfg.cmdMinMark) cfg.cmdMaxMark = cfg.cmdMinMark;
  cfg.cmdPitch = clamp2(Config.get("beam.cmd_pitch", cfg.cmdPitch), -89, 89);
  cfg.cmdYOffset = clamp2(Config.get("beam.cmd_y_offset", cfg.cmdYOffset), -32, 32);
  cfg.cmdForward = clamp2(Config.get("beam.cmd_forward", cfg.cmdForward), -32, 32);
  cfg.cmdBack = clamp2(Config.get("beam.cmd_back", cfg.cmdBack), -32, 32);
  cfg.witherTicks = clampi(Config.get("beam.cmd_wither_ticks", cfg.witherTicks), 1, 400);
  cfg.witherAmp = clampi(Config.get("beam.cmd_wither_amp", cfg.witherAmp), 0, 5);
  cfg.witherParticles = Config.get("beam.cmd_wither_particles", cfg.witherParticles) === true;
  cfg.rayRadius = clamp2(Config.get("beam.cmd_ray_radius", cfg.rayRadius), 0.3, 4);
}
reload();
system16.runInterval(reload, 40);
var pulledBy = /* @__PURE__ */ new Map();
var PULL_STICK = 12;
function isImmunePlayer(p) {
  if (!p || p.typeId !== "minecraft:player") return false;
  try {
    const gm = p.getGameMode?.();
    return gm === GameMode2.creative || gm === GameMode2.spectator;
  } catch {
    return false;
  }
}
function cmdAim(w) {
  let yaw = 0;
  try {
    yaw = w.getRotation?.().y ?? 0;
  } catch {
    yaw = 0;
  }
  const dir = dirFromRot({ x: cfg.cmdPitch, y: yaw });
  const o = w.location;
  const from = { x: o.x + dir.x * cfg.cmdForward, y: o.y + cfg.cmdYOffset, z: o.z + dir.z * cfg.cmdForward };
  const back = (cfg.cmdBack !== 0 ? cfg.cmdBack : cfg.raycastBack) || 0;
  const origin = back ? { x: from.x - dir.x * back, y: from.y - dir.y * back, z: from.z - dir.z * back } : from;
  return { from, dir, origin };
}
function rayBlockDist(dim, origin, dir, maxD) {
  try {
    const hit = dim.getBlockFromRay(origin, dir, { maxDistance: maxD, includeLiquidBlocks: false, includePassableBlocks: true });
    if (hit?.block) {
      const b3 = hit.block.location, cx = b3.x + 0.5, cy = b3.y + 0.5, cz = b3.z + 0.5;
      return Math.min(maxD, Math.hypot(cx - origin.x, cy - origin.y, cz - origin.z));
    }
  } catch {
  }
  return maxD;
}
function rayEntity(dim, origin, dir, maxD, selfId) {
  if (typeof dim.getEntitiesFromRay === "function") {
    try {
      const hits = dim.getEntitiesFromRay(origin, dir, { maxDistance: maxD });
      if (hits?.length) {
        for (const h of hits) {
          const e = h?.entity;
          if (!ok2(e) || e.id === selfId || e.typeId === "minecraft:player") continue;
          if (e.typeId === "minecraft:ender_dragon" || e.typeId === "decayed:storm_head" || e.typeId === "decayed:commanded_wither" || e.typeId === "minecraft:display") continue;
          return e;
        }
      }
    } catch {
    }
  }
  let best = null, bt = 1e9, r2 = cfg.rayRadius * cfg.rayRadius, ents = [];
  try {
    ents = dim.getEntities({ location: origin, maxDistance: maxD });
  } catch {
    return null;
  }
  for (const e of ents) {
    if (!ok2(e) || e.id === selfId || e.typeId === "minecraft:player") continue;
    if (e.typeId === "minecraft:ender_dragon" || e.typeId === "decayed:storm_head" || e.typeId === "decayed:commanded_wither" || e.typeId === "minecraft:display") continue;
    const l = e.location, v = { x: l.x - origin.x, y: l.y - origin.y, z: l.z - origin.z };
    const t = dot(v, dir);
    if (t < 0.25 || t > maxD) continue;
    const d24 = dot(v, v) - t * t;
    if (d24 > r2 || t >= bt) continue;
    bt = t;
    best = e;
  }
  return best;
}
function pullByBeam(ent, headLoc, rayOrigin, dir, maxD, s, prevT) {
  const l = ent.location, v = { x: l.x - rayOrigin.x, y: l.y - rayOrigin.y, z: l.z - rayOrigin.z };
  let t = dot(v, dir);
  if (prevT != null) t = 0.85 * t + 0.15 * prevT;
  if (t < 1.2) t = 1.2;
  else if (t > maxD) t = maxD;
  const p = { x: rayOrigin.x + dir.x * t, y: rayOrigin.y + dir.y * t, z: rayOrigin.z + dir.z * t };
  const px = p.x - l.x, py = p.y - l.y, pz = p.z - l.z, pd = Math.hypot(px, py, pz) || 1e-6;
  const hx = headLoc.x - l.x, hy = headLoc.y - l.y, hz = headLoc.z - l.z, hd = Math.hypot(hx, hy, hz) || 1e-6;
  const spring = 0.78, maxPerp = 1.35, yBoost = 1.65, reel = 0.36, headMul = 0.4, headLift = 1.45;
  const perpSp = Math.min(maxPerp, pd * spring) * s;
  const vx = px / pd * perpSp - dir.x * s * reel + hx / hd * s * headMul;
  const vy = py / pd * perpSp * yBoost - dir.y * s * reel + hy / hd * s * headMul * headLift;
  const vz = pz / pd * perpSp - dir.z * s * reel + hz / hd * s * headMul;
  let cv = { x: 0, y: 0, z: 0 };
  try {
    cv = ent.getVelocity?.() ?? cv;
  } catch {
  }
  const gain = 0.64;
  let imp = { x: (vx - cv.x) * gain, y: (vy - cv.y) * gain, z: (vz - cv.z) * gain };
  const maxI = 0.92, im = Math.hypot(imp.x, imp.y, imp.z) || 0;
  if (im > maxI) {
    const k = maxI / im;
    imp.x *= k;
    imp.y *= k;
    imp.z *= k;
  }
  try {
    ent.applyImpulse(imp);
  } catch {
  }
  return t;
}
function tick() {
  const withers = cache.commandedWithers || [];
  if (!withers.length) return;
  const tick3 = system16.currentTick;
  for (const w of withers) {
    if (!ok2(w) || w.hasTag?.("disabled_beam")) {
      pulledBy.delete(w?.id);
      continue;
    }
    let hp = 1e9;
    try {
      hp = w.getComponent("minecraft:health")?.currentValue ?? hp;
    } catch {
    }
    ;
    if (hp < 90) {
      pulledBy.delete(w.id);
      continue;
    }
    let mark = 0;
    try {
      mark = w.getComponent("minecraft:mark_variant")?.value ?? 0;
    } catch {
    }
    const beamOn = mark >= BEAM_MIN && mark <= BEAM_MAX;
    if (!beamOn) {
      pulledBy.delete(w.id);
      continue;
    }
    const pullOn = mark >= cfg.cmdMinMark && mark <= cfg.cmdMaxMark;
    const dim = w.dimension;
    const { from, dir, origin } = cmdAim(w);
    const blockD = rayBlockDist(dim, origin, dir, cfg.maxDistance);
    const target = rayEntity(dim, origin, dir, blockD, w.id);
    if (target) {
      try {
        target.addEffect("wither", cfg.witherTicks, { amplifier: cfg.witherAmp, showParticles: cfg.witherParticles });
      } catch {
      }
    }
    if (!pullOn) continue;
    const ti = cfg.tickInterval;
    const scheduled = ti <= 1 || (tick3 + hashId(w.id) % ti) % ti === 0;
    const m = pulledBy.get(w.id) || /* @__PURE__ */ new Map();
    pulledBy.set(w.id, m);
    let strength = 0.55 * cfg.pullMul;
    try {
      const ai = w.getDynamicProperty("q_last_action") ?? 0;
      const fr = w.getDynamicProperty("storm_frustration") ?? 0;
      if (ai === 1) strength *= 0.55;
      else if (ai === 2) strength *= 0.9;
      strength += fr * 0.02;
    } catch {
    }
    if (strength < 0.05) strength = 0.05;
    if (scheduled) {
      let ents = [];
      try {
        ents = dim.getEntities({ location: origin, maxDistance: cfg.maxDistance });
      } catch {
        ents = [];
      }
      for (const e of ents) {
        if (!ok2(e) || e.id === w.id) continue;
        const tid = e.typeId;
        if (tid === "minecraft:ender_dragon" || tid === "decayed:storm_head" || tid === "decayed:commanded_wither" || tid === "minecraft:enderman" || tid === "minecraft:display") continue;
        if (tid === "minecraft:player") continue;
        const l = e.location, dx = l.x - origin.x, dy = l.y - origin.y, dz = l.z - origin.z;
        const mag = Math.hypot(dx, dy, dz);
        if (!mag || mag > cfg.maxDistance) continue;
        const c = (dx * dir.x + dy * dir.y + dz * dir.z) / mag;
        if (c <= cfg.cos) continue;
        const proj = c * mag, lat = Math.sqrt(Math.max(0, mag * mag - proj * proj));
        const maxLat = Math.tan(cfg.coneDeg * Math.PI / 180) * mag + 0.6;
        if (lat > maxLat) continue;
        const rec = m.get(e.id);
        const tNew = pullByBeam(e, from, origin, dir, cfg.maxDistance, strength, rec?.t ?? null);
        m.set(e.id, { e, t: tNew, until: tick3 + PULL_STICK });
      }
    }
    for (const [eid, rec] of m) {
      if (tick3 >= rec.until || !ok2(rec.e) || rec.e.dimension.id !== dim.id) {
        m.delete(eid);
        continue;
      }
      if (rec.e.typeId === "minecraft:player" || isImmunePlayer(rec.e)) {
        m.delete(eid);
        continue;
      }
      rec.t = pullByBeam(rec.e, from, origin, dir, cfg.maxDistance, strength * 0.92, rec.t);
      rec.until = tick3 + PULL_STICK;
    }
    if (!m.size) pulledBy.delete(w.id);
  }
}
system16.runInterval(tick, 1);

// src/beam_functions/beam.js
import { world as world17, system as system19, GameMode as GameMode3 } from "@minecraft/server";

// src/clusters/displayEntity.js
import { system as system17 } from "@minecraft/server";
function createDisplayEntity(dimension, location, itemTypeId) {
  const displayEntity = dimension.spawnEntity("decayed:cluster", location);
  system17.run(() => {
    displayEntity.runCommand(`replaceitem entity @s slot.weapon.mainhand 0 ${itemTypeId}`);
  });
  return displayEntity;
}

// src/systems/clusterData.js
var clusterHierarchy = /* @__PURE__ */ new Map();

// src/systems/stormAI.js
import { system as system18, world as world16, Player as Player3 } from "@minecraft/server";
var num2 = (k, d) => {
  const v = Config.get(k, d);
  const n3 = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n3) ? n3 : d;
};
var int2 = (k, d) => Math.floor(num2(k, d));
var bool = (k, d) => Config.get(k, d) !== false;
var clamp3 = (v, a, b3) => v < a ? a : v > b3 ? b3 : v;
function getFam(ent) {
  try {
    return ent.getComponent("minecraft:type_family");
  } catch {
    return null;
  }
}
function hasFamily2(ent, f) {
  const fam = getFam(ent);
  try {
    return !!fam?.hasTypeFamily?.(f);
  } catch {
    return false;
  }
}
function entityHasSheared(ent) {
  if (!ent) return false;
  try {
    const c = ent.getComponent("minecraft:is_sheared");
    if (c && typeof c.value === "boolean") return c.value;
    return !!c;
  } catch {
    return false;
  }
}
function nearestMainStorm(fromEnt) {
  const dragons = cache.dragons || [];
  let best = null, bd = 1e30;
  for (const d of dragons) {
    if (!d?.isValid || d.typeId !== "minecraft:ender_dragon") continue;
    if (!hasFamily2(d, "main_wither_storm")) continue;
    const a = fromEnt.location, b3 = d.location;
    const dx = a.x - b3.x, dy = a.y - b3.y, dz = a.z - b3.z;
    const dist = dx * dx + dy * dy + dz * dz;
    if (dist < bd) {
      bd = dist;
      best = d;
    }
  }
  return best;
}
var StormAI = {
  ACTION_AGGRESSIVE: 0,
  ACTION_DEFENSIVE: 1,
  ACTION_SIEGE: 2,
  ACTIONS: [0, 1, 2],
  currentRotationBias: 0,
  alertness: 0,
  sessionData: /* @__PURE__ */ new Map(),
  // ---- internal config cache ----
  _cfgTick: -9999,
  _cfg: null,
  _refreshCfg() {
    const t = system18.currentTick;
    if (this._cfg && t - this._cfgTick < 40) return this._cfg;
    this._cfgTick = t;
    const c = {
      enabled: bool("stormBehavior.stormAI.enabled", true),
      learningRate: clamp3(num2("stormBehavior.stormAI.learning_rate", 0.2), 0, 1),
      discount: clamp3(num2("stormBehavior.stormAI.discount_factor", 0.9), 0, 1),
      // Softmax (Boltzmann) Temperature
      startTemp: Math.max(1e-3, num2("stormBehavior.stormAI.start_temp", 2)),
      minTemp: Math.max(1e-3, num2("stormBehavior.stormAI.min_temp", 0.1)),
      cooling: clamp3(
        num2("stormBehavior.stormAI.cooling_rate", 0.995),
        0.5,
        0.99999
      ),
      decisionInterval: clamp3(
        int2("stormBehavior.stormAI.decision_interval", 60),
        1,
        600
      ),
      // DEFAULT CHANGED: 50 -> 16 to prevent "avoiding" look
      stopDistance: clamp3(num2("stormBehavior.stormAI.stop_distance", 16), 0, 200),
      // skull steering
      skullTickMod: clamp3(int2("stormBehavior.stormAI.skulls.tick_mod", 2), 1, 40),
      skullSearchRadius: clamp3(
        num2("stormBehavior.stormAI.skulls.search_radius", 30),
        1,
        256
      ),
      skullBaseHoming: clamp3(
        num2("stormBehavior.stormAI.skulls.base_homing", 0.06),
        0,
        1
      ),
      skullSiegeHoming: clamp3(
        num2("stormBehavior.stormAI.skulls.siege_homing", 0.12),
        0,
        1
      ),
      // stuck handling
      stuckCheckInterval: clamp3(
        int2("stormBehavior.stormAI.stuck.check_interval", 80),
        1,
        1200
      ),
      stuckMinDistSq: Math.max(
        0,
        num2("stormBehavior.stormAI.stuck.min_dist_sq", 4)
      ),
      unstickExplosionRadius: clamp3(
        num2("stormBehavior.stormAI.stuck.explosion_radius", 2),
        0,
        10
      ),
      // rewards
      reward: {
        dmgDealtMult: num2("stormBehavior.stormAI.reward.damage_dealt_mult", 3),
        dmgTakenMult: num2("stormBehavior.stormAI.reward.damage_taken_mult", 1),
        boredomTick: num2("stormBehavior.stormAI.reward.boredom_start_ticks", 100),
        boredomPenalty: num2("stormBehavior.stormAI.reward.boredom_penalty", -2),
        frustrationCap: num2("stormBehavior.stormAI.reward.frustration_cap", 20),
        frustrationRate: num2("stormBehavior.stormAI.reward.frustration_rate", 10),
        hintAggressiveClose: num2(
          "stormBehavior.stormAI.reward.hint_aggressive_close",
          0.5
        ),
        hintDefensiveHurtSurvive: num2(
          "stormBehavior.stormAI.reward.hint_defensive_hurt_survive",
          1
        ),
        hintDefensiveCoward: num2(
          "stormBehavior.stormAI.reward.hint_defensive_coward",
          -0.5
        ),
        hintSiegeKite: num2("stormBehavior.stormAI.reward.hint_siege_kite", 0.2)
      },
      // commanded wither aura
      aura: {
        enabled: bool("stormBehavior.stormAI.commanded_aura.enabled", true),
        baseRadius: clamp3(
          num2("stormBehavior.stormAI.commanded_aura.base_radius", 3),
          0,
          64
        ),
        tickInterval: clamp3(
          int2("stormBehavior.stormAI.commanded_aura.tick_interval", 10),
          1,
          200
        ),
        duration: clamp3(
          int2("stormBehavior.stormAI.commanded_aura.effect_duration", 25),
          1,
          200
        ),
        amplifier: clamp3(
          int2("stormBehavior.stormAI.commanded_aura.effect_amplifier", 0),
          0,
          10
        ),
        // Wither I = 0
        variantDisable: clamp3(
          int2("stormBehavior.stormAI.commanded_aura.disable_if_variant", 1),
          -1,
          99
        ),
        markStart: clamp3(
          int2("stormBehavior.stormAI.commanded_aura.mark_start", 15),
          0,
          99
        ),
        markScale: clamp3(
          num2(
            "stormBehavior.stormAI.commanded_aura.mark_scale_per_variant",
            0.05
          ),
          0,
          1
        ),
        excludeFamily: String(
          Config.get(
            "stormBehavior.stormAI.commanded_aura.exclude_family",
            "wither_storm"
          ) ?? "wither_storm"
        )
      }
    };
    this._cfg = c;
    return c;
  },
  // ----------------------------------------------------------------
  // CORE LOGIC
  // ----------------------------------------------------------------
  update(storm) {
    if (!storm) return;
    const c = this._refreshCfg();
    if (!c.enabled) {
      if (system18.currentTick % 100 === 0) console.warn("[StormAI] AI Disabled in Config");
      return;
    }
    try {
      const tick3 = system18.currentTick;
      this.checkStuck(storm, tick3);
      this.updateSmartSkulls(storm);
      if (tick3 % c.decisionInterval === 0) this.performLearningStep(storm);
      this.applyCurrentAction(storm);
    } catch {
    }
  },
  // ----------------------------------------------------------------
  // Q-LEARNING ENGINE (SARSA + SOFTMAX)
  // ----------------------------------------------------------------
  performLearningStep(storm) {
    const c = this._cfg || this._refreshCfg();
    const currentState = this.getEnvironmentState(storm);
    const nextAction = this.chooseAction(storm, currentState);
    const lastState = storm.getDynamicProperty("q_last_state");
    const lastAction = storm.getDynamicProperty("q_last_action");
    if (lastState !== void 0 && lastAction !== void 0) {
      const reward = this.calculateReward(storm);
      this.updateQTable(
        storm,
        lastState,
        lastAction,
        reward,
        currentState,
        nextAction
      );
    }
    storm.setDynamicProperty("q_last_state", currentState);
    storm.setDynamicProperty("q_last_action", nextAction);
    this.resetSessionData(storm);
  },
  getEnvironmentState(storm) {
    const hp = storm.getComponent("minecraft:health");
    const hpPct = hp ? hp.currentValue / hp.effectiveMax : 1;
    const s_hp = hpPct < 0.3 ? "CRIT" : hpPct < 0.7 ? "LOW" : "HIGH";
    const nearestPlayer = this.getNearestPlayer(storm);
    const distSq = nearestPlayer ? this.distSq(storm.location, nearestPlayer.location) : 9999;
    const s_dist = distSq < 400 ? "CLOSE" : "FAR";
    const frustration = storm.getDynamicProperty("storm_frustration") ?? 0;
    const s_combat = frustration > 5 ? "RAGE" : "CALM";
    const lastFed = storm.getDynamicProperty("last_fed_tick") ?? -9999;
    const s_hunger = system18.currentTick - lastFed > 600 ? "HUNGRY" : "FED";
    let s_vert = "LEVEL";
    if (nearestPlayer) {
      const dy = nearestPlayer.location.y - storm.location.y;
      if (dy > 10) s_vert = "ABOVE";
      else if (dy < -10) s_vert = "BELOW";
    }
    let nearbyCount = 0;
    const players = cache.players || [];
    for (const p of players) {
      if (this.distSq(storm.location, p.location) < 4096) nearbyCount++;
    }
    const s_count = nearbyCount > 1 ? "SWARM" : "SOLO";
    let s_los = "CLEAR";
    if (nearestPlayer) {
      const eyeLoc = {
        x: storm.location.x,
        y: storm.location.y + 5,
        z: storm.location.z
      };
      const pLoc = {
        x: nearestPlayer.location.x,
        y: nearestPlayer.location.y + 1,
        z: nearestPlayer.location.z
      };
      const dx = pLoc.x - eyeLoc.x, dy = pLoc.y - eyeLoc.y, dz = pLoc.z - eyeLoc.z;
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (dist > 1) {
        const dir = { x: dx / dist, y: dy / dist, z: dz / dist };
        const hit = storm.dimension.getBlockFromRay(eyeLoc, dir, {
          maxDistance: dist,
          includeLiquidBlocks: false,
          includePassableBlocks: false
        });
        if (hit) s_los = "BLOCKED";
      }
    }
    return `${s_hp}_${s_dist}_${s_combat}_${s_vert}_${s_count}_${s_los}_${s_hunger}`;
  },
  chooseAction(storm, state) {
    const c = this._cfg || this._refreshCfg();
    let temp = storm.getDynamicProperty("q_temp");
    if (temp === void 0) temp = c.startTemp;
    const qValues = this.ACTIONS.map((a) => this.getQValue(storm, state, a));
    const maxQ = Math.max(...qValues);
    const exps = qValues.map((q) => Math.exp((q - maxQ) / temp));
    const sumExps = exps.reduce((a, b3) => a + b3, 0);
    const probs = exps.map((e) => e / sumExps);
    const rand2 = Math.random();
    let cumulative = 0;
    let chosenAction = this.ACTIONS[0];
    for (let idx = 0; idx < this.ACTIONS.length; idx++) {
      cumulative += probs[idx];
      if (rand2 <= cumulative) {
        chosenAction = this.ACTIONS[idx];
        break;
      }
    }
    const nextTemp = Math.max(c.minTemp, temp * c.cooling);
    storm.setDynamicProperty("q_temp", nextTemp);
    return chosenAction;
  },
  getQValue(storm, state, action) {
    const key = `qtable_${state}_${action}`;
    const val = storm.getDynamicProperty(key);
    if (val !== void 0) return val;
    return action === this.ACTION_AGGRESSIVE ? 10 : 0;
  },
  updateQTable(storm, state, action, reward, nextState, nextAction) {
    const c = this._cfg || this._refreshCfg();
    const currentQ = this.getQValue(storm, state, action);
    const actualNextQ = this.getQValue(storm, nextState, nextAction);
    const newQ = currentQ + c.learningRate * (reward + c.discount * actualNextQ - currentQ);
    storm.setDynamicProperty(`qtable_${state}_${action}`, newQ);
  },
  calculateReward(storm) {
    const data = this.sessionData.get(storm.id);
    if (!data) return 0;
    const c = this._cfg || this._refreshCfg();
    const R2 = c.reward;
    let reward = 0;
    const lastAction = storm.getDynamicProperty("q_last_action");
    const damageDealt = storm.getDynamicProperty("temp_damage_dealt") ?? 0;
    reward += damageDealt * R2.dmgDealtMult;
    const hp = storm.getComponent("minecraft:health");
    let hpPct = 1;
    let hpLost = 0;
    if (hp) {
      hpPct = hp.currentValue / hp.effectiveMax;
      hpLost = data.startHP - hp.currentValue;
      if (hpLost > 0) reward -= hpLost * R2.dmgTakenMult;
    }
    const lastHitTick = storm.getDynamicProperty("last_hit_tick") ?? 0;
    const ticksSinceHit = system18.currentTick - lastHitTick;
    let frustration = 0;
    if (ticksSinceHit > R2.boredomTick) {
      reward += R2.boredomPenalty;
      frustration = Math.min(
        R2.frustrationCap,
        (ticksSinceHit - R2.boredomTick) / Math.max(1, R2.frustrationRate)
      );
    }
    storm.setDynamicProperty("storm_frustration", frustration);
    const nearest = this.getNearestPlayer(storm);
    const currentDistSq = nearest ? this.distSq(storm.location, nearest.location) : 99999;
    const distImprovement = data.startDistSq - currentDistSq;
    if (lastAction === this.ACTION_AGGRESSIVE) {
      if (distImprovement > 25) reward += R2.hintAggressiveClose;
    } else if (lastAction === this.ACTION_DEFENSIVE) {
      if (hpPct < 0.5 && hpLost <= 0) reward += R2.hintDefensiveHurtSurvive;
      if (hpPct > 0.8) reward += R2.hintDefensiveCoward;
    } else if (lastAction === this.ACTION_SIEGE) {
      if (distImprovement < -100) reward += R2.hintSiegeKite;
    } else if (lastAction === this.ACTION_RAGE_LITE) {
      const isHungry = system18.currentTick - (storm.getDynamicProperty("last_fed_tick") ?? -9999) > 600;
      const frustration2 = storm.getDynamicProperty("storm_frustration") ?? 0;
      if (frustration2 > 25 && isHungry) reward += 5;
      else reward -= 2;
    }
    return reward;
  },
  resetSessionData(storm) {
    const hp = storm.getComponent("minecraft:health");
    const nearest = this.getNearestPlayer(storm);
    const distSq = nearest ? this.distSq(storm.location, nearest.location) : 99999;
    this.sessionData.set(storm.id, {
      startHP: hp ? hp.currentValue : 100,
      startDistSq: distSq
    });
    storm.setDynamicProperty("temp_damage_dealt", 0);
  },
  // ----------------------------------------------------------------
  // ACTION EXECUTION
  // ----------------------------------------------------------------
  applyCurrentAction(storm) {
    const c = this._cfg || this._refreshCfg();
    const action = storm.getDynamicProperty("q_last_action") ?? this.ACTION_AGGRESSIVE;
    this.alertness = 0;
    this.currentRotationBias = 0;
    const nearest = this.getNearestPlayer(storm);
    const distSq = nearest ? this.distSq(storm.location, nearest.location) : 99999;
    const dist = Math.sqrt(distSq);
    const STOP_DISTANCE = c.stopDistance;
    if (action !== this.ACTION_RAGE_LITE) {
      try {
        storm.setDynamicProperty("rage_lite_active", false);
      } catch {
      }
    }
    try {
      switch (action) {
        case this.ACTION_AGGRESSIVE:
          this.alertness = 3;
          this.currentRotationBias = 0;
          if (dist > STOP_DISTANCE)
            storm.addEffect("speed", 25, {
              amplifier: 1,
              showParticles: false
            });
          else storm.removeEffect("speed");
          storm.addEffect("strength", 25, {
            amplifier: 1,
            showParticles: false
          });
          break;
        case this.ACTION_DEFENSIVE:
          this.alertness = 2;
          this.currentRotationBias = 25;
          storm.addEffect("resistance", 25, {
            amplifier: 1,
            showParticles: true
          });
          storm.addEffect("regeneration", 25, {
            amplifier: 4,
            showParticles: true
          });
          break;
        case this.ACTION_SIEGE:
          this.alertness = 0.5;
          this.currentRotationBias = 0;
          if (system18.currentTick % 120 === 0) {
            const target = nearest;
            if (target) {
              const sLoc = {
                x: storm.location.x,
                y: storm.location.y + 5,
                z: storm.location.z
              };
              const pLoc = {
                x: target.location.x,
                y: target.location.y + 1,
                z: target.location.z
              };
              const dx = pLoc.x - sLoc.x, dy = pLoc.y - sLoc.y, dz = pLoc.z - sLoc.z;
              const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
              if (d > 1) {
                const dir = { x: dx / d, y: dy / d, z: dz / d };
                const hit = storm.dimension.getBlockFromRay(sLoc, dir, {
                  maxDistance: d,
                  includeLiquidBlocks: false,
                  includePassableBlocks: false
                });
                if (hit?.block?.location) {
                  const hLoc = hit.block.location;
                  const hDx = hLoc.x - sLoc.x, hDy = hLoc.y - sLoc.y, hDz = hLoc.z - sLoc.z;
                  const hitDist = Math.sqrt(hDx * hDx + hDy * hDy + hDz * hDz);
                  if (hitDist < d - 2.5) {
                    if (this.canExplode(storm)) {
                      storm.dimension.createExplosion(hLoc, 5, {
                        breaksBlocks: true,
                        source: storm
                      });
                    }
                  }
                }
              }
            }
          }
          break;
        case this.ACTION_RAGE_LITE:
          this.alertness = 3.5;
          this.currentRotationBias = 0;
          try {
            storm.setDynamicProperty("rage_lite_active", true);
          } catch {
          }
          break;
      }
    } catch {
    }
  },
  // ----------------------------------------------------------------
  // SMART SKULLS
  // ----------------------------------------------------------------
  updateSmartSkulls(storm) {
    const c = this._cfg || this._refreshCfg();
    try {
      if (system18.currentTick % c.skullTickMod !== 0) return;
      const action = storm.getDynamicProperty("q_last_action") ?? 0;
      let homingStr = c.skullBaseHoming;
      if (action === this.ACTION_SIEGE) homingStr = c.skullSiegeHoming;
      this.runSkullLogic(storm, homingStr, c.skullSearchRadius);
    } catch {
    }
  },
  runSkullLogic(storm, homingStrength, searchRadius) {
    const skulls = storm.dimension.getEntities({
      type: "minecraft:wither_skull",
      location: storm.location,
      maxDistance: searchRadius
    });
    if (!skulls.length) return;
    const players = cache.players || [];
    if (!players.length) return;
    for (const skull of skulls) {
      if (!skull) continue;
      this.steerSkull(skull, players, homingStrength);
    }
  },
  steerSkull(skull, players, strength) {
    const skullPos = skull.location;
    const skullVel = skull.getVelocity();
    let nearest = null;
    let minDistSq = 999999;
    for (const p of players) {
      const d24 = this.distSq(skullPos, p.location);
      if (d24 < minDistSq) {
        minDistSq = d24;
        nearest = p;
      }
    }
    if (nearest && minDistSq < 3600) {
      const desired = this.norm(this.sub(nearest.location, skullPos));
      const currentDir = this.norm(skullVel);
      const steerX = (desired.x - currentDir.x) * strength;
      const steerY = (desired.y - currentDir.y) * strength;
      const steerZ = (desired.z - currentDir.z) * strength;
      try {
        const speed = Math.sqrt(
          skullVel.x * skullVel.x + skullVel.y * skullVel.y + skullVel.z * skullVel.z
        );
        if (speed > 0.1) {
          skull.applyImpulse({
            x: steerX * speed * 0.5,
            y: steerY * speed * 0.5,
            z: steerZ * speed * 0.5
          });
        }
      } catch {
      }
    }
  },
  // ----------------------------------------------------------------
  // STUCK HANDLING
  // ----------------------------------------------------------------
  checkStuck(storm, tick3) {
    const c = this._cfg || this._refreshCfg();
    if (tick3 - (storm.lastPosTick || 0) < c.stuckCheckInterval * 2) return;
    const lx = storm.getDynamicProperty("last_stuck_x") ?? storm.location.x;
    const lz = storm.getDynamicProperty("last_stuck_z") ?? storm.location.z;
    const dist = (storm.location.x - lx) ** 2 + (storm.location.z - lz) ** 2;
    if (dist < c.stuckMinDistSq) this.unstick(storm);
    storm.setDynamicProperty("last_stuck_x", storm.location.x);
    storm.setDynamicProperty("last_stuck_z", storm.location.z);
    storm.lastPosTick = tick3;
  },
  unstick(storm) {
    const c = this._cfg || this._refreshCfg();
    try {
      if (this.canExplode(storm)) {
        storm.dimension.createExplosion(
          storm.location,
          c.unstickExplosionRadius,
          {
            breaksBlocks: true,
            source: storm
          }
        );
      }
    } catch {
    }
  },
  // ----------------------------------------------------------------
  // UTILS
  // ----------------------------------------------------------------
  distSq(a, b3) {
    return (a.x - b3.x) ** 2 + (a.y - b3.y) ** 2 + (a.z - b3.z) ** 2;
  },
  sub(a, b3) {
    return { x: a.x - b3.x, y: a.y - b3.y, z: a.z - b3.z };
  },
  norm(v) {
    const l = Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z);
    return l === 0 ? { x: 0, y: 0, z: 0 } : { x: v.x / l, y: v.y / l, z: v.z / l };
  },
  // Returns numeric skin id if present, otherwise null
  getSkinId(entity) {
    try {
      const comp = entity.getComponent("minecraft:skin_id");
      if (!comp) return null;
      const v = comp.value ?? comp;
      return typeof v === "number" ? v : Number(v);
    } catch {
      return null;
    }
  },
  // Determine whether this entity is allowed to create explosions.
  canExplode(entity) {
    try {
      const tid = entity?.typeId ?? "";
      if (tid === "minecraft:ender_dragon" || tid === "decayed:wither_storm") {
        const sid = this.getSkinId(entity);
        if (sid === 2) return false;
      }
      try {
        if (tid === "decayed:commanded_wither") {
          const mark = entity.getComponent("minecraft:mark_variant")?.value ?? 0;
          if (!(mark > 15)) return false;
        }
      } catch {
      }
    } catch {
    }
    return true;
  },
  getNearestPlayer(entity) {
    const players = cache.players || [];
    if (!players.length) return null;
    let nearest = null;
    let min = 999999;
    for (const p of players) {
      const d = this.distSq(entity.location, p.location);
      if (d < min) {
        min = d;
        nearest = p;
      }
    }
    return nearest;
  }
};
world16.afterEvents.entityHurt.subscribe((ev) => {
  try {
    const { hurtEntity } = ev;
    if (!hurtEntity?.isValid) return;
    const tid = hurtEntity.typeId;
    const sid = StormAI.getSkinId(hurtEntity);
    const isHeadDragon = tid === "minecraft:ender_dragon" && sid === 10;
    const isStormHead2 = tid === "decayed:storm_head" || isHeadDragon;
    let mainStorm = null;
    if (isStormHead2) {
      mainStorm = nearestMainStorm(hurtEntity) || (cache.commandedWithers || [])[0] || null;
      if (mainStorm) {
        let fr = mainStorm.getDynamicProperty("storm_frustration") ?? 0;
        fr += 5;
        mainStorm.setDynamicProperty("storm_frustration", Math.min(50, fr));
        const ls = mainStorm.getDynamicProperty("q_last_state");
        const la = mainStorm.getDynamicProperty("q_last_action");
        if (ls !== void 0 && la !== void 0) {
          const key = `qtable_${ls}_${la}`;
          const q = mainStorm.getDynamicProperty(key) ?? 0;
          mainStorm.setDynamicProperty(key, q - 5);
        }
        mainStorm.setDynamicProperty("last_hit_tick", system18.currentTick);
      }
      return;
    }
    if (tid === "decayed:wither_storm" || tid === "minecraft:ender_dragon" || tid === "decayed:commanded_wither" && entityHasSheared(hurtEntity)) {
      mainStorm = hurtEntity;
    }
    if (mainStorm) mainStorm.setDynamicProperty("last_hit_tick", system18.currentTick);
  } catch {
  }
});
world16.afterEvents.entityHitEntity.subscribe((ev) => {
  try {
    let { damagingEntity, hitEntity } = ev;
    if (!damagingEntity) return;
    let proj = null;
    try {
      proj = damagingEntity.getComponent("minecraft:projectile");
    } catch {
    }
    if (!proj) {
      try {
        proj = damagingEntity.getComponent("projectile");
      } catch {
      }
    }
    if (proj?.owner) damagingEntity = proj.owner;
    if (damagingEntity?.isValid && (damagingEntity.typeId === "decayed:wither_storm" || damagingEntity.typeId === "minecraft:ender_dragon" || damagingEntity.typeId === "decayed:commanded_wither" && entityHasSheared(damagingEntity))) {
      if (hitEntity?.typeId === "minecraft:player") {
        let currentTotal = damagingEntity.getDynamicProperty("temp_damage_dealt") ?? 0;
        damagingEntity.setDynamicProperty(
          "temp_damage_dealt",
          currentTotal + 1
        );
      }
    }
  } catch {
  }
});
system18.runInterval(() => {
  const c = StormAI._refreshCfg();
  if (!c.enabled || !c.aura.enabled) return;
  const tick3 = system18.currentTick;
  if (tick3 % c.aura.tickInterval !== 0) return;
  const dims = ["overworld", "nether", "the_end"];
  for (const dn of dims) {
    let dim;
    try {
      dim = world16.getDimension(dn);
    } catch {
      continue;
    }
    let withers = [];
    try {
      withers = dim.getEntities({ type: "decayed:commanded_wither" });
    } catch {
      withers = [];
    }
    if (!withers.length) continue;
    const famEx = c.aura.excludeFamily;
    for (const w of withers) {
      if (!w?.isValid) continue;
      try {
        const v = w.getComponent("minecraft:variant")?.value ?? 0;
        if (c.aura.variantDisable >= 0 && v === c.aura.variantDisable) continue;
      } catch {
      }
      let radius = c.aura.baseRadius;
      try {
        const mark = w.getComponent("minecraft:mark_variant")?.value ?? 0;
        if (mark > c.aura.markStart)
          radius *= 1 + (mark - c.aura.markStart) * c.aura.markScale;
      } catch {
      }
      let ents = [];
      try {
        ents = dim.getEntities({ location: w.location, maxDistance: radius });
      } catch {
        ents = [];
      }
      for (const e of ents) {
        if (!e?.isValid || e.id === w.id) continue;
        if (famEx && hasFamily2(e, famEx)) continue;
        try {
          e.addEffect("wither", c.aura.duration, {
            amplifier: c.aura.amplifier,
            showParticles: false
          });
        } catch {
        }
      }
    }
  }
}, 5);
system18.afterEvents.scriptEventReceive.subscribe((event) => {
  if (event.id !== "decayed:lefty") return;
  const dimension = event.sourceEntity?.dimension ?? world16.getDimension("overworld");
  let ticksElapsed = 0;
  let ranZero = false;
  let ranOnePointThree = false;
  const intervalId = system18.runInterval(() => {
    ticksElapsed++;
    if (!ranZero && ticksElapsed >= 0) {
      ranZero = true;
      dimension.runCommand("/execute as @e[type=decayed:commanded_wither,c=1] at @s run tag @p add target").catch(() => {
      });
      dimension.runCommand("/tag @e[type=decayed:commanded_wither,c=1] add lefty").catch(() => {
      });
      dimension.runCommand("/playanimation @e[type=decayed:commanded_wither,c=1] animation.commanded.glide_left").catch(() => {
      });
      dimension.runCommand("/execute as @e[type=decayed:commanded_wither,c=1] at @s run playsound block.cluster_consume @a[r=25]").catch(() => {
      });
    }
    if (!ranOnePointThree && ticksElapsed >= 26) {
      ranOnePointThree = true;
      dimension.runCommand("/tag @e remove lefty").catch(() => {
      });
      dimension.runCommand("/tag @e remove target").catch(() => {
      });
    }
    if (ranZero && ranOnePointThree) {
      system18.clearRun(intervalId);
    }
  }, 1);
});
system18.afterEvents.scriptEventReceive.subscribe((event) => {
  if (event.id !== "decayed:righty") return;
  const dimension = event.sourceEntity?.dimension ?? world16.getDimension("overworld");
  let ticksElapsed = 0;
  let ranZero = false;
  let ranOnePointThree = false;
  const intervalId = system18.runInterval(() => {
    ticksElapsed++;
    if (!ranZero && ticksElapsed >= 0) {
      ranZero = true;
      dimension.runCommand("/execute as @e[type=decayed:commanded_wither,c=1] at @s run tag @p add target").catch(() => {
      });
      dimension.runCommand("/tag @e[type=decayed:commanded_wither,c=1] add righty").catch(() => {
      });
      dimension.runCommand("/playanimation @e[type=decayed:commanded_wither,c=1] animation.commanded.glide_right").catch(() => {
      });
      dimension.runCommand("/execute as @e[type=decayed:commanded_wither,c=1] at @s run playsound block.cluster_consume @a[r=25]").catch(() => {
      });
    }
    if (!ranOnePointThree && ticksElapsed >= 26) {
      ranOnePointThree = true;
      dimension.runCommand("/tag @e remove righty").catch(() => {
      });
      dimension.runCommand("/tag @e remove target").catch(() => {
      });
    }
    if (ranZero && ranOnePointThree) {
      system18.clearRun(intervalId);
    }
  }, 1);
});

// src/beam_functions/beam_loc.js
var getSkinId = (e) => {
  try {
    return e.getComponent("minecraft:skin_id")?.value ?? 0;
  } catch {
    return 0;
  }
};
var norm = (v) => {
  const m = Math.hypot(v.x, v.y, v.z) || 0;
  return !m || !Number.isFinite(m) ? { x: 0, y: 0, z: 1 } : { x: v.x / m, y: v.y / m, z: v.z / m };
};
var dirFromRot2 = (r) => {
  const yaw = (r?.y ?? 0) * Math.PI / 180, pitch = (r?.x ?? 0) * Math.PI / 180, cp = Math.cos(pitch), sp = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw);
  return norm({ x: -sy * cp, y: -sp, z: cy * cp });
};
var rotFromDir = (d) => {
  d = norm(d);
  const yaw = Math.atan2(-d.x, d.z) * 180 / Math.PI;
  const pitch = Math.asin(-Math.max(-1, Math.min(1, d.y))) * 180 / Math.PI;
  return { x: pitch, y: yaw };
};
var OFF_STORM_HEAD = { x: 0, y: 0, z: 0 };
var OFF_DRAGON10 = { x: 0, y: 0, z: 0 };
var AIM_STORM_HEAD = { yaw: 0, pitch: 0 };
var AIM_DRAGON10 = { yaw: 0, pitch: 10 };
var isStormHead = (e) => e?.typeId === "decayed:storm_head";
var isSkin10Dragon = (e) => e?.typeId === "minecraft:ender_dragon" && getSkinId(e) === 10;
function getBeamLoc(e) {
  const l = e.location;
  if (isStormHead(e)) return { x: l.x + OFF_STORM_HEAD.x, y: l.y + OFF_STORM_HEAD.y, z: l.z + OFF_STORM_HEAD.z };
  if (isSkin10Dragon(e)) return { x: l.x + OFF_DRAGON10.x, y: l.y + OFF_DRAGON10.y, z: l.z + OFF_DRAGON10.z };
  return l;
}
function getBeamDir(e) {
  let base = null;
  if (isStormHead(e) || isSkin10Dragon(e)) {
    try {
      base = dirFromRot2(e.getRotation?.());
    } catch {
    }
  }
  if (!base) {
    try {
      base = norm(e.getViewDirection());
    } catch {
      base = { x: 0, y: 0, z: 1 };
    }
  }
  const r = rotFromDir(base);
  const a = isSkin10Dragon(e) ? AIM_DRAGON10 : AIM_STORM_HEAD;
  return dirFromRot2({ x: r.x + (a?.pitch ?? 0), y: r.y + (a?.yaw ?? 0) });
}

// src/beam_functions/beam.js
var DEF2 = {
  shortTicks: 15,
  longTicks: 20,
  maxDistance: 130,
  tickInterval: 2,
  coneDeg: 9,
  baseRadius: 0.5,
  soundRadius: 40,
  coneRadiusScale: 0.6,
  pullMul: 0.9,
  raycastBack: 5,
  pullAggressive: 0.7,
  pullDefensive: 0.5,
  pullSiege: 0.4,
  siegeRadius: 2,
  cmdMinMark: 21,
  cmdMaxMark: 999
};
var IGNORED = /* @__PURE__ */ new Set([
  "minecraft:air",
  "minecraft:water",
  "minecraft:flowing_water",
  "minecraft:lava",
  "minecraft:flowing_lava",
  "minecraft:fire",
  "minecraft:bedrock",
  "minecraft:barrier",
  "minecraft:end_portal_frame"
]);
var BEAM_PULL_SLOW_TAGS = ["no_suck_slow"];
var BEAM_PULL_SLOW_TYPES = ["decayed:primed_formidibomb", "minecraft:player"];
var BEAM_PULL_SLOW_FACTOR = 0.6;
function beamEntitySlowFactor(ent) {
  if (!ent) return 1;
  try {
    for (const t of BEAM_PULL_SLOW_TAGS) if (t && ent.hasTag?.(t)) return BEAM_PULL_SLOW_FACTOR;
    for (const ty of BEAM_PULL_SLOW_TYPES) if (ty && ent.typeId === ty) return BEAM_PULL_SLOW_FACTOR;
  } catch {
  }
  return 1;
}
var MAX_PRECOMP_RADIUS = 8;
var SPHERE_OFFSETS = [];
for (let x = -MAX_PRECOMP_RADIUS; x <= MAX_PRECOMP_RADIUS; x++)
  for (let y = -MAX_PRECOMP_RADIUS; y <= MAX_PRECOMP_RADIUS; y++)
    for (let z = -MAX_PRECOMP_RADIUS; z <= MAX_PRECOMP_RADIUS; z++) {
      const d24 = x * x + y * y + z * z;
      if (d24 <= MAX_PRECOMP_RADIUS * MAX_PRECOMP_RADIUS) SPHERE_OFFSETS.push({ x, y, z, d2: d24 });
    }
SPHERE_OFFSETS.sort((a, b3) => a.d2 - b3.d2);
var targetedBlocks = /* @__PURE__ */ new Map();
var triggeredBeams = /* @__PURE__ */ new Set();
var beamActive = /* @__PURE__ */ new Map();
function markBeamActive(h, tick3) {
  if (!h || !h.isValid) return;
  const id = h.id, until = tick3 + 20;
  const rec = beamActive.get(id);
  if (rec) {
    rec.e = h;
    rec.until = until;
  } else beamActive.set(id, { e: h, until });
  try {
    if (!h.hasTag?.("ws_beam_active")) h.addTag("ws_beam_active");
  } catch {
  }
}
function cleanupBeamActive(tick3) {
  for (const [id, rec] of beamActive) {
    const e = rec.e;
    if (tick3 < rec.until && e?.isValid) continue;
    try {
      if (e?.isValid) e.removeTag("ws_beam_active");
    } catch {
    }
    beamActive.delete(id);
  }
}
var wasAllBlind = false;
var PULL_STICK_TICKS = 15;
var pulledByHead = /* @__PURE__ */ new Map();
var getPullMap = (hid) => {
  let m = pulledByHead.get(hid);
  if (!m) {
    m = /* @__PURE__ */ new Map();
    pulledByHead.set(hid, m);
  }
  return m;
};
var cleanupPulled = (tick3) => {
  for (const [hid, m] of pulledByHead) {
    for (const [eid, rec] of m) {
      if (tick3 < rec.until && rec.e?.isValid) continue;
      m.delete(eid);
    }
    if (!m.size) pulledByHead.delete(hid);
  }
};
var DEF_EXT = { maxClusterEntities: 1 };
var cfg2 = {
  shortTicks: DEF2.shortTicks,
  longTicks: DEF2.longTicks,
  maxDistance: DEF2.maxDistance,
  tickInterval: DEF2.tickInterval,
  coneDeg: DEF2.coneDeg,
  cosThreshold: Math.cos(DEF2.coneDeg * Math.PI / 180),
  baseRadius: DEF2.baseRadius,
  soundRadius: DEF2.soundRadius,
  soundRadiusSq: DEF2.soundRadius * DEF2.soundRadius,
  coneRadiusScale: DEF2.coneRadiusScale,
  pullMul: 1,
  raycastBack: 3,
  pullAggressive: DEF2.pullAggressive,
  pullDefensive: DEF2.pullDefensive,
  pullSiege: DEF2.pullSiege,
  siegeRadius: DEF2.siegeRadius,
  cmdMinMark: DEF2.cmdMinMark,
  cmdMaxMark: DEF2.cmdMaxMark,
  maxClusterEntities: DEF_EXT.maxClusterEntities,
  // max beams that actively apply physics to a single player
  maxActiveBeamsPerPlayer: 4
};
var clamp4 = (n3, a, b3) => n3 < a ? a : n3 > b3 ? b3 : n3;
var clampInt = (n3, a, b3) => Math.floor(clamp4(n3, a, b3));
var RESPAWN_IMMUNITY_TICKS = 40;
var playerRespawnTick = /* @__PURE__ */ new Map();
try {
  if (world17 && world17.afterEvents && world17.afterEvents.playerSpawn && typeof world17.afterEvents.playerSpawn.subscribe === "function") {
    world17.afterEvents.playerSpawn.subscribe((ev) => {
      try {
        playerRespawnTick.set(ev.player.id, system19.currentTick);
      } catch {
      }
    });
  }
} catch {
}
var beamCaptured = /* @__PURE__ */ new Map();
function reloadCfg() {
  cfg2.maxDistance = clampInt(Config.get("beam.max_distance", DEF2.maxDistance), 10, 140);
  cfg2.tickInterval = clampInt(Config.get("beam.tick_interval", DEF2.tickInterval), 1, 10);
  cfg2.coneDeg = clampInt(Config.get("beam.cone_deg", DEF2.coneDeg), 5, 60);
  cfg2.cosThreshold = Math.cos(cfg2.coneDeg * Math.PI / 180);
  AIM_STORM_HEAD.pitch = clamp4(Config.get("beam.raycast_pitch_storm_head", AIM_STORM_HEAD.pitch), -89, 89);
  AIM_STORM_HEAD.yaw = clamp4(Config.get("beam.raycast_yaw_storm_head", AIM_STORM_HEAD.yaw), -180, 180);
  AIM_DRAGON10.pitch = clamp4(Config.get("beam.raycast_pitch_dragon10", AIM_DRAGON10.pitch), -89, 89);
  AIM_DRAGON10.yaw = clamp4(Config.get("beam.raycast_yaw_dragon10", AIM_DRAGON10.yaw), -180, 180);
  cfg2.shortTicks = clampInt(Config.get("beam.short_ticks", DEF2.shortTicks), 1, 40);
  cfg2.longTicks = clampInt(Config.get("beam.long_ticks", DEF2.longTicks), 2, 80);
  if (cfg2.longTicks <= cfg2.shortTicks) cfg2.longTicks = cfg2.shortTicks + 1;
  cfg2.baseRadius = clampInt(Config.get("beam.base_radius", DEF2.baseRadius), 0, 6);
  cfg2.coneRadiusScale = clamp4(Config.get("beam.cone_radius_scale", DEF2.coneRadiusScale), 0, 2);
  cfg2.pullMul = clamp4(Config.get("beam.pull_mul", cfg2.pullMul ?? 1), 0.05, 5);
  cfg2.raycastBack = clamp4(Config.get("beam.raycast_back", cfg2.raycastBack ?? 3), 0, 16);
  cfg2.soundRadius = clampInt(Config.get("beam.sound_radius", DEF2.soundRadius), 1, 200);
  cfg2.soundRadiusSq = cfg2.soundRadius * cfg2.soundRadius;
  cfg2.pullAggressive = clamp4(Config.get("beam.pull_aggressive", DEF2.pullAggressive), 0.05, 2);
  cfg2.pullDefensive = clamp4(Config.get("beam.pull_defensive", DEF2.pullDefensive), -2, -0.05);
  cfg2.pullSiege = clamp4(Config.get("beam.pull_siege", DEF2.pullSiege), 0.05, 2);
  cfg2.siegeRadius = clampInt(Config.get("beam.siege_radius", DEF2.siegeRadius), 1, 10);
  cfg2.maxClusterEntities = clampInt(Config.get("beam.max_cluster_entities", DEF_EXT.maxClusterEntities), 1, 120);
  cfg2.cmdMinMark = clampInt(Config.get("beam.cmd_min_mark", DEF2.cmdMinMark), 0, 999);
  cfg2.cmdMaxMark = clampInt(Config.get("beam.cmd_max_mark", DEF2.cmdMaxMark), 0, 999);
  if (cfg2.cmdMaxMark < cfg2.cmdMinMark) cfg2.cmdMaxMark = cfg2.cmdMinMark;
}
reloadCfg();
system19.runInterval(reloadCfg, 40);
var cachedPlayers = [];
var PLAYER_CACHE_TICKS = 5;
var lastPlayerCacheTick = 0;
var isUnloaded = (e) => !!e && (e.name === "LocationInUnloadedChunkError" || (e.toString?.() ?? "").includes("LocationInUnloadedChunkError"));
function hashId2(id) {
  let h = 0;
  for (let i3 = 0; i3 < id.length; i3++) h = h * 31 + id.charCodeAt(i3) | 0;
  return h >>> 0;
}
var dot2 = (a, b3) => a.x * b3.x + a.y * b3.y + a.z * b3.z;
function rayClosest(origin, dir, pos, minT, maxT, prevT = null) {
  const v = { x: pos.x - origin.x, y: pos.y - origin.y, z: pos.z - origin.z };
  let t = dot2(v, dir);
  if (prevT != null) t = 0.85 * t + 0.15 * prevT;
  if (t < minT) t = minT;
  else if (t > maxT) t = maxT;
  return { t, p: { x: origin.x + dir.x * t, y: origin.y + dir.y * t, z: origin.z + dir.z * t } };
}
function isBeamDisabled(head) {
  try {
    if (!head || !head.isValid) return true;
    if (head.hasComponent && head.hasComponent("minecraft:is_sheared")) return true;
    if (head.hasTag && head.hasTag("disabled_beam")) return true;
  } catch {
  }
  return false;
}
function closestPointOnSegment(p, a, b3) {
  const abx = b3.x - a.x, aby = b3.y - a.y, abz = b3.z - a.z;
  const apx = p.x - a.x, apy = p.y - a.y, apz = p.z - a.z;
  const abLenSq = abx * abx + aby * aby + abz * abz || 1e-6;
  const dot3 = apx * abx + apy * aby + apz * abz;
  const t = Math.max(0, Math.min(1, dot3 / abLenSq));
  return { x: a.x + abx * t, y: a.y + aby * t, z: a.z + abz * t };
}
function hasLineOfSight(player, targetVec, dimension) {
  try {
    let origin;
    if (typeof player.getHeadLocation === "function") {
      origin = player.getHeadLocation();
    } else {
      const pl = player.location;
      origin = { x: pl.x, y: pl.y + 1.6, z: pl.z };
    }
    const dx = targetVec.x - origin.x;
    const dy = targetVec.y - origin.y;
    const dz = targetVec.z - origin.z;
    const length = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (length < 0.01) return true;
    const stepSize = 0.5;
    const steps = Math.floor(length / stepSize);
    const dir = { x: dx / length, y: dy / length, z: dz / length };
    let solidHits = 0;
    for (let i3 = 1; i3 < steps; i3++) {
      const px = origin.x + dir.x * (i3 * stepSize);
      const py = origin.y + dir.y * (i3 * stepSize);
      const pz = origin.z + dir.z * (i3 * stepSize);
      const block = dimension.getBlock({ x: Math.floor(px), y: Math.floor(py), z: Math.floor(pz) });
      if (!block) continue;
      if (block.isSolid) {
        solidHits++;
        if (solidHits >= 3) {
          return false;
        }
      } else {
        solidHits = 0;
      }
    }
    return true;
  } catch {
    return true;
  }
}
function ungluePlayer(playerId) {
  try {
    for (const [hid, m] of pulledByHead) {
      if (m && m.has(playerId)) {
        m.delete(playerId);
      }
      if (m && !m.size) pulledByHead.delete(hid);
    }
  } catch {
  }
}
function pullToRay(ent, rayOrigin, dir, headLoc, maxD, strength, prevT) {
  const l = ent.location, c = rayClosest(rayOrigin, dir, l, 1.2, maxD, prevT);
  let s = strength;
  try {
    s *= beamEntitySlowFactor(ent);
  } catch {
  }
  const px = c.p.x - l.x, py = c.p.y - l.y, pz = c.p.z - l.z;
  const pd = Math.hypot(px, py, pz) || 1e-6;
  const hx = headLoc.x - l.x, hy = headLoc.y - l.y, hz = headLoc.z - l.z;
  const hd = Math.hypot(hx, hy, hz) || 1e-6;
  const isP = ent.typeId === "minecraft:player";
  const spring = isP ? 0.82 : 0.45;
  const maxPerp = isP ? 1.6 : 1;
  const yBoost = isP ? 2.1 : 1.35;
  const reel = isP ? 0.42 : 1.05;
  const headMul = isP ? 0.36 : 0.55;
  const headLift = isP ? 1.25 : 1.2;
  const perpSp = Math.min(maxPerp, pd * spring) * s;
  const vx = px / pd * perpSp - dir.x * s * reel + hx / hd * s * headMul;
  const vy = py / pd * perpSp * yBoost - dir.y * s * reel + hy / hd * s * headMul * headLift;
  const vz = pz / pd * perpSp - dir.z * s * reel + hz / hd * s * headMul;
  let cv = { x: 0, y: 0, z: 0 };
  try {
    cv = ent.getVelocity?.() ?? cv;
  } catch {
  }
  const gain = isP ? 0.52 : 0.55;
  let imp = { x: (vx - cv.x) * gain, y: (vy - cv.y) * gain, z: (vz - cv.z) * gain };
  const maxI = isP ? 0.55 : 0.85;
  const im = Math.hypot(imp.x, imp.y, imp.z) || 0;
  if (im > maxI) {
    const k = maxI / im;
    imp.x *= k;
    imp.y *= k;
    imp.z *= k;
  }
  try {
    ent.applyImpulse(imp);
  } catch {
  }
  return c.t;
}
function computePullImpulse(ent, rayOrigin, dir, headLoc, maxD, strength, prevT) {
  const l = ent.location;
  const c = rayClosest(rayOrigin, dir, l, 1.2, maxD, prevT);
  let s = strength;
  try {
    s *= beamEntitySlowFactor(ent);
  } catch {
  }
  const px = c.p.x - l.x, py = c.p.y - l.y, pz = c.p.z - l.z;
  const pd = Math.hypot(px, py, pz) || 1e-6;
  const hx = headLoc.x - l.x, hy = headLoc.y - l.y, hz = headLoc.z - l.z;
  const hd = Math.hypot(hx, hy, hz) || 1e-6;
  const isP = ent.typeId === "minecraft:player";
  const spring = isP ? 0.28 : 0.78;
  const maxPerp = isP ? 0.55 : 1.35;
  const yBoost = isP ? 1.15 : 1.65;
  const reel = isP ? 0.85 : 0.36;
  const headMul = isP ? 0.55 : 0.4;
  const headLift = isP ? 1.15 : 1.45;
  const perpSp = Math.min(maxPerp, pd * spring) * s;
  const vx = px / pd * perpSp - dir.x * s * reel + hx / hd * s * headMul;
  const vy = py / pd * perpSp * yBoost - dir.y * s * reel + hy / hd * s * headMul * headLift;
  const vz = pz / pd * perpSp - dir.z * s * reel + hz / hd * s * headMul;
  let cv = { x: 0, y: 0, z: 0 };
  try {
    cv = ent.getVelocity?.() ?? cv;
  } catch {
  }
  const gain = isP ? 0.25 : 0.64;
  let imp = { x: (vx - cv.x) * gain, y: (vy - cv.y) * gain, z: (vz - cv.z) * gain };
  const maxI = isP ? 1.35 : 1.6;
  const im = Math.hypot(imp.x, imp.y, imp.z) || 0;
  if (im > maxI) {
    const k = maxI / im;
    imp.x *= k;
    imp.y *= k;
    imp.z *= k;
  }
  return { imp, t: c.t };
}
function runVortex(dimension, center, vortexRate, vortexRadius, focusTarget = null) {
  for (let i3 = 0; i3 < vortexRate; i3++) {
    let bestCand = null;
    let bestY = -999;
    for (let k = 0; k < 2; k++) {
      let tx, tz;
      if (focusTarget && Math.random() < 0.5) {
        const ang = Math.random() * Math.PI * 2;
        const r = Math.random() * 8;
        tx = focusTarget.x + Math.cos(ang) * r;
        tz = focusTarget.z + Math.sin(ang) * r;
      } else {
        const ang = Math.random() * Math.PI * 2;
        const r = Math.random() * Math.random() * vortexRadius;
        tx = center.x + Math.cos(ang) * r;
        tz = center.z + Math.sin(ang) * r;
      }
      const rayStart = { x: tx, y: center.y + 20, z: tz };
      const rayDir = { x: 0, y: -1, z: 0 };
      try {
        const hit = dimension.getBlockFromRay(rayStart, rayDir, {
          maxDistance: 60,
          includeLiquidBlocks: false,
          includePassableBlocks: false
        });
        if (hit && hit.block && !IGNORED.has(hit.block.typeId)) {
          if (hit.block.location.y > bestY) {
            bestY = hit.block.location.y;
            bestCand = hit.block;
          }
        }
      } catch {
      }
    }
    if (bestCand) {
      const blk = bestCand;
      const typeId = blk.typeId;
      const bLoc = blk.location;
      try {
        blk.setType("minecraft:air");
        if (Math.random() < 0.15) {
          createDisplayEntity(dimension, { x: bLoc.x + 0.5, y: bLoc.y + 0.5, z: bLoc.z + 0.5 }, typeId);
        }
      } catch {
      }
    }
  }
}
system19.runInterval(() => {
  const tick3 = system19.currentTick;
  if (tick3 - lastPlayerCacheTick >= PLAYER_CACHE_TICKS) {
    try {
      cachedPlayers = world17.getAllPlayers();
    } catch {
      cachedPlayers = [];
    }
    lastPlayerCacheTick = tick3;
  }
  const players = cache.players || cachedPlayers || world17.getPlayers();
  const stormHeads = [...cache.stormHeads ?? []];
  const ds = cache.dragons ?? [], dl = ds?.flat ? ds.flat() : [].concat(...ds);
  for (const d of dl) if (d?.isValid && isSkin10Dragon(d)) stormHeads.push(d);
  if (!stormHeads.length) return;
  cleanupBeamActive(tick3);
  cleanupPulled(tick3);
  if (tick3 % 200 === 0) {
    if (targetedBlocks.size > 512) targetedBlocks.clear();
    if (triggeredBeams.size > 512) triggeredBeams.clear();
  }
  const mainHeads = stormHeads.filter((h) => h.typeId === "decayed:storm_head");
  if (mainHeads.length > 0) {
    const headsByDim = /* @__PURE__ */ new Map();
    for (const h of mainHeads) {
      if (!h.isValid) continue;
      const dimId = h.dimension.id;
      if (!headsByDim.has(dimId)) headsByDim.set(dimId, []);
      headsByDim.get(dimId).push(h);
    }
    for (const [dimId, heads] of headsByDim) {
      const allBlind = heads.every((h) => h.hasComponent("minecraft:is_sheared"));
      const dimension = heads[0].dimension;
      let isRageLite = false;
      let mainStorm = null;
      if (cache.dragons) {
        mainStorm = cache.dragons.find((d) => d.isValid && d.dimension.id === dimId);
      }
      if (mainStorm) {
        try {
          isRageLite = mainStorm.getDynamicProperty("rage_lite_active") === true;
        } catch {
        }
      }
      if (allBlind || isRageLite) {
        if (allBlind && !wasAllBlind) {
          wasAllBlind = true;
          for (const p of world17.getAllPlayers()) {
            try {
              p.playSound("mob.wither_storm.evolve_important");
            } catch {
            }
          }
        } else if (!allBlind) {
          wasAllBlind = false;
        }
        let center = mainStorm ? mainStorm.location : null;
        if (!center) {
          let sx = 0, sy = 0, sz = 0;
          for (const h of heads) {
            const l = h.location;
            sx += l.x;
            sy += l.y;
            sz += l.z;
          }
          center = { x: sx / heads.length, y: sy / heads.length, z: sz / heads.length };
        }
        if (center) {
          const vRate = allBlind ? 8 : 4;
          const vRad = allBlind ? 40 : 30;
          let focusTarget = null;
          let pCount = 0;
          let accX = 0, accZ = 0;
          for (const p of players) {
            if (!p || !p.isValid || p.dimension.id !== dimId) continue;
            const pl = p.location;
            const dx = pl.x - center.x;
            const dz = pl.z - center.z;
            if (dx * dx + dz * dz < vRad * vRad) {
              accX += pl.x;
              accZ += pl.z;
              pCount++;
            }
          }
          if (pCount > 0) {
            focusTarget = { x: accX / pCount, y: center.y, z: accZ / pCount };
          }
          runVortex(dimension, center, vRate, vRad, focusTarget);
        }
      } else {
        wasAllBlind = false;
      }
    }
  }
  let BEAM_THROTTLE = stormHeads.length > 3 ? 3 : 1;
  if (stormHeads.length > 8) {
    BEAM_THROTTLE = Math.max(BEAM_THROTTLE, 3);
  }
  for (const head of stormHeads) {
    if (!head?.isValid) continue;
    if (head.hasComponent && head.hasComponent("minecraft:is_sheared")) {
      const id = head.id;
      try {
        targetedBlocks.delete(id);
      } catch {
      }
      try {
        triggeredBeams.delete(id);
      } catch {
      }
      try {
        beamActive.delete(id);
      } catch {
      }
      try {
        pulledByHead.delete(id);
      } catch {
      }
      continue;
    }
  }
  const activeBeams = [];
  for (const head of stormHeads) {
    if (!head || !head.isValid) continue;
    try {
      if (head.hasComponent && head.hasComponent("minecraft:is_sheared")) {
        try {
          targetedBlocks.delete(head.id);
        } catch {
        }
        try {
          triggeredBeams.delete(head.id);
        } catch {
        }
        try {
          pulledByHead.delete(head.id);
        } catch {
        }
        continue;
      }
      const beamLoc = getBeamLoc(head);
      const view = getBeamDir(head);
      const dim = head.dimension;
      const back = cfg2.raycastBack || 0;
      const rayOrigin = back ? { x: beamLoc.x - view.x * back, y: beamLoc.y - view.y * back, z: beamLoc.z - view.z * back } : beamLoc;
      let pullStrength = cfg2.pullAggressive;
      const ai = head.getDynamicProperty("q_last_action") ?? 0;
      const fr = head.getDynamicProperty("storm_frustration") ?? 0;
      if (ai === 0) pullStrength = cfg2.pullAggressive;
      else if (ai === 1) pullStrength = cfg2.pullDefensive;
      else if (ai === 2) pullStrength = cfg2.pullSiege;
      pullStrength += fr * 0.05;
      pullStrength *= cfg2.pullMul;
      const end = { x: rayOrigin.x + view.x * cfg2.maxDistance, y: rayOrigin.y + view.y * cfg2.maxDistance, z: rayOrigin.z + view.z * cfg2.maxDistance };
      activeBeams.push({ id: head.id, head, origin: beamLoc, rayOrigin, view, start: rayOrigin, end, dimId: dim.id, pullStrength, radiusSq: cfg2.maxDistance * cfg2.maxDistance });
    } catch {
    }
  }
  const throttle = 1;
  if (activeBeams.length > 0 && system19.currentTick % throttle === 0) {
    const MAX_ACTIVE = cfg2.maxActiveBeamsPerPlayer || 4;
    const playersList = cachedPlayers || world17.getAllPlayers();
    for (const p of playersList) {
      if (!p || !p.isValid) continue;
      try {
        const gm = p.getGameMode?.();
        if (gm === GameMode3.creative) continue;
        if (gm === GameMode3.spectator) continue;
      } catch {
      }
      try {
        if (p.isFlying) continue;
      } catch {
      }
      try {
        const spawnTick = playerRespawnTick.get(p.id);
        if (spawnTick && system19.currentTick - spawnTick < RESPAWN_IMMUNITY_TICKS) continue;
      } catch {
      }
      try {
        const pdim = p.dimension?.id;
        const ploc = p.location;
        if (!ploc) continue;
        const validBeams = activeBeams.filter((b3) => b3.dimId === pdim && b3.head?.isValid && !isBeamDisabled(b3.head));
        if (!validBeams.length) {
          ungluePlayer(p.id);
          continue;
        }
        let nearby = [];
        for (const b3 of validBeams) {
          const closest = closestPointOnSegment(ploc, b3.start, b3.end);
          const dx = ploc.x - closest.x, dy = ploc.y - closest.y, dz = ploc.z - closest.z;
          const d24 = dx * dx + dy * dy + dz * dz;
          const CAPTURE_RADIUS = 3;
          const RELEASE_RADIUS = 5;
          const existing = beamCaptured.get(p.id);
          if (existing === b3.id) {
            if (d24 > RELEASE_RADIUS * RELEASE_RADIUS) {
              beamCaptured.delete(p.id);
              continue;
            }
          } else {
            if (d24 > CAPTURE_RADIUS * CAPTURE_RADIUS) continue;
            beamCaptured.set(p.id, b3.id);
          }
          try {
            const blk = p.dimension.getBlock(p.location);
            if (blk && blk.typeId && blk.typeId !== "minecraft:air") continue;
          } catch {
          }
          try {
            if (!hasLineOfSight(p, closest, p.dimension)) continue;
          } catch {
          }
          nearby.push({ beam: b3, d2: d24 });
        }
        if (!nearby.length) continue;
        nearby.sort((a, b3) => a.d2 - b3.d2);
        const slice = nearby.slice(0, MAX_ACTIVE);
        let totalImp = { x: 0, y: 0, z: 0 };
        let any = false;
        for (const it of slice) {
          const b3 = it.beam;
          const m = getPullMap(b3.id);
          const rec = m.get(p.id);
          if (isBeamDisabled(b3.head)) {
            ungluePlayer(p.id);
            continue;
          }
          const res = computePullImpulse(p, b3.rayOrigin, b3.view, b3.origin, cfg2.maxDistance, b3.pullStrength, rec?.t ?? null);
          if (!res) continue;
          totalImp.x += res.imp.x;
          totalImp.y += res.imp.y;
          totalImp.z += res.imp.z;
          m.set(p.id, { e: p, until: system19.currentTick + PULL_STICK_TICKS, t: res.t });
          any = true;
        }
        if (any) {
          try {
            const mag = Math.hypot(totalImp.x, totalImp.y, totalImp.z) || 0;
            const maxTotal = 1.2;
            if (mag > maxTotal) {
              const k = maxTotal / mag;
              totalImp.x *= k;
              totalImp.y *= k;
              totalImp.z *= k;
            }
          } catch {
          }
          try {
            p.applyImpulse(totalImp);
          } catch {
          }
          for (const it of slice) markBeamActive(it.beam.head, system19.currentTick);
        }
      } catch {
      }
    }
  }
  for (const head of stormHeads) {
    if (!head || !head.isValid) continue;
    const id = head.id;
    const ti = cfg2.tickInterval;
    const baseScheduled = ti <= 1 || (tick3 + hashId2(id) % ti) % ti === 0;
    const heavyScheduled = baseScheduled && tick3 % BEAM_THROTTLE === 0;
    const scheduled = baseScheduled;
    try {
      const isCmd = head.typeId === "decayed:commanded_wither";
      if (isCmd) {
        let mark = 0;
        try {
          mark = head.getComponent("minecraft:mark_variant")?.value ?? 0;
        } catch {
        }
        if (mark < cfg2.cmdMinMark || mark > cfg2.cmdMaxMark) {
          targetedBlocks.delete(id);
          triggeredBeams.delete(id);
          continue;
        }
      }
      if (head.hasComponent("minecraft:is_sheared") || isCmd && head.hasTag("disabled_beam")) {
        targetedBlocks.delete(id);
        triggeredBeams.delete(id);
        continue;
      }
      const isD = isSkin10Dragon(head);
      const beamLoc = getBeamLoc(head);
      const view = getBeamDir(head);
      const dim = head.dimension;
      const back = cfg2.raycastBack || 0;
      const rayOrigin = back ? { x: beamLoc.x - view.x * back, y: beamLoc.y - view.y * back, z: beamLoc.z - view.z * back } : beamLoc;
      const ai = head.getDynamicProperty("q_last_action") ?? 0;
      const fr = head.getDynamicProperty("storm_frustration") ?? 0;
      let pullStrength = 0.4;
      let destroyRadius = Math.max(3, cfg2.baseRadius);
      if (ai === 0) pullStrength = cfg2.pullAggressive;
      else if (ai === 1) pullStrength = cfg2.pullDefensive;
      else if (ai === 2) {
        pullStrength = cfg2.pullSiege;
        destroyRadius = cfg2.siegeRadius;
      }
      pullStrength += fr * 0.05;
      pullStrength *= cfg2.pullMul;
      let nearby = [];
      if (heavyScheduled) {
        let hasNearbyPlayer = false;
        try {
          const maxD2 = cfg2.maxDistance * cfg2.maxDistance;
          for (const p of players) {
            if (!p || !p.isValid || p.dimension.id !== dim.id) continue;
            const pl = p.location;
            const dx = pl.x - rayOrigin.x, dz = pl.z - rayOrigin.z;
            if (dx * dx + dz * dz <= maxD2) {
              hasNearbyPlayer = true;
              break;
            }
          }
        } catch {
        }
        if (hasNearbyPlayer) {
          try {
            nearby = dim.getEntities({ location: rayOrigin, maxDistance: cfg2.maxDistance });
          } catch {
            nearby = [];
          }
        } else nearby = [];
      } else nearby = [];
      let didPull = false;
      const pulledTick = scheduled ? /* @__PURE__ */ new Set() : null;
      for (const e of nearby) {
        if (!e || !e.isValid) continue;
        try {
          if (e.hasComponent("projectile")) continue;
        } catch {
        }
        const tid = e.typeId;
        if (tid === "minecraft:ender_dragon" || tid === "decayed:storm_head" || tid === "decayed:commanded_wither" || tid === "minecraft:enderman" || tid === "minecraft:falling_block" || tid === "minecraft:item" || tid === "minecraft:display") continue;
        if (tid === "decayed:cluster") {
          try {
            if (!e.getComponent("minecraft:is_sheared")) continue;
          } catch {
            continue;
          }
        }
        const el = e.location;
        const dx = el.x - rayOrigin.x, dy = el.y - rayOrigin.y, dz = el.z - rayOrigin.z;
        const mag = Math.hypot(dx, dy, dz);
        if (!mag) continue;
        const dot3 = (dx * view.x + dy * view.y + dz * view.z) / mag;
        if (dot3 <= cfg2.cosThreshold) continue;
        const proj = dot3 * mag;
        const lateral = Math.sqrt(Math.max(0, mag * mag - proj * proj));
        const maxLateral = cfg2.baseRadius + Math.tan(cfg2.coneDeg * Math.PI / 180) * mag * (cfg2.coneRadiusScale ?? 0.6);
        if (lateral > maxLateral) continue;
        if (tid === "minecraft:player") continue;
        const m2 = getPullMap(id);
        const rec = m2.get(e.id);
        const newT = pullToRay(e, rayOrigin, view, beamLoc, cfg2.maxDistance, pullStrength, rec?.t ?? null);
        m2.set(e.id, { e, until: tick3 + PULL_STICK_TICKS, t: newT });
        pulledTick && pulledTick.add(e.id);
        didPull = true;
      }
      if (didPull) markBeamActive(head, tick3);
      const m = pulledByHead.get(id);
      if (m) {
        for (const [eid, rec] of m) {
          const e = rec.e;
          if (!e?.isValid) {
            m.delete(eid);
            continue;
          }
          if (e.typeId === "minecraft:player") {
            m.delete(eid);
            continue;
          }
          if (tick3 >= rec.until) {
            m.delete(eid);
            continue;
          }
          if (e.dimension.id !== dim.id) {
            m.delete(eid);
            continue;
          }
          const el = e.location;
          const dx = el.x - rayOrigin.x;
          const dy = el.y - rayOrigin.y;
          const dz = el.z - rayOrigin.z;
          const proj = dx * view.x + dy * view.y + dz * view.z;
          if (proj < 0 || proj > cfg2.maxDistance) {
            m.delete(eid);
            continue;
          }
          const closest = {
            x: rayOrigin.x + view.x * proj,
            y: rayOrigin.y + view.y * proj,
            z: rayOrigin.z + view.z * proj
          };
          const offX = el.x - closest.x;
          const offY = el.y - closest.y;
          const offZ = el.z - closest.z;
          const distToBeam = Math.hypot(offX, offY, offZ);
          if (distToBeam > 3) {
            m.delete(eid);
            continue;
          }
          rec.t = pullToRay(e, rayOrigin, view, beamLoc, cfg2.maxDistance, pullStrength * 0.6, rec.t);
          rec.until = tick3 + PULL_STICK_TICKS;
        }
        if (!m.size) pulledByHead.delete(id);
      }
      if (!scheduled) continue;
      let hit = null;
      try {
        hit = dim.getBlockFromRay(rayOrigin, view, { maxDistance: cfg2.maxDistance });
      } catch (e) {
        if (isUnloaded(e)) {
          targetedBlocks.delete(id);
          continue;
        }
      }
      const block = hit?.block;
      if (hit && !triggeredBeams.has(id)) {
        triggeredBeams.add(id);
        for (const p of players) {
          if (!p || !p.isValid) continue;
          const pl = p.location, ddx = pl.x - beamLoc.x, ddy = pl.y - beamLoc.y, ddz = pl.z - beamLoc.z;
          if (ddx * ddx + ddy * ddy + ddz * ddz < cfg2.soundRadiusSq) {
            try {
              p.playSound("mob.wither_storm.tractor_beam.activate", { location: beamLoc, volume: 1, pitch: 1 });
            } catch {
            }
          }
        }
        system19.runTimeout(() => triggeredBeams.delete(id), 80);
      }
      let blockPos = null;
      if (block && !IGNORED.has(block.typeId)) {
        try {
          const l = block.location;
          blockPos = { x: l.x, y: l.y, z: l.z };
        } catch (e) {
          if (isUnloaded(e)) {
            targetedBlocks.delete(id);
            continue;
          }
        }
      }
      if (!blockPos) {
        targetedBlocks.delete(id);
        continue;
      }
      const track = targetedBlocks.get(id);
      let newDuration = 1, newOffsetIndex = 0;
      if (ai === StormAI.ACTION_SIEGE || ai === StormAI.ACTION_AGGRESSIVE) newDuration = cfg2.shortTicks + 1;
      if (track) {
        const dx = track.pos.x - blockPos.x, dy = track.pos.y - blockPos.y, dz = track.pos.z - blockPos.z;
        const d24 = dx * dx + dy * dy + dz * dz;
        if (d24 <= 100 || ai === StormAI.ACTION_SIEGE) {
          newDuration = Math.min(track.duration + 1, cfg2.longTicks + 5);
          newOffsetIndex = track.offsetIndex;
        }
      }
      targetedBlocks.set(id, { pos: blockPos, duration: newDuration, offsetIndex: newOffsetIndex });
      const cur = targetedBlocks.get(id);
      const duration = cur.duration;
      let rate = 0;
      if (ai === StormAI.ACTION_AGGRESSIVE) rate = 60;
      else if (ai === StormAI.ACTION_DEFENSIVE) rate = 10;
      else if (ai === StormAI.ACTION_SIEGE) rate = 120;
      rate += fr * 10;
      if (duration >= cfg2.shortTicks) {
        let leader = null, leaderRel = null, processed = 0;
        const actualR = ai === StormAI.ACTION_SIEGE ? destroyRadius + 2 : destroyRadius + 1;
        const actualR2 = actualR * actualR;
        let idx = cur.offsetIndex;
        while (idx < SPHERE_OFFSETS.length && processed < rate) {
          const off = SPHERE_OFFSETS[idx++];
          if (off.d2 > actualR2) continue;
          const tp = { x: blockPos.x + off.x, y: blockPos.y + off.y, z: blockPos.z + off.z };
          try {
            const blk = dim.getBlock(tp);
            if (!blk || IGNORED.has(blk.typeId)) continue;
            const typeId = blk.typeId;
            blk.setType("minecraft:air");
            if (processed < cfg2.maxClusterEntities) {
              const ent = createDisplayEntity(dim, { x: tp.x + 0.5, y: tp.y + 0.5, z: tp.z + 0.5 }, typeId);
              if (!leader) {
                leader = ent;
                leaderRel = { x: off.x, y: off.y, z: off.z };
              } else if (ent?.id) {
                ent.addTag("cluster_child");
                clusterHierarchy.set(ent.id, { leader, offset: { x: off.x - leaderRel.x, y: off.y - leaderRel.y, z: off.z - leaderRel.z } });
              }
            }
            processed++;
          } catch (e) {
            if (!isUnloaded(e)) {
            }
          }
        }
        cur.offsetIndex = idx;
      } else if (duration === cfg2.shortTicks) {
        try {
          const blk = dim.getBlock(blockPos);
          if (blk && !IGNORED.has(blk.typeId)) {
            const typeId = blk.typeId;
            blk.setType("minecraft:air");
            createDisplayEntity(dim, { x: blockPos.x + 0.5, y: blockPos.y + 0.5, z: blockPos.z + 0.5 }, typeId);
          }
        } catch (e) {
          if (isUnloaded(e)) targetedBlocks.delete(id);
        }
      }
    } catch (e) {
      if (isUnloaded(e)) {
        targetedBlocks.delete(id);
        triggeredBeams.delete(id);
      }
    }
  }
}, 1);

// src/beam_functions/beam_debug.js
import { world as world18, system as system20 } from "@minecraft/server";
var LINE = "decayed:raycast";
var HIT = "minecraft:basic_flame_particle";
var DIM_IDS = ["overworld", "nether", "the_end"];
var DEG = Math.PI / 180;
var cfg3 = { maxDistance: 130, step: 2, raycastBack: 5, cmdPitch: 15, cmdYOffset: 4, cmdForward: 0, cmdBack: 0, cmdStep: 3 };
var clamp5 = (n3, a, b3) => n3 < a ? a : n3 > b3 ? b3 : n3;
var clampi2 = (n3, a, b3) => Math.floor(clamp5(n3, a, b3));
var isValid3 = (e) => !!e?.isValid;
var hash2 = (s) => {
  let h = 0;
  for (let i3 = 0; i3 < s.length; i3++) h = h * 31 + s.charCodeAt(i3) | 0;
  return h >>> 0;
};
var norm2 = (v) => {
  const m = Math.hypot(v.x, v.y, v.z) || 0;
  return m ? { x: v.x / m, y: v.y / m, z: v.z / m } : { x: 0, y: 0, z: 1 };
};
var dirFromRot3 = (r) => {
  const yaw = (r?.y ?? 0) * DEG, pitch = (r?.x ?? 0) * DEG, cp = Math.cos(pitch), sp = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw);
  return norm2({ x: -sy * cp, y: -sp, z: cy * cp });
};
function reload2() {
  cfg3.maxDistance = clampi2(Config.get("beam.max_distance", cfg3.maxDistance), 10, 140);
  cfg3.step = clampi2(Config.get("beam.debug_step", cfg3.step), 1, 12);
  cfg3.raycastBack = clamp5(Config.get("beam.raycast_back", cfg3.raycastBack), 0, 16);
  cfg3.cmdPitch = clamp5(Config.get("beam.cmd_pitch", cfg3.cmdPitch), -89, 89);
  cfg3.cmdYOffset = clamp5(Config.get("beam.cmd_y_offset", cfg3.cmdYOffset), -32, 32);
  cfg3.cmdForward = clamp5(Config.get("beam.cmd_forward", cfg3.cmdForward), -32, 32);
  cfg3.cmdBack = clamp5(Config.get("beam.cmd_back", cfg3.cmdBack), -32, 32);
  cfg3.cmdStep = clampi2(Config.get("beam.cmd_debug_step", cfg3.cmdStep), 1, 24);
  AIM_STORM_HEAD.pitch = clamp5(Config.get("beam.raycast_pitch_storm_head", AIM_STORM_HEAD.pitch), -89, 89);
  AIM_STORM_HEAD.yaw = clamp5(Config.get("beam.raycast_yaw_storm_head", AIM_STORM_HEAD.yaw), -180, 180);
  AIM_DRAGON10.pitch = clamp5(Config.get("beam.raycast_pitch_dragon10", AIM_DRAGON10.pitch), -89, 89);
  AIM_DRAGON10.yaw = clamp5(Config.get("beam.raycast_yaw_dragon10", AIM_DRAGON10.yaw), -180, 180);
}
reload2();
system20.runInterval(reload2, 40);
function drawLine(dim, start2, dir, dist, step) {
  for (let d = 0; d <= dist; d += step) {
    try {
      dim.spawnParticle(LINE, { x: start2.x + dir.x * d, y: start2.y + dir.y * d, z: start2.z + dir.z * d });
    } catch {
    }
  }
}
function cmdAim2(e) {
  let yaw = 0;
  try {
    yaw = e.getRotation?.().y ?? 0;
  } catch {
    yaw = 0;
  }
  const dir = dirFromRot3({ x: cfg3.cmdPitch, y: yaw });
  const o = e.location;
  const from = { x: o.x + dir.x * cfg3.cmdForward, y: o.y + cfg3.cmdYOffset, z: o.z + dir.z * cfg3.cmdForward };
  const back = (cfg3.cmdBack !== 0 ? cfg3.cmdBack : cfg3.raycastBack) || 0;
  const start2 = back ? { x: from.x - dir.x * back, y: from.y - dir.y * back, z: from.z - dir.z * back } : from;
  return { from, dir, start: start2 };
}
system20.runInterval(() => {
  const tick3 = system20.currentTick;
  for (const did of DIM_IDS) {
    let dim = null;
    try {
      dim = world18.getDimension(did);
    } catch {
      continue;
    }
    let ents = [];
    try {
      ents = dim.getEntities({ tags: ["beam_debug"] });
    } catch {
      ents = [];
    }
    if (!ents?.length) continue;
    for (const e of ents) {
      if (!isValid3(e)) continue;
      const tid = e.typeId;
      if (tid !== "decayed:storm_head" && tid !== "decayed:commanded_wither" && tid !== "minecraft:ender_dragon") continue;
      if (tick3 % 2 && hash2(e.id) + tick3 & 1) continue;
      let start2, dir, step;
      if (tid === "decayed:commanded_wither") {
        const a = cmdAim2(e);
        start2 = a.start;
        dir = a.dir;
        step = cfg3.cmdStep;
      } else {
        const from = getBeamLoc(e);
        dir = getBeamDir(e);
        const back = cfg3.raycastBack || 0;
        start2 = back ? { x: from.x - dir.x * back, y: from.y - dir.y * back, z: from.z - dir.z * back } : from;
        step = cfg3.step;
      }
      let hit = null;
      try {
        hit = dim.getBlockFromRay(start2, dir, { maxDistance: cfg3.maxDistance, includeLiquidBlocks: false, includePassableBlocks: false });
      } catch {
      }
      let dist = cfg3.maxDistance;
      try {
        const b3 = hit?.block;
        if (b3) {
          const bl = b3.location;
          dist = Math.min(cfg3.maxDistance, Math.hypot(bl.x + 0.5 - start2.x, bl.y + 0.5 - start2.y, bl.z + 0.5 - start2.z));
          try {
            dim.spawnParticle(HIT, { x: bl.x + 0.5, y: bl.y + 0.5, z: bl.z + 0.5 });
          } catch {
          }
        }
      } catch {
      }
      drawLine(dim, start2, dir, dist, step);
    }
  }
}, 1);

// src/clusters/floatingChunks.js
import { world as world19, system as system21 } from "@minecraft/server";
var O;
system21.run(() => {
  O = world19.getDimension("overworld");
});
var SPAWN_RADIUS = 60;
var MAX_PRECOMP_RADIUS2 = 8;
var OPS_PER_TICK = 28;
var MAX_BLOCKS_PER_GROUP = 9999;
var PICK_TRIES = 30;
var VERTICAL_SCAN = 24;
var DRAGON = { every: 300, groups: 3, clusterRadius: 5, maxEntities: 25 };
var CMD = { every: 140, groups: 2, clusterRadius: 2, maxEntities: 10 };
var IGNORED2 = /* @__PURE__ */ new Set([
  "minecraft:air",
  "minecraft:water",
  "minecraft:flowing_water",
  "minecraft:lava",
  "minecraft:flowing_lava",
  "minecraft:fire",
  "minecraft:bedrock",
  "minecraft:barrier",
  "minecraft:end_portal_frame"
]);
var SPHERE_OFFSETS2 = [];
for (let x = -MAX_PRECOMP_RADIUS2; x <= MAX_PRECOMP_RADIUS2; x++)
  for (let y = -MAX_PRECOMP_RADIUS2; y <= MAX_PRECOMP_RADIUS2; y++)
    for (let z = -MAX_PRECOMP_RADIUS2; z <= MAX_PRECOMP_RADIUS2; z++) {
      const d24 = x * x + y * y + z * z;
      if (d24 <= MAX_PRECOMP_RADIUS2 * MAX_PRECOMP_RADIUS2) SPHERE_OFFSETS2.push({ x, y, z, d2: d24 });
    }
SPHERE_OFFSETS2.sort((a, b3) => a.d2 - b3.d2);
var clamp6 = (n3, a, b3) => n3 < a ? a : n3 > b3 ? b3 : n3;
var rand = (a, b3) => a + Math.random() * (b3 - a);
var isUnloaded2 = (e) => ("" + e).toLowerCase().includes("chunk") && ("" + e).toLowerCase().includes("loaded");
function diskOffset(r) {
  const a = Math.random() * Math.PI * 2;
  const d = Math.sqrt(Math.random()) * r;
  return { x: Math.cos(a) * d, z: Math.sin(a) * d };
}
function getSkinId2(e) {
  try {
    return e?.getComponent?.("minecraft:skin_id")?.value ?? 0;
  } catch {
    return 0;
  }
}
function getVariant(e) {
  try {
    return e?.getComponent?.("minecraft:variant")?.value ?? 0;
  } catch {
    return 0;
  }
}
function getMarkVariant(e) {
  try {
    const mv = e?.getComponent?.("minecraft:mark_variant")?.value;
    if (mv !== void 0) return mv;
  } catch {
  }
  return getVariant(e);
}
function hasFamily3(e, family) {
  try {
    const fam = e?.getComponent?.("minecraft:type_family");
    return !!fam?.hasTypeFamily?.(family);
  } catch {
    return false;
  }
}
function isAlive(e) {
  if (!e || !e.isValid) return false;
  try {
    const hp = e.getComponent?.("minecraft:health");
    if (hp && hp.currentValue <= 0) return false;
  } catch {
  }
  return true;
}
function isDragonSpawnerSource(d) {
  if (!isAlive(d)) return false;
  if ((d.dimension?.id ?? "") !== "minecraft:overworld") return false;
  if (!hasFamily3(d, "main_wither_storm")) return false;
  if (getSkinId2(d) === 2) return false;
  const v = getMarkVariant(d);
  if (v === 13 || v === 14 || v === 15) return false;
  return true;
}
function isCmdSpawnerSource(c) {
  if (!isAlive(c)) return false;
  if ((c.dimension?.id ?? "") !== "minecraft:overworld") return false;
  if (getMarkVariant(c) <= 10) return false;
  if (getVariant(c) === 1) return false;
  return true;
}
function pickBlockNear(dim, center) {
  for (let t = 0; t < PICK_TRIES; t++) {
    const off = diskOffset(SPAWN_RADIUS);
    const x = Math.floor(center.x + off.x);
    const z = Math.floor(center.z + off.z);
    const y0 = Math.floor(center.y + rand(-6, 6));
    for (let i3 = 0; i3 <= VERTICAL_SCAN; i3++) {
      const yDn = y0 - i3, yUp = y0 + i3;
      try {
        const b1 = dim.getBlock({ x, y: yDn, z });
        if (b1 && !IGNORED2.has(b1.typeId)) return { x, y: yDn, z };
      } catch (e) {
        if (isUnloaded2(e)) break;
      }
      if (i3 === 0) continue;
      try {
        const b22 = dim.getBlock({ x, y: yUp, z });
        if (b22 && !IGNORED2.has(b22.typeId)) return { x, y: yUp, z };
      } catch (e) {
        if (isUnloaded2(e)) break;
      }
    }
  }
  return null;
}
var jobs = [];
function enqueueJob(dim, blockPos, spec) {
  jobs.push({
    dim,
    blockPos,
    radius: clamp6(spec.clusterRadius, 1, MAX_PRECOMP_RADIUS2),
    maxEntities: spec.maxEntities,
    idx: 0,
    processed: 0,
    spawned: 0,
    leader: null,
    leaderId: null,
    leaderRel: null
  });
}
function spawnWaveFor(sources, spec, allow) {
  if (!sources?.length) return;
  for (const s of sources) {
    if (!s?.isValid) continue;
    if (allow && !allow(s)) continue;
    const dim = s.dimension ?? O;
    const center = s.location;
    if (!dim || !center) continue;
    if ((dim.id ?? "") !== "minecraft:overworld") continue;
    for (let g = 0; g < spec.groups; g++) {
      const bp = pickBlockNear(dim, center);
      if (bp) enqueueJob(dim, bp, spec);
    }
  }
}
var nextDragonWave = system21.currentTick + DRAGON.every;
var nextCmdWave = system21.currentTick + CMD.every;
system21.runInterval(() => {
  const tick3 = system21.currentTick;
  const dragonsAll = cache.dragons ?? [];
  const cmdsAll = cache.commandedWithers ?? [];
  const dragons = dragonsAll.filter(isDragonSpawnerSource);
  const cmds = cmdsAll.filter(isCmdSpawnerSource);
  if (dragons.length === 0 && cmds.length === 0) {
    if (jobs.length) jobs.length = 0;
    nextDragonWave = tick3 + DRAGON.every;
    nextCmdWave = tick3 + CMD.every;
    return;
  }
  if (tick3 >= nextDragonWave) {
    nextDragonWave = tick3 + DRAGON.every;
    spawnWaveFor(dragons, DRAGON);
  }
  if (tick3 >= nextCmdWave) {
    nextCmdWave = tick3 + CMD.every;
    spawnWaveFor(cmds, CMD);
  }
  if (jobs.length > 64) jobs.splice(0, jobs.length - 64);
  if (clusterHierarchy.size > 8e3) clusterHierarchy.clear();
  let opsLeft = OPS_PER_TICK;
  for (let j = jobs.length - 1; j >= 0 && opsLeft > 0; j--) {
    const job = jobs[j];
    const dim = job.dim;
    if (!dim) {
      jobs.splice(j, 1);
      continue;
    }
    const r2 = job.radius * job.radius;
    let idx = job.idx;
    while (idx < SPHERE_OFFSETS2.length && opsLeft > 0 && job.processed < MAX_BLOCKS_PER_GROUP) {
      opsLeft--;
      const off = SPHERE_OFFSETS2[idx++];
      if (off.d2 > r2) continue;
      const tp = { x: job.blockPos.x + off.x, y: job.blockPos.y + off.y, z: job.blockPos.z + off.z };
      try {
        const blk = dim.getBlock(tp);
        if (!blk || IGNORED2.has(blk.typeId)) continue;
        const typeId = blk.typeId;
        blk.setType("minecraft:air");
        if (job.spawned < job.maxEntities) {
          const ent = createDisplayEntity(dim, { x: tp.x + 0.5, y: tp.y + 0.5, z: tp.z + 0.5 }, typeId);
          if (ent?.id) {
            if (!job.leader) {
              job.leader = ent;
              job.leaderId = ent.id;
              job.leaderRel = { x: off.x, y: off.y, z: off.z };
            } else {
              ent.addTag("cluster_child");
              clusterHierarchy.set(ent.id, {
                leader: job.leader,
                leaderId: job.leaderId,
                offset: { x: off.x - job.leaderRel.x, y: off.y - job.leaderRel.y, z: off.z - job.leaderRel.z }
              });
            }
            job.spawned++;
          }
        }
        job.processed++;
      } catch (e) {
        if (isUnloaded2(e)) break;
      }
    }
    job.idx = idx;
    if (idx >= SPHERE_OFFSETS2.length || job.processed >= MAX_BLOCKS_PER_GROUP) {
      if (!job.leader) {
        try {
          const blk = dim.getBlock(job.blockPos);
          if (blk && !IGNORED2.has(blk.typeId)) {
            const typeId = blk.typeId;
            blk.setType("minecraft:air");
            createDisplayEntity(dim, { x: job.blockPos.x + 0.5, y: job.blockPos.y + 0.5, z: job.blockPos.z + 0.5 }, typeId);
          }
        } catch {
        }
      }
      jobs.splice(j, 1);
    }
  }
}, 2);

// src/falling_block/startFalling.js
import { world as world21, system as system23, BlockPermutation as BlockPermutation3, ItemStack as ItemStack2 } from "@minecraft/server";

// src/falling_block/fallingBlocksList.js
var fallingBlocks = [
  // Each element in the list starts with { and ends with } and each one refers to a falling block. Don't forget to add a comma after each parameter and each element
  {
    identifier: "decayed:withered_sand_block",
    entity: "decayed:withered_sand_block_entity",
    item: "decayed:withered_sand_block",
    particle: "custom:sand_block_particle",
    sound: {
      name: "dig.sand",
      volume: 100,
      pitch: 1
    }
  },
  // ^^^ This is an example of a default falling block (like sand, gravel...)
  {
    identifier: "decayed:concrete_powder",
    entity: "decayed:concrete_powder_entity",
    item: "decayed:concrete_powder",
    particle: "custom:concrete_powder_particle",
    sound: "dig.gravel",
    type: "concrete_powder",
    inWaterBlock: "minecraft:white_concrete"
  },
  // ^^^ This is an example of a custom concrete powder
  {
    identifier: "decayed:withered_roots",
    entity: "decayed:withered_roots_entity",
    type: "layers",
    maxLayers: 8,
    layerState: "custom:layer_state",
    layerProperty: "falling_block:layers"
  }
  // ^^^ This is an example of a custom layer block (like snow layers)
  // ^^^ to add more falling blocks, put a comma after } and repeat
];

// src/falling_block/fallingBlock_function.js
import { world as world20, system as system22, BlockPermutation as BlockPermutation2 } from "@minecraft/server";
function checkBlocksToFall(block, fallingBlock, fallingEntity) {
  if (!block) return;
  try {
    if (!block.hasTag("isFallingBlock") || !blockList.includes(block.below().typeId))
      return;
  } catch {
    return;
  }
  if (block.typeId === `${fallingBlock}`) {
    if (block.above().hasTag("isFallingBlock")) {
      fallingBlocks.forEach((fallingBlockAbove) => {
        forceBlocksToFall(block.above(), `${fallingBlockAbove.identifier}`, `${fallingBlockAbove.entity}`);
      });
    }
    fallingBlocks.forEach((fBlock) => {
      if (fBlock.identifier !== `${fallingBlock}`)
        return;
      if (fBlock.type !== "layers") {
        block.setPermutation(BlockPermutation2.resolve("minecraft:air"));
        block.dimension.spawnEntity(`${fallingEntity}`, { x: block.location.x + 0.5, y: block.location.y, z: block.location.z + 0.5 });
      } else {
        const layerState = block.permutation.getState(`${fBlock.layerState}`);
        block.setPermutation(BlockPermutation2.resolve("minecraft:air"));
        block.dimension.spawnEntity(`${fallingEntity}`, { x: block.location.x + 0.5, y: block.location.y, z: block.location.z + 0.5 }).setProperty(`${fBlock.layerProperty}`, layerState);
      }
    });
  }
}
function checkBlocksAroundToFall(block, fallingBlock, fallingEntity) {
  try {
    checkBlocksToFall(block.above(), `${fallingBlock}`, `${fallingEntity}`);
  } catch {
  }
  try {
    checkBlocksToFall(block.north(), `${fallingBlock}`, `${fallingEntity}`);
  } catch {
  }
  try {
    checkBlocksToFall(block.south(), `${fallingBlock}`, `${fallingEntity}`);
  } catch {
  }
  try {
    checkBlocksToFall(block.east(), `${fallingBlock}`, `${fallingEntity}`);
  } catch {
  }
  try {
    checkBlocksToFall(block.west(), `${fallingBlock}`, `${fallingEntity}`);
  } catch {
  }
}
function forceBlocksToFall(block, fallingBlock, fallingEntity) {
  system22.runTimeout(() => {
    if (block.typeId !== `${fallingBlock}`)
      return;
    if (block.above().hasTag("isFallingBlock")) {
      for (const fallingBlockAbove of fallingBlocks)
        forceBlocksToFall(block.above(), `${fallingBlockAbove.identifier}`, `${fallingBlockAbove.entity}`);
    }
    fallingBlocks.forEach((fBlock) => {
      if (fBlock.identifier !== `${fallingBlock}`)
        return;
      if (fBlock.type !== "layers") {
        block.setPermutation(BlockPermutation2.resolve("minecraft:air"));
        block.dimension.spawnEntity(`${fallingEntity}`, { x: block.location.x + 0.5, y: block.location.y, z: block.location.z + 0.5 });
      } else {
        const layerState = block.permutation.getState(`${fBlock.layerState}`);
        block.setPermutation(BlockPermutation2.resolve("minecraft:air"));
        block.dimension.spawnEntity(`${fallingEntity}`, { x: block.location.x + 0.5, y: block.location.y, z: block.location.z + 0.5 }).setProperty(`${fBlock.layerProperty}`, layerState);
      }
    });
  }, 5);
}
function dropFallingEntity(entity, item) {
  fallingBlocks.forEach((fallingBlock) => {
    if (entity.typeId !== `${fallingBlock.entity}`)
      return;
    if (item !== void 0) {
      entity.dimension.spawnItem(item, { x: entity.location.x, y: entity.location.y + 0.5, z: entity.location.z });
    }
    if (fallingBlock.particle !== void 0 && fallingBlock.particle !== "none") {
      entity.dimension.spawnParticle(`${fallingBlock.particle}`, { x: entity.location.x, y: entity.location.y + 0.5, z: entity.location.z });
    }
    if (fallingBlock.sound !== "none" && fallingBlock.sound !== void 0) {
      const name = fallingBlock.sound.name === void 0 ? `${fallingBlock.sound}` : `${fallingBlock.sound.name}`;
      const volume = fallingBlock.sound.volume === void 0 ? 100 : `${fallingBlock.sound.volume}`;
      const pitch = fallingBlock.sound.pitch === void 0 ? 1 : `${fallingBlock.sound.pitch}`;
      entity.runCommand(`playsound ${name} @a ~~~ ${volume} ${pitch}`);
    }
    entity.remove();
  });
}
var blockList = [
  "minecraft:air",
  "minecraft:water",
  "minecraft:flowing_water",
  "minecraft:lava",
  "minecraft:flowing_lava",
  "minecraft:fire",
  "minecraft:vine",
  "minecraft:glow_lichen",
  "minecraft:deadbush",
  "minecraft:short_grass",
  "minecraft:tall_grass",
  "minecraft:large_fern",
  "minecraft:fern",
  "minecraft:kelp",
  "minecraft:seagrass",
  "minecraft:warped_roots",
  "minecraft:crimson_roots",
  "minecraft:nether_sprouts"
];

// src/falling_block/startFalling.js
system23.beforeEvents.startup.subscribe((initEvent) => {
  initEvent.blockComponentRegistry.registerCustomComponent("falling_block:custom_component", {
    beforeOnPlayerPlace: (e) => {
      const { block } = e;
      if (block.typeId === "minecraft:water") {
        system23.run(() => {
          fallingBlocks.forEach((fallingBlock) => {
            if (block.typeId !== `${fallingBlock.identifier}`)
              return;
            if (fallingBlock.type == "concrete_powder") {
              if (fallingBlock.inWaterBlock !== void 0) {
                block.setPermutation(BlockPermutation3.resolve(`${fallingBlock.inWaterBlock}`));
              } else {
                checkBlocksToFall(block, `${fallingBlock.identifier}`, `${fallingBlock.entity}`);
              }
              return;
            }
          });
        });
      }
      system23.run(() => {
        fallingBlocks.forEach((fallingBlock) => {
          if (block.typeId !== `${fallingBlock.identifier}`)
            return;
          if (fallingBlock.type == "layers" && block.below().typeId === block.typeId) {
            const layerState = block.below().permutation.getState(`${fallingBlock.layerState}`);
            if (layerState + 1 < fallingBlock.maxLayers) {
              forceBlocksToFall(block, `${fallingBlock.identifier}`, `${fallingBlock.entity}`);
            }
          } else {
            checkBlocksToFall(block, `${fallingBlock.identifier}`, `${fallingBlock.entity}`);
          }
        });
      });
    }
  });
});
world21.afterEvents.playerBreakBlock.subscribe(({ player, block }) => {
  if (block.above().hasTag("isFallingBlock")) {
    for (const fallingBlock of fallingBlocks) {
      checkBlocksToFall(block.above(), `${fallingBlock.identifier}`, `${fallingBlock.entity}`);
    }
  } else if (block.above(2).hasTag("isFallingBlock")) {
    for (const fallingBlock of fallingBlocks) {
      checkBlocksToFall(block.above(2), `${fallingBlock.identifier}`, `${fallingBlock.entity}`);
    }
  }
});
world21.afterEvents.explosion.subscribe((data) => {
  data.getImpactedBlocks().forEach((block) => {
    fallingBlocks.forEach((fallingBlock) => {
      system23.run(() => {
        checkBlocksAroundToFall(block, `${fallingBlock.identifier}`, `${fallingBlock.entity}`);
      });
    });
  });
});
world21.afterEvents.pistonActivate.subscribe(({ piston, block }) => {
  const locations = piston.getAttachedBlocksLocations();
  for (const loc of locations) {
    const aBlock = block.dimension.getBlock({ x: loc.x, y: loc.y, z: loc.z });
    system23.runTimeout(() => {
      fallingBlocks.forEach((fallingBlock) => {
        checkBlocksAroundToFall(aBlock, `${fallingBlock.identifier}`, `${fallingBlock.entity}`);
      });
    }, 7);
  }
  const facingDirection = piston.block.permutation.getState("facing_direction");
  system23.runTimeout(() => {
    if (facingDirection == 1) {
      const fBlock = piston.block.dimension.getBlock(piston.block.offset({ x: 0, y: 1, z: 0 }));
      fallingBlocks.forEach((fallingBlock) => {
        checkBlocksAroundToFall(fBlock, `${fallingBlock.identifier}`, `${fallingBlock.entity}`);
      });
    }
  }, 7);
});
system23.afterEvents.scriptEventReceive.subscribe(({ id, message, sourceEntity: entity }) => {
  if (id === "id:turnIntoBlock") {
    if (!entity.isValid)
      return;
    const block = entity.dimension.getBlock(entity.location);
    fallingBlocks.forEach((fallingBlock) => {
      if (entity.typeId !== `${fallingBlock.entity}`)
        return;
      let item = void 0;
      if (fallingBlock.item !== void 0 && `${fallingBlock.item}` !== "minecraft:air") {
        item = new ItemStack2(`${fallingBlock.item}`);
      }
      if (fallingBlock.type == "concrete_powder") {
        if (entity.isInWater) {
          if (blockList.includes(block?.typeId)) {
            block.setPermutation(BlockPermutation3.resolve(`${fallingBlock.inWaterBlock}`));
            entity.remove();
          } else {
            dropFallingEntity(entity, item);
          }
        } else {
          if (blockList.includes(block?.typeId)) {
            block.setPermutation(BlockPermutation3.resolve(`${fallingBlock.identifier}`));
            entity.remove();
          } else {
            dropFallingEntity(entity, item);
          }
        }
      } else if (fallingBlock.type == "layers") {
        const layerProperty = 1 + entity.getProperty(`${fallingBlock.layerProperty}`);
        const layerState = 1 + block.permutation.getState(`${fallingBlock.layerState}`);
        const sum = layerState + layerProperty;
        let remaining = sum - 1 <= fallingBlock.maxLayers ? 0 : sum - fallingBlock.maxLayers;
        remaining = remaining < 0 ? remaining * -1 : remaining;
        if (block.typeId !== `${fallingBlock.identifier}` && blockList.includes(block?.typeId) || block.hasTag("minecraft:crop")) {
          block.setPermutation(BlockPermutation3.resolve(`${fallingBlock.identifier}`).withState(`${fallingBlock.layerState}`, layerProperty - 1));
          entity.remove();
        } else if (block.typeId === `${fallingBlock.identifier}`) {
          if (sum - 1 < fallingBlock.maxLayers) {
            block.setPermutation(block.permutation.withState(`${fallingBlock.layerState}`, sum - 1));
            entity.remove();
          } else {
            const aboveBlock = block.dimension.getBlock(block.above());
            block.setPermutation(block.permutation.withState(`${fallingBlock.layerState}`, fallingBlock.maxLayers - 1));
            aboveBlock.setPermutation(BlockPermutation3.resolve(`${fallingBlock.identifier}`).withState(`${fallingBlock.layerState}`, remaining <= 1 ? 0 : remaining - 1));
            entity.remove();
          }
        } else {
          dropFallingEntity(entity, item);
        }
        return;
      } else {
        if (blockList.includes(block?.typeId) || block.hasTag("minecraft:crop")) {
          block.setPermutation(BlockPermutation3.resolve(`${fallingBlock.identifier}`));
          entity.remove();
        } else {
          dropFallingEntity(entity, item);
        }
      }
    });
  }
});

// src/ticking/WitherStormTick_modular.js
import { system as system26, world as world24 } from "@minecraft/server";

// src/ticking/WitherStormTick_utils.js
import { world as world22, system as system24 } from "@minecraft/server";
var SB2;
var getSB2 = () => {
  if (!SB2) try {
    SB2 = world22.scoreboard;
  } catch {
  }
  return SB2;
};
var obj2 = (n3) => {
  const sb = getSB2();
  if (!sb) return null;
  let o = sb.getObjective(n3);
  if (!o) try {
    o = sb.addObjective(n3, n3);
  } catch {
  }
  return o;
};
var sbGet2 = (e, n3) => {
  const o = obj2(n3);
  if (!o || !e) return 0;
  try {
    return (o.getScore(e) ?? 0) | 0;
  } catch {
    return 0;
  }
};
var sbSet2 = (e, n3, v) => {
  const o = obj2(n3);
  if (!o || !e) return;
  try {
    o.setScore(e, v | 0);
  } catch {
  }
};
var norm3 = (v) => {
  const l = Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z);
  return l ? { x: v.x / l, y: v.y / l, z: v.z / l } : { x: 0, y: 0, z: 0 };
};
var add = (a, b3) => ({ x: a.x + b3.x, y: a.y + b3.y, z: a.z + b3.z });
var scale = (v, s) => ({ x: v.x * s, y: v.y * s, z: v.z * s });
function caretAxesFromForward(forwardDir) {
  const f = norm3(forwardDir), pitch = -Math.asin(f.y), yaw = Math.atan2(f.x, f.z);
  const forward = norm3({ x: Math.cos(pitch) * Math.sin(yaw), y: -Math.sin(pitch), z: Math.cos(pitch) * Math.cos(yaw) });
  let right = norm3({ x: Math.sin(yaw - Math.PI / 2), y: 0, z: Math.cos(yaw - Math.PI / 2) });
  if (Math.abs(right.x) < 1e-6 && Math.abs(right.y) < 1e-6 && Math.abs(right.z) < 1e-6) right = { x: 1, y: 0, z: 0 };
  const up = norm3({ x: -Math.sin(pitch) * Math.sin(yaw), y: Math.cos(pitch), z: -Math.sin(pitch) * Math.cos(yaw) });
  return { forward, right, up };
}

// src/ticking/WitherStormTick_evolution.js
import { system as system25, world as world23 } from "@minecraft/server";
var O_DG = "ws_dg";
var O_DV = "ws_dv";
var O_VG = "ws_vg";
var O_VV = "ws_vv";
var O_DL = "ws_dl";
var O_PS = "ws_ps";
var O_PP2 = "ws_pp";
var O_PR2 = "ws_pr";
var O_PE = "ws_pe";
var DRAGON_STAGES = [[1662, "decayed:phase4.1"], [2646, "decayed:phase4.2"], [3718, "decayed:phase4.3"], [4390, "decayed:phase4.4"], [5750, "decayed:phase4.5"], [6520, "decayed:phase5"], [7558, "decayed:phase5.1"], [8574, "decayed:phase5.2"], [9838, "decayed:phase5.3"], [10696, "decayed:phase5.4"], [12304, "decayed:phase5.5"], [14e3, "decayed:procedural_evolve_on"], [15e3, "devour:debris_vortex_level1"], [15500, "devour:debris_vortex_level2"], [16e3, "devour:debris_vortex_level3"], [17e3, "devour:debris_vortex_level4"], [18e3, "devour:debris_vortex_level5"]];
var PROC_EVOLVE_LIMIT = 15e3;
var DEVOUR_STAGES = [[1120, "decayed:devour_phase2"], [2880, "decayed:devour_phase3"], [3840, "decayed:devour_phase4"], [5600, "decayed:devour_phase5"], [6400, "decayed:devour_phase6"], [8480, "decayed:devour_phase7"], [1e4, "decayed:procedural_evolve_on"]];
var DRAGON_PASSIVE_INTERVAL = 1440;
var DESTROYER_VMAP = { 1: "decayed:phase4", 2: "decayed:phase4.1", 3: "decayed:phase4.2", 4: "decayed:phase4.3", 5: "decayed:phase4.4", 6: "decayed:phase4.5", 7: "decayed:phase5", 8: "decayed:phase5.1", 9: "decayed:phase5.2", 10: "decayed:phase5.3", 11: "decayed:phase5.4", 12: "decayed:phase5.5" };
var DEVOUR_VMAP = { 16: "decayed:devour_phase1", 17: "decayed:devour_phase2", 18: "decayed:devour_phase3", 19: "decayed:devour_phase4", 20: "decayed:devour_phase5", 21: "decayed:devour_phase6", 22: "decayed:devour_phase7" };
var VORTEX_PCT = [0.1, 0.2, 0.3, 0.4, 0.5];
var VORTEX_EV = ["devour:debris_vortex_level1", "devour:debris_vortex_level2", "devour:debris_vortex_level3", "devour:debris_vortex_level4", "devour:debris_vortex_level5"];
var clamp01 = (v) => v < 0 ? 0 : v > 1 ? 1 : v;
var BASE = 1024;
var BASE2 = BASE * BASE;
var hash3 = (s) => {
  let h = 2166136261;
  for (let i3 = 0; i3 < s.length; i3++) {
    h ^= s.charCodeAt(i3);
    h = Math.imul(h, 16777619);
  }
  return h | 0;
};
var rng = (storm) => {
  let r = sbGet2(storm, O_PR2) | 0;
  if (!r) {
    r = hash3(storm.id) ^ system25.currentTick ^ ((sbGet2(storm, O_PP2) | 0) + 1) * 1103515245 | 0;
    if (!r) r = 123456789;
    sbSet2(storm, O_PR2, r);
  }
  r ^= r << 13;
  r ^= r >>> 17;
  r ^= r << 5;
  r |= 0;
  sbSet2(storm, O_PR2, r);
  return (r >>> 0) / 4294967296;
};
var procAdd2 = (storm, pts) => {
  if (!storm?.isValid || pts <= 0) return;
  if (!storm.hasTag?.("infinite_growth")) return;
  let x = storm.getProperty("decayed:proc_scale_x") ?? 0;
  let y = storm.getProperty("decayed:proc_scale_y") ?? 0;
  let z = storm.getProperty("decayed:proc_scale_z") ?? 0;
  let p = sbGet2(storm, O_PP2) ?? 0;
  for (let i3 = 0; i3 < pts; i3++) {
    const a = rng(storm);
    const b3 = rng(storm);
    const c = rng(storm);
    let mode;
    if (a < 0.55) mode = 1;
    else if (a < 0.9) mode = 2;
    else mode = 3;
    let ax = Math.floor(b3 * 3);
    let ay = Math.floor(c * 3);
    if (mode === 1) {
      if (ax === 0) x += 1;
      else if (ax === 1) y += 1;
      else z += 1;
    } else if (mode === 2) {
      if (ax === ay) ay = (ay + 1) % 3;
      if (ax === 0) x += 1;
      else if (ax === 1) y += 1;
      else z += 1;
      if (ay === 0) x += 1;
      else if (ay === 1) y += 1;
      else z += 1;
    } else {
      x += 1;
      y += 1;
      z += 1;
    }
    p++;
  }
  sbSet2(storm, O_PP2, p);
  storm.setProperty("decayed:proc_scale_x", x);
  storm.setProperty("decayed:proc_scale_y", y);
  storm.setProperty("decayed:proc_scale_z", z);
};
var hasFam = (e, f) => {
  try {
    const c = e.getComponent("minecraft:type_family");
    return !!c?.hasTypeFamily?.(f);
  } catch {
    return false;
  }
};
var skin = (e) => {
  try {
    return e.getComponent("minecraft:skin_id")?.value ?? 0;
  } catch {
    return 0;
  }
};
var variant = (e) => {
  try {
    return e.getComponent("minecraft:variant")?.value ?? e.getComponent("minecraft:mark_variant")?.value ?? 0;
  } catch {
    return 0;
  }
};
var fire = (e, ev) => {
  if (!e || !ev) return;
  if (ev === "decayed:procedural_evolve_on") sbSet2(e, O_PE, 1);
  else if (ev === "decayed:procedural_evolve_off") sbSet2(e, O_PE, 0);
  try {
    e.triggerEvent(ev);
    return;
  } catch {
  }
  try {
    e.runCommand?.(`event entity @s ${ev}`);
  } catch {
  }
};
var limitForEvent = (table, ev) => {
  if (!ev) return 0;
  let best = 0;
  for (const [l, e] of table) if (e === ev && l > best) best = l;
  return best | 0;
};
var idxFromGrowth = (table, g) => {
  let i3 = -1;
  for (let k = 0; k < table.length; k++) if (g >= table[k][0]) i3 = k;
  else break;
  return i3;
};
var triggerBetween = (e, table, fromIdx, toIdx) => {
  for (let i3 = fromIdx + 1; i3 <= toIdx; i3++) fire(e, table[i3][1]);
};
function snapOnVariantChange(storm) {
  if (!storm?.isValid || storm.typeId !== "minecraft:ender_dragon" || !hasFam(storm, "main_wither_storm")) return;
  const s = skin(storm), v = variant(storm);
  if (s !== 1 && sbGet2(storm, O_PE)) fire(storm, "decayed:procedural_evolve_off");
  if (s === 1) {
    const prev = sbGet2(storm, O_DV);
    if (v !== prev) {
      sbSet2(storm, O_DV, v);
      const ev = DESTROYER_VMAP[v] ?? null;
      sbSet2(storm, O_DG, limitForEvent(DRAGON_STAGES, ev));
      if (sbGet2(storm, O_PE) && (sbGet2(storm, O_DG) | 0) < PROC_EVOLVE_LIMIT) fire(storm, "decayed:procedural_evolve_off");
    }
  } else if (s === 3) {
    const prev = sbGet2(storm, O_VV);
    if (v !== prev) {
      sbSet2(storm, O_VV, v);
      const ev = DEVOUR_VMAP[v] ?? null;
      sbSet2(storm, O_VG, limitForEvent(DEVOUR_STAGES, ev));
    }
  }
}
function applyGrowth(storm, amount) {
  if (amount > 0) try {
    storm.setDynamicProperty("last_fed_tick", system25.currentTick);
  } catch {
  }
  const s = skin(storm);
  if (s === 1) {
    const prev = sbGet2(storm, O_DG), next = prev + amount;
    sbSet2(storm, O_DG, next);
    const from = idxFromGrowth(DRAGON_STAGES, prev), to = idxFromGrowth(DRAGON_STAGES, next);
    if (to > from) triggerBetween(storm, DRAGON_STAGES, from, to);
  } else if (s === 3) {
    const prev = sbGet2(storm, O_VG), next = prev + amount;
    sbSet2(storm, O_VG, next);
    const from = idxFromGrowth(DEVOUR_STAGES, prev), to = idxFromGrowth(DEVOUR_STAGES, next);
    if (to > from) triggerBetween(storm, DEVOUR_STAGES, from, to);
  }
}
var getAbsorbCenter = (storm) => {
  const p = storm.location;
  return { x: p.x, y: p.y + 1, z: p.z };
};
var getAbsorbRadius = () => 9;
function consumeClustersForMainStorm(storms2) {
  if (!storms2?.length) return;
  const consumed = /* @__PURE__ */ new WeakSet();
  for (const storm of storms2) {
    if (!storm?.isValid || storm.typeId !== "minecraft:ender_dragon" || !hasFam(storm, "main_wither_storm")) continue;
    snapOnVariantChange(storm);
    const s = skin(storm);
    if (s !== 1 && s !== 3) continue;
    const dim = storm.dimension, r = getAbsorbRadius(), r2 = r * r;
    const sources = [];
    {
      const c = getAbsorbCenter(storm);
      sources.push(c);
    }
    let ds = [];
    try {
      ds = dim.getEntities({ type: "minecraft:ender_dragon" });
    } catch {
      ds = [];
    }
    for (const d of ds) {
      if (!d?.isValid || d.id === storm.id || skin(d) !== 10) continue;
      if (hasFam(d, "main_wither_storm")) continue;
      const p = d.location;
      sources.push({ x: p.x, y: p.y + 1, z: p.z });
    }
    for (const c of sources) {
      let cls = [];
      try {
        cls = dim.getEntities({ type: "decayed:cluster", location: c, maxDistance: r + 6 });
      } catch {
        continue;
      }
      for (const cl of cls) {
        if (!cl?.isValid || consumed.has(cl)) continue;
        const p = cl.location, dx = p.x - c.x, dy = p.y - c.y, dz = p.z - c.z;
        if (dx * dx + dy * dy + dz * dz > r2) continue;
        consumed.add(cl);
        applyGrowth(storm, 1);
        procAdd2(storm, 1);
        try {
          cl.remove();
        } catch {
        }
      }
    }
  }
}
var passiveT = 0;
function passiveEvolutionTick(mainStorm) {
  if (!mainStorm?.isValid || mainStorm.typeId !== "minecraft:ender_dragon" || !hasFam(mainStorm, "main_wither_storm")) return;
  snapOnVariantChange(mainStorm);
  const s = skin(mainStorm);
  if (s !== 1 && s !== 3) return;
  passiveT++;
  if (passiveT < DRAGON_PASSIVE_INTERVAL) return;
  passiveT = 0;
  applyGrowth(mainStorm, 2);
}
function tickDevourDamageVortex(storm) {
  if (!storm?.isValid || storm.typeId !== "minecraft:ender_dragon" || !hasFam(storm, "main_wither_storm")) return;
  const s = skin(storm);
  const prevSkin = sbGet2(storm, O_PS);
  if (prevSkin !== s) {
    sbSet2(storm, O_PS, s);
    sbSet2(storm, O_DL, 0);
  }
  let h;
  try {
    h = storm.getComponent("minecraft:health");
  } catch {
    return;
  }
  let cur = 0, max = 0;
  try {
    cur = h.currentValue ?? 0;
  } catch {
    cur = 0;
  }
  try {
    max = h.effectiveMax ?? 0;
  } catch {
    max = 0;
  }
  if (!max) try {
    max = h.defaultValue ?? 0;
  } catch {
    max = 0;
  }
  if (!max) max = 1e3;
  const dmgPct = clamp01(1 - cur / max);
  let lvl = sbGet2(storm, O_DL) | 0;
  while (lvl < 5 && dmgPct >= VORTEX_PCT[lvl]) {
    lvl++;
    sbSet2(storm, O_DL, lvl);
    try {
      storm.addTag(`vortex:l${lvl}`);
    } catch {
    }
    fire(storm, VORTEX_EV[lvl - 1]);
  }
}

// src/ticking/WitherStormTick_modular.js
var TICK_INTERVAL = 3;
var EXPECTED = TICK_INTERVAL * 50;
var LAG = EXPECTED + 25;
var TEN_MIN = 10 * 60 * 1e3;
var last = Date.now();
var cachedMain = null;
var hasFam2 = (e, f) => {
  try {
    const c = e.getComponent("minecraft:type_family");
    return !!c?.hasTypeFamily?.(f);
  } catch {
    return false;
  }
};
system26.runInterval(() => {
  const now = Date.now(), dt = now - last;
  last = now;
  if (!cachedMain || !cachedMain.isValid) cachedMain = (cache.dragons || []).find((d) => hasFam2(d, "main_wither_storm")) || null;
  const main = cachedMain;
  if (main?.isValid) try {
    StormAI.update(main);
  } catch {
  }
  const storms2 = (() => {
    try {
      return (cache.dragons || []).filter((d) => d?.isValid && hasFam2(d, "main_wither_storm"));
    } catch {
      return [];
    }
  })();
  consumeClustersForMainStorm(storms2);
  if (main?.isValid) {
    tickDevourDamageVortex(main);
    passiveEvolutionTick(main);
  }
  try {
    const splitted = (cache.dragons || []).filter((d) => d?.isValid && d.hasTag("splitted"));
    const L = cache.s_l2 || [], R2 = cache.s_r2 || [], D = cache.directionHelpers || [];
    for (const dr of splitted) {
      const dim = dr.dimension, axes = caretAxesFromForward(dr.getViewDirection()), loc = dr.location;
      const face = add(loc, scale(axes.forward, 500));
      const l = add(loc, add(scale(axes.right, -25), scale(axes.up, -13)));
      const r = add(loc, add(scale(axes.right, 25), scale(axes.up, -13)));
      const d = add(loc, add(scale(axes.up, 90), scale(axes.forward, 50)));
      for (const e of L) if (e?.isValid && e.dimension.id === dim.id) e.teleport(l, { facingLocation: face });
      for (const e of R2) if (e?.isValid && e.dimension.id === dim.id) e.teleport(r, { facingLocation: face });
      for (const e of D) if (e?.isValid && e.dimension.id === dim.id) e.teleport(d, { facingLocation: face });
    }
  } catch {
  }
}, TICK_INTERVAL);

// src/ticking/CommandedWitherTick.js
import { system as system27, world as world25 } from "@minecraft/server";
var SB3;
var getSB3 = () => {
  if (!SB3) try {
    SB3 = world25.scoreboard;
  } catch {
  }
  return SB3;
};
var O_SG = "ws_sg";
var O_SV = "ws_sv";
var O_PTS = "ws_pts";
var obj3 = (n3) => {
  const sb = getSB3();
  if (!sb) return null;
  let o = sb.getObjective(n3);
  if (!o) try {
    o = sb.addObjective(n3, n3);
  } catch {
  }
  return o;
};
var get = (e, n3) => {
  const o = obj3(n3);
  if (!o || !e) return 0;
  try {
    return (o.getScore(e) ?? 0) | 0;
  } catch {
    return 0;
  }
};
var set = (e, n3, v) => {
  const o = obj3(n3);
  if (!o || !e) return;
  try {
    o.setScore(e, v | 0);
  } catch {
  }
};
var CFG = { TICK: 2, SCAN_R: 10, ABSORB_R: 4, ABSORB_Y: 14, MAX_ABSORB: 20, REQUIRE_SHEARED: false, STRICT_SHEARED_VALUE: true, DESTROYER_PTS: 900, V1: { AMULET_ID: "decayed:amulet", ITEM_SCAN_D: 160, TARGET_CACHE: 20, MAX_D: 120, STOP_D: 20, MOVE: 1, HOVER_Y: 6, TURN: 0.04 } };
var clamp7 = (v, a, b3) => v < a ? a : v > b3 ? b3 : v;
var distSq3 = (a, b3) => {
  const dx = a.x - b3.x, dy = a.y - b3.y, dz = a.z - b3.z;
  return dx * dx + dy * dy + dz * dz;
};
var yawTo = (a, b3) => Math.atan2(-(b3.x - a.x), b3.z - a.z) * 180 / Math.PI;
var yawDiff = (t, c) => (t - c + 540) % 360 - 180;
var stepYaw = (c, t, s) => {
  const d = yawDiff(t, c);
  return (c + (Math.abs(d) < s ? d : Math.sign(d) * s) + 360) % 360;
};
var getMarkOnly = (e) => {
  try {
    return e.getComponent("minecraft:mark_variant")?.value ?? 0;
  } catch {
    return 0;
  }
};
var getMarkVariant2 = (e) => {
  try {
    return e.getComponent("minecraft:mark_variant")?.value ?? e.getComponent("minecraft:variant")?.value ?? 0;
  } catch {
    return 0;
  }
};
var isSpec = (p) => {
  try {
    return p.getGameMode?.() === "spectator";
  } catch {
    return false;
  }
};
var STAGES_RAW = [
  [2, "decayed:stage0.1"],
  [4, "decayed:stage0.2"],
  [6, "decayed:stage0.3"],
  [8, "decayed:stage0.4"],
  [12, "decayed:stage0.5"],
  [18, "decayed:stage0.6"],
  [20, "decayed:stage0.7"],
  [22, "decayed:stage0.8"],
  [24, "decayed:stage0.9"],
  [30, "decayed:stage1.0"],
  [52, "decayed:stage1.0_covered1"],
  [53, "decayed:stage1.0_covered2"],
  [54, "decayed:stage1.0_covered3"],
  [55, "decayed:stage1.0_covered4"],
  [57, "decayed:stage1.1"],
  [62, "decayed:stage1.2"],
  [74, "decayed:stage1.3"],
  [84, "decayed:stage1.4"],
  [99, "decayed:stage1.5"],
  [150, "decayed:stage1.6"],
  [157, "decayed:stage1.7"],
  [171, "decayed:stage1.8"],
  [179, "decayed:stage1.9"],
  [193, "decayed:stage2.0"],
  [200, "decayed:stage2.1"],
  [206, "decayed:stage2.2"],
  [211, "decayed:stage2.3"],
  [216, "decayed:stage2.4"],
  [220, "decayed:stage2.5"],
  [224, "decayed:stage2.6"],
  [229, "decayed:stage2.7"],
  [233, "decayed:stage2.8"],
  [237, "decayed:stage2.8"],
  [241, "decayed:stage2.9"],
  [246, "decayed:stage3.0"],
  [249, "decayed:stage3.1"],
  [302, "decayed:stage3.2"],
  [352, "decayed:stage3.3"],
  [420, "decayed:stage3.4"],
  [476, "decayed:stage3.5"],
  [532, "decayed:stage3.6"],
  [588, "decayed:stage3.7"],
  [642, "decayed:stage3.8"],
  [698, "decayed:stage3.8"],
  [738, "decayed:stage3.9"],
  [CFG.DESTROYER_PTS, "decayed:destroyer_stage"]
];
var STAGES = [];
for (const [l, ev] of STAGES_RAW) if (!STAGES.length || STAGES[STAGES.length - 1][1] !== ev) STAGES.push([l, ev]);
var DEST_L = STAGES[STAGES.length - 1][0];
var DEST_EV = STAGES[STAGES.length - 1][1];
var lastEventFromGrowth = (g) => {
  let last3 = null;
  for (const [l, ev] of STAGES) {
    if (g >= l) last3 = ev;
    else break;
  }
  return last3;
};
var maxLimitForEvent = (ev) => {
  let best = 0;
  for (const [l, e] of STAGES) if (e === ev && l > best) best = l;
  return best || 0;
};
var stageIdxFromEvent = (ev) => {
  if (!ev) return 0;
  if (ev === DEST_EV) return 40;
  const m = /^decayed:stage(\d+)\.(\d+)$/.exec(ev);
  if (m) return parseInt(m[1], 10) * 10 + parseInt(m[2], 10) | 0;
  if (/^decayed:stage1\.0_covered\d+$/.test(ev)) return 10;
  return 0;
};
var stageIdxFromMarkVariant = (mv, pts) => {
  if (mv >= 0 && mv <= 39) return mv | 0;
  if (mv >= 101 && mv <= 104) return 10;
  if (mv >= 40 && pts >= DEST_L) return 40;
  return -1;
};
var eventFromMarkVariant = (mv) => {
  if (mv >= 101 && mv <= 104) return `decayed:stage1.0_covered${mv - 100}`;
  if (mv >= 1 && mv <= 39) {
    const major = mv / 10 | 0, minor = mv % 10;
    return `decayed:stage${major}.${minor}`;
  }
  return null;
};
var fireEvent = (e, ev) => {
  if (!e || !ev) return;
  try {
    e.triggerEvent(ev);
    return;
  } catch {
  }
  try {
    e.runCommand?.(`event entity @s ${ev}`);
  } catch {
  }
};
var isSheared = (e) => {
  if (!CFG.REQUIRE_SHEARED) return true;
  let c = null;
  try {
    c = e.getComponent("minecraft:is_sheared");
  } catch {
  }
  if (!c) return false;
  if (typeof c.value === "boolean") return c.value === true;
  if (typeof c.isSheared === "boolean") return c.isSheared === true;
  return CFG.STRICT_SHEARED_VALUE ? false : true;
};
var mismatch = /* @__PURE__ */ new Map();
var stageQ = /* @__PURE__ */ new Map();
var qState = (id, sg) => {
  let s = stageQ.get(id);
  if (!s) {
    s = { q: [], maxL: sg | 0 };
    stageQ.set(id, s);
  }
  return s;
};
var qPush = (s, l, ev) => {
  if (l <= s.maxL) return;
  const q = s.q;
  if (q.length && q[q.length - 1].ev === ev) {
    s.maxL = l;
    return;
  }
  q.push({ l, ev });
  s.maxL = l;
};
var pumpStage = (w) => {
  const s = stageQ.get(w.id);
  if (!s) return;
  const it = s.q.shift();
  if (!it) {
    stageQ.delete(w.id);
    return;
  }
  if (it.ev === DEST_EV && get(w, O_PTS) < DEST_L) {
    stageQ.delete(w.id);
    return;
  }
  fireEvent(w, it.ev);
  const sg = get(w, O_SG);
  if (it.l > sg) set(w, O_SG, it.l);
  const pts = get(w, O_PTS);
  if (it.l > pts) set(w, O_PTS, it.l);
  if (!s.q.length) stageQ.delete(w.id);
};
function syncFromMarkVariant(w) {
  const mv = getMarkVariant2(w), prev = get(w, O_SV);
  if (mv === prev) return;
  set(w, O_SV, mv);
  const pts = get(w, O_PTS);
  if (mv >= 40 && pts < DEST_L) {
    mismatch.delete(w.id);
    return;
  }
  const ev = eventFromMarkVariant(mv);
  if (!ev) {
    mismatch.delete(w.id);
    return;
  }
  const lim = maxLimitForEvent(ev);
  const sg = get(w, O_SG);
  if (lim > sg) set(w, O_SG, lim);
  if (lim > pts) set(w, O_PTS, lim);
  stageQ.delete(w.id);
  mismatch.delete(w.id);
}
function correctOneBehind(w) {
  const sg = get(w, O_SG), pts = get(w, O_PTS);
  const expected = lastEventFromGrowth(sg);
  if (!expected) {
    mismatch.delete(w.id);
    return;
  }
  const mv = getMarkVariant2(w);
  const expectedIdx = stageIdxFromEvent(expected);
  const visualIdx = stageIdxFromMarkVariant(mv, pts);
  const diff = expectedIdx - visualIdx;
  if (diff <= 0 || diff > 1) {
    mismatch.delete(w.id);
    return;
  }
  const t = (mismatch.get(w.id) ?? 0) + 1;
  if (t >= 2) {
    fireEvent(w, expected);
    mismatch.delete(w.id);
  } else mismatch.set(w.id, t);
}
function queueFromPts(w) {
  let pts = get(w, O_PTS), sg = get(w, O_SG);
  if (pts < sg) {
    set(w, O_PTS, sg);
    pts = sg;
  }
  const s = qState(w.id, sg);
  for (const [l, ev] of STAGES) {
    if (l <= sg) continue;
    if (l <= pts) qPush(s, l, ev);
    else break;
  }
  if (!s.q.length) stageQ.delete(w.id);
}
function feedCommanded(w, points = 1) {
  points = Math.max(1, points | 0);
  const prevPts = get(w, O_PTS), nextPts = prevPts + points;
  set(w, O_PTS, nextPts);
  if (prevPts < DEST_L && nextPts >= DEST_L) {
    try {
      w.dimension.spawnEntity("decayed:wither_storm", w.location);
    } catch {
    }
  }
  queueFromPts(w);
}
function getNearbyClusters(dim, center) {
  const r = CFG.SCAN_R, r2 = r * r, cached = cache.shakingClusters;
  if (cached?.length) {
    const out = [];
    for (const c of cached) {
      if (!c?.isValid) continue;
      if (c.dimension !== dim && c.dimension?.id !== dim.id) continue;
      const p = c.location, dx = p.x - center.x, dy = p.y - center.y, dz = p.z - center.z;
      if (dx * dx + dy * dy + dz * dz <= r2) out.push(c);
    }
    return out;
  }
  try {
    return dim.getEntities({ type: "decayed:cluster", location: center, maxDistance: r });
  } catch {
    return [];
  }
}
function absorbClusters(w) {
  const dim = w.dimension, c = { x: w.location.x, y: w.location.y - 0.5, z: w.location.z }, r2 = CFG.ABSORB_R * CFG.ABSORB_R;
  const list = getNearbyClusters(dim, c);
  if (!list.length) return;
  let eaten = 0;
  for (const cl of list) {
    if (!cl?.isValid) continue;
    if (!isSheared(cl)) continue;
    const p = cl.location, dx = c.x - p.x, dy = c.y - p.y, dz = c.z - p.z;
    if (dx * dx + dz * dz > r2 || Math.abs(dy) > CFG.ABSORB_Y) continue;
    let ok7 = false;
    try {
      cl.remove();
      ok7 = true;
    } catch {
    }
    if (!ok7) try {
      cl.runCommand?.("kill @s");
      ok7 = true;
    } catch {
    }
    if (ok7) {
      feedCommanded(w, 1);
      if (++eaten >= CFG.MAX_ABSORB) return;
    }
  }
}
function fallbackCommanded() {
  const out = [];
  for (const id of ["overworld", "nether", "the_end"]) {
    try {
      out.push(...world25.getDimension(id).getEntities({ type: "decayed:commanded_wither" }));
    } catch {
    }
  }
  return out;
}
var targetCache = /* @__PURE__ */ new Map();
var playerHasAmulet = (p) => {
  try {
    const inv = p.getComponent("inventory")?.container;
    if (!inv) return false;
    for (let i3 = 0, s = inv.size ?? 0; i3 < s; i3++) {
      const it = inv.getItem(i3);
      if (it?.typeId === CFG.V1.AMULET_ID) return true;
    }
  } catch {
  }
  return false;
};
var isAmuletItemEntity = (e) => {
  if (!e?.isValid) return false;
  try {
    const st = e.getComponent("item")?.itemStack;
    if (st?.typeId === CFG.V1.AMULET_ID) return true;
  } catch {
  }
  try {
    const tag = e.getComponent("nameable")?.nameTag;
    if (tag && tag.trim() === "Amulet") return true;
  } catch {
  }
  try {
    const st = e.getComponent("minecraft:item")?.itemStack;
    if (st?.typeId === CFG.V1.AMULET_ID) return true;
  } catch {
  }
  return false;
};
var resolveCached = (m, resolver) => {
  const now = system27.currentTick, id = m.id, c = targetCache.get(id);
  if (c && now - c.t < CFG.V1.TARGET_CACHE) {
    const r2 = c.r;
    if (r2?.entity?.isValid) return r2;
  }
  const r = resolver(m);
  targetCache.set(id, { t: now, r });
  return r;
};
function findNearestPlayer(e) {
  let ps = cache.players || [];
  if (!ps.length) try {
    ps = world25.getAllPlayers();
  } catch {
    ps = [];
  }
  if (!ps.length) return null;
  const loc = e.location;
  let best = null, bd = 1e30;
  for (const p of ps) {
    if (!p?.isValid || isSpec(p)) continue;
    const d24 = distSq3(loc, p.location);
    if (d24 < bd) {
      bd = d24;
      best = p;
    }
  }
  return best ? { entity: best, distSq: bd } : null;
}
function findStormTarget(w) {
  let ps = cache.players || [];
  if (!ps.length) try {
    ps = world25.getAllPlayers();
  } catch {
    ps = [];
  }
  const dim = w.dimension;
  if (!dim) return null;
  const wl = w.location;
  let best = null;
  for (const p of ps) {
    if (!p?.isValid || isSpec(p)) continue;
    if (p.dimension !== dim && p.dimension?.id !== dim.id) continue;
    if (!playerHasAmulet(p)) continue;
    const d24 = distSq3(wl, p.location);
    if (!best || d24 < best.distSq) best = { entity: p, distSq: d24 };
  }
  if (!best) {
    const md = CFG.V1.ITEM_SCAN_D;
    let items = [];
    try {
      items = items.concat(dim.getEntities({ type: "item", location: wl, maxDistance: md }) || []);
    } catch {
    }
    try {
      items = items.concat(dim.getEntities({ type: "minecraft:item", location: wl, maxDistance: md }) || []);
    } catch {
    }
    const seen = /* @__PURE__ */ new Set();
    for (const it of items) {
      if (!it?.isValid || seen.has(it.id)) continue;
      seen.add(it.id);
      if (!isAmuletItemEntity(it)) continue;
      const d24 = distSq3(wl, it.location);
      if (!best || d24 < best.distSq) best = { entity: it, distSq: d24 };
    }
  }
  return best || findNearestPlayer(w);
}
function v1Move(w) {
  const c = CFG.V1, info = resolveCached(w, findStormTarget);
  if (!info) return;
  const target = info.entity, m = w.location, t = target.location;
  const rot = w.getRotation?.() ?? { x: 0, y: 0 };
  const pitch = rot.x, curYaw = rot.y;
  const dx = t.x - m.x, dz = t.z - m.z;
  const distXZ = Math.sqrt(dx * dx + dz * dz);
  if (distXZ < 0.01) return;
  const faceYaw = yawTo(m, t);
  const yaw = stepYaw(curYaw, faceYaw, clamp7(c.TURN * CFG.TICK * 45, 4, 28));
  const dy = t.y + c.HOVER_Y - m.y;
  const my = clamp7(dy * 0.05, -0.35, 0.35);
  if (distXZ <= c.STOP_D) {
    const my2 = clamp7(dy * 0.03, -0.18, 0.18);
    try {
      w.teleport({ x: m.x, y: m.y + my2, z: m.z }, { rotation: { x: pitch, y: yaw }, keepVelocity: false, checkForBlocks: false });
    } catch {
    }
    return;
  }
  const ln = Math.hypot(dx, dz) || 1, vx = dx / ln, vz = dz / ln;
  let sp = c.MOVE * CFG.TICK * clamp7((distXZ - c.STOP_D) / 28, 0.2, 1);
  sp = Math.min(sp, Math.max(0, distXZ - c.STOP_D));
  try {
    w.teleport({ x: m.x + vx * sp, y: m.y + my, z: m.z + vz * sp }, { rotation: { x: pitch, y: yaw }, keepVelocity: false, checkForBlocks: false });
  } catch {
  }
}
system27.runInterval(() => {
  let ws = cache.commandedWithers?.length ? cache.commandedWithers : fallbackCommanded();
  if (!ws?.length) return;
  for (const w of ws) {
    if (!w?.isValid) continue;
    syncFromMarkVariant(w);
    correctOneBehind(w);
    try {
      StormAI.update(w);
    } catch {
    }
    const mv = getMarkOnly(w);
    if (mv > 38) {
      targetCache.delete(w.id);
    } else if (mv > 1) try {
      v1Move(w);
    } catch {
    }
    absorbClusters(w);
    queueFromPts(w);
    pumpStage(w);
  }
  if (targetCache.size > 256 && system27.currentTick % 200 === 0) targetCache.clear();
}, CFG.TICK);

// src/systems/sickness.js
import { world as world26, system as system28 } from "@minecraft/server";
var R = 15;
var INTERVAL = 10;
var DUR = 200;
var REFRESH = 80;
var AMP = 2;
var EFFECT = "minecraft:health_boost";
var EV_IN = "decayed:decay";
var EV_OUT = "decayed:decay_out";
var IGNORE_VARIANTS = /* @__PURE__ */ new Set([0, 13, 14, 15]);
var inAura = /* @__PURE__ */ new Map();
var ok3 = (e) => {
  try {
    return typeof e?.isValid === "function" ? e.isValid : !!e?.isValid;
  } catch {
    return false;
  }
};
var skin2 = (e) => {
  try {
    return e.getComponent("minecraft:skin_id")?.value ?? 0;
  } catch {
    return 0;
  }
};
var variant2 = (e) => {
  try {
    return e.getComponent("minecraft:variant")?.value ?? 0;
  } catch {
    return 0;
  }
};
var hasFam3 = (e, f) => {
  try {
    return !!e.getComponent("minecraft:type_family")?.hasTypeFamily?.(f);
  } catch {
    return false;
  }
};
var living = (e) => {
  try {
    return !!e.getComponent("minecraft:health");
  } catch {
    return false;
  }
};
function isStormDragon(d) {
  if (!ok3(d) || d.typeId !== "minecraft:ender_dragon") return false;
  const v = variant2(d);
  if (IGNORE_VARIANTS.has(v)) return false;
  const s = skin2(d);
  if (s === 10) return false;
  if (d.hasTag?.("s_l") || d.hasTag?.("s_r")) return true;
  if (s === 1 || s === 3) return true;
  return hasFam3(d, "main_wither_storm");
}
function storms() {
  const out = [];
  for (const d of cache.dragons || []) if (isStormDragon(d)) out.push(d);
  for (const w of cache.commandedWithers || []) if (ok3(w)) out.push(w);
  return out;
}
function applyIn(e) {
  try {
    e.addEffect(EFFECT, DUR, { amplifier: AMP, showParticles: false });
  } catch {
  }
  try {
    e.triggerEvent(EV_IN);
  } catch {
  }
}
function applyRefresh(e) {
  try {
    e.addEffect(EFFECT, DUR, { amplifier: AMP, showParticles: false });
  } catch {
  }
}
function applyOut(e) {
  try {
    e.removeEffect(EFFECT);
  } catch {
  }
  try {
    e.triggerEvent(EV_OUT);
  } catch {
  }
}
system28.runInterval(() => {
  const ss = storms();
  const now = system28.currentTick || 0;
  if (!ss.length) {
    for (const [id, st] of inAura) {
      if (ok3(st.e)) applyOut(st.e);
      inAura.delete(id);
    }
    return;
  }
  const stormIds = new Set(ss.map((s) => s.id));
  const seen = /* @__PURE__ */ new Map();
  for (const s of ss) {
    if (!ok3(s)) continue;
    const dim = s.dimension;
    let list = [];
    try {
      list = dim.getEntities({ location: s.location, maxDistance: R, excludeTypes: ["minecraft:player"] });
    } catch {
      try {
        list = dim.getEntities({ location: s.location, maxDistance: R });
      } catch {
        continue;
      }
    }
    for (const e of list) {
      if (!ok3(e)) continue;
      if (e.typeId === "minecraft:player") continue;
      if (stormIds.has(e.id)) continue;
      if (!living(e)) continue;
      seen.set(e.id, e);
    }
  }
  for (const [id, e] of seen) {
    const st = inAura.get(id);
    if (!st) {
      applyIn(e);
      inAura.set(id, { e, next: now + REFRESH });
    } else {
      st.e = e;
      if (now >= st.next) {
        applyRefresh(e);
        st.next = now + REFRESH;
      }
    }
  }
  for (const [id, st] of inAura) {
    if (seen.has(id)) continue;
    if (ok3(st.e)) applyOut(st.e);
    inAura.delete(id);
  }
}, INTERVAL);
var T = 0;
system28.runInterval(() => T++, 1);
var biteState = /* @__PURE__ */ new Map();
var STOP_AFTER_NO_HIT = 16;
var isStormAttacker = (a) => {
  if (!ok3(a)) return false;
  if (a.typeId === "decayed:storm_head") return true;
  if (a.typeId === "decayed:commanded_wither") return true;
  if (a.typeId === "minecraft:ender_dragon" && getSkinId3(a) === 10) return true;
  return false;
};
var fireEvt = (e, name) => {
  try {
    e.triggerEvent(name);
  } catch {
  }
};
world26.afterEvents.entityHurt.subscribe((ev) => {
  const v = ev.hurtEntity;
  if (!ok3(v)) return;
  if (hasFamily4(v, "wither_storm")) return;
  const src = ev.damageSource;
  if (!src) return;
  if (String(src.cause) !== "wither") return;
  const a = src.damagingEntity;
  if (!isStormAttacker(a)) return;
  let st = biteState.get(a.id);
  if (!st) {
    st = { e: a, active: false, lastHit: T };
    biteState.set(a.id, st);
  }
  st.e = a;
  st.lastHit = T;
  if (!st.active) {
    st.active = true;
    fireEvt(a, "storm_bite");
  }
});
system28.runInterval(() => {
  for (const [id, st] of biteState) {
    const e = st.e;
    if (!ok3(e)) {
      biteState.delete(id);
      continue;
    }
    if (st.active && T - st.lastHit > STOP_AFTER_NO_HIT) {
      st.active = false;
      fireEvt(e, "storm_bite_off");
    }
  }
}, 1);
var IGNORED3 = /* @__PURE__ */ new Set(["minecraft:air", "minecraft:water", "minecraft:flowing_water", "minecraft:lava", "minecraft:flowing_lava", "minecraft:fire", "minecraft:bedrock", "minecraft:barrier", "minecraft:end_portal_frame"]);
var clamp8 = (n3, a, b3) => n3 < a ? a : n3 > b3 ? b3 : n3;
var clampInt2 = (n3, a, b3) => Math.floor(clamp8(n3, a, b3));
var getSkinId3 = (e) => {
  try {
    return e.getComponent("minecraft:skin_id")?.value ?? 0;
  } catch {
    return 0;
  }
};
var hasFamily4 = (e, f) => {
  try {
    return e.getComponent("minecraft:type_family")?.hasTypeFamily(f);
  } catch {
    return false;
  }
};
var isSheared2 = (e) => {
  try {
    const c = e.getComponent?.("minecraft:is_sheared");
    return !!c && (c.value === void 0 ? true : !!c.value);
  } catch {
    return false;
  }
};
var DEF3 = { rate_blind: 8, rad_blind: 40, rate_rage: 4, rad_rage: 30, interval: 2, displayChance: 0.15, minHeads: 3 };
var cfg4 = { rb: DEF3.rate_blind, ab: DEF3.rad_blind, rr: DEF3.rate_rage, ar: DEF3.rad_rage, iv: DEF3.interval, dc: DEF3.displayChance, mh: DEF3.minHeads };
function reload3() {
  cfg4.rb = clampInt2(Config.get("beam.vortex.rate_blind", DEF3.rate_blind), 0, 160);
  cfg4.ab = clampInt2(Config.get("beam.vortex.rad_blind", DEF3.rad_blind), 4, 128);
  cfg4.rr = clampInt2(Config.get("beam.vortex.rate_rage", DEF3.rate_rage), 0, 160);
  cfg4.ar = clampInt2(Config.get("beam.vortex.rad_rage", DEF3.rad_rage), 4, 128);
  cfg4.iv = clampInt2(Config.get("beam.vortex.interval", DEF3.interval), 1, 40);
  cfg4.dc = clamp8(Config.get("beam.vortex.display_chance", DEF3.displayChance), 0, 1);
  cfg4.mh = clampInt2(Config.get("beam.vortex.min_heads", DEF3.minHeads), 1, 12);
}
reload3();
system28.runInterval(reload3, 40);
var wasAllBlindByDim = /* @__PURE__ */ new Map();
function runVortex2(dim, center, vRate, vRad, focus = null) {
  for (let i3 = 0; i3 < vRate; i3++) {
    let best = null, bestY = -999;
    for (let k = 0; k < 2; k++) {
      let tx, tz;
      if (focus && Math.random() < 0.5) {
        const a = Math.random() * Math.PI * 2, r = Math.random() * 8;
        tx = focus.x + Math.cos(a) * r;
        tz = focus.z + Math.sin(a) * r;
      } else {
        const a = Math.random() * Math.PI * 2, r = Math.random() * Math.random() * vRad;
        tx = center.x + Math.cos(a) * r;
        tz = center.z + Math.sin(a) * r;
      }
      try {
        const hit = dim.getBlockFromRay({ x: tx, y: center.y + 20, z: tz }, { x: 0, y: -1, z: 0 }, { maxDistance: 60, includeLiquidBlocks: false, includePassableBlocks: false });
        const b3 = hit?.block;
        if (b3 && !IGNORED3.has(b3.typeId)) {
          const y = b3.location.y;
          if (y > bestY) {
            bestY = y;
            best = b3;
          }
        }
      } catch {
      }
    }
    if (!best) continue;
    const l = best.location, tid = best.typeId;
    try {
      best.setType("minecraft:air");
      if (cfg4.dc && Math.random() < cfg4.dc) createDisplayEntity(dim, { x: l.x + 0.5, y: l.y + 0.5, z: l.z + 0.5 }, tid);
    } catch {
    }
  }
}
function getBeamHeadsByDim() {
  const byDim = /* @__PURE__ */ new Map();
  const push = (e) => {
    const id = e.dimension.id;
    let a = byDim.get(id);
    if (!a) {
      a = [];
      byDim.set(id, a);
    }
    a.push(e);
  };
  for (const h of cache.stormHeads ?? []) if (h?.isValid && h.typeId === "decayed:storm_head") push(h);
  const ds = cache.dragons ?? [];
  const dl = ds?.flat ? ds.flat() : [].concat(...ds);
  for (const d of dl) {
    if (!d?.isValid) continue;
    if (d.typeId === "minecraft:ender_dragon" && getSkinId3(d) === 10) push(d);
  }
  return byDim;
}
system28.runInterval(() => {
  const tick3 = system28.currentTick;
  if (cfg4.iv > 1 && tick3 % cfg4.iv) return;
  const players = cache.players || world26.getPlayers();
  const byDim = getBeamHeadsByDim();
  if (!byDim.size) return;
  for (const [dimId, heads] of byDim) {
    if (heads.length < cfg4.mh) {
      wasAllBlindByDim.delete(dimId);
      continue;
    }
    const allBlind = heads.every(isSheared2);
    let mainStorm = null, isRage = false;
    const ds = cache.dragons ?? [];
    const dl = ds?.flat ? ds.flat() : [].concat(...ds);
    for (const d of dl) {
      if (!d?.isValid || d.dimension.id !== dimId) continue;
      if (hasFamily4(d, "main_wither_storm")) {
        mainStorm = d;
        break;
      }
    }
    if (mainStorm) {
      try {
        isRage = mainStorm.getDynamicProperty("rage_lite_active") === true;
      } catch {
      }
    }
    if (!allBlind && !isRage) {
      wasAllBlindByDim.delete(dimId);
      continue;
    }
    const prev = wasAllBlindByDim.get(dimId) === true;
    if (allBlind && !prev) {
      wasAllBlindByDim.set(dimId, true);
      for (const p of world26.getAllPlayers()) try {
        p.playSound("mob.wither_storm.evolve_important");
      } catch {
      }
    } else if (!allBlind && prev) wasAllBlindByDim.delete(dimId);
    let center = mainStorm ? mainStorm.location : null;
    if (!center) {
      let sx = 0, sy = 0, sz = 0;
      for (const h of heads) {
        const l = h.location;
        sx += l.x;
        sy += l.y;
        sz += l.z;
      }
      center = { x: sx / heads.length, y: sy / heads.length, z: sz / heads.length };
    }
    const vRate = allBlind ? cfg4.rb : cfg4.rr;
    const vRad = allBlind ? cfg4.ab : cfg4.ar;
    let focus = null, c = 0, ax = 0, az = 0;
    for (const p of players) {
      if (!p?.isValid || p.dimension.id !== dimId) continue;
      const pl = p.location, dx = pl.x - center.x, dz = pl.z - center.z;
      if (dx * dx + dz * dz < vRad * vRad) {
        ax += pl.x;
        az += pl.z;
        c++;
      }
    }
    if (c) focus = { x: ax / c, y: center.y, z: az / c };
    runVortex2(heads[0].dimension, center, vRate, vRad, focus);
  }
}, 1);

// src/systems/customcommands.js
import { system as system29 } from "@minecraft/server";
var GROUPS = {
  decayed: { creativeOnly: true, cmds: {
    skybox_spawn: ["summon decayed:skybox"],
    enderman_batch: ["summon enderman ~ ~-3 ~", "summon enderman ~ ~-3 ~", "summon enderman ~ ~-3 ~", "summon enderman ~ ~-3 ~", "summon enderman ~ ~-3 ~", "summon enderman ~ ~-3 ~", "summon enderman ~ ~-3 ~", "summon enderman ~ ~-3 ~", "summon enderman ~ ~-3 ~", "summon enderman ~ ~-3 ~"],
    give_all_blocks: ["give @s dirt"],
    wither_beam_debug_on: ["tag @e[type=decayed:commanded_wither] add beam_debug"],
    storm_head_debug_on: ["tag @e[family=wither_storm_head] add beam_debug"],
    storm_head_debug_on_closest: ["tag @e[family=wither_storm_head,c=1] add beam_debug"],
    storm_head_debug_off: ["tag @e[family=wither_storm_head] remove beam_debug"],
    storm_head_spawn: ["summon ender_dragon ~ ~ ~ ~ ~ decayed:storm_head_entity"],
    storm_head_spawn_devour: ["summon ender_dragon ~ ~ ~ ~ ~ decayed:storm_head_entity_devour"]
  } },
  decayed_storm: { creativeOnly: true, cmds: {
    destroyer_spawn: ["summon ender_dragon ~ ~ ~ ~ ~ decayed:wither_storm_entity"],
    play_dead_spawn: ["summon ender_dragon ~ ~ ~ ~ ~ decayed:play_dead"],
    devour_spawn: ["summon ender_dragon ~ ~ ~ ~ ~ decayed:decayed:devour_phase1"],
    phase4: ["event entity @e[family=main_wither_storm,c=1] decayed:phase4"],
    phase4_1: ["event entity @e[family=main_wither_storm,c=1] decayed:phase4.1"],
    phase4_2: ["event entity @e[family=main_wither_storm,c=1] decayed:phase4.2"],
    phase4_3: ["event entity @e[family=main_wither_storm,c=1] decayed:phase4.3"],
    phase4_4: ["event entity @e[family=main_wither_storm,c=1] decayed:phase4.4"],
    phase4_5: ["event entity @e[family=main_wither_storm,c=1] decayed:phase4.5"],
    phase5: ["event entity @e[family=main_wither_storm,c=1] decayed:phase5"],
    phase5_1: ["event entity @e[family=main_wither_storm,c=1] decayed:phase5.1"],
    phase5_2: ["event entity @e[family=main_wither_storm,c=1] decayed:phase5.2"],
    phase5_3: ["event entity @e[family=main_wither_storm,c=1] decayed:phase5.3"],
    phase5_4: ["event entity @e[family=main_wither_storm,c=1] decayed:phase5.4"],
    phase5_5: ["event entity @e[family=main_wither_storm,c=1] decayed:phase5.5"],
    procedural_on: ["event entity @e[family=main_wither_storm,c=1] decayed:procedural_evolve_on"],
    procedural_off: ["event entity @e[family=main_wither_storm,c=1] decayed:procedural_evolve_off"],
    play_dead: ["event entity @e[family=main_wither_storm,c=1] decayed:play_dead"],
    devour_phase1: ["event entity @e[family=main_wither_storm,c=1] decayed:devour_phase1"],
    devour_phase2: ["event entity @e[family=main_wither_storm,c=1] decayed:devour_phase2"],
    devour_phase3: ["event entity @e[family=main_wither_storm,c=1] decayed:devour_phase3"],
    devour_phase4: ["event entity @e[family=main_wither_storm,c=1] decayed:devour_phase4"],
    devour_phase5: ["event entity @e[family=main_wither_storm,c=1] decayed:devour_phase5"],
    devour_phase6: ["event entity @e[family=main_wither_storm,c=1] decayed:devour_phase6"],
    devour_phase7: ["event entity @e[family=main_wither_storm,c=1] decayed:devour_phase7"],
    vortex_off: ["event entity @e[family=main_wither_storm,c=1] devour:debris_vortex_level0"],
    vortex_level1: ["event entity @e[family=main_wither_storm,c=1] devour:debris_vortex_level1"],
    vortex_level2: ["event entity @e[family=main_wither_storm,c=1] devour:debris_vortex_level2"],
    vortex_level3: ["event entity @e[family=main_wither_storm,c=1] devour:debris_vortex_level3"],
    vortex_level4: ["event entity @e[family=main_wither_storm,c=1] devour:debris_vortex_level4"],
    vortex_level5: ["event entity @e[family=main_wither_storm,c=1] devour:debris_vortex_level5"]
  } }
};
var ok4 = (e) => !!e?.isValid;
var isCreative = (p) => {
  try {
    const gm = p.getGameMode?.();
    if (gm === "creative" || gm === "spectator") return true;
  } catch {
  }
  try {
    const r = p.runCommand("testfor @s[m=creative]");
    if ((r?.successCount ?? 0) > 0) return true;
  } catch {
  }
  try {
    const r = p.runCommand("testfor @s[m=spectator]");
    return (r?.successCount ?? 0) > 0;
  } catch {
  }
  return false;
};
var fmt = (s, p, args) => {
  const a = args || [], loc = p.location;
  return String(s).replaceAll("{args}", a.join(" ")).replaceAll("{args0}", a[0] ?? "").replaceAll("{player}", p.nameTag ?? p.name ?? "").replaceAll("{x}", (loc.x | 0) + "").replaceAll("{y}", (loc.y | 0) + "").replaceAll("{z}", (loc.z | 0) + "");
};
async function runOne(p, cmd2) {
  cmd2 = cmd2.startsWith("/") ? cmd2.slice(1) : cmd2;
  try {
    if (p.runCommand) return await p.runCommand(cmd2);
    return p.runCommand(cmd2);
  } catch {
  }
  try {
    if (p.dimension.runCommand) return await p.dimension.runCommand(cmd2);
    return p.dimension.runCommand(cmd2);
  } catch {
  }
  return null;
}
system29.afterEvents.scriptEventReceive.subscribe(async (ev) => {
  const p = ev.sourceEntity;
  if (!ok4(p) || p.typeId !== "minecraft:player") return;
  const id = String(ev.id || "");
  const msgStr = String(ev.message || "").trim();
  const i3 = id.indexOf(":");
  if (i3 <= 0) return;
  const groupName = id.slice(0, i3).toLowerCase();
  const alias = id.slice(i3 + 1).toLowerCase();
  const group = GROUPS[groupName];
  if (!group) return;
  if (group.creativeOnly && !isCreative(p)) return;
  const args = msgStr ? msgStr.split(/\s+/).filter(Boolean) : [];
  const entry = group.cmds[alias];
  if (!entry) {
    try {
      p.sendMessage(`\xA7cUnknown: \xA7f${groupName}:${alias}`);
    } catch {
    }
    ;
    return;
  }
  const list = Array.isArray(entry) ? entry : [entry];
  let okAny = false, ran = 0;
  for (const raw of list) {
    const cmd2 = fmt(raw, p, args);
    const res = await runOne(p, cmd2);
    ran++;
    if ((res?.successCount ?? 0) > 0) okAny = true;
  }
  try {
    const status = okAny ? "\xA7aExecuted successfully" : "\xA7eExecuted (no output)";
    p.sendMessage(`${status} \xA77(${groupName}:${alias}, ${ran} cmd${ran === 1 ? "" : "s"})`);
  } catch {
  }
});

// src/systems/distant_head.js
import { system as system30 } from "@minecraft/server";
var SEATS = {
  destroyer: [
    /*0 CENTER*/
    [-1.2, -1.5, 16],
    /*1 LEFT  */
    [-15, 5.5, 16.5],
    /*2 RIGHT */
    [8, 5.5, 24]
  ],
  huge_destroyer: [
    /*0 CENTER*/
    [-1.2, -0.5, 14],
    /*1 LEFT  */
    [-14, 6, 13.5],
    /*2 RIGHT */
    [9, 6.5, 15]
  ],
  devour: [
    /*0 CENTER*/
    [-1.4, 0, 12.5],
    /*1 LEFT  */
    [-13, 6, 11],
    /*2 RIGHT */
    [11, 7, 13]
  ],
  severed: [
    /*0 CENTER*/
    [-1.4, -7, 6],
    /*1 LEFT  */
    [-6, -7, 5],
    /*2 RIGHT */
    [3, -7, 5]
  ]
};
var CFG2 = {
  MAX_HEADS: 3,
  ACQ_D2: 512 * 512,
  KEEP_D2: 256 * 256,
  HELP_D2: 180 * 180,
  LOCK_YAW: 85,
  LOCK_YAW_SEVERED: 22,
  PITCH_CLAMP: 65,
  PITCH_UP_SEVERED: -6,
  PITCH_DOWN_SEVERED: 78,
  IDLE_PITCH: 55,
  IDLE_SWAY: 35,
  IDLE_SWAY_SEVERED: 14,
  IDLE_PERIOD: 160,
  ROT_SMOOTH: 0.25,
  // Head position smoothing
  POS_SMOOTH_MAIN: 0.22,
  // smooth when close
  POS_SMOOTH_SIDE: 0.18,
  // keep side smooth
  POS_SNAP_D2: 36,
  // snap if hard desync
  POS_EPS_D2: 2e-4,
  // ignore micro
  MAIN_CATCHUP_DIST: 1.75,
  // if target jumps >= this many blocks, snap (kills lag)
  // Seat basis smoothing (reduces tiny carrier noise)
  CARRIER_ROT_SMOOTH_MAIN: 0.35,
  CARRIER_ROT_SMOOTH_SIDE: 0.1,
  MAIN_YAW_SNAP_DEG: 14
  // if main yaw delta >= this, snap basis (kills rotation lag)
};
var headToStorm = /* @__PURE__ */ new Map();
var rotState = /* @__PURE__ */ new Map();
var posState = /* @__PURE__ */ new Map();
var idleState = /* @__PURE__ */ new Map();
var carrierRot = /* @__PURE__ */ new Map();
var run = -1;
var probe = -1;
var ok5 = (e) => {
  try {
    return typeof e?.isValid === "function" ? e.isValid : !!e?.isValid;
  } catch {
    return false;
  }
};
var d22 = (a, b3) => {
  const dx = a.x - b3.x, dy = a.y - b3.y, dz = a.z - b3.z;
  return dx * dx + dy * dy + dz * dz;
};
var wrap180 = (a) => {
  a %= 360;
  if (a > 180) a -= 360;
  else if (a < -180) a += 360;
  return a;
};
var clamp9 = (v, mi, ma) => v < mi ? mi : v > ma ? ma : v;
var lerp = (a, b3, t) => a + (b3 - a) * t;
var lerpAng = (a, b3, t) => wrap180(a + wrap180(b3 - a) * t);
var cross = (a, b3) => ({ x: a.y * b3.z - a.z * b3.y, y: a.z * b3.x - a.x * b3.z, z: a.x * b3.y - a.y * b3.x });
var norm4 = (v) => {
  const l = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / l, y: v.y / l, z: v.z / l };
};
function hasTag(e, t) {
  if (!ok5(e) || !t) return false;
  let a = [];
  try {
    a = e.getTags?.() ?? [];
  } catch {
    a = [];
  }
  for (let i3 = 0; i3 < a.length; i3++) if (a[i3] === t) return true;
  return false;
}
function hasFamily5(e, f) {
  try {
    const c = e.getComponent("minecraft:type_family");
    return !!c && c.hasTypeFamily(f);
  } catch {
    return false;
  }
}
function basisFromRotation(rot) {
  const yaw = rot.y * Math.PI / 180, pitch = rot.x * Math.PI / 180, cp = Math.cos(pitch), sp = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw);
  const f = { x: -sy * cp, y: -sp, z: cy * cp };
  const upRef = Math.abs(f.y) > 0.99 ? { x: 0, y: 0, z: 1 } : { x: 0, y: 1, z: 0 };
  const r = norm4(cross(upRef, f)), u = norm4(cross(f, r));
  return { f, u, l: { x: -r.x, y: -r.y, z: -r.z } };
}
function localToWorld(origin, rot, off) {
  const b3 = basisFromRotation(rot);
  return { x: origin.x + b3.l.x * off[0] + b3.u.x * off[1] + b3.f.x * off[2], y: origin.y + b3.l.y * off[0] + b3.u.y * off[1] + b3.f.y * off[2], z: origin.z + b3.l.z * off[0] + b3.u.z * off[1] + b3.f.z * off[2] };
}
function stormGroup(s) {
  if (!ok5(s) || s.typeId !== "minecraft:ender_dragon") return "";
  if (hasTag(s, "s_l")) return "s_l";
  if (hasTag(s, "s_r")) return "s_r";
  if (hasFamily5(s, "main_wither_storm")) return "main";
  return "";
}
function phaseOf(s) {
  if (hasTag(s, "s_l")) return "severed_left";
  if (hasTag(s, "s_r")) return "severed_right";
  try {
    return s.getProperty("decayed:storm_phases");
  } catch {
    return "phase4";
  }
}
var isSeveredPhase = (p) => p === "severed_left" || p === "severed_right";
function seatSetFor(phase) {
  if (phase === "phase5" || phase === "phase5_5") return SEATS.huge_destroyer;
  if (phase === "phase_devour") return SEATS.devour;
  if (phase === "severed_left" || phase === "severed_right") return SEATS.severed;
  return SEATS.destroyer;
}
function nearestHelper(storm, isLeft) {
  const list = isLeft ? cache.s_l2 || [] : cache.s_r2 || [];
  let best = null, bd = Infinity;
  for (const h of list) {
    if (!ok5(h) || h.dimension.id !== storm.dimension.id) continue;
    const dd = d22(h.location, storm.location);
    if (dd < bd) {
      bd = dd;
      best = h;
    }
  }
  if (best && bd <= CFG2.HELP_D2) return best;
  let ents = [];
  try {
    ents = storm.dimension.getEntities({ type: "decayed:direction_helper", location: storm.location, maxDistance: 200 });
  } catch {
    return null;
  }
  const need = isLeft ? "s_l" : "s_r";
  best = null;
  bd = Infinity;
  for (const e of ents) {
    if (!ok5(e)) continue;
    if (!hasTag(e, need) && e.nameTag !== need) continue;
    const dd = d22(e.location, storm.location);
    if (dd < bd) {
      bd = dd;
      best = e;
    }
  }
  return best && bd <= CFG2.HELP_D2 ? best : null;
}
function anchorFor(storm, phase) {
  const g = stormGroup(storm);
  if (g === "s_l" || g === "s_r") return storm;
  if (phase === "severed_left") return nearestHelper(storm, true) || storm;
  if (phase === "severed_right") return nearestHelper(storm, false) || storm;
  return storm;
}
function isMainHead(e) {
  if (!ok5(e)) return false;
  if (e.typeId === "decayed:storm_head") return true;
  return hasTag(e, "dragon_head");
}
function isSideHead(e) {
  if (!ok5(e) || e.typeId !== "minecraft:ender_dragon") return false;
  return hasTag(e, "dragon_head_s_l") || hasTag(e, "dragon_head_s_r");
}
function headGroup(h) {
  if (hasTag(h, "dragon_head_s_l")) return "s_l";
  if (hasTag(h, "dragon_head_s_r")) return "s_r";
  return "main";
}
function currentStorms() {
  const out = [];
  for (const d of cache.dragons || []) {
    if (!ok5(d) || d.typeId !== "minecraft:ender_dragon") continue;
    const g = stormGroup(d);
    if (g) out.push(d);
  }
  return out;
}
function currentHeads() {
  const out = [];
  for (const h of cache.stormHeads || []) if (isMainHead(h)) out.push(h);
  for (const d of cache.dragons || []) {
    if (!ok5(d) || d.typeId !== "minecraft:ender_dragon") continue;
    if (stormGroup(d)) continue;
    if (isMainHead(d) || isSideHead(d)) out.push(d);
  }
  return out;
}
function bindHeads(heads, storms2) {
  const stormsByGroup = { main: [], s_l: [], s_r: [] };
  const stormsById = /* @__PURE__ */ new Map();
  for (const s of storms2) {
    stormsById.set(s.id, s);
    stormsByGroup[stormGroup(s)]?.push(s);
  }
  const alive = new Set(heads.map((h) => h.id));
  for (const hid of [...headToStorm.keys()]) {
    if (!alive.has(hid)) {
      headToStorm.delete(hid);
      rotState.delete(hid);
      posState.delete(hid);
      idleState.delete(hid);
    }
  }
  for (const h of heads) {
    const g = headGroup(h), cands = stormsByGroup[g] || [];
    let sid = headToStorm.get(h.id), s = sid ? stormsById.get(sid) : null;
    if (s) {
      if (stormGroup(s) !== g || h.dimension.id !== s.dimension.id || d22(h.location, s.location) > CFG2.KEEP_D2) s = null;
    }
    if (!s) {
      let best = null, bd = Infinity;
      for (const st of cands) {
        if (h.dimension.id !== st.dimension.id) continue;
        const dd = d22(h.location, st.location);
        if (dd < bd) {
          bd = dd;
          best = st;
        }
      }
      if (best && bd <= CFG2.ACQ_D2) headToStorm.set(h.id, best.id);
      else headToStorm.delete(h.id);
    }
  }
}
function hashId3(id) {
  let h = 2166136261;
  for (let i3 = 0; i3 < id.length; i3++) {
    h ^= id.charCodeAt(i3);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
function smoothCarrierRot(sid, rot, side) {
  let st = carrierRot.get(sid);
  if (!st) {
    st = { x: rot.x, y: rot.y };
    carrierRot.set(sid, st);
    return st;
  }
  const sm = side ? CFG2.CARRIER_ROT_SMOOTH_SIDE : CFG2.CARRIER_ROT_SMOOTH_MAIN;
  if (!side) {
    const dy = Math.abs(wrap180(rot.y - st.y));
    if (dy >= CFG2.MAIN_YAW_SNAP_DEG) {
      st.y = rot.y;
      st.x = rot.x;
      return st;
    }
  }
  st.y = lerpAng(st.y, rot.y, sm);
  st.x = lerp(st.x, rot.x, sm);
  return st;
}
function smoothPos(hid, tgt, side) {
  let st = posState.get(hid);
  if (!st) {
    st = { x: tgt.x, y: tgt.y, z: tgt.z };
    posState.set(hid, st);
    return { p: st, snap: true };
  }
  const dx = tgt.x - st.x, dy = tgt.y - st.y, dz = tgt.z - st.z;
  const dd = dx * dx + dy * dy + dz * dz;
  if (dd > CFG2.POS_SNAP_D2) {
    st.x = tgt.x;
    st.y = tgt.y;
    st.z = tgt.z;
    return { p: st, snap: true };
  }
  if (dd < CFG2.POS_EPS_D2) return { p: st, snap: false };
  if (!side) {
    const dist = Math.sqrt(dd);
    if (dist >= CFG2.MAIN_CATCHUP_DIST) {
      st.x = tgt.x;
      st.y = tgt.y;
      st.z = tgt.z;
      return { p: st, snap: true };
    }
    let t2 = CFG2.POS_SMOOTH_MAIN;
    const f = dist / CFG2.MAIN_CATCHUP_DIST;
    t2 = t2 + (1 - t2) * (f * f);
    st.x += dx * t2;
    st.y += dy * t2;
    st.z += dz * t2;
    return { p: st, snap: false };
  }
  const t = CFG2.POS_SMOOTH_SIDE;
  st.x += dx * t;
  st.y += dy * t;
  st.z += dz * t;
  return { p: st, snap: false };
}
function computeRotation(hid, anchorYaw, isSevered, tick3, snap) {
  const lock = isSevered ? CFG2.LOCK_YAW_SEVERED : CFG2.LOCK_YAW;
  const amp = isSevered ? CFG2.IDLE_SWAY_SEVERED : CFG2.IDLE_SWAY;
  let ist = idleState.get(hid);
  if (!ist) {
    ist = { y: 0, x: 0, ty: 0, tx: 0, until: 0 };
    idleState.set(hid, ist);
  }
  if (tick3 >= ist.until) {
    const h = hashId3(hid + "|" + tick3), r1 = (h & 65535) / 65535, r2 = (h >>> 16 & 65535) / 65535;
    ist.ty = (r1 * 2 - 1) * amp * 0.55;
    ist.tx = (r2 * 2 - 1) * (isSevered ? 2 : 2.8);
    ist.until = tick3 + 50 + (h >>> 24 & 63);
  }
  ist.y = lerpAng(ist.y, ist.ty, 0.06);
  ist.x = lerp(ist.x, ist.tx, 0.06);
  const hs = hashId3(hid), p1 = CFG2.IDLE_PERIOD + (hs >>> 28 & 15) - 7, p2 = p1 * 0.63 | 0, p3 = p1 * 1.71 | 0;
  const t1 = (tick3 + hs % p1) * Math.PI * 2 / p1, t2 = (tick3 + hs * 3 % p2) * Math.PI * 2 / p2, t3 = (tick3 + hs * 7 % p3) * Math.PI * 2 / p3;
  let yawT = wrap180(anchorYaw + Math.sin(t1) * amp * 0.55 + Math.sin(t2) * amp * 0.25 + ist.y);
  let pitchT = CFG2.IDLE_PITCH + Math.sin(t3) * (isSevered ? 1.1 : 1.7) + ist.x;
  let dy = wrap180(yawT - anchorYaw);
  dy = clamp9(dy, -lock, lock);
  yawT = wrap180(anchorYaw + dy);
  pitchT = isSevered ? clamp9(pitchT, CFG2.PITCH_UP_SEVERED, CFG2.PITCH_DOWN_SEVERED) : clamp9(pitchT, -CFG2.PITCH_CLAMP, CFG2.PITCH_CLAMP);
  const st = rotState.get(hid) || { y: yawT, x: pitchT };
  if (snap) {
    st.y = yawT;
    st.x = pitchT;
    rotState.set(hid, st);
    return { x: st.x, y: st.y };
  }
  st.y = lerpAng(st.y, yawT, CFG2.ROT_SMOOTH);
  st.x = lerp(st.x, pitchT, CFG2.ROT_SMOOTH);
  rotState.set(hid, st);
  return { x: st.x, y: st.y };
}
function tick2() {
  const storms2 = currentStorms();
  if (!storms2.length) {
    stop();
    startProbe();
    return;
  }
  const heads = currentHeads();
  if (!heads.length) return;
  bindHeads(heads, storms2);
  const headsById = new Map(heads.map((h) => [h.id, h]));
  const boundByStorm = /* @__PURE__ */ new Map();
  for (const [hid, sid] of headToStorm) {
    const h = headsById.get(hid);
    if (!h) continue;
    let a = boundByStorm.get(sid);
    if (!a) boundByStorm.set(sid, a = []);
    a.push(hid);
  }
  const now = system30.currentTick;
  for (const s of storms2) {
    const sid = s.id, phase = phaseOf(s), isSev = isSeveredPhase(phase);
    const anchor = anchorFor(s, phase);
    if (!ok5(anchor) || anchor.dimension.id !== s.dimension.id) continue;
    let rawRot = { x: 0, y: 0 };
    try {
      rawRot = s.getRotation();
    } catch {
    }
    const side = stormGroup(s) !== "main";
    const seatRot = smoothCarrierRot(sid, rawRot, side);
    const origin = anchor.location, anchorYaw = rawRot.y;
    const bound = (boundByStorm.get(sid) || []).slice().sort();
    if (!bound.length) continue;
    const seats = seatSetFor(phase);
    const useN = Math.min(CFG2.MAX_HEADS, seats.length, bound.length);
    for (let i3 = 0; i3 < useN; i3++) {
      const hid = bound[i3], h = headsById.get(hid);
      if (!h || !ok5(h) || h.dimension.id !== s.dimension.id) continue;
      const tgt = localToWorld(origin, seatRot, seats[i3]);
      const sm = smoothPos(hid, tgt, side);
      const rot = computeRotation(hid, anchorYaw, isSev, now, sm.snap);
      try {
        h.teleport(sm.p, { dimension: s.dimension, checkForBlocks: false, keepVelocity: false, rotation: rot });
      } catch {
      }
    }
  }
}
function start() {
  if (run !== -1) return;
  run = system30.runInterval(tick2, 1);
}
function stop() {
  if (run === -1) return;
  system30.clearRun(run);
  run = -1;
}
function startProbe() {
  if (probe !== -1) return;
  probe = system30.runInterval(() => {
    if (currentStorms().length) {
      system30.clearRun(probe);
      probe = -1;
      start();
    }
  }, 1);
}
startProbe();

// src/systems/tentacleattacks.js
import { system as system31 } from "@minecraft/server";
var PROP2 = "decayed:tentacle_attack";
var SHOCK = "decayed:shockwave";
var TENT = "decayed:attack_tentacle";
var DISABLE_EV = "decayed:tentacle_attack_disable";
var obsCache = /* @__PURE__ */ new Map();
var nextOk = /* @__PURE__ */ new Map();
var disH = /* @__PURE__ */ new Map();
var rep = /* @__PURE__ */ new Map();
var underOk = /* @__PURE__ */ new Map();
var cmdOk = /* @__PURE__ */ new Map();
var bigPhaseOk = /* @__PURE__ */ new Map();
var abs = (n3) => n3 < 0 ? -n3 : n3;
var clamp10 = (v, a, b3) => v < a ? a : v > b3 ? b3 : v;
var sq = (n3) => n3 * n3;
var num3 = (v, f) => {
  const n3 = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n3) ? n3 : f;
};
var gN = (k, f, a = -1e9, b3 = 1e9) => clamp10(num3(Config.get(k, f), f), a, b3);
var gI = (k, f, a = -1e9, b3 = 1e9) => Math.floor(gN(k, f, a, b3));
var gB = (k, f) => {
  const v = Config.get(k, f);
  if (typeof v === "boolean") return v;
  if (typeof v === "number") return v !== 0;
  if (typeof v === "string") return v.toLowerCase() === "true";
  return f;
};
var gS = (k, f) => {
  const v = Config.get(k, f);
  return typeof v === "string" && v.length ? v : f;
};
var DEF4 = {
  check_interval: 6,
  player_outer_radius: 60,
  player_inner_radius: 15,
  player_inner_below_radius: 2,
  allow_mobs: false,
  mob_outer_radius: 70,
  mob_inner_radius: 18,
  max_below_hard: 40,
  max_above: 60,
  below_bias_start: 4,
  below_bias_strong: 10,
  shockwave_ring_radius: 22,
  // used as A-center radius (old feel)
  reset_ticks: 20 * 4,
  cooldown_a12: 20 * 4,
  cooldown_a_other: 20 * 6,
  cooldown_b: 20 * 15,
  cooldown_cmd: 20 * 10,
  max_repeat: 2,
  near_player_nudge: 2.5,
  cmd_max_y_offset: -1.2,
  cmd_spawn_attack_tentacle: true,
  cmd_attack_tentacle_event: "small",
  cmd_min_mark: 20,
  big_phase_attack_tentacle: true,
  big_phase_close_radius: 46,
  big_phase_tentacle_cooldown: 20 * 15,
  a_variant_min: 1,
  a_variant_max: 5,
  b_variant_min: 7,
  b_variant_max: 12,
  siege_selfdefense_radius: 10,
  expl_aggressive: 2,
  expl_defensive: 4,
  expl_siege: 3,
  expl_breaks_blocks: true
};
var cfg5 = { ...DEF4, r2: {} };
function reload4() {
  cfg5.check_interval = gI(
    "tentacles.check_interval",
    DEF4.check_interval,
    1,
    80
  );
  cfg5.player_outer_radius = gN(
    "tentacles.player_outer_radius",
    DEF4.player_outer_radius,
    8,
    500
  );
  cfg5.player_inner_radius = gN(
    "tentacles.player_inner_radius",
    DEF4.player_inner_radius,
    0,
    200
  );
  cfg5.player_inner_below_radius = gN(
    "tentacles.player_inner_below_radius",
    DEF4.player_inner_below_radius,
    0,
    200
  );
  cfg5.allow_mobs = gB("tentacles.allow_mobs", DEF4.allow_mobs);
  cfg5.mob_outer_radius = gN(
    "tentacles.mob_outer_radius",
    DEF4.mob_outer_radius,
    4,
    400
  );
  cfg5.mob_inner_radius = gN(
    "tentacles.mob_inner_radius",
    DEF4.mob_inner_radius,
    0,
    200
  );
  cfg5.max_below_hard = gN(
    "tentacles.max_below_hard",
    DEF4.max_below_hard,
    8,
    600
  );
  cfg5.max_above = gN("tentacles.max_above", DEF4.max_above, 8, 600);
  cfg5.below_bias_start = gN(
    "tentacles.below_bias_start",
    DEF4.below_bias_start,
    0,
    200
  );
  cfg5.below_bias_strong = gN(
    "tentacles.below_bias_strong",
    DEF4.below_bias_strong,
    0,
    300
  );
  cfg5.shockwave_ring_radius = gN(
    "tentacles.shockwave_ring_radius",
    DEF4.shockwave_ring_radius,
    2,
    120
  );
  cfg5.reset_ticks = gI("tentacles.reset_ticks", DEF4.reset_ticks, 1, 4e3);
  cfg5.cooldown_a12 = gI("tentacles.cooldown_a12", DEF4.cooldown_a12, 0, 4e3);
  cfg5.cooldown_a_other = gI(
    "tentacles.cooldown_a_other",
    DEF4.cooldown_a_other,
    0,
    4e3
  );
  cfg5.cooldown_b = gI("tentacles.cooldown_b", DEF4.cooldown_b, 0, 8e3);
  cfg5.cooldown_cmd = gI("tentacles.cooldown_cmd", DEF4.cooldown_cmd, 0, 8e3);
  cfg5.max_repeat = gI("tentacles.max_repeat", DEF4.max_repeat, 1, 10);
  cfg5.near_player_nudge = gN(
    "tentacles.near_player_nudge",
    DEF4.near_player_nudge,
    0,
    30
  );
  cfg5.cmd_max_y_offset = gN(
    "tentacles.cmd_max_y_offset",
    DEF4.cmd_max_y_offset,
    -60,
    20
  );
  cfg5.cmd_spawn_attack_tentacle = gB(
    "tentacles.cmd_spawn_attack_tentacle",
    DEF4.cmd_spawn_attack_tentacle
  );
  cfg5.cmd_attack_tentacle_event = gS(
    "tentacles.cmd_attack_tentacle_event",
    DEF4.cmd_attack_tentacle_event
  );
  cfg5.cmd_min_mark = gI("tentacles.cmd_min_mark", DEF4.cmd_min_mark, 0, 200);
  cfg5.big_phase_attack_tentacle = gB(
    "tentacles.big_phase_attack_tentacle",
    DEF4.big_phase_attack_tentacle
  );
  cfg5.big_phase_close_radius = gN(
    "tentacles.big_phase_close_radius",
    DEF4.big_phase_close_radius,
    2,
    100
  );
  cfg5.big_phase_tentacle_cooldown = gI(
    "tentacles.big_phase_tentacle_cooldown",
    DEF4.big_phase_tentacle_cooldown,
    20,
    8e3
  );
  cfg5.a_variant_min = gI("tentacles.a_variant_min", DEF4.a_variant_min, 0, 100);
  cfg5.a_variant_max = gI("tentacles.a_variant_max", DEF4.a_variant_max, 0, 100);
  cfg5.b_variant_min = gI("tentacles.b_variant_min", DEF4.b_variant_min, 0, 100);
  cfg5.b_variant_max = gI("tentacles.b_variant_max", DEF4.b_variant_max, 0, 100);
  cfg5.siege_selfdefense_radius = gN(
    "tentacles.siege_selfdefense_radius",
    DEF4.siege_selfdefense_radius,
    1,
    80
  );
  cfg5.expl_aggressive = gI(
    "tentacles.expl_aggressive",
    DEF4.expl_aggressive,
    0,
    12
  );
  cfg5.expl_defensive = gI(
    "tentacles.expl_defensive",
    DEF4.expl_defensive,
    0,
    12
  );
  cfg5.expl_siege = gI("tentacles.expl_siege", DEF4.expl_siege, 0, 12);
  cfg5.expl_breaks_blocks = gB(
    "tentacles.expl_breaks_blocks",
    DEF4.expl_breaks_blocks
  );
  cfg5.r2.po = sq(cfg5.player_outer_radius);
  cfg5.r2.pi = sq(cfg5.player_inner_radius);
  cfg5.r2.pib = sq(cfg5.player_inner_below_radius);
  cfg5.r2.mo = sq(cfg5.mob_outer_radius);
  cfg5.r2.mi = sq(cfg5.mob_inner_radius);
  cfg5.r2.siege = sq(cfg5.siege_selfdefense_radius);
}
reload4();
system31.runInterval(reload4, 40);
var deg2rad = (d) => d * (Math.PI / 180);
function getYaw(st) {
  try {
    const r = st.getRotation?.();
    if (r && typeof r.y === "number") return deg2rad(r.y);
  } catch {
  }
  try {
    const v = st.getViewDirection();
    const l = Math.hypot(v.x, v.z) || 1;
    return Math.atan2(v.z / l, v.x / l);
  } catch {
  }
  return 0;
}
function dirLocal(yaw, deg, off = 0) {
  const fx = Math.cos(yaw), fz = Math.sin(yaw), rx = -fz, rz = fx;
  const a = deg2rad((deg + off) % 360), c = Math.cos(a), s = Math.sin(a);
  return { x: fx * c + rx * s, z: fz * c + rz * s };
}
function makeArea(stLoc, yaw, deg, cR, r, val, ev, off = 0) {
  const d = dirLocal(yaw, deg, off);
  return {
    val,
    ev,
    c: { x: stLoc.x + d.x * cR, y: stLoc.y, z: stLoc.z + d.z * cR },
    r,
    r2: r * r
  };
}
function dist2xz(a, b3) {
  const dx = a.x - b3.x, dz = a.z - b3.z;
  return dx * dx + dz * dz;
}
function passY(pY, sY) {
  const dy = pY - sY;
  return !(dy < -cfg5.max_below_hard || dy > cfg5.max_above);
}
function setTent(st, v, ev) {
  let propSuccess = false;
  let evSuccess = false;
  try {
    st.setProperty(PROP2, v);
    propSuccess = true;
  } catch {
  }
  if (ev) {
    try {
      st.triggerEvent(ev);
      evSuccess = true;
    } catch {
    }
    try {
      st.runCommand?.(`event entity @s ${ev}`);
      evSuccess = true;
    } catch {
    }
  }
  return propSuccess || evSuccess;
}
function scheduleDisable(st) {
  const id = st.id, prev = disH.get(id);
  if (prev !== void 0)
    try {
      system31.clearRun(prev);
    } catch {
    }
  const h = system31.runTimeout(() => {
    try {
      if (st?.isValid) {
        let success = false;
        if (DISABLE_EV) {
          try {
            st.triggerEvent(DISABLE_EV);
            success = true;
          } catch {
          }
          try {
            st.runCommand?.(`event entity @s ${DISABLE_EV}`);
            success = true;
          } catch {
          }
        }
        try {
          if (setTent(st, 0, null)) success = true;
        } catch {
        }
      }
    } catch {
    }
    disH.delete(id);
  }, cfg5.reset_ticks);
  disH.set(id, h);
}
function pickShock(pLoc, c, r) {
  const dx = pLoc.x - c.x, dz = pLoc.z - c.z, d = Math.hypot(dx, dz);
  const maxR = Math.max(0.5, r - 0.7);
  let ux = 1, uz = 0, dist = d;
  if (d > 1e-4) {
    ux = dx / d;
    uz = dz / d;
  } else {
    const a = Math.random() * Math.PI * 2;
    ux = Math.cos(a);
    uz = Math.sin(a);
    dist = 0;
  }
  let desired = Math.min(maxR, Math.max(0.5, dist - cfg5.near_player_nudge));
  if (desired < 0.75) desired = Math.min(0.75, maxR);
  return { x: c.x + ux * desired, y: pLoc.y, z: c.z + uz * desired };
}
function isSkin1(d) {
  try {
    if (!d?.isValid || d.typeId !== "minecraft:ender_dragon") return false;
    return (d.getComponent("minecraft:skin_id")?.value ?? 0) === 1;
  } catch {
    return false;
  }
}
function getVar(d) {
  try {
    return d.getComponent("minecraft:variant")?.value ?? 0;
  } catch {
    return 0;
  }
}
function getMark(w) {
  try {
    return w.getComponent("minecraft:mark_variant")?.value ?? 0;
  } catch {
    return 0;
  }
}
function getHitResult(st, p) {
  const k = `${st.id}_${p.id}`, now = system31.currentTick, c = obsCache.get(k);
  if (c && now - c.t < 10 && !c.o) return null;
  try {
    const tp = p.location, s = { x: st.location.x, y: st.location.y + 2, z: st.location.z };
    const dx = tp.x - s.x, dy = tp.y - s.y, dz = tp.z - s.z, dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (dist >= 1) {
      const dir = { x: dx / dist, y: dy / dist, z: dz / dist };
      const hit = st.dimension.getBlockFromRay(s, dir, {
        maxDistance: dist,
        includeLiquidBlocks: false,
        includePassableBlocks: false
      });
      obsCache.set(k, { t: now, o: !!hit });
      return hit;
    }
  } catch {
  }
  obsCache.set(k, { t: now, o: false });
  return null;
}
function spawnSmall(dim, loc) {
  if (!cfg5.cmd_spawn_attack_tentacle) return;
  try {
    const t = dim.spawnEntity(TENT, loc);
    if (t?.isValid)
      try {
        t.triggerEvent(cfg5.cmd_attack_tentacle_event);
      } catch {
      }
  } catch {
  }
}
function targetsFor(st) {
  const out = [], stLoc = st.location, dimId = st.dimension?.id;
  const pls = cache.players || [];
  for (const p of pls) {
    if (!p?.isValid || p.dimension?.id !== dimId) continue;
    const pl = p.location;
    if (!passY(pl.y, stLoc.y)) continue;
    const r2 = dist2xz(pl, stLoc);
    const dy = pl.y - stLoc.y;
    if (r2 > cfg5.r2.po) continue;
    if (dy < -1 ? r2 < cfg5.r2.pib : r2 < cfg5.r2.pi) continue;
    out.push({ e: p, loc: pl, isP: true, dy, r2 });
  }
  if (cfg5.allow_mobs) {
    let ents = [];
    try {
      ents = st.dimension.getEntities({
        location: stLoc,
        maxDistance: cfg5.mob_outer_radius,
        excludeTypes: ["minecraft:ender_dragon", SHOCK]
      });
    } catch {
    }
    for (const e of ents) {
      if (!e?.isValid || e.typeId === "item") continue;
      const l = e.location;
      if (!passY(l.y, stLoc.y)) continue;
      const r2 = dist2xz(l, stLoc), dy = l.y - stLoc.y;
      if (r2 > cfg5.r2.mo) continue;
      if (dy < -1 ? r2 < cfg5.r2.mi : r2 < cfg5.r2.mi) continue;
      out.push({ e, loc: l, isP: false, dy, r2 });
    }
  }
  return out;
}
var OFF = 0;
var A_RADIUS_MAIN = 26;
var A_RADIUS_BOTTOM = 25;
var A_BELOW_BONUS = 14;
var B_RADIUS = 90;
var A_DEFS = [
  { deg: 45, r: A_RADIUS_MAIN, val: 5, ev: "decayed:tentacle_attack_a5" },
  { deg: 315, r: A_RADIUS_MAIN, val: 3, ev: "decayed:tentacle_attack_a3" },
  { deg: 270, r: A_RADIUS_MAIN, val: 4, ev: "decayed:tentacle_attack_a4" },
  { deg: 135, r: A_RADIUS_BOTTOM, val: 1, ev: "decayed:tentacle_attack_a1" },
  { deg: 225, r: A_RADIUS_BOTTOM, val: 2, ev: "decayed:tentacle_attack_a2" }
];
var B_DEFS = [
  { deg: 135, r: B_RADIUS, val: 6, ev: "decayed:tentacle_attack_b1" },
  { deg: 225, r: B_RADIUS, val: 7, ev: "decayed:tentacle_attack_b2" }
];
var UNDER_XZ = 8;
var UNDER_MIN_BELOW = 4;
var UNDER_MAX_BELOW = 180;
var UNDER_CD = 20 * 8;
function drillObstruction(dim, startLoc, targetLoc, source) {
  if (!dim || !startLoc || !targetLoc) return;
  const dx = targetLoc.x - startLoc.x;
  const dy = targetLoc.y - startLoc.y;
  const dz = targetLoc.z - startLoc.z;
  const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (dist < 0.1) return;
  const ux = dx / dist, uy = dy / dist, uz = dz / dist;
  const step = 1.5;
  const count = Math.min(8, Math.floor(dist / step));
  let currentX = startLoc.x;
  let currentY = startLoc.y;
  let currentZ = startLoc.z;
  let i3 = 0;
  const interval = system31.runInterval(() => {
    if (i3 >= count) {
      system31.clearRun(interval);
      return;
    }
    currentX += ux * step;
    currentY += uy * step;
    currentZ += uz * step;
    try {
      dim.createExplosion({ x: currentX, y: currentY, z: currentZ }, 3, {
        breaksBlocks: true,
        source
      });
    } catch {
    }
    i3++;
  }, 2);
}
function underSlam(st, tick3) {
  const id = st.id, ok7 = underOk.get(id) || 0;
  if (tick3 < ok7) return;
  const pls = cache.players || [];
  if (!pls.length) return;
  const s = st.location, dimId = st.dimension?.id;
  for (const p of pls) {
    if (!p?.isValid || p.dimension?.id !== dimId) continue;
    const l = p.location;
    if (abs(l.x - s.x) > UNDER_XZ || abs(l.z - s.z) > UNDER_XZ) continue;
    const dy = l.y - s.y;
    if (dy > -UNDER_MIN_BELOW || dy < -UNDER_MAX_BELOW) continue;
    const hit = getHitResult(st, p);
    if (hit) {
      if (hit.block) {
        drillObstruction(st.dimension, hit.block.location, p.location, st);
        underOk.set(id, tick3 + 40);
        return;
      }
      continue;
    }
    const pos = { x: l.x, y: l.y, z: l.z };
    try {
      st.dimension.spawnEntity(TENT, pos);
    } catch {
    }
    try {
      st.dimension.createExplosion(pos, 2, { breaksBlocks: false, source: st });
    } catch {
    }
    underOk.set(id, tick3 + UNDER_CD);
    return;
  }
}
system31.runInterval(() => {
  const tick3 = system31.currentTick;
  if (tick3 % 100 === 0) obsCache.clear();
  const dragons = cache.dragons || [], cws = cache.commandedWithers || [], pls = cache.players || [];
  if (!dragons.length && !cws.length || !pls.length) return;
  if (tick3 % cfg5.check_interval !== 0) return;
  for (const d of dragons) if (isSkin1(d)) underSlam(d, tick3);
  for (const w of cws)
    if (w?.isValid && getMark(w) > Math.max(23, cfg5.cmd_min_mark - 1)) underSlam(w, tick3);
  for (const w of cws) {
    if (!w?.isValid) continue;
    const mark = getMark(w);
    if (mark < cfg5.cmd_min_mark) continue;
    if (mark < 30) continue;
    const id = w.id, ok7 = cmdOk.get(id) || 0;
    if (tick3 < ok7) continue;
    const a = (w.getDynamicProperty("q_last_action") ?? 0) | 0;
    const base = cfg5.cooldown_cmd;
    const cd2 = a === 0 ? Math.max(20, Math.floor(base * 0.5)) : a === 1 ? base : Math.floor(base * 1.5);
    const maxDist = a === 0 ? 15 : a === 1 ? 10 : cfg5.siege_selfdefense_radius;
    const max2 = maxDist * maxDist;
    const wLoc = w.location, dimId = w.dimension?.id;
    let best = null, best2 = 1e30;
    let drillTarget = null, drill2 = 1e30, drillHit = null;
    for (const p of cache.players || []) {
      if (!p?.isValid || p.dimension?.id !== dimId) continue;
      const l = p.location, dy = l.y - wLoc.y;
      if (dy < -cfg5.max_below_hard || dy > cfg5.max_above) continue;
      const d24 = dist2xz(l, wLoc);
      if (d24 > max2) continue;
      const hit = getHitResult(w, p);
      if (hit) {
        if (d24 < drill2) {
          drill2 = d24;
          drillTarget = p;
          drillHit = hit;
        }
      } else {
        if (d24 < best2) {
          best2 = d24;
          best = p;
        }
      }
    }
    if (best) {
      let pos = { ...best.location };
      const maxY = wLoc.y + cfg5.cmd_max_y_offset;
      if (pos.y > maxY) pos.y = maxY;
      spawnSmall(w.dimension, pos);
      try {
        const pwr = a === 0 ? cfg5.expl_aggressive : a === 1 ? cfg5.expl_defensive : cfg5.expl_siege;
        if (pwr > 0)
          w.dimension.createExplosion(pos, pwr, {
            breaksBlocks: cfg5.expl_breaks_blocks,
            source: w
          });
      } catch {
      }
      cmdOk.set(id, tick3 + cd2);
    } else if (drillHit && drillHit.block && drillTarget) {
      drillObstruction(w.dimension, drillHit.block.location, drillTarget.location, w);
      cmdOk.set(id, tick3 + 30);
    }
  }
  if (cfg5.big_phase_attack_tentacle) {
    const bigPhases = [...dragons, ...cws];
    for (const st of bigPhases) {
      if (!st?.isValid) continue;
      if (st.typeId === "minecraft:ender_dragon" && !isSkin1(st)) continue;
      if (st.typeId !== "minecraft:ender_dragon" && getMark(st) < cfg5.cmd_min_mark) continue;
      const id = st.id;
      const ok7 = bigPhaseOk.get(id) || 0;
      if (tick3 < ok7) continue;
      const stLoc = st.location;
      const dimId = st.dimension?.id;
      let foundClose = false;
      for (const p of pls) {
        if (!p?.isValid || p.dimension?.id !== dimId) continue;
        const pLoc = p.location;
        const dx = pLoc.x - stLoc.x;
        const dz = pLoc.z - stLoc.z;
        const d24 = dx * dx + dz * dz;
        const closeRadius2 = cfg5.big_phase_close_radius * cfg5.big_phase_close_radius;
        if (d24 < closeRadius2) {
          foundClose = true;
          break;
        }
      }
      if (!foundClose) continue;
      try {
        const t = st.dimension.spawnEntity(TENT, stLoc);
        if (t?.isValid) {
          try {
            t.triggerEvent("decayed:tentacle_attack_a1");
          } catch {
          }
        }
      } catch {
      }
      try {
        st.dimension.createExplosion(stLoc, 3, { breaksBlocks: cfg5.expl_breaks_blocks, source: st });
      } catch {
      }
      bigPhaseOk.set(id, tick3 + cfg5.big_phase_tentacle_cooldown);
    }
  }
  for (const st of dragons) {
    if (!isSkin1(st)) continue;
    const v = getVar(st);
    const isA = v >= cfg5.a_variant_min && v <= cfg5.a_variant_max, isB = v >= cfg5.b_variant_min && v <= cfg5.b_variant_max;
    if (!isA && !isB) continue;
    const id = st.id, stLoc = st.location, yaw = getYaw(st);
    const ai = (st.getDynamicProperty("q_last_action") ?? 0) | 0, siege = ai === 2;
    const cR_A = cfg5.shockwave_ring_radius;
    const cR_B = cfg5.shockwave_ring_radius * 1.75;
    const defs = isB ? B_DEFS : A_DEFS;
    const areas = new Array(defs.length);
    for (let k = 0; k < defs.length; k++) {
      const d = defs[k];
      areas[k] = makeArea(
        stLoc,
        yaw,
        d.deg,
        isB ? cR_B : cR_A,
        d.r,
        d.val,
        d.ev,
        OFF
      );
    }
    const list = targetsFor(st);
    let bestP = null, bestIdx = -1, bestScore = 1e30, altIdx = -1, altScore = 1e30;
    let bestDrillHit = null;
    let bestDrillScore = 1e30;
    let bestDrillTarget = null;
    const rs = rep.get(id) || { last: -1, streak: 0 };
    for (const t of list) {
      const e = t.e;
      let hit = null;
      if (t.isP) {
        hit = getHitResult(st, e);
      }
      if (siege && t.r2 > cfg5.r2.siege) continue;
      const isBelow = t.dy < -cfg5.below_bias_start, isBelowStrong = t.dy < -cfg5.below_bias_strong;
      for (let a = 0; a < areas.length; a++) {
        const ar = areas[a];
        if (!isB) {
          const isBottomTentacle = ar.val === 1 || ar.val === 2;
          const isTopTentacle = ar.val === 3 || ar.val === 4 || ar.val === 5;
          if (t.dy < -cfg5.below_bias_start && !isBottomTentacle) continue;
          if (t.dy >= -cfg5.below_bias_start && !isTopTentacle) continue;
        }
        let per2 = nextOk.get(id);
        if (!per2 || typeof per2.get !== "function") {
          per2 = /* @__PURE__ */ new Map();
          nextOk.set(id, per2);
        }
        if (tick3 < (per2.get(ar.val) || 0)) continue;
        let r2 = ar.r2;
        if (!isB && isBelow && (ar.val === 1 || ar.val === 2)) {
          const rr = ar.r + (isBelowStrong ? A_BELOW_BONUS * 1.35 : A_BELOW_BONUS);
          r2 = rr * rr;
        }
        const dx = t.loc.x - ar.c.x, dz = t.loc.z - ar.c.z, d24 = dx * dx + dz * dz;
        if (d24 > r2) continue;
        let score = d24 + t.r2 * 0.15;
        if (!isB && isBelow && (ar.val === 1 || ar.val === 2))
          score *= isBelowStrong ? 0.18 : 0.25;
        if (hit) {
          if (score < bestDrillScore) {
            bestDrillScore = score;
            bestDrillHit = hit;
            bestDrillTarget = e;
          }
        } else {
          if (score < bestScore) {
            bestScore = score;
            bestP = e;
            bestIdx = a;
          }
          if (ar.val !== rs.last && score < altScore) {
            altScore = score;
            altIdx = a;
          }
        }
      }
    }
    if ((!bestP || bestIdx < 0) && bestDrillHit && bestDrillHit.block && bestDrillTarget) {
      drillObstruction(st.dimension, bestDrillHit.block.location, bestDrillTarget.location, st);
      continue;
    }
    if (!bestP || bestIdx < 0) continue;
    let idx = bestIdx, val = areas[idx].val;
    if (rs.last === val && rs.streak >= cfg5.max_repeat) {
      if (altIdx >= 0) {
        idx = altIdx;
        val = areas[idx].val;
      } else {
        let closestDiffIdx = -1;
        let closestDiffScore = 1e30;
        for (let a = 0; a < areas.length; a++) {
          if (areas[a].val === rs.last) continue;
          if (bestP) {
            const ar = areas[a];
            const dx = bestP.location.x - ar.c.x, dz = bestP.location.z - ar.c.z, d24 = dx * dx + dz * dz;
            let score = d24 + dist2xz(bestP.location, st.location) * 0.15;
            if (score < closestDiffScore) {
              closestDiffScore = score;
              closestDiffIdx = a;
            }
          }
        }
        if (closestDiffIdx >= 0) {
          idx = closestDiffIdx;
          val = areas[idx].val;
        }
      }
    }
    const area = areas[idx];
    setTent(st, val, area.ev);
    try {
      const pos = pickShock(bestP.location, area.c, area.r);
      st.dimension.spawnEntity(SHOCK, pos);
      const pwr = ai === 0 ? cfg5.expl_aggressive : ai === 1 ? cfg5.expl_defensive : cfg5.expl_siege;
      if (pwr > 0)
        st.dimension.createExplosion(pos, pwr, {
          breaksBlocks: cfg5.expl_breaks_blocks,
          source: st
        });
    } catch {
    }
    scheduleDisable(st);
    if (rs.last === val) rs.streak++;
    else {
      rs.last = val;
      rs.streak = 1;
    }
    rep.set(id, rs);
    let cd2 = isB ? cfg5.cooldown_b : val === 1 || val === 2 ? cfg5.cooldown_a12 : cfg5.cooldown_a_other;
    let per = nextOk.get(id);
    if (!per || typeof per.get !== "function") {
      per = /* @__PURE__ */ new Map();
      nextOk.set(id, per);
    }
    per.set(val, tick3 + cd2);
  }
}, 1);

// src/systems/formidibomb.js
import { system as system32, world as world27, GameMode as GameMode4, BlockPermutation as BlockPermutation4 } from "@minecraft/server";
var FORMIDIBOMB_ID = "decayed:formidibomb";
var PRIMED_FORMIDIBOMB_ID = "decayed:primed_formidibomb";
var EXPLOSION_ENTITY_ID = "decayed:formidi_explosion";
var AIR_PERM2;
system32.run(() => {
  AIR_PERM2 = BlockPermutation4.resolve("minecraft:air");
});
var DEF5 = {
  checkInterval: 20,
  // ticks
  radius: 6,
  yRange: 4,
  survivalRequireTable: true,
  survivalRemoveTable: true,
  nonSurvivalExplosionOnBreak: true,
  nonSurvivalDurabilityPerCheck: 1
};
function itemDurabilityDecrease(itemStack, player, decreaseAmount = 1) {
  try {
    const enchantComp = itemStack.getComponent("enchantable");
    const unbreakingLvl = enchantComp?.getEnchantment("unbreaking")?.level ?? 0;
    const breakChance = 100 / (unbreakingLvl + 1);
    const randomChance = Math.random() * 100;
    if (breakChance < randomChance) return itemStack;
    const durability = itemStack.getComponent("durability");
    if (!durability) return itemStack;
    try {
      durability.damage += decreaseAmount;
      return itemStack;
    } catch {
      try {
        player.dimension.playSound("random.break", player.location);
      } catch {
      }
      return null;
    }
  } catch {
    return itemStack;
  }
}
function getInvContainer(player) {
  try {
    return player.getComponent("inventory")?.container ?? null;
  } catch {
    return null;
  }
}
function findNearestCraftingTable(player, radius, yRange) {
  const dim = player.dimension;
  if (!dim) return null;
  const base = player.location;
  const baseX = Math.floor(base.x);
  const baseY = Math.floor(base.y);
  const baseZ = Math.floor(base.z);
  let best = null;
  let bestDistSq = Infinity;
  for (let dx = -radius; dx <= radius; dx++) {
    for (let dy = -yRange; dy <= yRange; dy++) {
      for (let dz = -radius; dz <= radius; dz++) {
        const pos = { x: baseX + dx, y: baseY + dy, z: baseZ + dz };
        let block;
        try {
          block = dim.getBlock(pos);
        } catch {
          continue;
        }
        if (!block) continue;
        if (block.typeId !== "minecraft:crafting_table" && block.typeId !== "decayed:storymode_crafting_table") continue;
        const distSq = dx * dx + dy * dy + dz * dz;
        if (distSq < bestDistSq) {
          bestDistSq = distSq;
          best = { block, location: block.location };
        }
      }
    }
  }
  return best;
}
function isSurvivalMode(gm) {
  return gm === GameMode4.survival || gm === GameMode4.Survival || // just in case your runtime exposes this
  gm === "survival";
}
function handlePlayerFormidibomb(player) {
  const dim = player.dimension;
  if (!dim) return;
  const radius = Math.max(1, Math.floor(Config.get("formidibomb.crafting_table_radius", DEF5.radius)));
  const yRange = Math.max(0, Math.floor(Config.get("formidibomb.crafting_table_y_range", DEF5.yRange)));
  const survivalRequireTable = Config.get("formidibomb.survival.require_table", DEF5.survivalRequireTable) === true;
  const survivalRemoveTable = Config.get("formidibomb.survival.remove_table", DEF5.survivalRemoveTable) !== false;
  const nonSurvivalExplosionOnBreak = Config.get("formidibomb.non_survival.spawn_explosion_on_break", DEF5.nonSurvivalExplosionOnBreak) !== false;
  const nonSurvivalDurabilityPerCheck = Math.max(0, Math.floor(Config.get("formidibomb.non_survival.durability_per_check", DEF5.nonSurvivalDurabilityPerCheck)));
  let gm;
  try {
    gm = player.getGameMode();
  } catch {
    gm = void 0;
  }
  const container = getInvContainer(player);
  if (!container) return;
  const survival = isSurvivalMode(gm);
  const size = container.size ?? 0;
  for (let i3 = 0; i3 < size; i3++) {
    const item = container.getItem(i3);
    if (!item) continue;
    if (item.typeId !== FORMIDIBOMB_ID) continue;
    if (survival) {
      const tableInfo = findNearestCraftingTable(player, radius, yRange);
      if (!tableInfo && survivalRequireTable) continue;
      let spawnPos;
      let tableBlock = null;
      if (tableInfo) {
        tableBlock = tableInfo.block;
        const bLoc = tableInfo.location;
        spawnPos = { x: bLoc.x + 0.5, y: bLoc.y, z: bLoc.z + 0.5 };
      } else {
        const loc = player.location;
        spawnPos = {
          x: Math.floor(loc.x) + 0.5,
          y: Math.floor(loc.y),
          z: Math.floor(loc.z) + 0.5
        };
      }
      try {
        dim.spawnEntity(PRIMED_FORMIDIBOMB_ID, spawnPos);
      } catch {
        continue;
      }
      if (tableBlock && survivalRemoveTable) {
        try {
          tableBlock.setPermutation(AIR_PERM2);
        } catch {
        }
      }
      if ((item.amount ?? 1) > 1) {
        item.amount -= 1;
        try {
          container.setItem(i3, item);
        } catch {
        }
      } else {
        try {
          container.setItem(i3, void 0);
        } catch {
          try {
            container.setItem(i3, null);
          } catch {
          }
        }
      }
      continue;
    }
    const updated = itemDurabilityDecrease(item, player, nonSurvivalDurabilityPerCheck);
    if (!updated) {
      if (nonSurvivalExplosionOnBreak) {
        try {
          dim.spawnEntity(EXPLOSION_ENTITY_ID, {
            x: player.location.x,
            y: player.location.y,
            z: player.location.z
          });
        } catch {
        }
      }
      try {
        container.setItem(i3, void 0);
      } catch {
        try {
          container.setItem(i3, null);
        } catch {
        }
      }
    } else {
      try {
        container.setItem(i3, updated);
      } catch {
      }
    }
  }
}
var nextRunTick = 0;
system32.runInterval(() => {
  const now = system32.currentTick;
  const interval = Math.max(1, Math.floor(Config.get("formidibomb.check_interval", DEF5.checkInterval)));
  if (now < nextRunTick) return;
  nextRunTick = now + interval;
  for (const player of world27.getPlayers()) {
    if (!player || !player.isValid) continue;
    handlePlayerFormidibomb(player);
  }
}, 1);

// src/systems/destruction.js
import { system as system33, BlockPermutation as BlockPermutation5 } from "@minecraft/server";
var AIR;
system33.run(() => {
  AIR = BlockPermutation5.resolve("minecraft:air");
});
var clamp11 = (v, a, b3) => v < a ? a : v > b3 ? b3 : v;
var n = (k, d) => {
  const v = Config.get(k, d), x = typeof v === "number" ? v : Number(v);
  return Number.isFinite(x) ? x : d;
};
var i = (k, d) => Math.floor(n(k, d));
var b = (k, d) => Config.get(k, d) !== false;
var ri = (a, b3) => a + (Math.random() * (b3 - a + 1) | 0);
var DEF6 = {
  enabled: true,
  overworldOnly: true,
  tick: 6,
  scanStep: 2,
  scanStartOffset: -10,
  worldMinY: -64,
  maxRadius: 28,
  attemptsPerBite: 20,
  blobSkipChance: 0.25,
  particle: {
    enabled: true,
    id: "decayed:storm_cluster_fake",
    chance: 0.25
  },
  filters: {
    eatObsidian: false,
    eatLiquids: false,
    eatBedrock: false,
    eatCmdBlocks: false,
    eatBarrier: false,
    eatStructureBlocks: false
  },
  groups: {
    classic: { radius: 14, maxBites: 4, columnHeight: 3, scanDepth: 40, blobRadius: 1 },
    huge: { radius: 21, maxBites: 6, columnHeight: 3, scanDepth: 48, blobRadius: 2 },
    devour: { radius: 28, maxBites: 8, columnHeight: 3, scanDepth: 56, blobRadius: 2 }
  },
  ai: {
    enabled: true,
    aggressive: { bitesMult: 1.3 },
    defensive: { bitesMult: 0.5 },
    siege: { radiusMult: 1.5, bitesMult: 1.5, blobAdd: 1 },
    // optional StormAI exported vars
    useStormAI: true,
    alertnessRadiusScale: 0,
    // 0 disables
    alertnessBitesScale: 0
    // 0 disables
  }
};
var C = () => ({
  enabled: b("stormBehavior.destruction.enabled", DEF6.enabled),
  overworldOnly: b("stormBehavior.destruction.overworld_only", DEF6.overworldOnly),
  tick: clamp11(i("stormBehavior.destruction.tick_interval", DEF6.tick), 1, 80),
  scanStep: clamp11(i("stormBehavior.destruction.scan_step", DEF6.scanStep), 1, 16),
  scanStartOffset: clamp11(i("stormBehavior.destruction.scan_start_offset", DEF6.scanStartOffset), -64, 64),
  worldMinY: clamp11(i("stormBehavior.destruction.world_min_y", DEF6.worldMinY), -128, 0),
  maxRadius: clamp11(i("stormBehavior.destruction.max_radius", DEF6.maxRadius), 4, 64),
  attemptsPerBite: clamp11(i("stormBehavior.destruction.attempts_per_bite", DEF6.attemptsPerBite), 1, 80),
  blobSkipChance: clamp11(n("stormBehavior.destruction.blob_skip_chance", DEF6.blobSkipChance), 0, 1),
  particle: {
    enabled: b("stormBehavior.destruction.particle.enabled", DEF6.particle.enabled),
    id: String(Config.get("stormBehavior.destruction.particle.id", DEF6.particle.id) ?? DEF6.particle.id),
    chance: clamp11(n("stormBehavior.destruction.particle.chance", DEF6.particle.chance), 0, 1)
  },
  filters: {
    eatObsidian: b("stormBehavior.destruction.filters.eat_obsidian", DEF6.filters.eatObsidian),
    eatLiquids: b("stormBehavior.destruction.filters.eat_liquids", DEF6.filters.eatLiquids),
    eatBedrock: b("stormBehavior.destruction.filters.eat_bedrock", DEF6.filters.eatBedrock),
    eatCmdBlocks: b("stormBehavior.destruction.filters.eat_command_blocks", DEF6.filters.eatCmdBlocks),
    eatBarrier: b("stormBehavior.destruction.filters.eat_barrier", DEF6.filters.eatBarrier),
    eatStructureBlocks: b("stormBehavior.destruction.filters.eat_structure_blocks", DEF6.filters.eatStructureBlocks)
  },
  groups: {
    classic: {
      radius: n("stormBehavior.destruction.groups.classic.radius", DEF6.groups.classic.radius),
      maxBites: n("stormBehavior.destruction.groups.classic.max_bites", DEF6.groups.classic.maxBites),
      columnHeight: n("stormBehavior.destruction.groups.classic.column_height", DEF6.groups.classic.columnHeight),
      scanDepth: n("stormBehavior.destruction.groups.classic.scan_depth", DEF6.groups.classic.scanDepth),
      blobRadius: n("stormBehavior.destruction.groups.classic.blob_radius", DEF6.groups.classic.blobRadius)
    },
    huge: {
      radius: n("stormBehavior.destruction.groups.huge.radius", DEF6.groups.huge.radius),
      maxBites: n("stormBehavior.destruction.groups.huge.max_bites", DEF6.groups.huge.maxBites),
      columnHeight: n("stormBehavior.destruction.groups.huge.column_height", DEF6.groups.huge.columnHeight),
      scanDepth: n("stormBehavior.destruction.groups.huge.scan_depth", DEF6.groups.huge.scanDepth),
      blobRadius: n("stormBehavior.destruction.groups.huge.blob_radius", DEF6.groups.huge.blobRadius)
    },
    devour: {
      radius: n("stormBehavior.destruction.groups.devour.radius", DEF6.groups.devour.radius),
      maxBites: n("stormBehavior.destruction.groups.devour.max_bites", DEF6.groups.devour.maxBites),
      columnHeight: n("stormBehavior.destruction.groups.devour.column_height", DEF6.groups.devour.columnHeight),
      scanDepth: n("stormBehavior.destruction.groups.devour.scan_depth", DEF6.groups.devour.scanDepth),
      blobRadius: n("stormBehavior.destruction.groups.devour.blob_radius", DEF6.groups.devour.blobRadius)
    }
  },
  ai: {
    enabled: b("stormBehavior.destruction.ai.enabled", DEF6.ai.enabled),
    aggressive: { bitesMult: n("stormBehavior.destruction.ai.aggressive.bites_mult", DEF6.ai.aggressive.bitesMult) },
    defensive: { bitesMult: n("stormBehavior.destruction.ai.defensive.bites_mult", DEF6.ai.defensive.bitesMult) },
    siege: {
      radiusMult: n("stormBehavior.destruction.ai.siege.radius_mult", DEF6.ai.siege.radiusMult),
      bitesMult: n("stormBehavior.destruction.ai.siege.bites_mult", DEF6.ai.siege.bitesMult),
      blobAdd: i("stormBehavior.destruction.ai.siege.blob_add", DEF6.ai.siege.blobAdd)
    },
    useStormAI: b("stormBehavior.destruction.ai.use_stormai", DEF6.ai.useStormAI),
    alertnessRadiusScale: clamp11(n("stormBehavior.destruction.ai.alertness_radius_scale", DEF6.ai.alertnessRadiusScale), 0, 2),
    alertnessBitesScale: clamp11(n("stormBehavior.destruction.ai.alertness_bites_scale", DEF6.ai.alertnessBitesScale), 0, 4)
  }
});
var MASK_R = 0;
var MASK = [];
var buildMask = (r) => {
  const out = [], r2 = r * r;
  for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
    const d = dx * dx + dz * dz;
    if (!d || d > r2) continue;
    out.push({ dx, dz, d });
  }
  out.sort((a, b3) => a.d - b3.d);
  return out;
};
var ensureMask = (r) => {
  if (r === MASK_R && MASK.length) return;
  MASK_R = r;
  MASK = buildMask(r);
};
var getGroup = (e) => {
  let s = 0, v = 0;
  try {
    s = e.getComponent("minecraft:skin_id")?.value ?? 0;
  } catch {
  }
  try {
    v = e.getComponent("minecraft:variant")?.value ?? 0;
  } catch {
  }
  if (s === 1 && v >= 1 && v <= 9) return "classic";
  if (s === 1 && v >= 10 && v <= 12) return "huge";
  if (s === 3 && v >= 16 && v <= 22) return "devour";
  return null;
};
var canEat = (blk, f) => {
  if (!blk) return false;
  const id = blk.typeId;
  if (id === "minecraft:air") return false;
  if (!f.eatLiquids && (id === "minecraft:water" || id === "minecraft:lava")) return false;
  if (!f.eatBedrock && id === "minecraft:bedrock") return false;
  if (!f.eatCmdBlocks && (id === "minecraft:command_block" || id === "decayed:command_block")) return false;
  if (!f.eatBarrier && id === "minecraft:barrier") return false;
  if (!f.eatStructureBlocks && (id === "minecraft:structure_block" || id === "minecraft:structure_void")) return false;
  if (!f.eatObsidian && id === "minecraft:obsidian") return false;
  return true;
};
function processStorm(e, c) {
  const dim = e.dimension;
  if (!dim) return;
  if (c.overworldOnly && dim.id !== "minecraft:overworld") return;
  const g = getGroup(e);
  if (!g) return;
  const base = c.groups[g];
  if (!base) return;
  ensureMask(c.maxRadius);
  if (!MASK.length) return;
  const aiAction = e.getDynamicProperty("q_last_action") ?? 0;
  let radius = base.radius, bites = base.maxBites, colH = base.columnHeight, depth = base.scanDepth, blob = base.blobRadius;
  if (c.ai.enabled) {
    if (aiAction === 2) {
      radius *= c.ai.siege.radiusMult;
      bites *= c.ai.siege.bitesMult;
      blob += c.ai.siege.blobAdd;
    } else if (aiAction === 0) {
      bites *= c.ai.aggressive.bitesMult;
    } else if (aiAction === 1) {
      bites *= c.ai.defensive.bitesMult;
    }
    if (c.ai.useStormAI) {
      const A = StormAI.alertness ?? 0;
      if (c.ai.alertnessRadiusScale > 0) radius *= 1 + A * c.ai.alertnessRadiusScale;
      if (c.ai.alertnessBitesScale > 0) bites *= 1 + A * c.ai.alertnessBitesScale;
    }
  }
  radius = clamp11(radius, 1, c.maxRadius);
  bites = Math.max(0, Math.floor(bites));
  colH = Math.max(1, Math.floor(colH));
  depth = Math.max(1, Math.floor(depth));
  blob = Math.max(0, Math.floor(blob));
  if (bites <= 0) return;
  const loc = e.location;
  const bx = Math.floor(loc.x), bz = Math.floor(loc.z);
  const r2 = radius * radius;
  let done = 0, tries = 0;
  const maxTries = bites * c.attemptsPerBite;
  while (done < bites && tries < maxTries) {
    tries++;
    const m = MASK[ri(0, MASK.length - 1)];
    if (m.d > r2) continue;
    const x = bx + m.dx, z = bz + m.dz;
    const startY = Math.floor(loc.y + c.scanStartOffset);
    const minY = Math.max(c.worldMinY, startY - depth);
    for (let y = startY; y >= minY; y -= c.scanStep) {
      let hit;
      try {
        hit = dim.getBlock({ x, y, z });
      } catch {
        continue;
      }
      if (!hit) continue;
      if (hit.typeId === "minecraft:air") continue;
      if (!canEat(hit, c.filters)) break;
      for (let ox = -blob; ox <= blob; ox++) for (let oz = -blob; oz <= blob; oz++) {
        if (ox * ox + oz * oz > blob * blob) continue;
        if (Math.random() < c.blobSkipChance) continue;
        const nx = x + ox, nz = z + oz;
        const d = ri(1, colH);
        for (let dy = 0; dy > -d; dy--) {
          const ty = y + dy;
          let t;
          try {
            t = dim.getBlock({ x: nx, y: ty, z: nz });
          } catch {
            continue;
          }
          if (!t || !canEat(t, c.filters)) continue;
          try {
            t.setPermutation(AIR);
          } catch {
          }
          if (c.particle.enabled && c.particle.chance > 0 && Math.random() < c.particle.chance) {
            try {
              dim.spawnParticle(c.particle.id, { x: nx + 0.5, y: ty + 0.5, z: nz + 0.5 });
            } catch {
            }
          }
        }
      }
      done++;
      break;
    }
  }
}
system33.runInterval(() => {
  const c = C();
  if (!c.enabled) return;
  const ds = cache.dragons || [];
  if (!ds.length) return;
  for (const e of ds) {
    if (!e || !e.isValid) continue;
    let fam = null;
    try {
      fam = e.getComponent("minecraft:type_family");
    } catch {
    }
    if (!fam || !fam.hasTypeFamily("main_wither_storm")) continue;
    let skin3 = 0;
    try {
      skin3 = e.getComponent("minecraft:skin_id")?.value ?? 0;
    } catch {
    }
    if (skin3 !== 1 && skin3 !== 3) continue;
    try {
      processStorm(e, c);
    } catch {
    }
  }
}, DEF6.tick);

// src/systems/dynamicflight.js
import { system as system34, world as world28 } from "@minecraft/server";
var DEF7 = { enabled: true, tickInterval: 2, terrainScanInterval: 6, groundScanRadius: 8, hoverPeriodTicks: 70, hoverBaseAmp: 1.23, hoverExtraAmp: 0.52, sideSwayAmp: 2, liftNear: 0.5, liftMid: 0.3, liftFar: 0.1, dropDeep: -0.5, dropMid: -0.3, dropShallow: -0.1, hugeBias: 0.35, devourBias: 0.35, aiEnabled: true, aiAggressiveBias: -0.1, aiDefensiveBias: 0.08, aiSiegeBias: 0.04, procLiftPerPoint: 0, procLiftCap: 64 };
var MAX_RADIUS = 12;
var OFFSETS = [];
for (let dx = -MAX_RADIUS; dx <= MAX_RADIUS; dx++) for (let dz = -MAX_RADIUS; dz <= MAX_RADIUS; dz++) OFFSETS.push({ dx, dz });
var flightState = /* @__PURE__ */ new Map();
var altitudeCache = /* @__PURE__ */ new Map();
var clamp12 = (v, min, max) => v < min ? min : v > max ? max : v;
var asNum = (v, f) => {
  const n3 = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n3) ? n3 : f;
};
var asInt = (v, f) => Math.floor(asNum(v, f));
var cfg6 = () => ({
  enabled: Config.get("flight.enabled", DEF7.enabled) !== false,
  tickInterval: clamp12(asInt(Config.get("flight.tick_interval", DEF7.tickInterval), DEF7.tickInterval), 1, 40),
  terrainScanInterval: clamp12(asInt(Config.get("flight.terrain_scan_interval", DEF7.terrainScanInterval), DEF7.terrainScanInterval), 1, 80),
  groundScanRadius: clamp12(asInt(Config.get("flight.ground_scan_radius", DEF7.groundScanRadius), DEF7.groundScanRadius), 1, MAX_RADIUS),
  hoverPeriodTicks: clamp12(asInt(Config.get("flight.hover_period_ticks", DEF7.hoverPeriodTicks), DEF7.hoverPeriodTicks), 10, 800),
  hoverBaseAmp: asNum(Config.get("flight.hover_base_amp", DEF7.hoverBaseAmp), DEF7.hoverBaseAmp),
  hoverExtraAmp: asNum(Config.get("flight.hover_extra_amp", DEF7.hoverExtraAmp), DEF7.hoverExtraAmp),
  sideSwayAmp: asNum(Config.get("flight.side_sway_amp", DEF7.sideSwayAmp), DEF7.sideSwayAmp),
  liftNear: asNum(Config.get("flight.lift_near", DEF7.liftNear), DEF7.liftNear),
  liftMid: asNum(Config.get("flight.lift_mid", DEF7.liftMid), DEF7.liftMid),
  liftFar: asNum(Config.get("flight.lift_far", DEF7.liftFar), DEF7.liftFar),
  dropDeep: asNum(Config.get("flight.drop_deep", DEF7.dropDeep), DEF7.dropDeep),
  dropMid: asNum(Config.get("flight.drop_mid", DEF7.dropMid), DEF7.dropMid),
  dropShallow: asNum(Config.get("flight.drop_shallow", DEF7.dropShallow), DEF7.dropShallow),
  hugeBias: asNum(Config.get("flight.huge_bias", DEF7.hugeBias), DEF7.hugeBias),
  devourBias: asNum(Config.get("flight.devour_bias", DEF7.devourBias), DEF7.devourBias),
  aiEnabled: Config.get("flight.ai.enabled", DEF7.aiEnabled) !== false,
  aiAggressiveBias: asNum(Config.get("flight.ai.aggressive_bias", DEF7.aiAggressiveBias), DEF7.aiAggressiveBias),
  aiDefensiveBias: asNum(Config.get("flight.ai.defensive_bias", DEF7.aiDefensiveBias), DEF7.aiDefensiveBias),
  aiSiegeBias: asNum(Config.get("flight.ai.siege_bias", DEF7.aiSiegeBias), DEF7.aiSiegeBias),
  procLiftPerPoint: asNum(Config.get("flight.proc_evolve_lift_per_point", DEF7.procLiftPerPoint), DEF7.procLiftPerPoint),
  procLiftCap: asNum(Config.get("flight.proc_evolve_lift_cap", DEF7.procLiftCap), DEF7.procLiftCap)
});
function solidAt(d, center, yOff, r) {
  const y = Math.floor(center.y + yOff), x0 = Math.floor(center.x), z0 = Math.floor(center.z);
  for (const o of OFFSETS) {
    if (Math.abs(o.dx) > r || Math.abs(o.dz) > r) continue;
    let b3;
    try {
      b3 = d.getBlock({ x: x0 + o.dx, y, z: z0 + o.dz });
    } catch {
      continue;
    }
    const id = b3?.typeId;
    if (id && id !== "minecraft:air" && id !== "minecraft:water" && id !== "minecraft:lava") return true;
  }
  return false;
}
function terrainDelta(dragon, dim, aiAction, C4) {
  const loc = dragon.location, r = C4.groundScanRadius;
  let dy = solidAt(dim, loc, -15, r) ? C4.liftNear : solidAt(dim, loc, -28, r) ? C4.liftMid : solidAt(dim, loc, -35, r) ? C4.liftFar : !solidAt(dim, loc, -55, r) ? C4.dropDeep : !solidAt(dim, loc, -48, r) ? C4.dropMid : C4.dropShallow;
  let variant3 = 0;
  try {
    variant3 = dragon.getComponent("minecraft:variant")?.value ?? 0;
  } catch {
  }
  if (variant3 >= 10 && variant3 <= 12) dy += C4.hugeBias;
  else if (variant3 >= 16 && variant3 <= 22) dy += C4.devourBias;
  if (C4.aiEnabled) {
    if (aiAction === 0) dy += C4.aiAggressiveBias;
    else if (aiAction === 1) dy += C4.aiDefensiveBias;
    else if (aiAction === 2) dy += C4.aiSiegeBias;
  }
  return dy;
}
function hoverDelta(dragon, tick3, C4) {
  const id = dragon.id;
  let s = flightState.get(id);
  if (!s) {
    s = { lastSin: 0, lastSideOffset: 0 };
    flightState.set(id, s);
  }
  const phase = tick3 % C4.hoverPeriodTicks / C4.hoverPeriodTicks, ang = phase * Math.PI * 2;
  const sin = Math.sin(ang), sideSin = Math.sin(ang + Math.PI / 2);
  let variant3 = 0;
  try {
    variant3 = dragon.getComponent("minecraft:variant")?.value ?? 0;
  } catch {
  }
  let amp = C4.hoverBaseAmp;
  if (variant3 > 8) amp += C4.hoverExtraAmp * Math.abs(sideSin);
  const dY = (sin - s.lastSin) * amp;
  s.lastSin = sin;
  let dX = 0;
  if (variant3 >= 16 && variant3 <= 22) {
    const off = sideSin * C4.sideSwayAmp;
    dX = off - s.lastSideOffset;
    s.lastSideOffset = off;
  } else s.lastSideOffset = 0;
  return { dY, dX };
}
system34.runInterval(() => {
  const tick3 = system34.currentTick, dragons = cache.dragons || [];
  if (!dragons.length) {
    if (flightState.size > 128) flightState.clear();
    if (altitudeCache.size > 256) altitudeCache.clear();
    return;
  }
  const C4 = cfg6();
  if (!C4.enabled || tick3 % C4.tickInterval) return;
  for (const d of dragons) {
    if (!d?.isValid) continue;
    const dim = d.dimension;
    if (!dim || dim.id !== "minecraft:overworld") continue;
    let fam;
    try {
      fam = d.getComponent("minecraft:type_family");
    } catch {
      fam = null;
    }
    if (!fam?.hasTypeFamily("main_wither_storm")) continue;
    let skin3 = 0;
    try {
      skin3 = d.getComponent("minecraft:skin_id")?.value ?? 0;
    } catch {
    }
    if (skin3 !== 1 && skin3 !== 3) continue;
    const loc = d.location, id = d.id;
    let aiAction = 0;
    if (C4.aiEnabled) try {
      aiAction = asInt(d.getDynamicProperty("q_last_action"), 0);
    } catch {
    }
    let dy = 0;
    const cached = altitudeCache.get(id);
    if (!cached || tick3 - cached.tick >= C4.terrainScanInterval) {
      try {
        dy = terrainDelta(d, dim, aiAction, C4);
      } catch {
        dy = 0;
      }
      altitudeCache.set(id, { tick: tick3, deltaY: dy });
    } else dy = cached.deltaY;
    let hx = 0, hy = 0;
    try {
      const h = hoverDelta(d, tick3, C4);
      hy = h.dY;
      hx = h.dX;
    } catch {
    }
    let heightBias = 0;
    try {
      const yScale = (d.getProperty("decayed:proc_scale_y") ?? 0) | 0;
      if (yScale > 0) {
        heightBias = yScale * 2e-5;
        if (Number.isFinite(C4.procLiftCap) && C4.procLiftCap >= 0)
          heightBias = Math.min(heightBias, C4.procLiftCap);
      }
    } catch {
    }
    const finalDY = dy + hy + heightBias, finalDX = hx;
    if (finalDX === 0 && finalDY === 0) continue;
    try {
      d.teleport({ x: loc.x + finalDX, y: loc.y + finalDY, z: loc.z }, { dimension: dim, keepVelocity: true });
    } catch {
    }
  }
}, 1);

// src/systems/music_themes.js
import { system as system35, world as world29 } from "@minecraft/server";
var CMD_ELLIPSE_A = 140;
var CMD_ELLIPSE_B = 80;
var STORM_NEAR_A = 170;
var STORM_NEAR_B = 110;
var STORM_FAR_A = 300;
var STORM_FAR_B = 180;
var CRITICAL_A = 230;
var CRITICAL_B = 150;
var TENSION_MIN_A = 1200;
var TENSION_MIN_B = 900;
var TENSION_MAX_A = 8600;
var TENSION_MAX_B = 7800;
var CHECK_INTERVAL = 40;
var FAR_TENSION_INTERVAL_TICKS = 4600;
var MUSIC_MAX_BELOW = 80;
var MUSIC_MAX_ABOVE = 120;
var playerInitialized = /* @__PURE__ */ new Set();
var currentMode = /* @__PURE__ */ new Map();
var lastTensionRollTick = /* @__PURE__ */ new Map();
var commandedIntroPlayed = /* @__PURE__ */ new Set();
var commandedIntroStartTick = /* @__PURE__ */ new Map();
var COMMANDED_INTRO_DURATION_TICKS = 5300;
function clamp13(v, min, max) {
  return v < min ? min : v > max ? max : v;
}
function passesVerticalGate(pLoc, cLoc, maxBelow = MUSIC_MAX_BELOW, maxAbove = MUSIC_MAX_ABOVE) {
  const dy = pLoc.y - cLoc.y;
  if (dy < -maxBelow) return false;
  if (dy > maxAbove) return false;
  return true;
}
function isInsideEllipseXZ(pLoc, cLoc, a, b3) {
  const dx = pLoc.x - cLoc.x;
  const dz = pLoc.z - cLoc.z;
  const val = dx * dx / (a * a) + dz * dz / (b3 * b3);
  return val <= 1;
}
function ellipseValueXZ(pLoc, cLoc, a, b3) {
  const dx = pLoc.x - cLoc.x;
  const dz = pLoc.z - cLoc.z;
  return dx * dx / (a * a) + dz * dz / (b3 * b3);
}
function isInsideAnnulusXZ(pLoc, cLoc, minA, minB, maxA, maxB) {
  const vMax = ellipseValueXZ(pLoc, cLoc, maxA, maxB);
  if (vMax > 1) return false;
  return ellipseValueXZ(pLoc, cLoc, minA, minB) >= 1;
}
function stopMusic(player, fadeSeconds = 1) {
  const fade = clamp13(fadeSeconds, 0, 10);
  try {
    player.runCommand(`music stop ${fade}`);
  } catch {
  }
}
function playMusic(player, track, volume = 1, fadeSeconds = 0, repeatMode = "play_once") {
  const vol = clamp13(volume, 0, 1);
  const fade = clamp13(fadeSeconds, 0, 10);
  try {
    player.runCommand(`music play ${track} ${vol} ${fade} ${repeatMode}`);
  } catch {
  }
}
var MAIN_TRACKS = Object.freeze({
  commanded_intro: { track: "music.commanded_born_theme", fade: 0, loop: false },
  commanded: { track: "music.commanded_loop_theme", fade: 0, loop: true },
  classic_near: { track: "music.wither_storm_theme", fade: 4, loop: true },
  classic_far: { track: "music.far_wither_storm_theme", fade: 3, loop: true },
  extra_near: { track: "music.big_wither_storm_theme", fade: 4, loop: true },
  extra_far: { track: "music.tension_far_blackhole", fade: 3, loop: true },
  huge_near: { track: "music.huge_wither_storm_theme", fade: 2, loop: true },
  huge_far: { track: "music.far_huge_wither_storm_theme", fade: 3, loop: true },
  devour_near: { track: "music.devour_wither_storm_theme", fade: 3, loop: true },
  devour_far: { track: "music.far_devour_wither_storm_theme", fade: 3, loop: true },
  infinite_far: { track: "music.infinite_far_wither_storm_theme", fade: 3, loop: true },
  critical: { track: "music.critical_storm_theme", fade: 3, loop: true }
});
var TENSION_TRACKS = Object.freeze({
  blackhole: "music.tension_far_blackhole",
  cave: "music.tension_far_cave",
  night: "music.tension_far_night",
  twisted: "music.tension_far_twisted_order",
  rec_credits: "record.104_credits",
  rec_oots: "record.order_of_the_stone",
  rec_ocelot: "record.ocelot",
  rec_cmd: "record.command_block"
});
function getTrackForMode(mode) {
  const main = MAIN_TRACKS[mode];
  if (main) return main;
  if (!mode.startsWith("tension:")) return null;
  const track = TENSION_TRACKS[mode.slice(8)];
  return track ? { track, fade: 5, loop: false } : null;
}
function setModeForPlayer(player, id, nextMode) {
  const prev = currentMode.get(id) ?? "none";
  if (prev === "commanded_intro" && nextMode === "none") {
    nextMode = "commanded";
  }
  if (prev === nextMode) return;
  const prevInfo = getTrackForMode(prev);
  const nextInfo = getTrackForMode(nextMode);
  if (!prevInfo || !nextInfo || prevInfo.track !== nextInfo.track) {
    stopMusic(player, prev === "none" ? 0 : 1);
  }
  if (nextMode !== "none") {
    const info = getTrackForMode(nextMode);
    if (info) {
      playMusic(player, info.track, 1, info.fade, info.loop ? "loop" : "play_once");
      currentMode.set(id, nextMode);
      return;
    }
  }
  currentMode.set(id, "none");
}
function isPlayerNearCommandedWither(player, withers) {
  if (!withers || withers.length === 0) return false;
  if (player.dimension.id !== "minecraft:overworld") return false;
  const pLoc = player.location;
  for (const w of withers) {
    if (!w || !w.isValid) continue;
    const wLoc = w.location;
    if (!passesVerticalGate(pLoc, wLoc)) continue;
    if (isInsideEllipseXZ(pLoc, wLoc, CMD_ELLIPSE_A, CMD_ELLIPSE_B)) {
      return true;
    }
  }
  return false;
}
function getStormGroupFromDragon(dragon) {
  try {
    let skin3 = 0, variant3 = 0;
    try {
      skin3 = dragon.getComponent("minecraft:skin_id")?.value ?? 0;
    } catch {
    }
    try {
      variant3 = dragon.getComponent("minecraft:variant")?.value ?? 0;
    } catch {
    }
    if (skin3 === 1 && variant3 >= 1 && variant3 <= 5) return "classic";
    if (skin3 === 1 && variant3 >= 6 && variant3 <= 10) return "extra";
    if (skin3 === 1 && variant3 >= 11) return "huge";
    if (skin3 === 3 && variant3 >= 16 && variant3 <= 22) return "devour";
  } catch {
    return null;
  }
  return null;
}
function getNearestStormDragon(player, dragons) {
  if (!dragons || dragons.length === 0) return null;
  if (player.dimension.id !== "minecraft:overworld") return null;
  const pLoc = player.location;
  let best = null;
  for (const d of dragons) {
    if (!d || !d.isValid) continue;
    let familyComp;
    try {
      familyComp = d.getComponent("minecraft:type_family");
    } catch {
      familyComp = null;
    }
    if (!familyComp || !familyComp.hasTypeFamily("main_wither_storm")) continue;
    const dLoc = d.location;
    const dx = pLoc.x - dLoc.x;
    const dz = pLoc.z - dLoc.z;
    const distXZSq = dx * dx + dz * dz;
    const group = getStormGroupFromDragon(d);
    if (best === null || distXZSq < best.distXZSq) best = { dragon: d, distXZSq, group };
  }
  return best;
}
function resolveStormMode(player, dragons) {
  const info = getNearestStormDragon(player, dragons);
  if (!info) return "none";
  const { dragon, group } = info;
  let scale2 = 0;
  try {
    scale2 = dragon.getProperty("decayed:proc_scale_x") || 0;
  } catch {
  }
  if (!dragon || !dragon.isValid) return "none";
  const pLoc = player.location;
  const dLoc = dragon.location;
  if (!passesVerticalGate(pLoc, dLoc)) return "none";
  let isCritical = false;
  try {
    isCritical = dragon.hasTag("critical_health");
  } catch {
  }
  if (scale2 >= 5400) isCritical = true;
  const aiAction = dragon.getDynamicProperty("q_last_action") ?? 0;
  if (aiAction === 1) {
    try {
      const hp = dragon.getComponent("minecraft:health");
      if (hp && hp.currentValue / hp.effectiveMax < 0.6) {
        isCritical = true;
      }
    } catch {
    }
  }
  if (isCritical) {
    if (isInsideEllipseXZ(pLoc, dLoc, CRITICAL_A, CRITICAL_B)) {
      return "critical";
    }
  }
  const nearVal = ellipseValueXZ(pLoc, dLoc, STORM_NEAR_A, STORM_NEAR_B);
  const farVal = ellipseValueXZ(pLoc, dLoc, STORM_FAR_A * 2, STORM_FAR_B * 2);
  if (farVal > 1) return "none";
  let band = nearVal <= 1 ? "near" : "far";
  if (aiAction === 2 && band === "near") {
    band = "far";
  }
  if (band === "far") {
    if (isCritical) return "infinite_far";
    if (group === "classic" || group === "extra" || group === "huge" || group === "devour") {
      return `${group}_${band}`;
    }
    return "infinite_far";
  }
  if (group === "classic" || group === "extra" || group === "huge" || group === "devour") {
    return `${group}_${band}`;
  }
  return "none";
}
function getTensionInfo(player, dragons, withers) {
  if (player.dimension.id !== "minecraft:overworld") {
    return { inRing: false, stormGroup: null };
  }
  const pLoc = player.location;
  let inRing = false;
  let chosenGroup = null;
  let bestDragonDistSq = Infinity;
  if (withers && withers.length > 0) {
    for (const w of withers) {
      if (!w || !w.isValid) continue;
      const wLoc = w.location;
      if (isInsideAnnulusXZ(pLoc, wLoc, TENSION_MIN_A, TENSION_MIN_B, TENSION_MAX_A, TENSION_MAX_B)) inRing = true;
    }
  }
  if (dragons && dragons.length > 0) {
    for (const d of dragons) {
      if (!d || !d.isValid) continue;
      let familyComp;
      try {
        familyComp = d.getComponent("minecraft:type_family");
      } catch {
        familyComp = null;
      }
      if (!familyComp || !familyComp.hasTypeFamily("main_wither_storm")) continue;
      const dLoc = d.location;
      if (isInsideAnnulusXZ(pLoc, dLoc, TENSION_MIN_A, TENSION_MIN_B, TENSION_MAX_A, TENSION_MAX_B)) inRing = true;
      const dx = pLoc.x - dLoc.x;
      const dz = pLoc.z - dLoc.z;
      const distXZSq = dx * dx + dz * dz;
      if (distXZSq < bestDragonDistSq) {
        bestDragonDistSq = distXZSq;
        chosenGroup = getStormGroupFromDragon(d);
      }
    }
  }
  return { inRing, stormGroup: chosenGroup ?? null };
}
function pickWeighted(options) {
  const total = options.reduce((sum, o) => sum + o.weight, 0);
  if (total <= 0) return null;
  let pick = Math.random() * total;
  for (const o of options) {
    if (pick < o.weight) return o.key;
    pick -= o.weight;
  }
  return null;
}
function maybeStartTensionMode(playerId, stormGroup2, tick3) {
  const last3 = lastTensionRollTick.get(playerId) ?? 0;
  if (tick3 - last3 < FAR_TENSION_INTERVAL_TICKS) return null;
  lastTensionRollTick.set(playerId, tick3);
  if (Math.random() >= 0.4) return null;
  let wBlackhole = 3;
  let wCave = 3;
  let wNight = 3;
  let wTwisted = 3;
  switch (stormGroup2) {
    case "huge":
      wBlackhole *= 2;
      break;
    case "devour":
      wCave *= 2;
      break;
    case "classic":
      wNight *= 2;
      break;
    default:
      break;
  }
  const wLow = 1;
  const options = [
    { key: "blackhole", weight: wBlackhole },
    { key: "cave", weight: wCave },
    { key: "night", weight: wNight },
    { key: "twisted", weight: wTwisted },
    { key: "rec_credits", weight: wLow },
    { key: "rec_oots", weight: wLow },
    { key: "rec_ocelot", weight: wLow },
    { key: "rec_cmd", weight: wLow }
  ];
  const chosen = pickWeighted(options);
  return chosen ? `tension:${chosen}` : null;
}
system35.runInterval(() => {
  const players = world29.getAllPlayers();
  const withers = cache.commandedWithers || [];
  const dragons = cache.dragons || [];
  const tick3 = system35.currentTick;
  if (!players.length) {
    playerInitialized.clear();
    currentMode.clear();
    lastTensionRollTick.clear();
    return;
  }
  const aliveIds = /* @__PURE__ */ new Set();
  for (const player of players) {
    if (!player || !player.isValid) continue;
    const id = player.id;
    aliveIds.add(id);
    if (!playerInitialized.has(id)) {
      playerInitialized.add(id);
      currentMode.set(id, "none");
      try {
        commandedIntroPlayed.delete(id);
      } catch {
      }
      try {
        commandedIntroStartTick.delete(id);
      } catch {
      }
      stopMusic(player, 0);
    }
    if (player.dimension.id !== "minecraft:overworld") {
      if ((currentMode.get(id) ?? "none") !== "none") {
        setModeForPlayer(player, id, "none");
      }
      continue;
    }
    const stormMode = resolveStormMode(player, dragons);
    let desired = stormMode;
    if (desired === "none") {
      if (isPlayerNearCommandedWither(player, withers)) {
        if (!commandedIntroPlayed.has(id)) {
          desired = "commanded_intro";
          commandedIntroPlayed.add(id);
          commandedIntroStartTick.set(id, tick3);
        } else {
          const introStartTick = commandedIntroStartTick.get(id) ?? 0;
          if (tick3 - introStartTick >= COMMANDED_INTRO_DURATION_TICKS) {
            desired = "commanded";
          } else {
            desired = currentMode.get(id) ?? "commanded_intro";
          }
        }
      }
    }
    if (desired === "none") {
      const tInfo = getTensionInfo(player, dragons, withers);
      const cur = currentMode.get(id) ?? "none";
      if (cur.startsWith("tension:")) {
        desired = tInfo.inRing ? cur : "none";
      } else {
        if (tInfo.inRing) {
          const tensionMode = maybeStartTensionMode(id, tInfo.stormGroup, tick3);
          if (tensionMode) desired = tensionMode;
        }
      }
    }
    setModeForPlayer(player, id, desired);
  }
  for (const id of currentMode.keys()) {
    if (!aliveIds.has(id)) {
      currentMode.delete(id);
      playerInitialized.delete(id);
      lastTensionRollTick.delete(id);
      commandedIntroStartTick.delete(id);
      try {
        commandedIntroPlayed.delete(id);
      } catch {
      }
    }
  }
}, CHECK_INTERVAL);

// src/systems/ambient_storm.js
import { system as system36, world as world30 } from "@minecraft/server";
var CHECK_INTERVAL2 = 20;
var D_0_100_SQ = 100 * 100;
var D_0_150_SQ = 150 * 150;
var D_0_200_SQ = 200 * 200;
var D_0_300_SQ = 300 * 300;
var D_0_500_SQ = 500 * 500;
var D_0_700_SQ = 700 * 700;
var D_0_1200_SQ = 1200 * 1200;
var T_CLOSING_AMBIENCE = 18 * 20;
var T_VERY_CLOSE_WIND_DESTROYER = 39 * 20;
var T_VERY_CLOSE_WIND_DEVOUR = 29 * 20;
var T_CLOSE_AMBIENCE = 15 * 20;
var T_CLOSE_WIND_DESTROYER = 55 * 20;
var T_CLOSE_WIND_DEVOUR = 55 * 20;
var T_MID_WIND = 55 * 20;
var T_FAR_AMBIENCE = 13 * 20;
var T_FAR_WIND = 65 * 20;
var T_DEVOUR_THUNDER = 9 * 20;
var T_STORM_WHISPERS = 49 * 20;
var BOWELS_BASE_MIN = 60 * 5;
var BOWELS_BASE_MAX = 120 * 5;
var playerSoundTicks = /* @__PURE__ */ new Map();
var bowelsNextTick = /* @__PURE__ */ new Map();
function getStormGroupFromDragon2(dragon) {
  try {
    const skin3 = dragon.getComponent("minecraft:skin_id")?.value ?? 0;
    const variant3 = dragon.getComponent("minecraft:variant")?.value ?? 0;
    if (skin3 === 1 && variant3 >= 1 && variant3 <= 9) return "classic";
    if (skin3 === 1 && variant3 >= 10 && variant3 <= 12) return "huge";
    if (skin3 === 3 && variant3 >= 16 && variant3 <= 22) return "devour";
  } catch {
    return null;
  }
  return null;
}
function getNearestStormDragon2(player, dragons) {
  if (!dragons || dragons.length === 0) return null;
  if (player.dimension.id !== "minecraft:overworld") return null;
  const pLoc = player.location;
  let best = null;
  for (const d of dragons) {
    if (!d || !d.isValid) continue;
    let familyComp;
    try {
      familyComp = d.getComponent("minecraft:type_family");
    } catch {
      familyComp = null;
    }
    if (!familyComp || !familyComp.hasTypeFamily("main_wither_storm")) continue;
    const dLoc = d.location;
    const dx = pLoc.x - dLoc.x;
    const dz = pLoc.z - dLoc.z;
    const distSq = dx * dx + dz * dz;
    const group = getStormGroupFromDragon2(d);
    if (best === null || distSq < best.distSq) {
      best = { dragon: d, distSq, group };
    }
  }
  return best;
}
function shouldPlaySound(playerId, key, nowTick, durationTicks) {
  let inner = playerSoundTicks.get(playerId);
  if (!inner) {
    inner = /* @__PURE__ */ new Map();
    playerSoundTicks.set(playerId, inner);
  }
  if (!inner.has(key)) {
    inner.set(key, nowTick);
    return true;
  }
  const lastTick = inner.get(key);
  if (nowTick - lastTick >= durationTicks) {
    inner.set(key, nowTick);
    return true;
  }
  return false;
}
function randInt(min, max) {
  const r = Math.random();
  return min + Math.floor(r * (max - min + 1));
}
function handleStormAmbienceForPlayer(player, tick3, dragons) {
  if (!player || !player.isValid) return;
  if (player.dimension.id !== "minecraft:overworld") return;
  const id = player.id;
  const info = getNearestStormDragon2(player, dragons);
  if (!info) return;
  const { dragon, distSq, group } = info;
  const aiAction = dragon.getDynamicProperty("q_last_action") ?? 0;
  let durationMultiplier = 1;
  if (aiAction === 0) durationMultiplier = 0.6;
  if (aiAction === 2) durationMultiplier = 0.8;
  if (distSq <= D_0_100_SQ) {
    if (shouldPlaySound(id, "closing_ambience", tick3, T_CLOSING_AMBIENCE * durationMultiplier)) {
      try {
        player.runCommand("playsound mob.wither_storm.closing_ambience_no3d @s");
      } catch {
      }
    }
    if (group === "devour") {
      if (shouldPlaySound(id, "very_close_wind_devour", tick3, T_VERY_CLOSE_WIND_DEVOUR * durationMultiplier)) {
        try {
          player.runCommand("playsound ambience.close_wind_very_close_devour_no3d @s");
        } catch {
        }
      }
    } else {
      if (shouldPlaySound(id, "very_close_wind_destroyer", tick3, T_VERY_CLOSE_WIND_DESTROYER * durationMultiplier)) {
        try {
          player.runCommand("playsound ambience.close_wind_very_close_destroyer_no3d @s");
        } catch {
        }
      }
    }
  }
  if (distSq > D_0_100_SQ && distSq <= D_0_150_SQ) {
    if (shouldPlaySound(id, "close_ambience", tick3, T_CLOSE_AMBIENCE * durationMultiplier)) {
      try {
        player.runCommand("playsound mob.wither_storm.close_ambience_no3d @s");
      } catch {
      }
    }
    if (group === "devour") {
      if (shouldPlaySound(id, "close_wind_devour", tick3, T_CLOSE_WIND_DEVOUR * durationMultiplier)) {
        try {
          player.runCommand("playsound ambience.close_wind_close_devour_no3d @s");
        } catch {
        }
      }
    } else {
      if (shouldPlaySound(id, "close_wind_destroyer", tick3, T_CLOSE_WIND_DESTROYER * durationMultiplier)) {
        try {
          player.runCommand("playsound ambience.close_wind_close_destroyer_no3d @s");
        } catch {
        }
      }
    }
  }
  if (distSq > D_0_150_SQ && distSq <= D_0_200_SQ) {
    if (shouldPlaySound(id, "mid_wind", tick3, T_MID_WIND * durationMultiplier)) {
      try {
        player.runCommand("playsound ambience.mid_wind_no3d @s");
      } catch {
      }
    }
  }
  if (distSq > D_0_200_SQ && distSq <= D_0_300_SQ) {
    if (shouldPlaySound(id, "far_ambience", tick3, T_FAR_AMBIENCE * durationMultiplier)) {
      try {
        player.runCommand("playsound mob.wither_storm.far_ambience_no3d @s");
      } catch {
      }
    }
  }
  if (distSq > D_0_200_SQ && distSq <= D_0_500_SQ) {
    if (shouldPlaySound(id, "far_wind", tick3, T_FAR_WIND * durationMultiplier)) {
      try {
        player.runCommand("playsound ambience.far_wind_no3d @s");
      } catch {
      }
    }
  }
  if (distSq > D_0_300_SQ && distSq <= D_0_700_SQ) {
    if (group === "devour") {
      if (shouldPlaySound(id, "devour_thunder", tick3, T_DEVOUR_THUNDER * durationMultiplier)) {
        try {
          player.runCommand("playsound ambience.devour_thunder_no3d @s");
        } catch {
        }
      }
    }
    if (group === "huge" || group === "devour") {
      if (shouldPlaySound(id, "storm_whispers", tick3, T_STORM_WHISPERS * durationMultiplier)) {
        try {
          player.runCommand("playsound ambience.storm_whispers_no3d @s");
        } catch {
        }
      }
    }
  }
  if (distSq > D_0_300_SQ && distSq <= D_0_1200_SQ) {
    const next = bowelsNextTick.get(id) ?? 0;
    if (tick3 >= next) {
      const closeToStorm = distSq <= D_0_500_SQ;
      const minInterval = closeToStorm ? Math.floor(BOWELS_BASE_MIN / 2) : BOWELS_BASE_MIN;
      const maxInterval = closeToStorm ? Math.floor(BOWELS_BASE_MAX / 2) : BOWELS_BASE_MAX;
      if (Math.random() < 0.5) {
        try {
          player.runCommand("playsound bowels.ambient @s");
        } catch {
        }
      }
      const interval = randInt(minInterval, maxInterval);
      bowelsNextTick.set(id, tick3 + interval);
    }
  } else {
  }
}
system36.runInterval(() => {
  const players = cache.players || [];
  const dragons = cache.dragons || [];
  const tick3 = system36.currentTick;
  if (!players.length) {
    playerSoundTicks.clear();
    bowelsNextTick.clear();
    return;
  }
  const alive = /* @__PURE__ */ new Set();
  for (const player of players) {
    if (!player?.isValid) continue;
    alive.add(player.id);
    handleStormAmbienceForPlayer(player, tick3, dragons);
  }
  for (const id of playerSoundTicks.keys()) if (!alive.has(id)) playerSoundTicks.delete(id);
  for (const id of bowelsNextTick.keys()) if (!alive.has(id)) bowelsNextTick.delete(id);
}, CHECK_INTERVAL2);

// src/systems/clusterPull.js
import { system as system37, world as world31 } from "@minecraft/server";
var CFG3 = {
  CLUSTER_CACHE_EVERY: 8,
  VORTEX_EVERY: 3,
  REQUIRE_SHEARED: true,
  // If true: must read boolean value. If false: component presence counts as "sheared".
  STRICT_SHEARED_VALUE: false,
  MAX_DIST: 340,
  PULL_BASE: 0.5,
  PULL_MAX: 0.6,
  BEAM_PULL: 1.4,
  FAR_R: 4,
  INNER_R: 3,
  COLLAPSE_R: 2,
  COLLAPSE_RANGE: 3,
  COLLAPSE_START_OFFSET: 0,
  DRAGON_RADIUS_MULT: 2,
  WITHER_RADIUS_MULT: 1,
  V_BASE: 15e-4,
  V_UP: 0.02,
  V_DOWN: -0.18,
  SMOOTH_Y: 0.03,
  DIRECT_PULL_HEIGHT: 8,
  DIRECT_PULL_SPEED: 0.22,
  DIRECT_PULL_Y_CLAMP: 0.15,
  AVOID_BLOCKS: true,
  AVOID_EVERY: 2,
  AVOID_RAY_DIST: 1.6,
  AVOID_SLOW_XZ: 0.22,
  AVOID_LIFT: 0.12,
  UNSTUCK_LIFT: 0.22,
  UNSTUCK_SCAN: 3
};
CFG3.PULL_SLOW_TAGS = CFG3.PULL_SLOW_TAGS || ["no_suck_slow"];
CFG3.PULL_SLOW_TYPES = CFG3.PULL_SLOW_TYPES || [];
CFG3.PULL_SLOW_FACTOR = CFG3.PULL_SLOW_FACTOR ?? 0.28;
function entitySlowFactor(ent) {
  if (!ent) return 1;
  try {
    for (const t of CFG3.PULL_SLOW_TAGS || []) if (t && ent.hasTag?.(t)) return CFG3.PULL_SLOW_FACTOR;
    for (const ty of CFG3.PULL_SLOW_TYPES || []) if (ty && ent.typeId === ty) return CFG3.PULL_SLOW_FACTOR;
  } catch {
  }
  return 1;
}
var clamp14 = (v, a, b3) => v < a ? a : v > b3 ? b3 : v;
var lerp2 = (a, b3, t) => a + (b3 - a) * t;
var len3 = (x, y, z) => Math.sqrt(x * x + y * y + z * z);
var norm32 = (x, y, z) => {
  const L = len3(x, y, z);
  return L ? { x: x / L, y: y / L, z: z / L, L } : { x: 0, y: 0, z: 0, L: 0 };
};
function pseudoAngleFromId(id) {
  let h = 0;
  for (let i3 = 0; i3 < id.length; i3++) h = h * 31 + id.charCodeAt(i3) | 0;
  return (h >>> 0) / 4294967295 * Math.PI * 2;
}
var PASSABLE = /* @__PURE__ */ new Set(["minecraft:air", "minecraft:cave_air", "minecraft:void_air", "minecraft:water", "minecraft:flowing_water", "minecraft:lava", "minecraft:flowing_lava", "minecraft:fire", "minecraft:structure_void"]);
var hash32 = (s) => {
  let h = 0;
  for (let i3 = 0; i3 < s.length; i3++) h = h * 31 + s.charCodeAt(i3) | 0;
  return h >>> 0;
};
var isSolidAt = (dim, p) => {
  try {
    const b3 = dim.getBlock({ x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z) });
    return !!b3 && !PASSABLE.has(b3.typeId);
  } catch {
    return false;
  }
};
var raySolid = (dim, from, dir, dist) => {
  try {
    const hit = dim.getBlockFromRay(from, dir, { maxDistance: dist, includeLiquidBlocks: false, includePassableBlocks: false });
    const b3 = hit?.block;
    return !!b3 && !PASSABLE.has(b3.typeId);
  } catch {
    return false;
  }
};
function avoidBlocks(dim, ent, pos, imp, dirTo, dist, heavy) {
  if (!CFG3.AVOID_BLOCKS) return imp;
  const tick3 = system37.currentTick;
  const every = heavy ? Math.max(2, CFG3.AVOID_EVERY | 0) : 1;
  if ((tick3 + (hash32(ent.id) & 3)) % every !== 0) return imp;
  if (isSolidAt(dim, { x: pos.x, y: pos.y + 0.2, z: pos.z })) {
    imp.y = Math.max(imp.y, CFG3.UNSTUCK_LIFT);
    imp.x *= 0.65;
    imp.z *= 0.65;
    return imp;
  }
  const hx = imp.x, hz = imp.z, hl = Math.hypot(hx, hz);
  if (hl < 0.02) return imp;
  const f = { x: pos.x, y: pos.y + 0.6, z: pos.z };
  const hdir = { x: hx / hl, y: 0, z: hz / hl };
  const check = Math.min(2.6, Math.max(0.9, (CFG3.AVOID_RAY_DIST || 1.6) + hl * 6));
  if (!raySolid(dim, f, hdir, check)) return imp;
  imp.x *= CFG3.AVOID_SLOW_XZ;
  imp.z *= CFG3.AVOID_SLOW_XZ;
  imp.y = Math.max(imp.y, CFG3.AVOID_LIFT + Math.min(0.12, Math.abs(dirTo?.y || 0) * 0.06));
  const a = pseudoAngleFromId(ent.id) + tick3 * 0.17;
  imp.x += Math.cos(a) * 0.03;
  imp.z += Math.sin(a) * 0.03;
  return imp;
}
function isSheared3(ent) {
  if (!ent) return false;
  let c;
  try {
    c = ent.getComponent("minecraft:is_sheared");
  } catch {
    c = null;
  }
  if (!c) return false;
  if (typeof c.value === "boolean") return c.value;
  if (typeof c.isSheared === "boolean") return c.isSheared;
  return CFG3.STRICT_SHEARED_VALUE ? false : true;
}
function getVortexSources(storms2, commanded, heads) {
  const sources = [];
  if (storms2 && storms2.length) {
    for (const s of storms2) if (s?.isValid) sources.push(s);
  }
  if (commanded && commanded.length) {
    for (const c of commanded) if (c?.isValid) sources.push(c);
  }
  if (heads && heads.length) {
    for (const h of heads) if (h?.isValid) sources.push(h);
  }
  return sources.length > 0 ? sources : null;
}
var stMap = /* @__PURE__ */ new WeakMap();
system37.runInterval(() => {
  const dim = world31.getDimension("overworld");
  try {
    cache.shakingClusters = dim.getEntities({ type: "decayed:cluster" });
  } catch {
    cache.shakingClusters = [];
  }
}, CFG3.CLUSTER_CACHE_EVERY);
system37.runInterval(() => {
  const dim = world31.getDimension("overworld");
  if (!dim) return;
  const storms2 = (cache.dragons || []).filter((d) => {
    try {
      return d?.getComponent("minecraft:type_family")?.hasTypeFamily("main_wither_storm");
    } catch {
      return false;
    }
  });
  const commanded = cache.commandedWithers || [];
  const sources = getVortexSources(storms2, commanded);
  if (!sources) return;
  const sourceData = sources.map((storm) => {
    const sLoc = storm.location;
    let stormMult = 1;
    let vortexY = sLoc.y;
    let radiusMult = 1;
    try {
      if (storm.typeId === "minecraft:ender_dragon") {
        const skin3 = storm.getComponent("minecraft:skin_id")?.value ?? 0;
        if (skin3 === 1 || skin3 === 3) stormMult = 4;
        vortexY = sLoc.y + 1;
        radiusMult = CFG3.DRAGON_RADIUS_MULT;
      } else if (storm.typeId === "decayed:commanded_wither") {
        stormMult = 2.5;
        vortexY = sLoc.y - 0.5;
        radiusMult = CFG3.WITHER_RADIUS_MULT;
      }
    } catch {
    }
    return { loc: sLoc, stormMult, vortexY, radiusMult, entity: storm };
  });
  if (system37.currentTick % 6 === 0) {
    const players = cache.players || [];
    const processedItems = /* @__PURE__ */ new Set();
    for (const src of sourceData) {
      let playerNear = false;
      for (const p of players) {
        const px = src.loc.x - p.location.x;
        const py = src.loc.y - p.location.y;
        const pz = src.loc.z - p.location.z;
        if (px * px + py * py + pz * pz <= 25) {
          playerNear = true;
          break;
        }
      }
      if (!playerNear) continue;
      let items = [];
      try {
        items = dim.getEntities({
          type: "minecraft:item",
          location: src.loc,
          maxDistance: 80
        });
      } catch {
        continue;
      }
      for (const item of items) {
        if (!item?.isValid || processedItems.has(item.id)) continue;
        processedItems.add(item.id);
        const iLoc = item.location;
        const dx = src.loc.x - iLoc.x;
        const dy = src.vortexY - iLoc.y;
        const dz = src.loc.z - iLoc.z;
        const distSq = dx * dx + dy * dy + dz * dz;
        if (distSq < 9) {
          try {
            item.remove();
          } catch {
          }
          continue;
        }
        const dist = Math.sqrt(distSq);
        const force = 0.6;
        try {
          item.applyImpulse({
            x: dx / dist * force,
            y: dy / dist * force,
            z: dz / dist * force
          });
        } catch {
        }
      }
    }
  }
  const clusters = cache.shakingClusters;
  if (!clusters?.length) return;
  const count = clusters.length;
  let densityMultiplier = 1;
  if (count > 20) {
    const excess = Math.min(count, 100) - 20;
    densityMultiplier += excess / 80;
  }
  for (const c of clusters) {
    if (!c?.isValid) continue;
    if (CFG3.REQUIRE_SHEARED && !isSheared3(c)) continue;
    if (c.hasTag?.("cluster_child")) {
      const rel = clusterHierarchy?.get?.(c.id);
      if (rel) {
        const leader = rel.leader;
        if (leader?.isValid) {
          if (CFG3.REQUIRE_SHEARED && !isSheared3(leader)) continue;
          try {
            const l = leader.location, o = rel.offset;
            {
              let tx = l.x + o.x, ty = l.y + o.y, tz = l.z + o.z;
              for (let i3 = 0; i3 < (CFG3.UNSTUCK_SCAN | 0); i3++) {
                if (!isSolidAt(dim, { x: tx, y: ty + 0.2, z: tz })) break;
                ty += 1;
              }
              c.teleport({ x: tx, y: ty, z: tz }, { keepVelocity: false });
            }
            c.clearVelocity?.();
          } catch {
          }
          continue;
        }
        try {
          clusterHierarchy.delete(c.id);
        } catch {
        }
        try {
          c.removeTag("cluster_child");
        } catch {
        }
      }
    }
    const p = c.location;
    let bestSource = null;
    let minDistSq = Infinity;
    for (const src of sourceData) {
      const dx = src.loc.x - p.x;
      const dz = src.loc.z - p.z;
      const d24 = dx * dx + dz * dz;
      if (d24 < minDistSq) {
        minDistSq = d24;
        bestSource = src;
      }
    }
    if (!bestSource) continue;
    const { loc: sLoc, vortexY, radiusMult, stormMult: rawStormMult } = bestSource;
    const finalStormMult = rawStormMult * densityMultiplier;
    const collapseStart = (CFG3.FAR_R + CFG3.COLLAPSE_RANGE + CFG3.COLLAPSE_START_OFFSET) * radiusMult;
    const rx = sLoc.x - p.x, ry = vortexY - p.y, rz = sLoc.z - p.z;
    const full = norm32(rx, ry, rz);
    const dist = full.L;
    if (!dist || dist > CFG3.MAX_DIST) continue;
    if (p.y > vortexY + CFG3.DIRECT_PULL_HEIGHT) {
      const speed = CFG3.DIRECT_PULL_SPEED * finalStormMult;
      let imp2 = {
        x: full.x * speed,
        y: clamp14(full.y * speed, -CFG3.DIRECT_PULL_Y_CLAMP, CFG3.DIRECT_PULL_Y_CLAMP),
        z: full.z * speed
      };
      try {
        const sf = entitySlowFactor(c) ?? 1;
        if (sf !== 1) {
          imp2.x *= sf;
          imp2.y *= sf;
          imp2.z *= sf;
        }
      } catch {
      }
      imp2 = avoidBlocks(dim, c, p, imp2, full, dist, count > 40);
      try {
        c.applyImpulse(imp2);
      } catch {
      }
      continue;
    }
    let hx = rx, hz = rz;
    let hL = len3(hx, 0, hz);
    let st = stMap.get(c);
    if (!st) {
      st = { near: 0, must: false, vy: 0 };
      stMap.set(c, st);
    }
    st.near = dist < 6 ? st.near + 1 : 0;
    let rdx, rdz;
    if (hL < 0.05) {
      const a = pseudoAngleFromId(c.id) + system37.currentTick * 0.05;
      rdx = Math.cos(a);
      rdz = Math.sin(a);
      hL = 1;
    } else {
      rdx = hx / hL;
      rdz = hz / hL;
    }
    const tdx = -rdz, tdz = rdx;
    let orbitW, radialW, pullMag, vScale;
    if (dist > CFG3.FAR_R * radiusMult) {
      orbitW = 1;
      radialW = 0.35;
      pullMag = CFG3.PULL_BASE * 0.7 * finalStormMult;
      vScale = 0.2;
    } else if (dist > CFG3.INNER_R * radiusMult) {
      orbitW = 0.7;
      radialW = 0.8;
      pullMag = CFG3.PULL_BASE * 1 * finalStormMult;
      vScale = 0.7;
    } else {
      orbitW = 0.1;
      radialW = 1.1;
      pullMag = CFG3.PULL_BASE * 1.3 * finalStormMult;
      vScale = 1.4;
    }
    let collapse = 0;
    if (dist < collapseStart) {
      const t = clamp14((collapseStart - dist) / (collapseStart - CFG3.COLLAPSE_R * radiusMult), 0, 1);
      collapse = t * t * (3 - 2 * t);
    }
    const boost = 0.9 * collapse;
    radialW *= 1 + 1.8 * boost;
    orbitW *= 1 - 0.85 * boost;
    if (orbitW < 0) orbitW = 0;
    if (st.near > 40) {
      radialW *= 1.3;
      orbitW *= 0.8;
      vScale *= 1.25;
    }
    if (st.near > 80) {
      radialW *= 1.7;
      orbitW *= 0.4;
      vScale *= 1.6;
    }
    pullMag = Math.min(pullMag, CFG3.PULL_MAX);
    const mix = norm32(rdx * radialW + tdx * orbitW, 0, rdz * radialW + tdz * orbitW);
    const dy = vortexY - p.y;
    let vy = clamp14(dy * (CFG3.V_BASE * 1.2) * vScale, CFG3.V_DOWN, CFG3.V_UP);
    let imp = { x: mix.x * pullMag, y: vy, z: mix.z * pullMag };
    if (c.hasTag?.("beam")) {
      let b3 = CFG3.BEAM_PULL * finalStormMult;
      if (dist < CFG3.FAR_R) b3 *= 1.3;
      b3 = Math.min(b3, CFG3.PULL_MAX * 1.6);
      imp = { x: full.x * b3, y: clamp14(full.y * b3, CFG3.V_DOWN, CFG3.V_UP), z: full.z * b3 };
    }
    if (Math.abs(imp.x) < 0.01 && Math.abs(imp.z) < 0.01) {
      const a = pseudoAngleFromId(c.id);
      imp.x = Math.cos(a) * 0.08;
      imp.z = Math.sin(a) * 0.08;
      imp.y += 8e-3 * Math.sign(dy || full.y || 1);
      st.must = true;
    }
    if (st.must) {
      imp.x *= 1.15;
      imp.z *= 1.15;
      imp.y += 6e-3 * Math.sign(dy || full.y || 1);
    }
    if (dist < CFG3.COLLAPSE_R * 0.8) {
      const minPull = Math.max(pullMag, 0.32 * finalStormMult);
      imp.x = full.x * minPull;
      imp.z = full.z * minPull;
      imp.y = clamp14(dy * 0.18, CFG3.V_DOWN, CFG3.V_UP);
    }
    imp.y = clamp14(lerp2(st.vy ?? 0, imp.y, CFG3.SMOOTH_Y), CFG3.V_DOWN, CFG3.V_UP);
    st.vy = imp.y;
    try {
      const sf = entitySlowFactor(c) ?? 1;
      if (sf !== 1) {
        imp.x *= sf;
        imp.y *= sf;
        imp.z *= sf;
      }
    } catch {
    }
    const before = c.location;
    try {
      c.applyImpulse(imp);
    } catch {
    }
    const after = c.location;
    st.must = Math.abs(after.x - before.x) + Math.abs(after.y - before.y) + Math.abs(after.z - before.z) < 1e-3;
  }
}, CFG3.VORTEX_EVERY);

// src/systems/WitherCombat.js
import { system as system38, world as world32, BlockPermutation as BlockPermutation6 } from "@minecraft/server";
var clamp15 = (v, a, b3) => v < a ? a : v > b3 ? b3 : v;
var n2 = (k, d) => {
  const v = Config.get(k, d), x = typeof v === "number" ? v : Number(v);
  return Number.isFinite(x) ? x : d;
};
var i2 = (k, d) => Math.floor(n2(k, d));
var b2 = (k, d) => Config.get(k, d) !== false;
var rI = (a, b3) => a + (Math.random() * (b3 - a + 1) | 0);
var ease = (t) => t * t * (3 - 2 * t);
var d23 = (A, B) => {
  const x = A.x - B.x, y = A.y - B.y, z = A.z - B.z;
  return x * x + y * y + z * z;
};
var DEF8 = {
  enabled: true,
  dash: {
    enabled: true,
    tick: 4,
    requireTargetEvent: true,
    requireGateComponent: true,
    gateComponent: "minecraft:is_sheared",
    propName: "decayed:dash",
    delayMin: 40,
    delayMax: 70,
    durMin: 18,
    durMax: 28,
    fwdDurMin: 30,
    fwdDurMax: 45,
    stepF: 0.4,
    stepS: 0.6,
    upF: 0.2,
    upS: 0.2,
    senseReuse: 10,
    senseRadius: 20,
    dotThreshold: 0.2,
    noTargetPostpone: 40,
    ai: {
      enabled: true,
      agMin: 10,
      agMax: 40,
      siegeMin: 60,
      siegeMax: 120,
      agForceFChance: 0.8,
      defForwardToSide: true,
      siegeSkipChance: 0.8,
      siegeSkipPostpone: 40,
      alertnessDelayScale: 0.01,
      // higher alertness -> faster cooldowns (0 disables)
      alertnessStepScale: 0.01,
      // higher alertness -> longer dash steps (0 disables)
      rotationBiasSideStrength: 0
      // >0 uses StormAI.currentRotationBias to prefer left/right
    }
  },
  skull: {
    enabled: true,
    eventId: "decayed:wither_hurt_shoot_skull",
    onlyFrom: "decayed:storm_head",
    projectile: "decayed:flaming_wither_skull_tormented",
    speed: 0.3,
    pitchMin: 45,
    pitchMax: 90,
    variantChance: 0.08,
    architect: "decayed:flaming_wither_skull_architect",
    engineer: "decayed:flaming_wither_skull_engineer",
    rogue: "decayed:flaming_wither_skull_rogue",
    warrior: "decayed:flaming_wither_skull_warrior"
  },
  fire: {
    enabled: true,
    radius: 6,
    replace: "fire",
    tormented: "decayed:stormed_fire",
    warrior: "decayed:warrior_fire",
    rogue: "decayed:rogue_fire",
    engineer: "decayed:enginner_fire",
    architect: "decayed:architect_fire"
  }
};
var C2 = () => ({
  enabled: b2("stormBehavior.combat.enabled", DEF8.enabled),
  dash: {
    enabled: b2("stormBehavior.combat.dash.enabled", DEF8.dash.enabled),
    tick: clamp15(i2("stormBehavior.combat.dash.tick_interval", DEF8.dash.tick), 1, 80),
    requireTargetEvent: b2("stormBehavior.combat.dash.require_target_event", DEF8.dash.requireTargetEvent),
    requireGateComponent: b2("stormBehavior.combat.dash.require_gate_component", DEF8.dash.requireGateComponent),
    gateComponent: String(Config.get("stormBehavior.combat.dash.gate_component", DEF8.dash.gateComponent) ?? DEF8.dash.gateComponent),
    propName: String(Config.get("stormBehavior.combat.dash.prop_name", DEF8.dash.propName) ?? DEF8.dash.propName),
    delayMin: clamp15(i2("stormBehavior.combat.dash.delay_min", DEF8.dash.delayMin), 0, 9999),
    delayMax: clamp15(i2("stormBehavior.combat.dash.delay_max", DEF8.dash.delayMax), 0, 9999),
    durMin: clamp15(i2("stormBehavior.combat.dash.duration_min", DEF8.dash.durMin), 1, 999),
    durMax: clamp15(i2("stormBehavior.combat.dash.duration_max", DEF8.dash.durMax), 1, 999),
    fwdDurMin: clamp15(i2("stormBehavior.combat.dash.forward_duration_min", DEF8.dash.fwdDurMin), 1, 999),
    fwdDurMax: clamp15(i2("stormBehavior.combat.dash.forward_duration_max", DEF8.dash.fwdDurMax), 1, 999),
    stepF: n2("stormBehavior.combat.dash.step_forward", DEF8.dash.stepF),
    stepS: n2("stormBehavior.combat.dash.step_side", DEF8.dash.stepS),
    upF: n2("stormBehavior.combat.dash.up_forward", DEF8.dash.upF),
    upS: n2("stormBehavior.combat.dash.up_side", DEF8.dash.upS),
    senseReuse: clamp15(i2("stormBehavior.combat.dash.sense_reuse_ticks", DEF8.dash.senseReuse), 0, 200),
    senseRadius: clamp15(i2("stormBehavior.combat.dash.sense_radius", DEF8.dash.senseRadius), 1, 80),
    dotThreshold: clamp15(n2("stormBehavior.combat.dash.forward_dot_threshold", DEF8.dash.dotThreshold), -1, 1),
    noTargetPostpone: clamp15(i2("stormBehavior.combat.dash.no_target_postpone_ticks", DEF8.dash.noTargetPostpone), 0, 9999),
    ai: {
      enabled: b2("stormBehavior.combat.dash.ai.enabled", DEF8.dash.ai.enabled),
      agMin: clamp15(i2("stormBehavior.combat.dash.ai.aggressive_delay_min", DEF8.dash.ai.agMin), 0, 9999),
      agMax: clamp15(i2("stormBehavior.combat.dash.ai.aggressive_delay_max", DEF8.dash.ai.agMax), 0, 9999),
      siegeMin: clamp15(i2("stormBehavior.combat.dash.ai.siege_delay_min", DEF8.dash.ai.siegeMin), 0, 9999),
      siegeMax: clamp15(i2("stormBehavior.combat.dash.ai.siege_delay_max", DEF8.dash.ai.siegeMax), 0, 9999),
      agForceFChance: clamp15(n2("stormBehavior.combat.dash.ai.aggressive_force_forward_chance", DEF8.dash.ai.agForceFChance), 0, 1),
      defForwardToSide: b2("stormBehavior.combat.dash.ai.defensive_convert_forward_to_side", DEF8.dash.ai.defForwardToSide),
      siegeSkipChance: clamp15(n2("stormBehavior.combat.dash.ai.siege_skip_chance", DEF8.dash.ai.siegeSkipChance), 0, 1),
      siegeSkipPostpone: clamp15(i2("stormBehavior.combat.dash.ai.siege_skip_postpone_ticks", DEF8.dash.ai.siegeSkipPostpone), 0, 9999),
      alertnessDelayScale: clamp15(n2("stormBehavior.combat.dash.ai.alertness_delay_scale", DEF8.dash.ai.alertnessDelayScale), 0, 1),
      alertnessStepScale: clamp15(n2("stormBehavior.combat.dash.ai.alertness_step_scale", DEF8.dash.ai.alertnessStepScale), 0, 2),
      rotationBiasSideStrength: clamp15(n2("stormBehavior.combat.dash.ai.rotation_bias_side_strength", DEF8.dash.ai.rotationBiasSideStrength), 0, 1)
    }
  },
  skull: {
    enabled: b2("stormBehavior.combat.skull.enabled", DEF8.skull.enabled),
    eventId: String(Config.get("stormBehavior.combat.skull.event_id", DEF8.skull.eventId) ?? DEF8.skull.eventId),
    onlyFrom: String(Config.get("stormBehavior.combat.skull.only_from_type", DEF8.skull.onlyFrom) ?? DEF8.skull.onlyFrom),
    projectile: String(Config.get("stormBehavior.combat.skull.projectile_id", DEF8.skull.projectile) ?? DEF8.skull.projectile),
    speed: n2("stormBehavior.combat.skull.speed", DEF8.skull.speed),
    pitchMin: clamp15(n2("stormBehavior.combat.skull.pitch_min_deg", DEF8.skull.pitchMin), -90, 90),
    pitchMax: clamp15(n2("stormBehavior.combat.skull.pitch_max_deg", DEF8.skull.pitchMax), -90, 90),
    variantChance: clamp15(n2("stormBehavior.combat.skull.variant_chance", DEF8.skull.variantChance), 0, 1),
    architect: String(Config.get("stormBehavior.combat.skull.architect", DEF8.skull.architect) ?? DEF8.skull.architect),
    engineer: String(Config.get("stormBehavior.combat.skull.engineer", DEF8.skull.engineer) ?? DEF8.skull.engineer),
    rogue: String(Config.get("stormBehavior.combat.skull.rogue", DEF8.skull.rogue) ?? DEF8.skull.rogue),
    warrior: String(Config.get("stormBehavior.combat.skull.warrior", DEF8.skull.warrior) ?? DEF8.skull.warrior)
  },
  fire: {
    enabled: b2("stormBehavior.combat.fire.enabled", DEF8.fire.enabled),
    radius: clamp15(i2("stormBehavior.combat.fire.radius", DEF8.fire.radius), 0, 32),
    replace: String(Config.get("stormBehavior.combat.fire.replace_block", DEF8.fire.replace) ?? DEF8.fire.replace),
    tormented: String(Config.get("stormBehavior.combat.fire.tormented", DEF8.fire.tormented) ?? DEF8.fire.tormented),
    warrior: String(Config.get("stormBehavior.combat.fire.warrior", DEF8.fire.warrior) ?? DEF8.fire.warrior),
    rogue: String(Config.get("stormBehavior.combat.fire.rogue", DEF8.fire.rogue) ?? DEF8.fire.rogue),
    engineer: String(Config.get("stormBehavior.combat.fire.engineer", DEF8.fire.engineer) ?? DEF8.fire.engineer),
    architect: String(Config.get("stormBehavior.combat.fire.architect", DEF8.fire.architect) ?? DEF8.fire.architect)
  }
});
var dashState = /* @__PURE__ */ new Map();
var active = /* @__PURE__ */ new Set();
var senseCache = /* @__PURE__ */ new Map();
var nextDash = /* @__PURE__ */ new Map();
var dashVal = (t) => t === "forward" ? "front" : t === "left" ? "left" : t === "right" ? "right" : "none";
var dashEvt = (v) => v === "front" ? "decayed:storm_dash_front" : v === "left" ? "decayed:storm_dash_left" : v === "right" ? "decayed:storm_dash_right" : "decayed:storm_dash_none";
var setDash = (w, prop, v) => {
  if (!w?.isValid) return;
  try {
    w.setProperty(prop, v);
    return;
  } catch {
  }
  try {
    w.triggerEvent(dashEvt(v));
  } catch {
  }
};
var hasComp = (w, comp) => {
  try {
    return !!w.getComponent(comp);
  } catch {
    return false;
  }
};
function pickDashType(w, c) {
  if (!w?.isValid) return null;
  const now = system38.currentTick, id = w.id;
  const cached = senseCache.get(id);
  if (cached && now - cached.t < c.dash.senseReuse) return cached.res;
  let best = null, bestD = 1e18;
  try {
    for (const e of w.dimension.getEntities({ location: w.location, maxDistance: c.dash.senseRadius, excludeTypes: ["decayed:commanded_wither"] })) {
      if (!e?.isValid) continue;
      const isP = e.typeId === "minecraft:player";
      if (!isP) {
        try {
          const fam = e.getComponent("minecraft:type_family");
          if (!fam?.hasTypeFamily("mob")) continue;
        } catch {
          continue;
        }
      }
      const dd = d23(e.location, w.location);
      if (dd < bestD) {
        bestD = dd;
        best = e;
      }
    }
  } catch {
  }
  if (!best) return null;
  const view = w.getViewDirection();
  const relX = best.location.x - w.location.x, relZ = best.location.z - w.location.z;
  const dot3 = view.x * relX + view.z * relZ;
  const cross2 = view.x * relZ - view.z * relX;
  let type = "forward";
  if (dot3 < c.dash.dotThreshold) type = cross2 > 0 ? "left" : "right";
  if (c.dash.ai.enabled && c.dash.ai.rotationBiasSideStrength > 0 && type !== "forward") {
    const bias = StormAI.currentRotationBias ?? 0;
    if (bias !== 0 && Math.random() < c.dash.ai.rotationBiasSideStrength) type = bias > 0 ? "left" : "right";
  }
  const res = { type };
  senseCache.set(id, { t: now, res });
  return res;
}
function scheduleNext(w, c, aiAction) {
  const now = system38.currentTick;
  let mn = c.dash.delayMin, mx = c.dash.delayMax;
  if (c.dash.ai.enabled) {
    if (aiAction === 0) {
      mn = c.dash.ai.agMin;
      mx = c.dash.ai.agMax;
    } else if (aiAction === 2) {
      mn = c.dash.ai.siegeMin;
      mx = c.dash.ai.siegeMax;
    }
    const A = StormAI.alertness ?? 0;
    if (c.dash.ai.alertnessDelayScale > 0) {
      const sc = clamp15(1 - A * c.dash.ai.alertnessDelayScale, 0.2, 3);
      mn = Math.floor(mn * sc);
      mx = Math.floor(mx * sc);
      if (mx < mn) mx = mn;
    }
  }
  const t = now + rI(mn, Math.max(mn, mx));
  nextDash.set(w.id, t);
  return t;
}
function startDash(w, type, c, force = false) {
  if (!w?.isValid) return;
  if (c.dash.requireGateComponent && !hasComp(w, c.dash.gateComponent)) {
    setDash(w, c.dash.propName, "none");
    return;
  }
  if (!force && c.dash.requireTargetEvent && !active.has(w.id)) return;
  const fwd = type === "forward";
  const mn = fwd ? c.dash.fwdDurMin : c.dash.durMin, mx = fwd ? c.dash.fwdDurMax : c.dash.durMax;
  dashState.set(w.id, { w, st: system38.currentTick, dur: rI(mn, Math.max(mn, mx)), type });
  setDash(w, c.dash.propName, dashVal(type));
  const ai = w.getDynamicProperty("q_last_action") ?? 0;
  scheduleNext(w, c, ai);
}
system38.afterEvents.scriptEventReceive.subscribe((ev) => {
  const c = C2();
  if (!c.enabled) return;
  const s = ev.sourceEntity;
  if (!s?.isValid) return;
  if (ev.id === "decayed:wither_has_target" && s.typeId === "decayed:commanded_wither") {
    active.add(s.id);
    if (!nextDash.has(s.id)) scheduleNext(s, c, s.getDynamicProperty("q_last_action") ?? 0);
    return;
  }
  if (ev.id === "decayed:wither_lost_target" && s.typeId === "decayed:commanded_wither") {
    active.delete(s.id);
    dashState.delete(s.id);
    setDash(s, c.dash.propName, "none");
    nextDash.set(s.id, system38.currentTick + 60);
    return;
  }
  if (ev.id === "decayed:debug_dash" && s.typeId === "decayed:commanded_wither") {
    if (c.dash.enabled) startDash(s, pickDashType(s, c)?.type || "forward", c, true);
    return;
  }
  if (!c.skull.enabled || ev.id !== c.skull.eventId) return;
  const isStormHead2 = s.typeId === c.skull.onlyFrom;
  const isHeadDragon = s.typeId === "minecraft:ender_dragon" && StormAI.getSkinId(s) === 10;
  if (!isStormHead2 && !isHeadDragon) return;
  const dim = s.dimension;
  if (!dim) return;
  const ang = Math.random() * Math.PI * 2;
  const pMin = Math.min(c.skull.pitchMin, c.skull.pitchMax), pMax = Math.max(c.skull.pitchMin, c.skull.pitchMax);
  const pitch = pMin + Math.random() * (pMax - pMin);
  let projId = c.skull.projectile;
  if (Math.random() < c.skull.variantChance) {
    const arr = [c.skull.architect, c.skull.engineer, c.skull.rogue, c.skull.warrior].filter(Boolean);
    if (arr.length) projId = arr[Math.random() * arr.length | 0] || projId;
  }
  let srcLoc;
  try {
    srcLoc = s.getHeadLocation();
  } catch {
    srcLoc = s.location;
  }
  let skull;
  try {
    skull = dim.spawnEntity(projId, srcLoc);
  } catch {
    return;
  }
  const proj = skull.getComponent("projectile");
  if (!proj) return;
  proj.owner = s;
  const sp = c.skull.speed;
  try {
    proj.shoot({ x: Math.cos(ang) * sp, y: -(pitch * Math.PI) / 180 * sp, z: Math.sin(ang) * sp });
  } catch {
  }
});
system38.runInterval(() => {
  const c = C2();
  if (!c.enabled || !c.dash.enabled) return;
  const now = system38.currentTick;
  if (c.dash.tick > 1 && now % c.dash.tick !== 0) return;
  for (const [id, st] of dashState) {
    const w = st.w;
    if (!w?.isValid) {
      dashState.delete(id);
      active.delete(id);
      nextDash.delete(id);
      senseCache.delete(id);
      continue;
    }
    if (c.dash.requireGateComponent && !hasComp(w, c.dash.gateComponent)) {
      setDash(w, c.dash.propName, "none");
      dashState.delete(id);
      continue;
    }
    const t = (now - st.st) / st.dur;
    if (t >= 1) {
      setDash(w, c.dash.propName, "none");
      dashState.delete(id);
      continue;
    }
    const e = ease(t);
    const f = w.getViewDirection(), loc = w.location;
    const L = Math.hypot(f.x, f.z) || 1, fx = f.x / L, fz = f.z / L;
    let dx = fx, dz = fz, up = c.dash.upF, step = c.dash.stepF;
    if (st.type === "left") {
      dx = -fz;
      dz = fx;
      up = c.dash.upS;
      step = c.dash.stepS;
    } else if (st.type === "right") {
      dx = fz;
      dz = -fx;
      up = c.dash.upS;
      step = c.dash.stepS;
    }
    if (c.dash.ai.enabled && c.dash.ai.alertnessStepScale > 0) {
      const A = StormAI.alertness ?? 0;
      step *= 1 + A * c.dash.ai.alertnessStepScale;
    }
    const sStep = step * e;
    try {
      w.teleport({ x: loc.x + dx * sStep, y: loc.y + up * e, z: loc.z + dz * sStep }, { keepVelocity: true });
    } catch {
    }
  }
  const arr = cache.commandedWithers || [];
  for (const w of arr) {
    if (!w?.isValid) continue;
    const id = w.id;
    if (dashState.has(id)) continue;
    if (c.dash.requireTargetEvent && !active.has(id)) continue;
    const ai = w.getDynamicProperty("q_last_action") ?? 0;
    const next = nextDash.get(id);
    if (next === void 0) {
      scheduleNext(w, c, ai);
      continue;
    }
    if (now < next) continue;
    let choice = pickDashType(w, c);
    if (!choice) {
      nextDash.set(id, now + c.dash.noTargetPostpone);
      continue;
    }
    if (c.dash.ai.enabled) {
      if (ai === 0) {
        if (Math.random() < c.dash.ai.agForceFChance) choice.type = "forward";
      } else if (ai === 1) {
        if (c.dash.ai.defForwardToSide && choice.type === "forward") choice.type = Math.random() < 0.5 ? "left" : "right";
      } else if (ai === 2) {
        if (Math.random() < c.dash.ai.siegeSkipChance) {
          nextDash.set(id, now + c.dash.ai.siegeSkipPostpone);
          continue;
        }
      }
    }
    startDash(w, choice.type, c, false);
  }
  if (senseCache.size > 256 && now % 200 === 0) senseCache.clear();
}, 1);
world32.beforeEvents.explosion.subscribe(({ source }) => {
  const c = C2();
  if (!c.enabled || !c.fire.enabled) return;
  if (!source?.isValid) return;
  const dim = source.dimension, loc = source.location;
  if (!dim || !loc) return;
  const id = source.typeId;
  let fire2 = null;
  if (id.endsWith("tormented")) fire2 = c.fire.tormented;
  else if (id.endsWith("warrior")) fire2 = c.fire.warrior;
  else if (id.endsWith("rogue")) fire2 = c.fire.rogue;
  else if (id.endsWith("engineer")) fire2 = c.fire.engineer;
  else if (id.endsWith("architect")) fire2 = c.fire.architect;
  else return;
  const ns = (x) => x.includes(":") ? x : `minecraft:${x}`;
  const r = c.fire.radius, rep2 = ns(c.fire.replace), fireId = ns(fire2);
  let perm = null;
  try {
    perm = BlockPermutation6.resolve(fireId);
  } catch {
    perm = null;
  }
  const bx = Math.floor(loc.x), by = Math.floor(loc.y), bz = Math.floor(loc.z);
  const cmd2 = `fill ${bx - r} ${by - r} ${bz - r} ${bx + r} ${by + r} ${bz + r} ${fire2} replace ${c.fire.replace}`;
  system38.run(() => {
    try {
      if (!perm) throw 0;
      for (let x = bx - r; x <= bx + r; x++) for (let y = by - r; y <= by + r; y++) for (let z = bz - r; z <= bz + r; z++) {
        const b3 = dim.getBlock({ x, y, z });
        if (!b3 || b3.typeId !== rep2) continue;
        b3.setPermutation(perm);
      }
    } catch {
      try {
        dim.runCommand(cmd2);
      } catch {
      }
    }
  });
});

// src/systems/endermanStormTP.js
import { system as system39 } from "@minecraft/server";
var EVENT_ID = "enderman:tp";
var PULSE_BLOCK = "decayed:pulse";
var RANGE = 35;
var VERTICAL_OFFSET = 0;
var STICKY_TELEPORTS = 4;
var STICKY_STEP = 10;
var REMOVE_PULSE_DELAY = 20;
var AFTER_DELAY = 40;
var CRITICAL_HP = 400;
var CRITICAL_TAG = "critical_health";
var HEARTBEAT_HP_THRESHOLD = 900;
var HEARTBEAT_EVENT = "decayed:pulse_heartbeat";
var HEARTBEAT_CALM_EVENT = "decayed:pulse_heartbeat_calm";
var IGNORE_VARIANTS2 = /* @__PURE__ */ new Set([0, 13, 14, 15]);
var TP_COOLDOWN_TICKS = 2;
var recentTPCooldown = /* @__PURE__ */ new Map();
var FLESH_BLOCKS = [
  "decayed:storm_flesh_a",
  "decayed:storm_flesh_b",
  "decayed:storm_flesh_c",
  "decayed:storm_flesh_d",
  "decayed:storm_flesh_e",
  "decayed:storm_flesh_f",
  "decayed:storm_flesh_g"
];
var HATRED_HEAD_CHANCE = 0.015;
var irand = (r) => Math.floor(Math.random() * (r * 2 + 1)) - r;
var floorBlockPos = (v) => ({ x: Math.floor(v.x), y: Math.floor(v.y), z: Math.floor(v.z) });
var isAirLike = (id) => id === "minecraft:air" || id === "minecraft:cave_air" || id === "minecraft:void_air";
var isFluid = (id) => id === "minecraft:water" || id === "minecraft:flowing_water" || id === "minecraft:lava" || id === "minecraft:flowing_lava";
function findGroundY(dim, x, y, z, maxDrop = 96, minY = -64) {
  let yy = Math.floor(y);
  for (let i3 = 0; i3 <= maxDrop; i3++) {
    const cy = yy - i3;
    if (cy < minY) break;
    let b3;
    try {
      b3 = dim.getBlock({ x, y: cy, z });
    } catch {
      b3 = null;
    }
    if (!b3) continue;
    const id = b3.typeId;
    if (!isAirLike(id) && !isFluid(id)) return cy;
  }
  return null;
}
function placeRandomFleshOnGround(dim, loc) {
  const pick = FLESH_BLOCKS[Math.random() * FLESH_BLOCKS.length | 0];
  const x = Math.floor(loc.x), z = Math.floor(loc.z);
  const gy = findGroundY(dim, x, loc.y, z);
  if (gy === null) return;
  for (let up = 1; up <= 4; up++) {
    const pos = { x, y: gy + up, z };
    try {
      const b3 = dim.getBlock(pos);
      if (!b3) continue;
      if (!isAirLike(b3.typeId)) continue;
      b3.setType(pick);
      return;
    } catch {
    }
  }
}
function hasShearedComponentTrue(e) {
  try {
    const c = e.getComponent("minecraft:is_sheared");
    if (!c) return false;
    if (typeof c.value === "boolean") return c.value === true;
    return true;
  } catch {
    return false;
  }
}
function isWitherStormDragon(d) {
  if (!d || !d.isValid || d.typeId !== "minecraft:ender_dragon") return false;
  try {
    const variant3 = d.getComponent("minecraft:variant")?.value ?? 0;
    if (IGNORE_VARIANTS2.has(variant3)) return false;
    const skin3 = d.getComponent("minecraft:skin_id")?.value ?? 0;
    if (skin3 !== 1 && skin3 !== 3) return false;
    return true;
  } catch {
    return false;
  }
}
function updateCriticalHealthTag(storm) {
  try {
    const hp = storm.getComponent("minecraft:health");
    if (!hp) return;
    const cur = hp.currentValue ?? hp.value ?? 0;
    if (cur < CRITICAL_HP) {
      if (!storm.hasTag(CRITICAL_TAG)) storm.addTag(CRITICAL_TAG);
    } else {
      if (storm.hasTag(CRITICAL_TAG)) storm.removeTag(CRITICAL_TAG);
    }
  } catch {
  }
}
function removeBlockAfterDelay(dim, pos) {
  system39.runTimeout(() => {
    try {
      const b3 = dim.getBlock(pos);
      if (b3) b3.setType("minecraft:air");
    } catch {
    }
  }, REMOVE_PULSE_DELAY);
}
function placePulse(dim, pos) {
  try {
    const b3 = dim.getBlock(pos);
    if (b3) {
      b3.setType(PULSE_BLOCK);
      removeBlockAfterDelay(dim, pos);
    }
  } catch {
  }
}
function endermanHatredAttack(ent) {
  const dim = ent.dimension, loc = ent.location;
  try {
    ent.runCommand("function enderman_hatred_attack");
  } catch {
  }
  try {
    dim.spawnParticle("decayed:enderman_halo", loc);
  } catch {
  }
  if (Math.random() < HATRED_HEAD_CHANCE) {
    try {
      ent.runCommand("function enderman_hatred_attack_head");
    } catch {
    }
  }
}
var cachedStorm = null;
system39.runInterval(() => {
  const dragons = cache.dragons ?? [];
  let found = null;
  for (let i3 = 0; i3 < dragons.length; i3++) {
    const d = dragons[i3];
    if (isWitherStormDragon(d)) {
      found = d;
      break;
    }
  }
  cachedStorm = found;
  if (!cachedStorm) return;
  updateCriticalHealthTag(cachedStorm);
  try {
    const hp = cachedStorm.getComponent("minecraft:health");
    if (!hp) return;
    const cur = hp.currentValue ?? hp.value ?? 0;
    const dim = cachedStorm.dimension, stormloc = cachedStorm.location;
    const witherStorms = dim.getEntities({ families: ["wither_storm"], location: stormloc, maxDistance: 200 });
    const ev = cur < HEARTBEAT_HP_THRESHOLD ? HEARTBEAT_EVENT : HEARTBEAT_CALM_EVENT;
    for (const e of witherStorms) {
      try {
        e.triggerEvent(ev);
      } catch {
      }
    }
  } catch {
  }
}, 20);
system39.afterEvents.scriptEventReceive.subscribe(({ id, sourceEntity: entity }) => {
  if (id !== EVENT_ID) return;
  if (!entity || !entity.isValid) return;
  if (!hasShearedComponentTrue(entity)) return;
  const storm = cachedStorm;
  if (!storm || !storm.isValid) return;
  try {
    const nextOk2 = recentTPCooldown.get(storm.id) ?? 0;
    if (system39.currentTick < nextOk2) return;
    recentTPCooldown.set(storm.id, system39.currentTick + TP_COOLDOWN_TICKS);
  } catch {
  }
  const aiAction = storm.getDynamicProperty("q_last_action") ?? 0;
  const sLoc = storm.location;
  const fromPos = floorBlockPos(entity.location);
  const dim = entity.dimension;
  let target;
  if (aiAction === 0) {
    const tightRange = RANGE / 2 | 0;
    target = { x: sLoc.x + irand(tightRange), y: sLoc.y + irand(tightRange) + VERTICAL_OFFSET, z: sLoc.z + irand(tightRange) };
  } else if (aiAction === 2) {
    target = { x: sLoc.x + irand(RANGE), y: sLoc.y - Math.abs(irand(10)) - 10, z: sLoc.z + irand(RANGE) };
  } else {
    target = { x: sLoc.x + irand(RANGE), y: sLoc.y + irand(RANGE) + VERTICAL_OFFSET, z: sLoc.z + irand(RANGE) };
  }
  try {
    entity.teleport(target);
    placeRandomFleshOnGround(dim, entity.location);
    const toPos = floorBlockPos(target);
    placePulse(dim, toPos);
    for (let k = 1; k <= STICKY_TELEPORTS; k++) {
      system39.runTimeout(() => {
        try {
          if (entity && entity.isValid) entity.teleport(target);
        } catch {
        }
      }, k * STICKY_STEP);
    }
    system39.runTimeout(() => {
      if (!entity || !entity.isValid) return;
      endermanHatredAttack(entity);
    }, AFTER_DELAY);
  } catch (e) {
    console.error(`endermanStormTP failed: ${e}`);
  }
});

// src/systems/worldTweaks.js
import { system as system40, world as world33, BlockTypes as BlockTypes2, ItemStack as ItemStack3 } from "@minecraft/server";
var overworld = { get id() {
  return getOverworld()?.id;
} };
var ow = () => getOverworld();
var P = "worldtweaks.";
var on = (k, def = true) => Config.get(P + k, def) !== false;
var int3 = (k, def) => {
  const v = Number(Config.get(P + k, def));
  return Number.isFinite(v) ? Math.floor(v) : def;
};
var clampInt3 = (k, def, min, max) => Math.min(max, Math.max(min, int3(k, def)));
var ok6 = (e) => !!e && e.isValid;
var floorPos = (p) => ({ x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z) });
var blockAt = (dim, pos) => {
  try {
    return dim.getBlock(pos);
  } catch {
    return null;
  }
};
function getScore(entity, objective) {
  try {
    const obj4 = world33.scoreboard.getObjective(objective);
    if (!obj4 || !entity?.nameTag) return null;
    const p = obj4.getParticipants().find((pp) => pp.displayName === entity.nameTag);
    if (!p) return null;
    const s = obj4.getScore(p);
    return typeof s === "number" ? s : null;
  } catch {
    return null;
  }
}
function hasItemAnywhere(entity, itemSet) {
  try {
    const inv = entity.getComponent?.("minecraft:inventory");
    const c = inv?.container;
    if (!c) return false;
    for (let i3 = 0; i3 < c.size; i3++) {
      const it = c.getItem(i3);
      if (it && itemSet.has(it.typeId)) return true;
    }
  } catch {
  }
  return false;
}
var BUILD_ITEMS = /* @__PURE__ */ new Set([
  "minecraft:oak_planks",
  "minecraft:spruce_planks",
  "minecraft:birch_planks",
  "minecraft:jungle_planks",
  "minecraft:acacia_planks",
  "minecraft:dark_oak_planks",
  "minecraft:mangrove_planks",
  "minecraft:cherry_planks",
  "minecraft:bamboo_planks",
  "minecraft:crimson_planks",
  "minecraft:warped_planks",
  "minecraft:oak_log",
  "minecraft:spruce_log",
  "minecraft:birch_log",
  "minecraft:jungle_log",
  "minecraft:acacia_log",
  "minecraft:dark_oak_log",
  "minecraft:mangrove_log",
  "minecraft:cherry_log",
  "minecraft:bamboo_block",
  "minecraft:crimson_stem",
  "minecraft:warped_stem",
  "minecraft:cobblestone",
  "minecraft:stone",
  "minecraft:stone_bricks",
  "minecraft:deepslate",
  "minecraft:cobbled_deepslate",
  "minecraft:polished_deepslate",
  "minecraft:deepslate_bricks",
  "minecraft:bricks",
  "minecraft:nether_bricks",
  "minecraft:end_stone",
  "minecraft:end_stone_bricks",
  "minecraft:sandstone",
  "minecraft:red_sandstone",
  "minecraft:quartz_block",
  "minecraft:white_concrete",
  "minecraft:gray_concrete",
  "minecraft:black_concrete",
  "minecraft:red_concrete",
  "minecraft:blue_concrete",
  "minecraft:green_concrete",
  "minecraft:yellow_concrete",
  "minecraft:orange_concrete",
  "minecraft:purple_concrete",
  "minecraft:glass",
  "minecraft:glass_pane",
  "minecraft:iron_bars",
  "minecraft:chest",
  "minecraft:barrel",
  "minecraft:crafting_table",
  "minecraft:furnace",
  "minecraft:blast_furnace",
  "minecraft:smoker",
  "minecraft:cartography_table",
  "minecraft:fletching_table",
  "minecraft:loom",
  "minecraft:grindstone",
  "minecraft:smithing_table",
  "minecraft:stonecutter",
  "minecraft:anvil"
]);
var BUILD_PATTERNS = /* @__PURE__ */ new Map([
  [1, { dx: 0, dy: 1, dz: 0, tag: "decayed:beam" }],
  [2, { dx: 1, dy: 1, dz: 0, tag: "decayed:beam" }],
  [3, { dx: 0, dy: 2, dz: 0, tag: "decayed:beam" }],
  [4, { dx: -1, dy: 1, dz: 1, tag: "decayed:beam" }],
  [5, { dx: 1, dy: 1, dz: -1, tag: "decayed:beam" }],
  [6, { dx: 2, dy: 2, dz: 1, tag: "decayed:beam" }],
  [7, { dx: -2, dy: 2, dz: 2, tag: "decayed:beam" }],
  [8, { dx: -2, dy: 1, dz: -1, tag: "decayed:beam" }],
  [9, { dx: 0, dy: 0, dz: 0, tag: "decayed:beam_spread" }],
  [10, { dx: 0, dy: 0, dz: 0, tag: "decayed:beam_spread" }]
]);
var C3 = { clusters: [], stormHeads: [], targets: [], cmdVisuals: [], items: [] };
function refreshCaches() {
  const master = on("enabled", true);
  if (!master) {
    C3.clusters = C3.stormHeads = C3.targets = C3.cmdVisuals = C3.items = [];
    return;
  }
  const needBuild = on("build_target.enabled", true);
  const needTargets = needBuild;
  const needCmdVis = on("command_block_visuals.enabled", true);
  const needItems = on("powered_beacon.enabled", true);
  C3.clusters = needBuild ? cache.shakingClusters || [] : [];
  C3.stormHeads = needBuild ? cache.stormHeads || [] : [];
  try {
    C3.targets = needTargets ? ow().getEntities({ type: "misc:target" }) : [];
  } catch {
    C3.targets = [];
  }
  try {
    C3.cmdVisuals = needCmdVis ? ow().getEntities({ type: "decayed:command_block_visuals" }) : [];
  } catch {
    C3.cmdVisuals = [];
  }
  try {
    C3.items = needItems ? ow().getEntities({ type: "minecraft:item" }) : [];
  } catch {
    C3.items = [];
  }
}
system40.runInterval(refreshCaches, clampInt3("cache_refresh", 20, 5, 200));
system40.runInterval(() => {
  if (!on("enabled", true) || !on("command_block_visuals.enabled", true)) return;
  const visuals = C3.cmdVisuals;
  if (!visuals.length) return;
  for (const v of visuals) {
    if (!ok6(v)) continue;
    const pos = floorPos(v.location);
    const block = blockAt(ow(), pos);
    const isCmd = block && block.typeId === "decayed:command_block";
    if (isCmd) continue;
    try {
      v.triggerEvent("instant_despawn");
    } catch {
    }
    try {
      v.runCommand("event entity @s instant_despawn");
    } catch {
    }
  }
}, clampInt3("command_block_visuals.interval", 10, 1, 200));
var lastBuildSpawnTick = 0;
system40.runInterval(() => {
  if (!on("enabled", true) || !on("build_target.enabled", true)) return;
  const clusters = C3.clusters, targets = C3.targets;
  let needsTarget = false;
  for (const c of clusters) {
    if (ok6(c) && hasItemAnywhere(c, BUILD_ITEMS)) {
      needsTarget = true;
      break;
    }
  }
  if (needsTarget && targets.length === 0) {
    for (const c of clusters) {
      if (!ok6(c) || !hasItemAnywhere(c, BUILD_ITEMS)) continue;
      try {
        ow().spawnEntity("misc:target", c.location);
      } catch {
      }
      break;
    }
  }
  if (!needsTarget || C3.targets.length === 0) {
    for (const head of C3.stormHeads) {
      if (!ok6(head) || !head.hasTag?.("distracted")) continue;
      try {
        head.triggerEvent("not_distracted");
      } catch {
      }
      try {
        head.runCommand("event entity @s not_distracted");
      } catch {
      }
    }
    return;
  }
  const now = system40.currentTick;
  const spawnEvery = clampInt3("build_target.spawn_interval", 10, 1, 200);
  if (now - lastBuildSpawnTick < spawnEvery) return;
  lastBuildSpawnTick = now;
  for (const t of C3.targets) {
    if (!ok6(t)) continue;
    const build = getScore(t, "build");
    if (!build) continue;
    const def = BUILD_PATTERNS.get(build);
    if (!def) continue;
    try {
      const pos = { x: t.location.x + def.dx, y: t.location.y + def.dy, z: t.location.z + def.dz };
      const spawned = ow().spawnEntity("decayed:cluster", pos);
      if (ok6(spawned)) try {
        spawned.addTag(def.tag);
      } catch {
      }
    } catch {
    }
  }
}, clampInt3("build_target.interval", 10, 1, 200));
function checkBeaconPyramid(dim, beaconPos) {
  const sizes = [3, 5, 7];
  let failReason = "";
  for (let layer = 0; layer < sizes.length; layer++) {
    const size = sizes[layer], half = Math.floor(size / 2), y = beaconPos.y - 1 - layer;
    let layerOk = true;
    for (let dx = -half; dx <= half; dx++) {
      for (let dz = -half; dz <= half; dz++) {
        const checkPos = { x: beaconPos.x + dx, y, z: beaconPos.z + dz };
        const b3 = blockAt(dim, checkPos);
        if (!b3) {
          failReason = `Layer ${layer} (${size}x${size}) at y=${y}: missing block at offset (${dx},${dz})`;
          layerOk = false;
          break;
        }
        if (b3.typeId !== "minecraft:iron_block") {
          failReason = `Layer ${layer} (${size}x${size}) at y=${y}: found ${b3.typeId} at offset (${dx},${dz}) instead of iron_block`;
          layerOk = false;
          break;
        }
      }
      if (!layerOk) break;
    }
    if (!layerOk) {
      console.warn(`[BeaconPyramid] Validation failed: ${failReason}`);
      return false;
    }
  }
  return true;
}
system40.runInterval(() => {
  if (!on("enabled", true) || !on("powered_beacon.enabled", true)) return;
  const items = C3.items;
  if (!items.length) return;
  for (const itEnt of items) {
    if (!ok6(itEnt)) continue;
    const itemComp = itEnt.getComponent("minecraft:item");
    if (!itemComp || itemComp.itemStack?.typeId !== "minecraft:wither_star") continue;
    const pos = floorPos(itEnt.location);
    const beaconPos = { x: pos.x, y: pos.y - 1, z: pos.z };
    const beacon = blockAt(ow(), beaconPos);
    if (!beacon) {
      console.warn(`[PoweredBeacon] No beacon below wither star at ${JSON.stringify(beaconPos)}`);
      continue;
    }
    if (beacon.typeId !== "minecraft:beacon") {
      console.warn(`[PoweredBeacon] Block below wither star is ${beacon.typeId}, not beacon`);
      continue;
    }
    if (!checkBeaconPyramid(ow(), beaconPos)) {
      console.warn(`[PoweredBeacon] Beacon at ${JSON.stringify(beaconPos)} missing proper pyramid`);
      continue;
    }
    const spawnPos = { x: beaconPos.x + 0.5, y: beaconPos.y + 1, z: beaconPos.z + 0.5 };
    let already = false;
    try {
      already = ow().getEntities({ type: "decayed:powered_beacon", location: spawnPos, maxDistance: 2 }).length > 0;
    } catch {
    }
    if (!already) {
      try {
        ow().spawnEntity("decayed:powered_beacon", spawnPos);
        console.log(`[PoweredBeacon] Spawned at ${JSON.stringify(spawnPos)}`);
      } catch (e) {
        console.error(`[PoweredBeacon] Spawn error: ${e}`);
      }
    }
  }
}, clampInt3("powered_beacon.interval", 20, 5, 200));
world33.afterEvents.entitySpawn.subscribe((ev) => {
  const e = ev.entity;
  if (!on("enabled", true) || !on("flesh_deposit_impulse.enabled", true)) return;
  if (!ok6(e) || e.typeId !== "decayed:flesh_deposit") return;
  system40.run(() => {
    const ang = Math.random() * Math.PI * 2;
    const latBase = Number(Config.get(P + "flesh_deposit_impulse.lateral", 1.7));
    const upBase = Number(Config.get(P + "flesh_deposit_impulse.upward", 0.6));
    const lateral = latBase * (0.7 + Math.random() * 0.6);
    const upward = upBase * (0.8 + Math.random() * 0.4);
    e.applyImpulse({
      x: Math.cos(ang) * lateral,
      y: upward,
      z: Math.sin(ang) * lateral
    });
  });
});
var pistonScanIndex = 0;
var PISTON_TYPES = /* @__PURE__ */ new Set(["minecraft:piston", "minecraft:sticky_piston"]);
var PISTON_INDEX = /* @__PURE__ */ new Map();
function pKey(pos) {
  return `${Math.floor(pos.x)}|${Math.floor(pos.y)}|${Math.floor(pos.z)}`;
}
function addPistonToIndex(dim, pos) {
  try {
    const id = dim?.id || overworld.id;
    let s = PISTON_INDEX.get(id);
    if (!s) {
      s = /* @__PURE__ */ new Set();
      PISTON_INDEX.set(id, s);
    }
    s.add(pKey(pos));
  } catch {
  }
}
function removePistonFromIndex(dim, pos) {
  try {
    const id = dim?.id || overworld.id;
    const s = PISTON_INDEX.get(id);
    if (!s) return;
    s.delete(pKey(pos));
    if (!s.size) PISTON_INDEX.delete(id);
  } catch {
  }
}
try {
  world33.afterEvents.playerPlaceBlock.subscribe((ev) => {
    try {
      const { block, dimension } = ev;
      if (!block) return;
      if (PISTON_TYPES.has(block.typeId)) addPistonToIndex(dimension, block.location ?? block);
    } catch {
    }
  });
} catch {
}
try {
  world33.afterEvents.playerBreakBlock.subscribe((ev) => {
    try {
      const { block, dimension } = ev;
      if (!block) return;
      if (PISTON_TYPES.has(block.typeId)) removePistonFromIndex(dimension, block.location ?? block);
    } catch {
    }
  });
} catch {
}
try {
  world33.afterEvents.explosion.subscribe((ev) => {
    try {
      const impacted = ev.getImpactedBlocks();
      if (!impacted || !impacted.length) return;
      for (const b3 of impacted) {
        try {
          if (b3 && PISTON_TYPES.has(b3.typeId) && ev.dimension) removePistonFromIndex(ev.dimension, b3.location ?? b3);
        } catch {
        }
      }
    } catch {
    }
  });
} catch {
}
system40.runInterval(() => {
  if (!on("enabled", true) || !on("piston_stone_breaker.enabled", true)) return;
  const players = cache.players ?? [];
  if (!players.length) return;
  if (pistonScanIndex >= players.length) pistonScanIndex = 0;
  const p = players[pistonScanIndex++];
  if (!ok6(p)) return;
  const r = clampInt3("piston_stone_breaker.radius", 4, 1, 16);
  const yr = clampInt3("piston_stone_breaker.y_range", 2, 0, 16);
  const view = p.location;
  const dimId = overworld.id;
  const pistonSet = PISTON_INDEX.get(dimId);
  const nearbyPistons = [];
  if (pistonSet && pistonSet.size) {
    for (const k of pistonSet) {
      try {
        const [sx, sy, sz] = k.split("|").map(Number);
        const dx = Math.abs(view.x - sx);
        const dy = Math.abs(view.y - sy);
        const dz = Math.abs(view.z - sz);
        if (dx <= r && dy <= yr && dz <= r) nearbyPistons.push({ x: sx, y: sy, z: sz });
      } catch {
      }
    }
  } else {
    for (let x = -r; x <= r; x++) for (let y = -yr; y <= yr; y++) for (let z = -r; z <= r; z++) {
      const loc = { x: Math.floor(view.x + x), y: Math.floor(view.y + y), z: Math.floor(view.z + z) };
      const b3 = blockAt(ow(), loc);
      if (!b3) continue;
      if (PISTON_TYPES.has(b3.typeId)) {
        nearbyPistons.push(loc);
        addPistonToIndex(ow(), loc);
      }
    }
  }
  if (!nearbyPistons.length) return;
  const neighbors = [
    { x: 1, y: 0, z: 0 },
    { x: -1, y: 0, z: 0 },
    { x: 0, y: 1, z: 0 },
    { x: 0, y: -1, z: 0 },
    { x: 0, y: 0, z: 1 },
    { x: 0, y: 0, z: -1 }
  ];
  for (const pist of nearbyPistons) {
    for (const o of neighbors) {
      const stonePos = { x: pist.x + o.x, y: pist.y + o.y, z: pist.z + o.z };
      const block = blockAt(ow(), stonePos);
      if (!block || block.typeId !== "minecraft:stone") continue;
      try {
        block.setType(BlockTypes2.get("minecraft:air"));
      } catch {
      }
    }
  }
}, clampInt3("piston_stone_breaker.interval", 10, 1, 200));
system40.run(() => {
  if (!on("enabled", true) || !on("jukebox_replace.enabled", true)) return;
  try {
    if (world33.getDynamicProperty("jukeboxes") === void 0) world33.setDynamicProperty("jukeboxes", JSON.stringify({}));
  } catch {
  }
});
system40.runInterval(() => {
  if (!on("enabled", true) || !on("jukebox_replace.enabled", true)) return;
  const players = cache.players;
  if (!players?.length) return;
  for (const p of players) {
    if (!ok6(p)) continue;
    const inv = p.getComponent("minecraft:inventory");
    const c = inv?.container;
    if (!c) continue;
    for (let i3 = 0; i3 < c.size; i3++) {
      const item = c.getItem(i3);
      if (item && item.typeId === "minecraft:jukebox") {
        const newItem = new ItemStack3("moremusicdiscs:jukebox", item.amount);
        newItem.nameTag = "\xA7r\xA7fJukebox";
        c.setItem(i3, newItem);
      }
    }
  }
}, clampInt3("jukebox_replace.interval", 20, 5, 200));

// src/systems/severedOrbit.js
import { system as system41 } from "@minecraft/server";
var SIDE_TICK_INTERVAL = 1;
var SIDE_AMP = { x: 26, y: 12, z: 25 };
var SIDE_BIAS = -14;
var SIDE_POS_SMOOTH = 0.18;
var SIDE_POS_SNAP_D2 = 64;
var SIDE_POS_EPS_D2 = 2e-4;
var sideOrbitState = /* @__PURE__ */ new WeakMap();
var sidePosState = /* @__PURE__ */ new WeakMap();
var getSkinId4 = (entity) => {
  try {
    return entity.getComponent("minecraft:skin_id")?.value ?? 0;
  } catch {
    return 0;
  }
};
var hasTag2 = (entity, tag) => {
  if (!entity?.isValid || !tag) return false;
  try {
    const tags = entity.getTags?.() ?? [];
    for (let i3 = 0; i3 < tags.length; i3++) if (tags[i3] === tag) return true;
  } catch {
  }
  return false;
};
function hash01(str) {
  let h = 0;
  for (let i3 = 0; i3 < str.length; i3++) h = h * 31 + str.charCodeAt(i3) | 0;
  return (h >>> 0) / 4294967295;
}
function getSideOrbitState(dragon) {
  let st = sideOrbitState.get(dragon);
  if (st) return st;
  const r = hash01(`${dragon.id}_side`);
  const r2 = hash01(`${dragon.id}_side2`);
  const r3 = hash01(`${dragon.id}_side3`);
  st = {
    px: r * 10,
    py: r2 * 10,
    pz: r3 * 10,
    fx: 18e-4 + r * 18e-4,
    fy: 12e-4 + r2 * 12e-4,
    fz: 18e-4 + r3 * 18e-4
  };
  sideOrbitState.set(dragon, st);
  return st;
}
function smoothSidePos(dragon, target) {
  let st = sidePosState.get(dragon);
  if (!st) {
    st = { x: target.x, y: target.y, z: target.z };
    sidePosState.set(dragon, st);
    return st;
  }
  const dx = target.x - st.x;
  const dy = target.y - st.y;
  const dz = target.z - st.z;
  const d24 = dx * dx + dy * dy + dz * dz;
  if (d24 > SIDE_POS_SNAP_D2) {
    st.x = target.x;
    st.y = target.y;
    st.z = target.z;
    return st;
  }
  if (d24 < SIDE_POS_EPS_D2) return st;
  st.x += dx * SIDE_POS_SMOOTH;
  st.y += dy * SIDE_POS_SMOOTH;
  st.z += dz * SIDE_POS_SMOOTH;
  return st;
}
system41.runInterval(() => {
  const dragons = cache.dragons || [];
  if (!dragons.length) return;
  const rightBase = cache.s_r2?.[0] ?? null;
  const leftBase = cache.s_l2?.[0] ?? null;
  const facingEnt = cache.directionHelpers?.[0] ?? null;
  for (const dragon of dragons) {
    if (!dragon?.isValid || dragon.typeId !== "minecraft:ender_dragon") continue;
    if (getSkinId4(dragon) === 10) continue;
    const isRight = hasTag2(dragon, "s_r");
    const isLeft = hasTag2(dragon, "s_l");
    if (!isRight && !isLeft) continue;
    if (hasTag2(dragon, "devour") || hasTag2(dragon, "splitted") || hasTag2(dragon, "rage")) continue;
    const originEnt = isRight ? leftBase : rightBase;
    if (!originEnt?.isValid) continue;
    if (originEnt.dimension.id !== dragon.dimension.id) continue;
    const state = getSideOrbitState(dragon);
    const ox = Math.sin(state.px) * SIDE_AMP.x;
    const oy = Math.sin(state.py) * SIDE_AMP.y;
    const oz = Math.sin(state.pz) * SIDE_AMP.z;
    let lateralX = SIDE_BIAS * (isRight ? 1 : -1);
    let lateralZ = 0;
    try {
      if (facingEnt?.isValid && facingEnt.dimension.id === dragon.dimension.id) {
        const face = facingEnt.location;
        const origin2 = originEnt.location;
        const vx = face.x - origin2.x;
        const vz = face.z - origin2.z;
        const len = Math.hypot(vx, vz) || 1;
        const nx = vx / len;
        const nz = vz / len;
        lateralX = -nz * SIDE_BIAS * (isRight ? 1 : -1);
        lateralZ = nx * SIDE_BIAS * (isRight ? 1 : -1);
      }
    } catch {
    }
    const origin = originEnt.location;
    const targetPos = {
      x: origin.x + ox + lateralX,
      y: origin.y + oy,
      z: origin.z + oz + lateralZ
    };
    const smoothed = smoothSidePos(dragon, targetPos);
    try {
      if (facingEnt?.isValid && facingEnt.dimension.id === dragon.dimension.id) {
        dragon.teleport(smoothed, { facingLocation: facingEnt.location, keepVelocity: false });
      } else {
        dragon.teleport(smoothed, { keepVelocity: false });
      }
    } catch {
      sideOrbitState.delete(dragon);
      sidePosState.delete(dragon);
      continue;
    }
    state.px += state.fx;
    state.py += state.fy;
    state.pz += state.fz;
  }
}, SIDE_TICK_INTERVAL);

// src/systems/stormHunt.js
import { system as system42, world as world34 } from "@minecraft/server";

// src/systems/stormHuntFlight.js
var TAU = Math.PI * 2;
var clamp16 = (v, a, b3) => v < a ? a : v > b3 ? b3 : v;
var FLIGHT_STYLE_DEFAULTS = {
  motionStyleIntensity: 1,
  verticalBreathAmp: 2.8,
  horizontalSwayAmp: 0.24,
  wobbleSpeed: 0.021,
  randomOffsetStrength: 0.1,
  randomOffsetLerp: 0.06
};
function sampleFlightOffsets(state, tick3, style = FLIGHT_STYLE_DEFAULTS) {
  const s = {
    motionStyleIntensity: clamp16(Number(style.motionStyleIntensity ?? 1), 0.2, 3),
    verticalBreathAmp: clamp16(Number(style.verticalBreathAmp ?? 2.8), 0, 12),
    horizontalSwayAmp: clamp16(Number(style.horizontalSwayAmp ?? 0.24), 0, 2),
    wobbleSpeed: clamp16(Number(style.wobbleSpeed ?? 0.021), 1e-3, 0.2),
    randomOffsetStrength: clamp16(Number(style.randomOffsetStrength ?? 0.1), 0, 2),
    randomOffsetLerp: clamp16(Number(style.randomOffsetLerp ?? 0.06), 5e-3, 1)
  };
  const intensity = s.motionStyleIntensity;
  const t = tick3 * s.wobbleSpeed;
  const phaseA = state.seedA * TAU;
  const phaseB = state.seedB * TAU;
  const breath = Math.sin(t + phaseA) * s.verticalBreathAmp * intensity;
  const swayX = Math.cos(t * 1.13 + phaseA * 0.7) * s.horizontalSwayAmp * intensity;
  const swayZ = Math.sin(t * 0.97 + phaseB * 0.8) * s.horizontalSwayAmp * intensity;
  const targetRX = Math.sin(t * 0.73 + phaseB * 0.5) * s.randomOffsetStrength * intensity;
  const targetRZ = Math.cos(t * 0.67 + phaseA * 0.5) * s.randomOffsetStrength * intensity;
  state.randOffsetX = (state.randOffsetX ?? 0) + (targetRX - (state.randOffsetX ?? 0)) * s.randomOffsetLerp;
  state.randOffsetZ = (state.randOffsetZ ?? 0) + (targetRZ - (state.randOffsetZ ?? 0)) * s.randomOffsetLerp;
  return {
    vertical: breath,
    swayX,
    swayZ,
    randomX: state.randOffsetX ?? 0,
    randomZ: state.randOffsetZ ?? 0
  };
}

// src/systems/stormHunt.js
var STORM_REGEN_TICKS = 180;
var STORM_REGEN_AMOUNT = 5;
var TICK_INTERVAL2 = 1;
var TARGET_REFRESH_TICKS = 8;
var PLAYER_SAMPLE_TICKS = 10;
var NODE_DECAY_TICKS = 20;
var DEBUG_TICKS = 10;
var SNIFF_RADIUS = 4200;
var MERGE_RADIUS = 16;
var MAX_NODES_TOTAL = 10;
var NODE_TTL = 20 * 30;
var LOST_TTL = NODE_TTL;
var FIREWORK_TTL = NODE_TTL;
var SNIFF_START_DISTANCE = 2e3;
var TRAVEL_START_DISTANCE = 2200;
var CHASE_TRIGGER_DISTANCE = 50;
var CHASE_TRIGGER_NOISE = 200;
var CHASE_MIN_TICKS = 20 * 12;
var CHASE_TIMEOUT_TICKS = 20 * 60;
var CHASE_RELEASE_DISTANCE = 120;
var CHASE_RELEASE_NOISE = 110;
var CHASE_RELEASE_TICKS = 20 * 6;
var CHASE_COOLDOWN_MIN_TICKS = 20 * 15;
var CHASE_COOLDOWN_MAX_TICKS = 20 * 30;
var GROUP_LINK_DISTANCE = 32;
var SNAP_DISTANCE = 48;
var DISENGAGE_DISTANCE = 14;
var LOST_RADIUS = 120;
var SNIFF_RADIUS_START = 280;
var SNIFF_RADIUS_MIN = 140;
var SNIFF_RADIUS_CAP = 520;
var SNIFF_TIGHTEN_RATE = 0.42;
var SNIFF_EXPAND_RATE = 0.3;
var SNIFF_ORBIT_SPEED = 0.028;
var SNIFF_DRIFT_FAIL_TICKS = 20 * 5;
var FIXATED_RADIUS = 42;
var SLOW_NEAR_DISTANCE = 160;
var MIN_NEAR_SCALE = 0.78;
var AMULET_SCAN_MIN_TICKS = 20;
var AMULET_SCAN_MAX_TICKS = 40;
var HIGH_NOISE_NODE_COOLDOWN_MIN = 20 * 20;
var HIGH_NOISE_NODE_COOLDOWN_MAX = 20 * 40;
var DISTRACTION_MIN_TICKS = 20 * 15;
var DISTRACTION_MAX_TICKS = 20 * 300;
var DISTRACTION_COOLDOWN_MIN = 20 * 30;
var DISTRACTION_COOLDOWN_MAX = 20 * 120;
var OVERLAY_TAG = "storm_debug_overlay";
var AWARENESS_FOG_ID = "decayed:storm_awareness";
var AWARENESS_FOG_LAYER = "decayed_storm_awareness";
var AWARENESS_FOG_RADIUS = 180;
var AWARENESS_FOG_RADIUS_SQ = AWARENESS_FOG_RADIUS * AWARENESS_FOG_RADIUS;
var FIREWORK_ID = "minecraft:fireworks_rocket";
var AMULET_ID = "decayed:amulet";
var SPEED = {
  roam: 0.085,
  sniff: 0.21,
  chase: 0.152,
  travel: 0.13,
  fixated: 0.12,
  lost: 0.09,
  disengage: 0.112,
  distracted: 0.096
};
var TURN = {
  roam: 0.18,
  sniff: 0.26,
  chase: 0.4,
  travel: 0.24,
  fixated: 0.34,
  lost: 0.24,
  disengage: 0.3,
  distracted: 0.2
};
var ACCEL = {
  roam: 0.045,
  sniff: 0.062,
  chase: 0.082,
  travel: 0.056,
  fixated: 0.072,
  lost: 0.052,
  disengage: 0.07,
  distracted: 0.05
};
var NOISE_GAIN = {
  ambient: 0.45,
  break: 4,
  place: 3,
  hit: 5,
  explosion: 22,
  firework: 28,
  mobKill: 8,
  playerDeath: 26,
  manual: 10
};
var MOTION_STYLE = {
  ...FLIGHT_STYLE_DEFAULTS,
  motionStyleIntensity: 1,
  verticalBreathAmp: 0.2,
  horizontalSwayAmp: 0.8,
  wobbleSpeed: 0.021,
  randomOffsetStrength: 0.095,
  randomOffsetLerp: 0.06
};
var YAW_STYLE = {
  yawJitterStrength: 0.8,
  yawJitterFrequency: 6e-3
};
var stormStates = /* @__PURE__ */ new Map();
var playerStates = /* @__PURE__ */ new Map();
var scentPools = /* @__PURE__ */ new Map();
var deathStamp = /* @__PURE__ */ new Map();
var eventStamp = /* @__PURE__ */ new Map();
var foggedPlayers = /* @__PURE__ */ new Set();
var noiseDebug = { enabled: false };
var nodeSeq = 0;
var clamp17 = (v, a, b3) => v < a ? a : v > b3 ? b3 : v;
var lerp3 = (a, b3, t) => a + (b3 - a) * t;
var randInt2 = (a, b3) => a + Math.floor(Math.random() * (b3 - a + 1));
function copyLoc(loc) {
  return { x: loc.x, y: loc.y, z: loc.z };
}
function distSqXZ(a, b3) {
  const dx = a.x - b3.x;
  const dz = a.z - b3.z;
  return dx * dx + dz * dz;
}
function distSq32(a, b3) {
  const dx = a.x - b3.x;
  const dy = a.y - b3.y;
  const dz = a.z - b3.z;
  return dx * dx + dy * dy + dz * dz;
}
function hash012(str) {
  let h = 0;
  for (let i3 = 0; i3 < str.length; i3++) h = h * 31 + str.charCodeAt(i3) | 0;
  return (h >>> 0) / 4294967295;
}
function smoothstep(t) {
  const v = clamp17(t, 0, 1);
  return v * v * (3 - 2 * v);
}
function normalize2(x, z) {
  const len = Math.hypot(x, z) || 1;
  return { x: x / len, z: z / len };
}
function rotate2(x, z, ang) {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  return { x: x * c - z * s, z: x * s + z * c };
}
function yawToTarget(from, to) {
  return Math.atan2(-(to.x - from.x), to.z - from.z) * 180 / Math.PI;
}
function wrapYawDiff(targetYaw, currentYaw) {
  return (targetYaw - currentYaw + 540) % 360 - 180;
}
function stepYaw2(currentYaw, targetYaw, stepDeg) {
  const diff = wrapYawDiff(targetYaw, currentYaw);
  return (currentYaw + (Math.abs(diff) < stepDeg ? diff : Math.sign(diff) * stepDeg) + 360) % 360;
}
function hash22(ix, iz, seed) {
  let h = ix * 374761393 + iz * 668265263 + seed * 2147483647 | 0;
  h = (h ^ h >> 13) * 1274126177;
  return ((h ^ h >> 16) >>> 0) / 4294967295;
}
function valueNoise2(x, z, seed) {
  const x0 = Math.floor(x);
  const z0 = Math.floor(z);
  const x1 = x0 + 1;
  const z1 = z0 + 1;
  const tx = smoothstep(x - x0);
  const tz = smoothstep(z - z0);
  const n00 = hash22(x0, z0, seed);
  const n10 = hash22(x1, z0, seed);
  const n01 = hash22(x0, z1, seed);
  const n11 = hash22(x1, z1, seed);
  return lerp3(lerp3(n00, n10, tx), lerp3(n01, n11, tx), tz) * 2 - 1;
}
function dimIdOf(dim) {
  return typeof dim === "string" ? dim : dim?.id ?? "";
}
function hasFamily6(entity, family) {
  try {
    return !!entity?.getComponent("minecraft:type_family")?.hasTypeFamily?.(family);
  } catch {
    return false;
  }
}
function hasTag3(entity, tag) {
  if (!entity?.isValid || !tag) return false;
  try {
    const tags = entity.getTags?.() ?? [];
    for (let i3 = 0; i3 < tags.length; i3++) if (tags[i3] === tag) return true;
  } catch {
  }
  return false;
}
function getSkinId5(entity) {
  try {
    return entity.getComponent("minecraft:skin_id")?.value ?? 0;
  } catch {
    return 0;
  }
}
function isSpectator(player) {
  try {
    return player.getGameMode?.() === "spectator";
  } catch {
    return false;
  }
}
function isCreative2(player) {
  try {
    return player.getGameMode?.() === "creative";
  } catch {
    return false;
  }
}
function isManagedStormDragon(dragon) {
  if (!dragon?.isValid || dragon.typeId !== "minecraft:ender_dragon") return false;
  if (getSkinId5(dragon) === 10) return false;
  if (hasTag3(dragon, "s_l") || hasTag3(dragon, "s_r")) return false;
  if (hasFamily6(dragon, "main_wither_storm")) return true;
  try {
    const variant3 = dragon.getComponent("minecraft:variant")?.value;
    return ![0, 13, 14, 15].includes(variant3);
  } catch {
    return false;
  }
}
function poolFor(dim) {
  const dimId = dimIdOf(dim);
  if (!dimId) return null;
  let pool = scentPools.get(dimId);
  if (!pool) {
    pool = [];
    scentPools.set(dimId, pool);
  }
  return pool;
}
function nodeClass(kind) {
  return kind === "firework" || kind === "amulet" || kind === "lost" ? kind : "scent";
}
function nodeBaseScore(node, now) {
  const freshness = clamp17(1 - (now - node.lastTick) / Math.max(1, node.ttl), 0, 1);
  return node.strength * freshness * node.priority * (1 + (node.count - 1) * 0.15);
}
function addNode(dim, loc, opts = {}) {
  const pool = poolFor(dim);
  if (!pool || !loc) return null;
  const now = system42.currentTick;
  const kind = opts.kind ?? "scent";
  const cls = nodeClass(kind);
  const mergeR = opts.mergeRadius ?? MERGE_RADIUS;
  let best = null;
  let bestD2 = mergeR * mergeR;
  for (const node2 of pool) {
    if (node2.cls !== cls) continue;
    if (cls !== "scent" && opts.entityId && node2.entityId && node2.entityId !== opts.entityId) continue;
    const d24 = distSqXZ(node2, loc);
    if (d24 > bestD2) continue;
    bestD2 = d24;
    best = node2;
  }
  const strength = Math.max(0.1, opts.strength ?? 1);
  const scent = Math.max(0, opts.scent ?? strength * 0.6);
  const noise = Math.max(0, opts.noise ?? strength * 0.5);
  if (best) {
    const blend = opts.blend ?? 0.35;
    best.x = lerp3(best.x, loc.x, blend);
    best.y = lerp3(best.y, loc.y, blend);
    best.z = lerp3(best.z, loc.z, blend);
    best.strength = clamp17(best.strength + strength * 0.85, 0, 320);
    best.scent = clamp17(best.scent + scent * 0.75, 0, 320);
    best.noise = clamp17(best.noise + noise * 0.75, 0, 320);
    best.priority = Math.max(best.priority, opts.priority ?? 1);
    best.reason = opts.reason ?? best.reason;
    best.ttl = Math.max(best.ttl, opts.ttl ?? best.ttl);
    best.lastTick = now;
    best.count = Math.min(99, best.count + (opts.count ?? 1));
    if (best.ownerId && opts.ownerId && best.ownerId !== opts.ownerId) best.ownerId = "";
    else if (!best.ownerId) best.ownerId = opts.ownerId ?? "";
    if (best.entityId && opts.entityId && best.entityId !== opts.entityId) best.entityId = "";
    else if (!best.entityId) best.entityId = opts.entityId ?? "";
    return best;
  }
  const node = {
    id: `storm_node_${++nodeSeq}`,
    dimId: dimIdOf(dim),
    x: loc.x,
    y: loc.y,
    z: loc.z,
    kind,
    cls,
    ownerId: opts.ownerId ?? "",
    entityId: opts.entityId ?? "",
    reason: opts.reason ?? kind,
    strength,
    scent,
    noise,
    priority: opts.priority ?? 1,
    count: opts.count ?? 1,
    bornTick: now,
    lastTick: now,
    ttl: opts.ttl ?? NODE_TTL
  };
  pool.push(node);
  enforceNodeBudget();
  return node;
}
function enforceNodeBudget() {
  const now = system42.currentTick;
  const all = [];
  for (const [dimId, pool] of scentPools) {
    for (const node of pool) all.push({ dimId, node });
  }
  if (all.length <= MAX_NODES_TOTAL) return;
  all.sort((a, b3) => {
    const sa = nodeBaseScore(a.node, now);
    const sb = nodeBaseScore(b3.node, now);
    if (sa !== sb) return sa - sb;
    return a.node.bornTick - b3.node.bornTick;
  });
  const removeIds = /* @__PURE__ */ new Set();
  for (let i3 = 0; i3 < all.length - MAX_NODES_TOTAL; i3++) removeIds.add(all[i3].node.id);
  for (const [dimId, pool] of scentPools) {
    for (let i3 = pool.length - 1; i3 >= 0; i3--) if (removeIds.has(pool[i3].id)) pool.splice(i3, 1);
    if (!pool.length) scentPools.delete(dimId);
  }
}
function getPlayerState(player) {
  let st = playerStates.get(player.id);
  if (st) return st;
  st = {
    loc: copyLoc(player.location),
    dimId: player.dimension.id,
    noise: 0,
    scent: 0,
    heldAmulet: false,
    hasAmuletAnywhere: false,
    nextAmuletInventoryScan: 0,
    nextRoamNodeTick: 0,
    highNoiseNodeCooldownUntil: 0,
    lastStormDistance: Infinity,
    lastTick: system42.currentTick
  };
  playerStates.set(player.id, st);
  return st;
}
function scanPlayerInventoryForAmulet(player) {
  try {
    const inv = player.getComponent("inventory")?.container;
    if (!inv) return false;
    for (let i3 = 0; i3 < inv.size; i3++) {
      if (inv.getItem(i3)?.typeId === AMULET_ID) return true;
    }
  } catch {
  }
  return false;
}
function playerHasAmulet2(player, st) {
  const now = system42.currentTick;
  if (now >= st.nextAmuletInventoryScan) {
    st.hasAmuletAnywhere = scanPlayerInventoryForAmulet(player);
    st.nextAmuletInventoryScan = now + randInt2(AMULET_SCAN_MIN_TICKS, AMULET_SCAN_MAX_TICKS);
  }
  st.heldAmulet = st.hasAmuletAnywhere;
  return st.hasAmuletAnywhere;
}
function isAmuletItemEntity2(entity) {
  if (!entity?.isValid || entity.typeId !== "minecraft:item") return false;
  try {
    return entity.getComponent("item")?.itemStack?.typeId === AMULET_ID;
  } catch {
    return false;
  }
}
function resolveOwner(entity) {
  if (!entity?.isValid) return null;
  if (entity.typeId === "minecraft:player") return entity;
  try {
    const proj = entity.getComponent("minecraft:projectile") ?? entity.getComponent("projectile");
    const owner = proj?.owner;
    if (owner?.isValid && owner.typeId === "minecraft:player") return owner;
  } catch {
  }
  return null;
}
function eventReady(key, gap) {
  const now = system42.currentTick;
  const last3 = eventStamp.get(key) ?? -99999;
  if (now - last3 < gap) return false;
  eventStamp.set(key, now);
  return true;
}
function getManagedStorms() {
  const out = [];
  for (const dragon of cache.dragons || []) if (isManagedStormDragon(dragon)) out.push(dragon);
  return out;
}
function nearestStormInfo(dimension, location) {
  let best = null;
  let bestD2 = Infinity;
  for (const dragon of getManagedStorms()) {
    if (dragon.dimension.id !== dimension.id) continue;
    const d24 = distSqXZ(dragon.location, location);
    if (d24 < bestD2) {
      bestD2 = d24;
      best = dragon;
    }
  }
  if (!best) return null;
  return { dragon: best, dist: Math.sqrt(bestD2), state: getStormState(best) };
}
function reportNoiseDebug(dimension, location, amount, reason, player = null) {
  if (!noiseDebug.enabled || !dimension || !location) return;
  const nearest = nearestStormInfo(dimension, location);
  const signed = amount >= 0 ? `+${amount.toFixed(1)}` : amount.toFixed(1);
  const msg = nearest ? `\xA77[StormNoise] ${signed} ${reason} -> ${nearest.state.alert.toFixed(2)} @ ${Math.floor(nearest.dist)}b` : `\xA77[StormNoise] ${signed} ${reason} -> no storm`;
  if (player?.isValid && player.typeId === "minecraft:player") {
    try {
      player.sendMessage(msg);
    } catch {
    }
    return;
  }
  for (const p of cache.players || []) {
    if (!p?.isValid || p.dimension.id !== dimension.id) continue;
    if (distSqXZ(p.location, location) > 120 * 120) continue;
    try {
      p.sendMessage(msg);
    } catch {
    }
  }
}
function pushPlayerNoise(player, loc, amount, reason, opts = {}) {
  if (!player?.isValid) return;
  const st = getPlayerState(player);
  const now = system42.currentTick;
  st.noise = clamp17(st.noise + amount, 0, 220);
  st.scent = clamp17(st.scent + amount * 0.2, 0, 220);
  addNode(player.dimension, loc ?? player.location, {
    kind: opts.kind ?? "scent",
    reason,
    ownerId: player.id,
    entityId: player.id,
    strength: amount * 1.1 + st.noise * 0.45 + 2,
    scent: amount * 0.65 + st.scent * 0.2,
    noise: amount + st.noise * 0.25,
    priority: opts.priority ?? 1,
    ttl: opts.ttl ?? NODE_TTL,
    mergeRadius: opts.mergeRadius
  });
  if (st.noise >= CHASE_TRIGGER_NOISE && now >= st.highNoiseNodeCooldownUntil) {
    addNode(player.dimension, loc ?? player.location, {
      kind: "scent",
      reason: "high_noise_pulse",
      ownerId: player.id,
      entityId: player.id,
      strength: 130 + st.noise * 0.35,
      scent: 90 + st.scent * 0.4,
      noise: st.noise,
      priority: 2.5,
      ttl: NODE_TTL,
      mergeRadius: 8
    });
    st.highNoiseNodeCooldownUntil = now + randInt2(HIGH_NOISE_NODE_COOLDOWN_MIN, HIGH_NOISE_NODE_COOLDOWN_MAX);
  }
  reportNoiseDebug(player.dimension, loc ?? player.location, amount, reason, player);
}
function pushGlobalNoise(dimension, loc, amount, reason, opts = {}) {
  if (!dimension || !loc) return;
  addNode(dimension, loc, {
    kind: opts.kind ?? "scent",
    reason,
    strength: amount * 1.15,
    scent: amount * 0.75,
    noise: amount,
    priority: opts.priority ?? 1,
    ttl: opts.ttl ?? NODE_TTL,
    mergeRadius: opts.mergeRadius
  });
  reportNoiseDebug(dimension, loc, amount, reason);
}
function addNoiseAtLocation(dimension, location, amount, radius = 140) {
  if (!dimension || !location) return;
  const pool = scentPools.get(dimension.id) ?? [];
  const r = clamp17(radius, 20, SNIFF_RADIUS);
  const rr = r * r;
  for (const node of pool) {
    const d24 = distSqXZ(node, location);
    if (d24 > rr) continue;
    const falloff = clamp17(1 - Math.sqrt(d24) / r, 0, 1);
    node.strength = clamp17(node.strength + amount * 0.25 * falloff, 0, 320);
    node.noise = clamp17(node.noise + amount * 0.35 * falloff, 0, 320);
    node.lastTick = system42.currentTick;
  }
}
function parseNoiseMessage(message) {
  const raw = String(message ?? "").trim();
  if (!raw) return { amount: NOISE_GAIN.manual, radius: 140 };
  const parts = raw.split(/\s+/);
  const amount = Number(parts[0]);
  const radius = Number(parts[1]);
  return {
    amount: Number.isFinite(amount) ? amount : NOISE_GAIN.manual,
    radius: Number.isFinite(radius) ? clamp17(radius, 20, SNIFF_RADIUS) : 140
  };
}
function findPlayerById(id, dimId = "") {
  for (const player of cache.players || []) {
    if (!player?.isValid || player.id !== id) continue;
    if (dimId && player.dimension.id !== dimId) continue;
    return player;
  }
  return null;
}
function findEntityForNode(node, dimensionId, anchor) {
  if (!node) return null;
  if (node.ownerId) {
    const player = findPlayerById(node.ownerId, dimensionId);
    if (player?.isValid) return player;
  }
  let best = null;
  let bestD2 = SNAP_DISTANCE * SNAP_DISTANCE;
  for (const player of cache.players || []) {
    if (!player?.isValid || isSpectator(player) || player.dimension.id !== dimensionId) continue;
    const d24 = distSqXZ(player.location, anchor);
    if (d24 > bestD2) continue;
    bestD2 = d24;
    best = player;
  }
  return best;
}
function getStormState(dragon) {
  let st = stormStates.get(dragon.id);
  if (st) return st;
  const rot = dragon.getRotation();
  st = {
    seedA: hash012(`${dragon.id}_a`),
    seedB: hash012(`${dragon.id}_b`),
    motionX: 0,
    motionY: 0,
    motionZ: 0,
    randOffsetX: 0,
    randOffsetZ: 0,
    lastYaw: rot?.y ?? 0,
    mode: "roam",
    modeReason: "init",
    sniffRadius: SNIFF_RADIUS_START,
    orbitRadius: SNIFF_RADIUS_START,
    orbitState: "TIGHTENING",
    orbitDir: hash012(`${dragon.id}_orbit`) > 0.5 ? 1 : -1,
    orbitAngle: hash012(`${dragon.id}_orbit_angle`) * Math.PI * 2,
    orbitCenterKey: "",
    lastSniffNodeDist: Infinity,
    sniffDriftTicks: 0,
    nextOrbitFlip: 0,
    pauseUntil: 0,
    nextPauseTick: 0,
    nextTargetTick: 0,
    nextAmuletScan: 0,
    target: null,
    targetNodeId: "",
    targetWhy: "",
    targetNoise: 0,
    strongestNode: null,
    strongestNodeScore: 0,
    confidence: 0.2,
    alert: 0.15,
    frustration: 0,
    chaseActive: false,
    chaseStartTick: 0,
    chaseUntil: 0,
    chaseLowNoiseTicks: 0,
    chaseCooldownUntil: 0,
    forcedCalmUntil: 0,
    distractionUntil: 0,
    distractionCooldownUntil: 0,
    nextDistractionRoll: 0,
    amuletActive: false,
    netherLost: false,
    lostUntil: 0,
    lostAnchor: null,
    lostOwnerId: "",
    lostReason: "",
    lastAnchor: copyLoc(dragon.location),
    debugMode: "",
    debugUntil: 0
  };
  stormStates.set(dragon.id, st);
  return st;
}
function computeOrganicVector(dragon, state, tick3) {
  const p = dragon.location;
  const t = tick3 * 5e-3;
  const n1 = valueNoise2(p.x * 0.017 + t + state.seedA * 11, p.z * 0.017, state.seedA);
  const n22 = valueNoise2(p.x * 0.017, p.z * 0.017 + t + state.seedB * 13, state.seedB);
  const waveX = Math.sin(t * 3.7 + state.seedA * Math.PI * 2) * 0.55;
  const waveZ = Math.cos(t * 3.1 + state.seedB * Math.PI * 2) * 0.55;
  return normalize2(n1 + waveX, n22 + waveZ);
}
function nearestPlayerDistance(dragon) {
  let best = Infinity;
  for (const player of cache.players || []) {
    if (!player?.isValid || isSpectator(player) || player.dimension.id !== dragon.dimension.id) continue;
    const d24 = distSqXZ(dragon.location, player.location);
    if (d24 < best) best = d24;
  }
  return best === Infinity ? Infinity : Math.sqrt(best);
}
function applyStormAiBias(dir, mode) {
  const bias = clamp17(Number(StormAI.currentRotationBias ?? 0), -35, 35);
  if (!bias) return dir;
  const scale2 = mode === "travel" ? 0.25 : mode === "chase" || mode === "fixated" ? 0.12 : 0.06;
  const r = rotate2(dir.x, dir.z, bias * scale2 * Math.PI / 180);
  return normalize2(r.x, r.z);
}
function weightedNodePick(dragon, state) {
  const now = system42.currentTick;
  const pool = scentPools.get(dragon.dimension.id) ?? [];
  if (!pool.length) return null;
  const candidates = [];
  for (const node of pool) {
    if (node.kind === "amulet") continue;
    const age = now - node.lastTick;
    if (age > node.ttl) continue;
    const d24 = distSqXZ(dragon.location, node);
    if (d24 > SNIFF_RADIUS * SNIFF_RADIUS) continue;
    const dist = Math.sqrt(d24);
    const freshness = clamp17(1 - age / Math.max(1, node.ttl), 0, 1);
    const continuity = state.targetNodeId && state.targetNodeId === node.id ? 1.3 : 1;
    const ownerBoost = node.ownerId && findPlayerById(node.ownerId, dragon.dimension.id) ? 1.1 : 1;
    const kindBoost = node.kind === "firework" ? 1.18 : node.kind === "lost" ? 0.88 : 1;
    const weight = nodeBaseScore(node, now) * freshness * continuity * ownerBoost * kindBoost / (dist + 1);
    if (weight <= 0.1) continue;
    const cand = { node, weight, dist };
    candidates.push(cand);
  }
  if (!candidates.length) return null;
  candidates.sort((a, b3) => b3.weight - a.weight);
  const best = candidates[0];
  const current = state.targetNodeId ? candidates.find((c) => c.node.id === state.targetNodeId) : null;
  if (current && current.weight >= best.weight * 0.82) {
    return { chosen: current, strongest: candidates[0] };
  }
  return { chosen: best, strongest: best };
}
function markLost(dragon, state, anchor, ownerId, reason) {
  if (!anchor) return;
  state.netherLost = true;
  state.lostUntil = system42.currentTick + LOST_TTL;
  state.lostAnchor = copyLoc(anchor);
  state.lostOwnerId = ownerId ?? "";
  state.lostReason = reason;
  addNode(dragon.dimension, anchor, {
    kind: "lost",
    reason,
    ownerId,
    entityId: ownerId,
    strength: 18 + state.alert * 20 + state.confidence * 10,
    scent: 10,
    noise: 8,
    priority: 1.15,
    ttl: LOST_TTL,
    mergeRadius: 26
  });
}
function resolveDroppedAmuletTarget(dragon, state, now) {
  if (now < state.nextAmuletScan && state.target?.kind === "amulet_item" && state.target.entity?.isValid) return state.target;
  state.nextAmuletScan = now + randInt2(AMULET_SCAN_MIN_TICKS, AMULET_SCAN_MAX_TICKS);
  let bestItem = null;
  let bestD2 = Infinity;
  try {
    const items = dragon.dimension.getEntities({ type: "minecraft:item", location: dragon.location, maxDistance: Math.min(SNIFF_RADIUS, 4096) });
    for (const item of items) {
      if (!isAmuletItemEntity2(item)) continue;
      const d24 = distSqXZ(dragon.location, item.location);
      if (d24 > bestD2) continue;
      bestD2 = d24;
      bestItem = item;
    }
  } catch {
  }
  if (!bestItem) return null;
  addNode(dragon.dimension, bestItem.location, {
    kind: "amulet",
    reason: "amulet_drop",
    entityId: bestItem.id,
    strength: 120,
    scent: 100,
    noise: 220,
    priority: 3,
    ttl: NODE_TTL,
    mergeRadius: 18
  });
  return {
    kind: "amulet_item",
    targetType: "AMULET_ITEM",
    reason: "amulet_override_drop",
    why: "dropped amulet override",
    anchor: copyLoc(bestItem.location),
    entity: bestItem,
    entityId: bestItem.id,
    aggressive: true,
    noise: CHASE_TRIGGER_NOISE
  };
}
function resolveAmuletHolderTarget(dragon) {
  let best = null;
  let bestD2 = Infinity;
  let bestNoise = -1;
  for (const player of cache.players || []) {
    if (!player?.isValid || isSpectator(player) || player.dimension.id !== dragon.dimension.id) continue;
    const st = getPlayerState(player);
    if (!playerHasAmulet2(player, st)) continue;
    const d24 = distSqXZ(dragon.location, player.location);
    const noise = st.noise;
    if (d24 < bestD2 - 1 || Math.abs(d24 - bestD2) <= 16 && noise > bestNoise) {
      best = { player, st };
      bestD2 = d24;
      bestNoise = noise;
    }
  }
  if (!best) return null;
  return {
    kind: "amulet_player",
    targetType: "AMULET_PLAYER",
    reason: "amulet_override_holder",
    why: "closest inventory amulet holder",
    anchor: copyLoc(best.player.location),
    entity: best.player,
    ownerId: best.player.id,
    entityId: best.player.id,
    aggressive: true,
    noise: Math.max(CHASE_TRIGGER_NOISE, best.st.noise)
  };
}
function resolveGroupTarget(dragon) {
  const members = [];
  for (const player of cache.players || []) {
    if (!player?.isValid || isSpectator(player) || player.dimension.id !== dragon.dimension.id) continue;
    const st = getPlayerState(player);
    members.push({ player, st, loc: player.location });
  }
  if (!members.length) return null;
  const used = new Array(members.length).fill(false);
  const maxLinkSq = GROUP_LINK_DISTANCE * GROUP_LINK_DISTANCE;
  let best = null;
  for (let i3 = 0; i3 < members.length; i3++) {
    if (used[i3]) continue;
    used[i3] = true;
    const queue = [i3];
    let count = 0;
    let sx = 0;
    let sy = 0;
    let sz = 0;
    let groupNoise = 0;
    while (queue.length) {
      const idx = queue.pop();
      const m = members[idx];
      count++;
      sx += m.loc.x;
      sy += m.loc.y;
      sz += m.loc.z;
      groupNoise = Math.max(groupNoise, m.st.noise);
      for (let j = 0; j < members.length; j++) {
        if (used[j]) continue;
        if (distSqXZ(m.loc, members[j].loc) > maxLinkSq) continue;
        used[j] = true;
        queue.push(j);
      }
    }
    const centroid = { x: sx / count, y: sy / count, z: sz / count };
    const dist = Math.sqrt(distSqXZ(dragon.location, centroid));
    const score = count * count / (dist + 1);
    if (!best || score > best.score || score === best.score && dist < best.dist) {
      best = { centroid, dist, score, size: count, noise: groupNoise };
    }
  }
  if (!best) return null;
  return {
    kind: "group",
    targetType: "GROUP",
    reason: "largest_closest_group",
    why: `cluster size=${best.size} score=${best.score.toFixed(3)}`,
    anchor: best.centroid,
    aggressive: best.noise >= CHASE_TRIGGER_NOISE,
    noise: best.noise,
    groupSize: best.size
  };
}
function resolveNodeTarget(dragon, state, picked) {
  if (!picked?.chosen) return null;
  const node = picked.chosen.node;
  const anchor = { x: node.x, y: node.y, z: node.z };
  const entity = findEntityForNode(node, dragon.dimension.id, anchor);
  const noise = entity?.isValid && entity.typeId === "minecraft:player" ? Math.max(node.noise ?? 0, getPlayerState(entity).noise) : node.noise ?? 0;
  return {
    kind: entity ? "player" : "node",
    targetType: entity ? "NODE_PLAYER" : "NODE",
    reason: node.reason,
    why: `strongest node ${node.reason}`,
    anchor: entity ? copyLoc(entity.location) : anchor,
    entity,
    ownerId: node.ownerId,
    entityId: entity?.id ?? node.entityId,
    node,
    aggressive: false,
    noise,
    weight: picked.chosen.weight
  };
}
function resolveLostTarget(state) {
  if (!state.netherLost || !state.lostAnchor || system42.currentTick > state.lostUntil) return null;
  return {
    kind: "lost",
    targetType: "NODE",
    reason: state.lostReason || "lost_target",
    why: "target changed dimension",
    anchor: copyLoc(state.lostAnchor),
    aggressive: false,
    noise: 0
  };
}
function resolveStormTarget(dragon, state) {
  const now = system42.currentTick;
  if (state.target?.entity?.isValid && state.target.entity.typeId === "minecraft:player" && state.target.entity.dimension.id !== dragon.dimension.id) {
    markLost(dragon, state, state.lastAnchor ?? state.target.anchor, state.target.entity.id, "nether_lost");
    state.target = null;
    state.nextTargetTick = 0;
  }
  const strongest = weightedNodePick(dragon, state);
  if (now < state.nextTargetTick && state.target) {
    if (state.target.kind === "amulet_item" && !state.target.entity?.isValid) state.nextTargetTick = 0;
    else {
      const strongChanged = strongest?.chosen?.node?.id && strongest.chosen.node.id !== state.targetNodeId;
      const currentWeight = state.target.weight ?? 0.1;
      const canBreakLock = !state.amuletActive && strongChanged && strongest.chosen.weight > currentWeight * 1.2;
      if (!canBreakLock) return state.target;
    }
  }
  state.strongestNode = strongest?.strongest?.node ?? null;
  state.strongestNodeScore = strongest?.strongest?.weight ?? 0;
  let target = resolveDroppedAmuletTarget(dragon, state, now);
  if (!target) target = resolveAmuletHolderTarget(dragon);
  state.amuletActive = !!target;
  if (!target) target = resolveGroupTarget(dragon);
  if (!target) target = resolveLostTarget(state);
  if (!target) target = resolveNodeTarget(dragon, state, strongest);
  if (!target) {
    state.amuletActive = false;
    state.target = null;
    state.targetNodeId = "";
    state.targetWhy = "none";
    state.targetNoise = 0;
    state.nextTargetTick = now + TARGET_REFRESH_TICKS;
    return null;
  }
  if (target.entity?.isValid && target.entity.dimension.id !== dragon.dimension.id) {
    markLost(dragon, state, state.lastAnchor ?? target.anchor, target.entity.id, "nether_lost");
    target = resolveLostTarget(state);
  }
  state.amuletActive = target?.kind === "amulet_item" || target?.kind === "amulet_player";
  state.netherLost = target.kind === "lost";
  state.target = target;
  state.targetNoise = target.noise ?? 0;
  state.targetNodeId = target.node?.id ?? "";
  state.targetWhy = target.why ?? target.reason;
  state.lastAnchor = copyLoc(target.anchor);
  state.nextTargetTick = now + TARGET_REFRESH_TICKS;
  return target;
}
function nearestTrackedNodeCount(dimId) {
  return (scentPools.get(dimId) ?? []).length;
}
function describeNode(node) {
  if (!node) return "none";
  return `${node.reason}@${Math.floor(node.strength)} age=${Math.floor((system42.currentTick - node.lastTick) / 20)}s`;
}
function debugTargetType(target) {
  if (!target) return "NONE";
  return target.targetType ?? target.kind?.toUpperCase?.() ?? "NODE";
}
function readStormDebug(player, dump = false) {
  if (!player?.isValid || player.typeId !== "minecraft:player") return;
  const storms2 = getManagedStorms().filter((s) => s.dimension.id === player.dimension.id);
  if (!storms2.length) {
    try {
      player.sendMessage("[StormDebug] no storms in this dimension");
    } catch {
    }
    return;
  }
  storms2.sort((a, b3) => distSqXZ(a.location, player.location) - distSqXZ(b3.location, player.location));
  const storm = storms2[0];
  const st = getStormState(storm);
  const target = st.target;
  const pos = target?.anchor ? `${Math.floor(target.anchor.x)} ${Math.floor(target.anchor.y)} ${Math.floor(target.anchor.z)}` : "none";
  const dist = target?.anchor ? Math.floor(Math.sqrt(distSq32(storm.location, target.anchor))) : -1;
  const now = system42.currentTick;
  const chaseRemain = st.mode === "chase" ? Math.max(0, Math.min(st.chaseUntil - now, st.chaseStartTick + CHASE_TIMEOUT_TICKS - now)) : 0;
  if (!dump) {
    try {
      player.sendMessage(
        `[StormDebug] ${storm.id.slice(0, 8)} mode=${st.mode} target=${debugTargetType(target)} dist=${dist} noise=${Math.floor(st.targetNoise)} amulet=${st.amuletActive ? "true" : "false"} nodes=${nearestTrackedNodeCount(storm.dimension.id)}`
      );
    } catch {
    }
    return;
  }
  const lines = [
    `[StormDebug] ${storm.id.slice(0, 8)}`,
    `mode=${st.mode} target=${debugTargetType(target)} why=${st.targetWhy || "none"}`,
    `target_pos=${pos} dist=${dist}`,
    `noise=${Math.floor(st.targetNoise)} amulet=${st.amuletActive ? "true" : "false"} nodes=${nearestTrackedNodeCount(storm.dimension.id)}`,
    `orbit=${Math.floor(st.orbitRadius)} min=${SNIFF_RADIUS_MIN} state=${st.orbitState}`,
    `chase_remaining=${Math.max(0, Math.floor(chaseRemain / 20))}s cooldown=${Math.max(0, Math.floor((st.chaseCooldownUntil - now) / 20))}s`,
    `strongest=${describeNode(st.strongestNode)} mode_reason=${st.modeReason || "none"}`
  ];
  for (const line of lines) {
    try {
      player.sendMessage(line);
    } catch {
    }
  }
}
function parseDebugDurationTicks(message, fallback = 20 * 20) {
  const raw = String(message ?? "").trim();
  if (!raw) return fallback;
  const sec = Number(raw.split(/\s+/)[0]);
  return Number.isFinite(sec) ? clamp17(Math.floor(sec * 20), 20, 20 * 300) : fallback;
}
function getDebugStormCandidates(sourceEntity) {
  const storms2 = getManagedStorms();
  if (!sourceEntity?.isValid) return storms2;
  const sameDim = storms2.filter((s) => s.dimension.id === sourceEntity.dimension.id);
  if (sourceEntity.typeId !== "minecraft:player") return sameDim;
  let best = null;
  let bestD2 = Infinity;
  for (const storm of sameDim) {
    const d24 = distSqXZ(storm.location, sourceEntity.location);
    if (d24 < bestD2) {
      bestD2 = d24;
      best = storm;
    }
  }
  return best ? [best] : [];
}
function forceStormDebugMode(mode, ticks, sourceEntity = null) {
  const storms2 = getDebugStormCandidates(sourceEntity);
  const until = system42.currentTick + ticks;
  for (const storm of storms2) {
    const st = getStormState(storm);
    st.debugMode = mode;
    st.debugUntil = until;
  }
  return storms2.length;
}
function clearStormDebugMode(sourceEntity = null) {
  const storms2 = getDebugStormCandidates(sourceEntity);
  for (const storm of storms2) {
    const st = getStormState(storm);
    st.debugMode = "";
    st.debugUntil = 0;
  }
  return storms2.length;
}
function overlayLine(storm, st) {
  const target = st.target;
  const dist = target?.anchor ? Math.floor(Math.sqrt(distSq32(storm.location, target.anchor))) : -1;
  const parts = [
    `M:${st.mode.toUpperCase()}`,
    `T:${debugTargetType(target)}`,
    `D:${dist >= 0 ? dist : "--"}`,
    `N:${Math.floor(st.targetNoise)}`,
    `A:${st.amuletActive ? "true" : "false"}`,
    `Nodes:${nearestTrackedNodeCount(storm.dimension.id)}`
  ];
  if (st.mode === "sniff") parts.push(`R:${Math.floor(st.orbitRadius)}/${SNIFF_RADIUS_MIN} ${st.orbitState}`);
  if (st.mode === "chase") {
    const now = system42.currentTick;
    const remain = Math.max(0, Math.min(st.chaseUntil - now, st.chaseStartTick + CHASE_TIMEOUT_TICKS - now));
    parts.push(`Chase:${Math.floor(remain / 20)}s`);
  }
  parts.push(`Why:${st.modeReason || "none"}`);
  return parts.join(" | ");
}
function showActionbar(player, text) {
  try {
    player.onScreenDisplay?.setActionBar?.(text);
  } catch {
  }
}
function reconcileAwarenessFog(activeStorms) {
  if (system42.currentTick % 20 !== 0) return;
  const shouldFog = /* @__PURE__ */ new Set();
  for (const player of cache.players || []) {
    if (!player?.isValid || isSpectator(player)) continue;
    for (const storm of activeStorms) {
      if (storm.dimensionId !== player.dimension.id) continue;
      if (distSqXZ(player.location, storm.location) <= AWARENESS_FOG_RADIUS_SQ) {
        shouldFog.add(player.id);
        break;
      }
    }
  }
  for (const player of cache.players || []) {
    if (!player?.isValid) continue;
    const should = shouldFog.has(player.id);
    const had = foggedPlayers.has(player.id);
    if (should && !had) {
      try {
        player.runCommand(`fog @s push ${AWARENESS_FOG_ID} ${AWARENESS_FOG_LAYER}`);
      } catch {
      }
    } else if (!should && had) {
      try {
        player.runCommand(`fog @s pop ${AWARENESS_FOG_LAYER}`);
      } catch {
      }
    }
  }
  foggedPlayers.clear();
  for (const id of shouldFog) foggedPlayers.add(id);
}
function applyMovement(dragon, state, dir, speed, desiredY, accel, turnSpeed) {
  const loc = dragon.location;
  const rot = dragon.getRotation();
  const targetVx = dir.x * speed;
  const targetVz = dir.z * speed;
  const inertia = clamp17(1 - accel, 0.72, 0.965);
  state.motionX = state.motionX * inertia + targetVx * (1 - inertia);
  state.motionZ = state.motionZ * inertia + targetVz * (1 - inertia);
  const yTarget = clamp17((desiredY - loc.y) * 0.08, -0.32, 0.32);
  state.motionY += (yTarget - state.motionY) * 0.1;
  const moveMag = Math.hypot(state.motionX, state.motionZ);
  const face = moveMag > 0.012 ? normalize2(state.motionX, state.motionZ) : null;
  const aiTurn = clamp17(Number(StormAI.alertness ?? 0), 0, 4) * 0.05;
  let yaw = state.lastYaw ?? rot.y ?? 0;
  if (face) {
    const look = { x: loc.x + face.x * 8, y: loc.y + 0.5, z: loc.z + face.z * 8 };
    const jitter = Math.sin(system42.currentTick * YAW_STYLE.yawJitterFrequency + state.seedA * Math.PI * 2) * YAW_STYLE.yawJitterStrength;
    yaw = stepYaw2(yaw, yawToTarget(loc, look) + jitter, turnSpeed + aiTurn);
    state.lastYaw = yaw;
  } else {
    state.lastYaw = stepYaw2(yaw, state.lastYaw ?? yaw, Math.max(0.02, turnSpeed * 0.72));
    yaw = state.lastYaw;
  }
  try {
    dragon.teleport(
      { x: loc.x + state.motionX, y: loc.y + state.motionY, z: loc.z + state.motionZ },
      { rotation: { x: rot.x, y: yaw }, keepVelocity: false }
    );
  } catch {
  }
}
function resetSniffOrbit(state, dist, forceAngle = false) {
  const large = clamp17(Math.max(SNIFF_RADIUS_START, dist * 0.22), SNIFF_RADIUS_START, SNIFF_RADIUS_CAP);
  state.sniffRadius = large;
  state.orbitRadius = large;
  state.orbitState = "TIGHTENING";
  if (forceAngle) state.orbitAngle = Math.random() * Math.PI * 2;
  state.sniffDriftTicks = 0;
  state.lastSniffNodeDist = Infinity;
}
function decideMode(state, target, dist) {
  const now = system42.currentTick;
  const forced = state.debugUntil > system42.currentTick ? state.debugMode : "";
  if (forced === "sniff") return { mode: "sniff", reason: "forced_sniff" };
  if (forced === "straight") return { mode: dist > TRAVEL_START_DISTANCE ? "travel" : "chase", reason: "forced_straight" };
  if (forced === "distracted") return { mode: "distracted", reason: "forced_distracted" };
  if (!target) {
    state.chaseActive = false;
    return { mode: "roam", reason: "no_target" };
  }
  if (target.kind === "lost") {
    state.chaseActive = false;
    return { mode: "lost", reason: "lost_target" };
  }
  const noise = target.noise ?? state.targetNoise ?? 0;
  const chaseTrigger = noise >= CHASE_TRIGGER_NOISE || dist <= CHASE_TRIGGER_DISTANCE;
  if (!state.amuletActive && now >= state.distractionCooldownUntil && now >= state.nextDistractionRoll) {
    state.nextDistractionRoll = now + randInt2(20 * 8, 20 * 20);
    if (Math.random() < 0.075) {
      state.distractionUntil = now + randInt2(DISTRACTION_MIN_TICKS, DISTRACTION_MAX_TICKS);
      state.distractionCooldownUntil = state.distractionUntil + randInt2(DISTRACTION_COOLDOWN_MIN, DISTRACTION_COOLDOWN_MAX);
    }
  }
  const chaseBlocked = now < state.chaseCooldownUntil || now < state.forcedCalmUntil;
  if (chaseTrigger && !chaseBlocked) {
    if (!state.chaseActive) {
      state.chaseActive = true;
      state.chaseStartTick = now;
    }
    state.chaseUntil = Math.max(state.chaseUntil, now + CHASE_MIN_TICKS);
    state.chaseLowNoiseTicks = 0;
  }
  if (state.chaseActive) {
    const chaseElapsed = now - state.chaseStartTick;
    if (chaseElapsed >= CHASE_TIMEOUT_TICKS) {
      state.chaseActive = false;
      state.chaseLowNoiseTicks = 0;
      state.chaseCooldownUntil = now + randInt2(CHASE_COOLDOWN_MIN_TICKS, CHASE_COOLDOWN_MAX_TICKS);
      state.forcedCalmUntil = state.chaseCooldownUntil;
      return { mode: "sniff", reason: "chase_timeout_cooldown" };
    }
    if (!state.amuletActive && now < state.distractionUntil && !chaseTrigger && now >= state.chaseUntil) {
      state.chaseActive = false;
      return { mode: "distracted", reason: "chase_distraction" };
    }
    if (noise <= CHASE_RELEASE_NOISE && dist > CHASE_RELEASE_DISTANCE) state.chaseLowNoiseTicks++;
    else state.chaseLowNoiseTicks = 0;
    if (now < state.chaseUntil || state.chaseLowNoiseTicks < CHASE_RELEASE_TICKS) {
      return { mode: "chase", reason: chaseTrigger ? "priority_chase_trigger" : "chase_hysteresis" };
    }
    state.chaseActive = false;
    state.chaseCooldownUntil = now + randInt2(CHASE_COOLDOWN_MIN_TICKS, CHASE_COOLDOWN_MAX_TICKS);
    state.forcedCalmUntil = state.chaseCooldownUntil;
    return { mode: "sniff", reason: "chase_release_low_noise" };
  }
  if (!state.amuletActive && now < state.distractionUntil) {
    return { mode: "distracted", reason: "random_distraction" };
  }
  if (now < state.forcedCalmUntil && !state.amuletActive) {
    return { mode: "sniff", reason: "post_chase_cooldown" };
  }
  if (state.amuletActive && dist <= FIXATED_RADIUS) {
    return { mode: "fixated", reason: "amulet_fixated" };
  }
  const travelAllowed = dist > TRAVEL_START_DISTANCE || state.mode === "travel" && dist > SNIFF_START_DISTANCE;
  if (travelAllowed) {
    return {
      mode: "travel",
      reason: dist > TRAVEL_START_DISTANCE ? "distance_gt_2200" : "travel_hysteresis_gt_2000"
    };
  }
  if (dist <= SNIFF_START_DISTANCE) return { mode: "sniff", reason: "distance_lte_2000" };
  return { mode: "sniff", reason: "default_sniff" };
}
function updateStormMovement(dragon, state, target) {
  const tick3 = system42.currentTick;
  const loc = dragon.location;
  const organic = computeOrganicVector(dragon, state, tick3);
  const flight = sampleFlightOffsets(state, tick3, MOTION_STYLE);
  const alertBoost = 1 + clamp17(state.alert + Number(StormAI.alertness ?? 0) * 0.12, 0, 1.2) * 0.12;
  const nearest = nearestPlayerDistance(dragon);
  const nearT = nearest === Infinity ? 0 : clamp17((SLOW_NEAR_DISTANCE - nearest) / SLOW_NEAR_DISTANCE, 0, 1);
  const nearScale = lerp3(1, MIN_NEAR_SCALE, nearT);
  state.alert = clamp17(state.alert - 2e-3 + (target?.aggressive ? 3e-3 : 0), 0, 1);
  state.confidence = clamp17(state.confidence - 12e-4 + (target?.entity?.isValid ? 2e-3 : 0), 0, 1);
  state.frustration = clamp17(state.frustration + (state.netherLost ? 18e-4 : -11e-4), 0, 1);
  let anchor = target?.anchor ? copyLoc(target.anchor) : copyLoc(state.lastAnchor ?? loc);
  if (target?.entity?.isValid && target.entity.dimension.id === dragon.dimension.id && (target.kind === "amulet_player" || target.kind === "amulet_item" || target.kind === "player")) {
    anchor = copyLoc(target.entity.location);
  }
  const dx = anchor.x - loc.x;
  const dz = anchor.z - loc.z;
  const dist = Math.hypot(dx, dz) || 1;
  const modeDecision = decideMode(state, target, dist);
  const mode = modeDecision.mode;
  const prevMode = state.mode;
  state.mode = mode;
  state.modeReason = modeDecision.reason;
  state.lastAnchor = copyLoc(anchor);
  if (tick3 >= state.nextOrbitFlip) {
    state.nextOrbitFlip = tick3 + 260 + Math.floor(Math.random() * 280);
    if (Math.random() < 0.24) state.orbitDir *= -1;
  }
  let dir = normalize2(organic.x + flight.swayX * 0.5 + flight.randomX, organic.z + flight.swayZ * 0.5 + flight.randomZ);
  let speed = SPEED.roam * nearScale;
  let desiredY = anchor.y + 14 + flight.vertical;
  if (!target) {
    dir = applyStormAiBias(dir, mode);
    applyMovement(dragon, state, dir, speed, desiredY, ACCEL.roam, TURN.roam);
    return;
  }
  const toTarget = { x: dx / dist, z: dz / dist };
  const pauseScale = tick3 < state.pauseUntil ? 0.82 : 1;
  const calmScale = tick3 < state.forcedCalmUntil ? 0.82 : 1;
  if (dist < DISENGAGE_DISTANCE && mode !== "travel") {
    const away = normalize2(-toTarget.x + organic.x * 0.26 + flight.swayX * 0.4, -toTarget.z + organic.z * 0.26 + flight.swayZ * 0.4);
    applyMovement(dragon, state, away, SPEED.disengage, anchor.y + 16, ACCEL.disengage, TURN.disengage);
    return;
  }
  if (mode === "travel") {
    const sweep = Math.sin(tick3 * 0.03 + state.seedA * 12) * 0.18;
    const wave = rotate2(toTarget.x, toTarget.z, sweep);
    dir = normalize2(wave.x + organic.x * 0.08 + flight.swayX * 0.35 + flight.randomX, wave.z + organic.z * 0.08 + flight.swayZ * 0.35 + flight.randomZ);
    dir = applyStormAiBias(dir, mode);
    speed = (SPEED.travel + clamp17((dist - TRAVEL_START_DISTANCE) / 1800, 0, 0.04)) * alertBoost * nearScale;
    desiredY = anchor.y + 16 + flight.vertical * 0.7;
    applyMovement(dragon, state, dir, speed * pauseScale * calmScale, desiredY, ACCEL.travel, TURN.travel);
    return;
  }
  if (mode === "chase") {
    const lead = target.entity?.isValid && target.entity.dimension.id === dragon.dimension.id ? copyLoc(target.entity.location) : anchor;
    const cx = lead.x - loc.x;
    const cz = lead.z - loc.z;
    const cLen = Math.hypot(cx, cz) || 1;
    dir = normalize2(cx / cLen + organic.x * 0.04 + flight.swayX * 0.25 + flight.randomX * 0.5, cz / cLen + organic.z * 0.04 + flight.swayZ * 0.25 + flight.randomZ * 0.5);
    dir = applyStormAiBias(dir, mode);
    speed = (target.aggressive ? SPEED.fixated : SPEED.chase) + state.confidence * 0.022 + state.alert * 0.016;
    desiredY = lead.y + 11 + flight.vertical * 0.48;
    state.confidence = clamp17(state.confidence + 4e-3, 0, 1);
    state.frustration = clamp17(state.frustration - 6e-3, 0, 1);
    applyMovement(dragon, state, dir, speed * nearScale * alertBoost * calmScale, desiredY, ACCEL.chase, target.aggressive ? TURN.fixated : TURN.chase);
    return;
  }
  if (mode === "fixated") {
    if (dist > FIXATED_RADIUS + 8) {
      dir = normalize2(toTarget.x + organic.x * 0.035 + flight.swayX * 0.28, toTarget.z + organic.z * 0.035 + flight.swayZ * 0.28);
      dir = applyStormAiBias(dir, mode);
      speed = (SPEED.fixated + state.alert * 0.03) * nearScale;
      desiredY = anchor.y + 9 + flight.vertical * 0.34;
      applyMovement(dragon, state, dir, speed * alertBoost, desiredY, ACCEL.fixated, TURN.fixated);
      return;
    }
    state.orbitAngle += SNIFF_ORBIT_SPEED * 0.72 * state.orbitDir;
    const ring = FIXATED_RADIUS + Math.sin(tick3 * 0.02 + state.seedA * 6) * 2.4;
    const orbitTarget2 = {
      x: anchor.x + Math.cos(state.orbitAngle) * ring,
      y: anchor.y,
      z: anchor.z + Math.sin(state.orbitAngle) * ring
    };
    const tx2 = orbitTarget2.x - loc.x;
    const tz2 = orbitTarget2.z - loc.z;
    const tLen2 = Math.hypot(tx2, tz2) || 1;
    dir = normalize2(tx2 / tLen2 + organic.x * 0.03 + flight.swayX * 0.2, tz2 / tLen2 + organic.z * 0.03 + flight.swayZ * 0.2);
    dir = applyStormAiBias(dir, mode);
    speed = SPEED.fixated * 0.8 * nearScale;
    desiredY = anchor.y + 10 + flight.vertical * 0.3;
    applyMovement(dragon, state, dir, speed * pauseScale, desiredY, ACCEL.fixated, TURN.fixated);
    return;
  }
  if (mode === "distracted") {
    state.orbitState = "HOLD";
    state.orbitRadius = clamp17(Math.max(160, state.orbitRadius), 160, SNIFF_RADIUS_CAP);
    state.orbitAngle += SNIFF_ORBIT_SPEED * 0.58 * state.orbitDir;
    const driftRadius = state.orbitRadius * 0.86;
    const orbitTarget2 = {
      x: anchor.x + Math.cos(state.orbitAngle) * driftRadius,
      y: anchor.y,
      z: anchor.z + Math.sin(state.orbitAngle) * driftRadius
    };
    const tx2 = orbitTarget2.x - loc.x;
    const tz2 = orbitTarget2.z - loc.z;
    const tLen2 = Math.hypot(tx2, tz2) || 1;
    dir = normalize2(tx2 / tLen2 + organic.x * 0.12 + flight.swayX * 0.6 + flight.randomX, tz2 / tLen2 + organic.z * 0.12 + flight.swayZ * 0.6 + flight.randomZ);
    dir = applyStormAiBias(dir, mode);
    desiredY = anchor.y + 13 + flight.vertical * 0.62;
    applyMovement(dragon, state, dir, SPEED.distracted * nearScale, desiredY, ACCEL.distracted, TURN.distracted);
    return;
  }
  if (mode === "lost") {
    state.orbitAngle += SNIFF_ORBIT_SPEED * 0.68 * state.orbitDir;
    const ring = LOST_RADIUS + Math.sin(tick3 * 0.018 + state.seedA * 4) * 12;
    const orbitTarget2 = {
      x: anchor.x + Math.cos(state.orbitAngle) * ring,
      y: anchor.y,
      z: anchor.z + Math.sin(state.orbitAngle) * ring
    };
    const tx2 = orbitTarget2.x - loc.x;
    const tz2 = orbitTarget2.z - loc.z;
    const tLen2 = Math.hypot(tx2, tz2) || 1;
    dir = normalize2(tx2 / tLen2 + organic.x * 0.06 + flight.swayX * 0.3, tz2 / tLen2 + organic.z * 0.06 + flight.swayZ * 0.3);
    dir = applyStormAiBias(dir, mode);
    speed = SPEED.lost * pauseScale;
    desiredY = anchor.y + 12 + flight.vertical * 0.56;
    applyMovement(dragon, state, dir, speed, desiredY, ACCEL.lost, TURN.lost);
    return;
  }
  const centerKey = target.node?.id ? `node:${target.node.id}` : `${target.kind}:${Math.floor(anchor.x / 10)}:${Math.floor(anchor.z / 10)}`;
  if (centerKey !== state.orbitCenterKey || prevMode !== "sniff") {
    state.orbitCenterKey = centerKey;
    resetSniffOrbit(state, dist, true);
  }
  if (state.orbitState === "TIGHTENING") {
    state.orbitRadius = Math.max(SNIFF_RADIUS_MIN, state.orbitRadius - SNIFF_TIGHTEN_RATE);
    if (state.orbitRadius <= SNIFF_RADIUS_MIN + 0.5) state.orbitState = "EXPANDING";
  } else if (state.orbitState === "EXPANDING") {
    state.orbitRadius = Math.min(state.sniffRadius, state.orbitRadius + SNIFF_EXPAND_RATE);
    if (state.orbitRadius >= state.sniffRadius - 0.5) state.orbitState = "TIGHTENING";
  } else {
    state.orbitState = "TIGHTENING";
  }
  state.orbitAngle += SNIFF_ORBIT_SPEED * state.orbitDir;
  const orbitTarget = {
    x: anchor.x + Math.cos(state.orbitAngle) * state.orbitRadius,
    y: anchor.y,
    z: anchor.z + Math.sin(state.orbitAngle) * state.orbitRadius
  };
  const nodeDist = Math.sqrt(distSqXZ(loc, anchor));
  if (nodeDist > state.lastSniffNodeDist + 0.6) state.sniffDriftTicks++;
  else state.sniffDriftTicks = Math.max(0, state.sniffDriftTicks - 2);
  state.lastSniffNodeDist = nodeDist;
  let sniffTarget = orbitTarget;
  if (state.sniffDriftTicks > SNIFF_DRIFT_FAIL_TICKS) {
    state.sniffDriftTicks = 0;
    resetSniffOrbit(state, dist, true);
    sniffTarget = anchor;
  }
  const tx = sniffTarget.x - loc.x;
  const tz = sniffTarget.z - loc.z;
  const tLen = Math.hypot(tx, tz) || 1;
  dir = normalize2(tx / tLen + organic.x * 0.035 + flight.swayX * 0.22 + flight.randomX * 0.8, tz / tLen + organic.z * 0.035 + flight.swayZ * 0.22 + flight.randomZ * 0.8);
  dir = applyStormAiBias(dir, mode);
  speed = SPEED.sniff * nearScale * clamp17(tLen / Math.max(1, state.orbitRadius), 0.86, 1.24);
  desiredY = anchor.y + 12 + flight.vertical * 0.54;
  applyMovement(dragon, state, dir, speed * pauseScale * alertBoost * calmScale, desiredY, ACCEL.sniff, TURN.sniff);
}
function samplePlayers() {
  const now = system42.currentTick;
  const live = /* @__PURE__ */ new Set();
  for (const player of cache.players || []) {
    if (!player?.isValid || isSpectator(player)) continue;
    live.add(player.id);
    const st = getPlayerState(player);
    const loc = copyLoc(player.location);
    if (st.dimId && st.dimId !== player.dimension.id && st.loc) {
      addNode(st.dimId, st.loc, {
        kind: "lost",
        reason: "dimension_shift",
        ownerId: player.id,
        entityId: player.id,
        strength: Math.max(12, st.noise * 0.7 + 8),
        scent: 6,
        noise: st.noise * 0.45,
        priority: 1.08,
        ttl: LOST_TTL,
        mergeRadius: 24
      });
    }
    const moved = Math.sqrt(distSq32(st.loc, loc));
    const creative = isCreative2(player);
    const hasAmulet = playerHasAmulet2(player, st);
    st.noise = Math.max(0, st.noise * 0.955 - 0.05);
    st.scent = clamp17(st.scent * 0.94 + 0.85 + Math.min(moved * 0.15, 2.8), 0, 220);
    const nearest = nearestStormInfo(player.dimension, loc);
    const stormDist = nearest?.dist ?? Infinity;
    st.lastStormDistance = stormDist;
    let gap = randInt2(20 * 15, 20 * 30);
    if (creative) gap = randInt2(20 * 2, 20 * 4);
    else if (stormDist < 150) gap = 20 * 5;
    else if (stormDist > 1200) gap = 20 * 45;
    else if (stormDist > 500) gap = randInt2(20 * 18, 20 * 36);
    if (now >= st.nextRoamNodeTick) {
      const precision = creative ? 1.2 : clamp17(stormDist / 55, 8, 26);
      const jitterX = (Math.random() * 2 - 1) * precision;
      const jitterZ = (Math.random() * 2 - 1) * precision;
      const nodeLoc = { x: loc.x + jitterX, y: loc.y, z: loc.z + jitterZ };
      const strength = NOISE_GAIN.ambient + Math.min(moved * 0.2, 4) + st.noise * 0.12 + (hasAmulet ? 5 : 0);
      addNode(player.dimension, nodeLoc, {
        kind: "scent",
        reason: creative ? "creative_probe" : hasAmulet ? "amulet_scent" : "ambient_scent",
        ownerId: player.id,
        entityId: player.id,
        strength,
        scent: strength + st.scent * 0.25,
        noise: st.noise * 0.2,
        priority: hasAmulet ? 1.3 : creative ? 1.15 : 1,
        ttl: NODE_TTL,
        mergeRadius: creative ? 10 : MERGE_RADIUS
      });
      st.nextRoamNodeTick = now + gap;
    }
    if (st.noise >= CHASE_TRIGGER_NOISE && now >= st.highNoiseNodeCooldownUntil) {
      addNode(player.dimension, loc, {
        kind: "scent",
        reason: "high_noise_pulse",
        ownerId: player.id,
        entityId: player.id,
        strength: 130 + st.noise * 0.35,
        scent: 90 + st.scent * 0.45,
        noise: st.noise,
        priority: 2.4,
        ttl: NODE_TTL,
        mergeRadius: 8
      });
      st.highNoiseNodeCooldownUntil = now + randInt2(HIGH_NOISE_NODE_COOLDOWN_MIN, HIGH_NOISE_NODE_COOLDOWN_MAX);
    }
    st.loc = loc;
    st.dimId = player.dimension.id;
    st.lastTick = now;
  }
  for (const id of playerStates.keys()) if (!live.has(id)) playerStates.delete(id);
}
function decayPools() {
  const now = system42.currentTick;
  const allNodes = [];
  for (const [dimId, pool] of scentPools) {
    for (let i3 = pool.length - 1; i3 >= 0; i3--) {
      const node = pool[i3];
      const k = node.kind === "firework" ? 0.9 : node.kind === "lost" ? 0.93 : node.kind === "amulet" ? 0.95 : 0.94;
      node.strength *= k;
      node.scent *= node.kind === "firework" ? 0.9 : 0.95;
      node.noise *= 0.92;
      if (now - node.lastTick > node.ttl || node.strength < 0.45) pool.splice(i3, 1);
    }
    for (const node of pool) allNodes.push({ dimId, node });
    if (!pool.length) scentPools.delete(dimId);
  }
  if (allNodes.length > MAX_NODES_TOTAL) {
    const overflow = allNodes.length - MAX_NODES_TOTAL;
    allNodes.sort((a, b3) => {
      const sa = nodeBaseScore(a.node, now);
      const sb = nodeBaseScore(b3.node, now);
      if (sa !== sb) return sa - sb;
      return a.node.bornTick - b3.node.bornTick;
    });
    const removeIds = /* @__PURE__ */ new Set();
    for (let i3 = 0; i3 < overflow; i3++) removeIds.add(allNodes[i3].node.id);
    for (const [dimId, pool] of scentPools) {
      for (let i3 = pool.length - 1; i3 >= 0; i3--) if (removeIds.has(pool[i3].id)) pool.splice(i3, 1);
      if (!pool.length) scentPools.delete(dimId);
    }
  }
  if (deathStamp.size > 256 && now % 200 === 0) {
    const cutoff = now - 200;
    for (const [k, t] of deathStamp) if (t < cutoff) deathStamp.delete(k);
  }
  if (eventStamp.size > 512 && now % 200 === 0) {
    const cutoff = now - 120;
    for (const [k, t] of eventStamp) if (t < cutoff) eventStamp.delete(k);
  }
}
system42.runInterval(() => {
  samplePlayers();
}, PLAYER_SAMPLE_TICKS);
system42.runInterval(() => {
  decayPools();
}, NODE_DECAY_TICKS);
system42.runInterval(() => {
  const dragons = getManagedStorms();
  if (!dragons.length) {
    stormStates.clear();
    reconcileAwarenessFog([]);
    return;
  }
  const alive = /* @__PURE__ */ new Set();
  const active2 = [];
  for (const dragon of dragons) {
    alive.add(dragon.id);
    const st = getStormState(dragon);
    const target = resolveStormTarget(dragon, st);
    updateStormMovement(dragon, st, target);
    if (st.mode === "travel" || st.mode === "chase" || st.mode === "fixated" || st.mode === "lost" || st.mode === "distracted") {
      active2.push({ dimensionId: dragon.dimension.id, location: dragon.location });
    }
  }
  for (const id of stormStates.keys()) if (!alive.has(id)) stormStates.delete(id);
  reconcileAwarenessFog(active2);
}, TICK_INTERVAL2);
system42.runInterval(() => {
  for (const dragon of getManagedStorms()) {
    try {
      const health = dragon.getComponent("minecraft:health");
      if (!health) continue;
      const cur = health.currentValue;
      const max = health.defaultValue;
      if (cur <= 0 || cur >= max) continue;
      health.setCurrentValue(Math.min(max, cur + STORM_REGEN_AMOUNT));
    } catch {
    }
  }
}, STORM_REGEN_TICKS);
system42.runInterval(() => {
  for (const player of cache.players || []) {
    if (!player?.isValid || !hasTag3(player, OVERLAY_TAG)) continue;
    const storms2 = getManagedStorms().filter((s) => s.dimension.id === player.dimension.id);
    if (!storms2.length) {
      showActionbar(player, "WS no storm");
      continue;
    }
    storms2.sort((a, b3) => distSqXZ(a.location, player.location) - distSqXZ(b3.location, player.location));
    const storm = storms2[0];
    showActionbar(player, overlayLine(storm, getStormState(storm)));
  }
}, DEBUG_TICKS);
try {
  world34.afterEvents.playerBreakBlock.subscribe((ev) => {
    try {
      pushPlayerNoise(ev.player, ev.block?.location ?? ev.player.location, NOISE_GAIN.break, "break_block", { ttl: 20 * 90 });
    } catch {
    }
  });
} catch {
}
try {
  world34.afterEvents.playerPlaceBlock.subscribe((ev) => {
    try {
      pushPlayerNoise(ev.player, ev.block?.location ?? ev.player.location, NOISE_GAIN.place, "place_block", { ttl: 20 * 80 });
    } catch {
    }
  });
} catch {
}
try {
  world34.afterEvents.entityHitEntity.subscribe((ev) => {
    try {
      let source = ev.damagingEntity;
      if (!source?.isValid) return;
      const owner = resolveOwner(source);
      if (!owner?.isValid || owner.typeId !== "minecraft:player") return;
      if (!eventReady(`hit:${owner.id}`, 4)) return;
      pushPlayerNoise(owner, ev.hitEntity?.location ?? owner.location, NOISE_GAIN.hit, "entity_hit", { ttl: 20 * 90 });
    } catch {
    }
  });
} catch {
}
try {
  world34.afterEvents.explosion.subscribe((ev) => {
    try {
      let loc = ev.source?.location;
      if (!loc) {
        const first = ev.getImpactedBlocks?.()?.[0];
        loc = first?.location ?? first;
      }
      if (!loc) return;
      const owner = resolveOwner(ev.source);
      if (owner?.isValid && owner.typeId === "minecraft:player") {
        pushPlayerNoise(owner, loc, NOISE_GAIN.explosion, "explosion", { ttl: 20 * 120, priority: 1.08 });
      } else {
        pushGlobalNoise(ev.dimension, loc, NOISE_GAIN.explosion, "explosion", { ttl: 20 * 120, priority: 1.08 });
      }
      addNoiseAtLocation(ev.dimension, loc, NOISE_GAIN.explosion, 180);
    } catch {
    }
  });
} catch {
}
try {
  world34.afterEvents.entitySpawn.subscribe(({ entity }) => {
    try {
      if (!entity?.isValid) return;
      if (entity.typeId === FIREWORK_ID) {
        const owner = resolveOwner(entity);
        if (owner?.isValid && owner.typeId === "minecraft:player") {
          pushPlayerNoise(owner, entity.location, NOISE_GAIN.firework, "firework", { kind: "firework", ttl: FIREWORK_TTL, priority: 1.7, mergeRadius: 22 });
        } else {
          pushGlobalNoise(entity.dimension, entity.location, NOISE_GAIN.firework, "firework", { kind: "firework", ttl: FIREWORK_TTL, priority: 1.7, mergeRadius: 22 });
        }
        return;
      }
      if (isAmuletItemEntity2(entity)) {
        addNode(entity.dimension, entity.location, {
          kind: "amulet",
          reason: "amulet_drop",
          entityId: entity.id,
          strength: 34,
          scent: 18,
          noise: 10,
          priority: 1.85,
          ttl: NODE_TTL,
          mergeRadius: 24
        });
      }
    } catch {
    }
  });
} catch {
}
try {
  const dieBus = world34.afterEvents?.entityDie;
  if (dieBus?.subscribe) {
    dieBus.subscribe((ev) => {
      try {
        const dead = ev.deadEntity;
        if (!dead?.isValid) return;
        const now = system42.currentTick;
        const last3 = deathStamp.get(dead.id) ?? -99999;
        if (now - last3 < 20) return;
        deathStamp.set(dead.id, now);
        const killer = resolveOwner(ev.damageSource?.damagingEntity ?? ev.damageSource?.damagingProjectile ?? null);
        if (killer?.isValid && killer.typeId === "minecraft:player") {
          pushPlayerNoise(killer, dead.location, dead.typeId === "minecraft:player" ? NOISE_GAIN.playerDeath : NOISE_GAIN.mobKill, dead.typeId === "minecraft:player" ? "player_kill" : "mob_kill", { ttl: 20 * 110, priority: 1.06 });
        }
        if (dead.typeId === "minecraft:player") {
          pushGlobalNoise(dead.dimension, dead.location, NOISE_GAIN.playerDeath, "player_death", { ttl: 20 * 120, priority: 1.1 });
        } else {
          pushGlobalNoise(dead.dimension, dead.location, NOISE_GAIN.mobKill, "mob_death", { ttl: 20 * 80 });
        }
      } catch {
      }
    });
  }
} catch {
}
try {
  world34.afterEvents.entityHurt.subscribe((ev) => {
    try {
      const hurt = ev.hurtEntity;
      if (!hurt?.isValid) return;
      const health = hurt.getComponent?.("minecraft:health");
      if (!health || health.currentValue > 0) return;
      const now = system42.currentTick;
      const last3 = deathStamp.get(hurt.id) ?? -99999;
      if (now - last3 < 20) return;
      deathStamp.set(hurt.id, now);
      if (hurt.typeId === "minecraft:player") {
        pushGlobalNoise(hurt.dimension, hurt.location, NOISE_GAIN.playerDeath, "player_death_fallback", { ttl: 20 * 120, priority: 1.1 });
      } else {
        pushGlobalNoise(hurt.dimension, hurt.location, NOISE_GAIN.mobKill, "mob_death_fallback", { ttl: 20 * 80 });
      }
    } catch {
    }
  });
} catch {
}
try {
  system42.afterEvents.scriptEventReceive.subscribe((ev) => {
    const id = String(ev.id ?? "");
    if (id !== "decayed:storm_noise" && id !== "decayed:storm_noise_add" && id !== "decayed:storm_noise_sub" && id !== "decayed:storm_noise_debug" && id !== "decayed:storm_noise_read" && id !== "decayed:storm_debug_sniff" && id !== "decayed:storm_debug_straight" && id !== "decayed:storm_debug_distracted" && id !== "decayed:storm_debug_clear" && id !== "decayed:storm_debug_read" && id !== "decayed:storm_debug_state" && id !== "decayed:storm_debug_dump" && id !== "decayed:storm_debug_overlay") return;
    if (id === "decayed:storm_debug_sniff" || id === "decayed:storm_debug_straight" || id === "decayed:storm_debug_distracted") {
      const ticks = parseDebugDurationTicks(ev.message);
      const mode = id === "decayed:storm_debug_sniff" ? "sniff" : id === "decayed:storm_debug_straight" ? "straight" : "distracted";
      const count = forceStormDebugMode(mode, ticks, ev.sourceEntity ?? null);
      if (ev.sourceEntity?.isValid && ev.sourceEntity.typeId === "minecraft:player") {
        try {
          ev.sourceEntity.sendMessage(`[StormDebug] forced ${mode} on ${count} storm(s)`);
        } catch {
        }
      }
      return;
    }
    if (id === "decayed:storm_debug_clear") {
      const count = clearStormDebugMode(ev.sourceEntity ?? null);
      if (ev.sourceEntity?.isValid && ev.sourceEntity.typeId === "minecraft:player") {
        try {
          ev.sourceEntity.sendMessage(`[StormDebug] cleared ${count} storm(s)`);
        } catch {
        }
      }
      return;
    }
    if (id === "decayed:storm_debug_overlay") {
      const player = ev.sourceEntity;
      if (!player?.isValid || player.typeId !== "minecraft:player") return;
      const cmd2 = String(ev.message ?? "").trim().toLowerCase();
      const enabled = hasTag3(player, OVERLAY_TAG);
      try {
        if (cmd2 === "on" || !cmd2 && !enabled || cmd2 === "toggle" && !enabled) player.addTag(OVERLAY_TAG);
        else if (cmd2 === "off" || cmd2 === "toggle") player.removeTag(OVERLAY_TAG);
      } catch {
      }
      try {
        player.sendMessage(`[StormDebug] overlay ${hasTag3(player, OVERLAY_TAG) ? "ON" : "OFF"}`);
      } catch {
      }
      return;
    }
    if (id === "decayed:storm_debug_read") {
      readStormDebug(ev.sourceEntity, false);
      return;
    }
    if (id === "decayed:storm_debug_state" || id === "decayed:storm_debug_dump") {
      readStormDebug(ev.sourceEntity, true);
      return;
    }
    if (id === "decayed:storm_noise_debug") {
      const cmd2 = String(ev.message ?? "").trim().toLowerCase();
      if (cmd2 === "on") noiseDebug.enabled = true;
      else if (cmd2 === "off") noiseDebug.enabled = false;
      else noiseDebug.enabled = !noiseDebug.enabled;
      if (ev.sourceEntity?.isValid && ev.sourceEntity.typeId === "minecraft:player") {
        try {
          ev.sourceEntity.sendMessage(`\xA77[StormNoise] debug ${noiseDebug.enabled ? "ON" : "OFF"}`);
        } catch {
        }
      }
      return;
    }
    if (id === "decayed:storm_noise_read") {
      const player = ev.sourceEntity;
      if (!player?.isValid || player.typeId !== "minecraft:player") return;
      const self = getPlayerState(player);
      const near = nearestStormInfo(player.dimension, player.location);
      const selfMsg = `\xA77[StormNoise] you noise=${self.noise.toFixed(1)} scent=${self.scent.toFixed(1)} amulet=${self.heldAmulet ? "on" : "off"}`;
      const nearMsg = near ? `\xA77[StormNoise] storm mode=${near.state.mode} alert=${near.state.alert.toFixed(2)} strongest=${describeNode(near.state.strongestNode)}` : "\xA77[StormNoise] no storm nearby";
      try {
        player.sendMessage(selfMsg);
      } catch {
      }
      try {
        player.sendMessage(nearMsg);
      } catch {
      }
      return;
    }
    const parsed = parseNoiseMessage(ev.message);
    let amount = parsed.amount;
    if (id === "decayed:storm_noise_add") amount = Math.abs(amount);
    if (id === "decayed:storm_noise_sub") amount = -Math.abs(amount);
    if (ev.sourceEntity?.isValid) {
      const owner = ev.sourceEntity.typeId === "minecraft:player" ? ev.sourceEntity : resolveOwner(ev.sourceEntity);
      if (amount > 0) {
        if (owner?.isValid && owner.typeId === "minecraft:player") {
          pushPlayerNoise(owner, owner.location, amount, "script_event", { ttl: 20 * 90 });
        } else {
          pushGlobalNoise(ev.sourceEntity.dimension, ev.sourceEntity.location, amount, "script_event", { ttl: 20 * 90 });
        }
      }
      addNoiseAtLocation(ev.sourceEntity.dimension, ev.sourceEntity.location, amount, parsed.radius);
      return;
    }
    for (const dragon of getManagedStorms()) {
      addNode(dragon.dimension, dragon.location, {
        kind: "scent",
        reason: "global_script_event",
        strength: Math.abs(amount),
        scent: Math.abs(amount) * 0.65,
        noise: Math.abs(amount),
        ttl: 20 * 90
      });
    }
  });
} catch {
}

// src/systems/clusterSpawn.js
import { system as system43, world as world35 } from "@minecraft/server";
var overworld2;
system43.run(() => {
  overworld2 = world35.getDimension("overworld");
});
var GROUP_BASE_CHANCE = 0.2;
var GROUP_DRAGON_BONUS = 0.12;
var GROUP_MARK_START = 15;
var GROUP_MARK_STEP = 0.015;
var GROUP_MAX_CHANCE = 0.8;
var GROUP_MIN_CHILDREN = 3;
var GROUP_MAX_CHILDREN = 7;
var GROUP_RADIUS_MIN = 0.8;
var GROUP_RADIUS_MAX = 1.8;
var GROUP_CHANCE_REFRESH = 20;
var IGNORED_BLOCKS = /* @__PURE__ */ new Set(["minecraft:water", "minecraft:flowing_water", "minecraft:fire", "minecraft:bedrock", "minecraft:barrier", "minecraft:air", "minecraft:end_portal_frame"]);
var skipGroupRoll = /* @__PURE__ */ new Set();
var groupChance = GROUP_BASE_CHANCE;
var clamp18 = (v, a, b3) => v < a ? a : v > b3 ? b3 : v;
var randi = (a, b3) => a + Math.floor(Math.random() * (b3 - a + 1));
var randf = (a, b3) => a + Math.random() * (b3 - a);
function recomputeGroupChance() {
  let chance = GROUP_BASE_CHANCE;
  try {
    const hasMainDragon = (cache.dragons || []).some((d) => {
      try {
        return d?.isValid && d.typeId === "minecraft:ender_dragon" && d.getComponent("minecraft:type_family")?.hasTypeFamily("main_wither_storm");
      } catch {
        return false;
      }
    });
    if (hasMainDragon) chance += GROUP_DRAGON_BONUS;
  } catch {
  }
  try {
    let maxMark = -999;
    for (const w of cache.commandedWithers || []) {
      if (!w?.isValid) continue;
      const m = w.getComponent("minecraft:mark_variant")?.value ?? 0;
      if (m > maxMark) maxMark = m;
    }
    if (maxMark >= GROUP_MARK_START) chance += (maxMark - GROUP_MARK_START) * GROUP_MARK_STEP;
  } catch {
  }
  groupChance = clamp18(chance, 0, GROUP_MAX_CHANCE);
}
function spawnClusterGroup(leader) {
  if (!leader?.isValid) return;
  try {
    leader.addTag("cluster_group_leader");
  } catch {
  }
  const dim = leader.dimension, base = leader.location;
  const kids = randi(GROUP_MIN_CHILDREN, GROUP_MAX_CHILDREN);
  for (let i3 = 0; i3 < kids; i3++) {
    const ang = Math.PI * 2 * (i3 / kids) + randf(-0.35, 0.35);
    const r = randf(GROUP_RADIUS_MIN, GROUP_RADIUS_MAX);
    const off = { x: Math.cos(ang) * r, y: randf(-0.35, 0.35), z: Math.sin(ang) * r };
    let child;
    try {
      child = dim.spawnEntity("decayed:cluster", { x: base.x + off.x, y: base.y + off.y, z: base.z + off.z });
    } catch {
      child = null;
    }
    if (!child?.isValid) continue;
    skipGroupRoll.add(child.id);
    try {
      child.addTag("cluster_child");
      child.addTag("cluster_group_child");
    } catch {
    }
    try {
      clusterHierarchy.set(child.id, { leader, offset: off });
    } catch {
    }
  }
}
system43.runInterval(recomputeGroupChance, GROUP_CHANCE_REFRESH);
recomputeGroupChance();
world35.afterEvents.entitySpawn.subscribe(({ entity }) => {
  if (entity?.typeId !== "decayed:cluster") return;
  const id = entity.id;
  const isChild = (() => {
    try {
      return entity.hasTag("cluster_child");
    } catch {
      return false;
    }
  })();
  const isBeam = (() => {
    try {
      return entity.hasTag("beam") && entity.hasTag("sm");
    } catch {
      return false;
    }
  })();
  if (!isChild) {
    try {
      entity.runCommand(`spreadplayers ~ ~ ${isBeam ? 1 : 1} ${isBeam ? 3 : 5} @s`);
    } catch {
    }
  }
  if (!isChild && !skipGroupRoll.has(id) && Math.random() < groupChance) {
    try {
      spawnClusterGroup(entity);
    } catch {
    }
  }
  skipGroupRoll.delete(id);
  system43.runTimeout(() => {
    if (!entity?.isValid) return;
    const pos = entity.location;
    const firstPos = { x: pos.x, y: pos.y - 2, z: pos.z };
    const secondPos = { x: pos.x + 1, y: pos.y - 2, z: pos.z - 1 };
    let firstBlock = null, secondBlock = null;
    try {
      firstBlock = overworld2.getBlock(firstPos);
    } catch {
    }
    try {
      secondBlock = overworld2.getBlock(secondPos);
    } catch {
    }
    let mainId = null, offId = null;
    if (firstBlock && !IGNORED_BLOCKS.has(firstBlock.typeId)) {
      mainId = firstBlock.typeId;
      try {
        firstBlock.setType("minecraft:air");
      } catch {
      }
    }
    if (Math.random() < 0.3 && secondBlock && !IGNORED_BLOCKS.has(secondBlock.typeId)) {
      offId = secondBlock.typeId;
      try {
        secondBlock.setType("minecraft:air");
      } catch {
      }
    }
    try {
      if (mainId) entity.runCommand(`replaceitem entity @s slot.weapon.mainhand 0 ${mainId}`);
      if (offId) entity.runCommand(`replaceitem entity @s slot.weapon.offhand 0 ${offId}`);
    } catch {
    }
  }, 1);
});

// src/systems/dynamicFlightStorm.js
import { system as system44 } from "@minecraft/server";
var TICK_INTERVAL3 = 2;
var GROUND_SCAN_TICKS = 80;
var GROUND_RADIUS = 5;
var BASE_HEIGHT = 10;
var HIGH_HEIGHT = 20;
var SKIN_EXCLUDE = 2;
var DEBUG_TAG = "storm_dynamicflight_debug";
var MAX_UP_IMPULSE = 0.14;
var MAX_DOWN_IMPULSE = 0;
var IMPULSE_GAIN = 0.015;
var IMPULSE_DAMP = 0.4;
var MIN_DELTA = 0.12;
var states2 = /* @__PURE__ */ new Map();
var clamp19 = (v, a, b3) => v < a ? a : v > b3 ? b3 : v;
function hasFamily7(entity, family) {
  try {
    return !!entity?.getComponent("minecraft:type_family")?.hasTypeFamily?.(family);
  } catch {
    return false;
  }
}
function getSkinId6(entity) {
  try {
    return entity.getComponent("minecraft:skin_id")?.value ?? 0;
  } catch {
    return 0;
  }
}
function getVariant2(entity) {
  try {
    return entity.getComponent("minecraft:variant")?.value ?? 0;
  } catch {
    return 0;
  }
}
function isSolidGround(block) {
  const id = block?.typeId ?? "";
  if (!id || id === "minecraft:air" || id === "minecraft:water" || id === "minecraft:flowing_water" || id === "minecraft:lava" || id === "minecraft:flowing_lava") return false;
  return true;
}
function scanGroundY(dragon) {
  const dim = dragon.dimension;
  const base = dragon.location;
  const x0 = Math.floor(base.x);
  const z0 = Math.floor(base.z);
  const yTop = Math.floor(base.y);
  const yMin = Math.max(dim.heightRange?.min ?? -64, yTop - 96);
  let bestY = yMin;
  let found = false;
  for (let dx = -GROUND_RADIUS; dx <= GROUND_RADIUS; dx++) {
    for (let dz = -GROUND_RADIUS; dz <= GROUND_RADIUS; dz++) {
      if (dx * dx + dz * dz > GROUND_RADIUS * GROUND_RADIUS) continue;
      for (let y = yTop; y >= yMin; y--) {
        let b3;
        try {
          b3 = dim.getBlock({ x: x0 + dx, y, z: z0 + dz });
        } catch {
          continue;
        }
        if (!isSolidGround(b3)) continue;
        if (y > bestY) bestY = y;
        found = true;
        break;
      }
    }
  }
  return found ? bestY : Math.floor(base.y) - BASE_HEIGHT;
}
function getState(dragon) {
  let st = states2.get(dragon.id);
  if (st) return st;
  st = {
    lastScanTick: -99999,
    groundY: Math.floor(dragon.location.y) - BASE_HEIGHT,
    targetY: dragon.location.y,
    impulseY: 0,
    active: false
  };
  states2.set(dragon.id, st);
  return st;
}
function debugLine(dragon, st) {
  try {
    const tags = dragon.getTags?.() ?? [];
    let enabled = false;
    for (let i3 = 0; i3 < tags.length; i3++) if (tags[i3] === DEBUG_TAG) enabled = true;
    if (!enabled) return;
    const msg = `DF active:${st.active ? "true" : "false"} gY:${st.groundY.toFixed(1)} tY:${st.targetY.toFixed(1)} cY:${dragon.location.y.toFixed(1)}`;
    for (const p of cache.players || []) {
      if (!p?.isValid || p.dimension.id !== dragon.dimension.id) continue;
      const dx = p.location.x - dragon.location.x;
      const dz = p.location.z - dragon.location.z;
      if (dx * dx + dz * dz > 220 * 220) continue;
      try {
        p.onScreenDisplay?.setActionBar?.(msg);
      } catch {
      }
    }
  } catch {
  }
}
system44.runInterval(() => {
  const now = system44.currentTick;
  const seen = /* @__PURE__ */ new Set();
  for (const dragon of cache.dragons || []) {
    if (!dragon?.isValid || dragon.typeId !== "minecraft:ender_dragon") continue;
    if (!hasFamily7(dragon, "main_wither_storm")) continue;
    if (getSkinId6(dragon) === SKIN_EXCLUDE) continue;
    seen.add(dragon.id);
    const st = getState(dragon);
    if (now - st.lastScanTick >= GROUND_SCAN_TICKS) {
      st.groundY = scanGroundY(dragon);
      st.lastScanTick = now;
    }
    const variant3 = getVariant2(dragon);
    st.targetY = st.groundY + (variant3 > 20 ? HIGH_HEIGHT : BASE_HEIGHT);
    const dy = st.targetY - dragon.location.y;
    st.active = Math.abs(dy) > MIN_DELTA;
    if (!st.active) {
      st.impulseY *= 0.7;
      debugLine(dragon, st);
      continue;
    }
    const desired = clamp19(dy * IMPULSE_GAIN, MAX_DOWN_IMPULSE, MAX_UP_IMPULSE);
    st.impulseY = lerp4(st.impulseY, desired, IMPULSE_DAMP);
    st.impulseY = clamp19(st.impulseY, MAX_DOWN_IMPULSE, MAX_UP_IMPULSE);
    try {
      dragon.applyImpulse({ x: 0, y: st.impulseY, z: 0 });
    } catch {
    }
    debugLine(dragon, st);
  }
  if (states2.size > 256 || now % 400 === 0) {
    for (const id of states2.keys()) if (!seen.has(id)) states2.delete(id);
  }
}, TICK_INTERVAL3);
function lerp4(a, b3, t) {
  return a + (b3 - a) * t;
}

// src/systems/witherShotEnchantment.js
import { world as world37, system as system46 } from "@minecraft/server";

// ../mirage-framework/dist/template/enchantment/EnchantmentLib.js
import { world as world36, system as system45, EquipmentSlot as EquipmentSlot4, GameMode as GameMode5 } from "@minecraft/server";
import { ActionFormData as ActionFormData3 } from "@minecraft/server-ui";
var EnchantmentManager = class {
  constructor() {
    this.registry = /* @__PURE__ */ new Map();
    this.uiCooldowns = /* @__PURE__ */ new Map();
    this.namespace = null;
    this.hitboxEntities = /* @__PURE__ */ new Map();
    this.initEvents();
  }
  /**
   * Registers a new custom enchantment.
   * Auto-detects addon namespace from the first enchantment ID (e.g. 'decayed:wither_shot' -> 'decayed').
   */
  register(id, config) {
    if (!this.namespace && id.includes(":")) {
      this.namespace = id.split(":")[0];
    }
    this.registry.set(id, {
      id,
      name: config.name,
      bookId: config.bookId || `${id}_book`,
      maxLevel: config.maxLevel || 1,
      appliesTo: config.appliesTo || [],
      entityHitEntity: config.entityHitEntity,
      playerBreakBlock: config.playerBreakBlock,
      onHurt: config.onHurt,
      projectileHitBlock: config.projectileHitBlock,
      onTick: config.onTick,
      costPerLevel: config.costPerLevel || ((lvl) => lvl * 3),
      _costMultiplier: config.costMultiplier || 3
    });
  }
  get dummyEntityType() {
    return this.namespace ? `${this.namespace}:enchant_dummy` : null;
  }
  /**
   * Helper to find enchant ID from book item ID.
   */
  getEnchantFromBook(itemStack) {
    if (!itemStack)
      return null;
    for (const [id, config] of this.registry) {
      if (config.bookId === itemStack.typeId) {
        return id;
      }
    }
    return null;
  }
  initEvents() {
    system45.runInterval(() => this.manageVisuals(), 5);
    system45.runInterval(() => this.manageDummies(), 10);
    world36.afterEvents.playerInteractWithEntity.subscribe((ev) => {
      const { player, target } = ev;
      if (target.typeId !== this.dummyEntityType)
        return;
      const now = Date.now();
      if (this.uiCooldowns.has(player.id) && now - this.uiCooldowns.get(player.id) < 1e3) {
        return;
      }
      this.uiCooldowns.set(player.id, now);
      world36.setDynamicProperty("mirage:shared_registry", JSON.stringify({}));
      player.runCommand(`scriptevent mirage:broadcast_enchants`);
      system45.runTimeout(() => {
        this.openEnchantmentUI(player);
      }, 3);
    });
    system45.afterEvents.scriptEventReceive.subscribe((ev) => {
      if (ev.id === "mirage:broadcast_enchants") {
        let shared = {};
        try {
          const data = world36.getDynamicProperty("mirage:shared_registry");
          if (data)
            shared = JSON.parse(data);
        } catch (e) {
        }
        for (const [id, config] of this.registry) {
          shared[id] = {
            id: config.id,
            name: config.name,
            maxLevel: config.maxLevel,
            appliesTo: config.appliesTo,
            _costMultiplier: config._costMultiplier
          };
        }
        world36.setDynamicProperty("mirage:shared_registry", JSON.stringify(shared));
      }
      if (ev.id === "mirage:apply_enchant") {
        try {
          const data = JSON.parse(ev.message);
          if (this.registry.has(data.enchantId)) {
            const player = ev.sourceEntity;
            if (!player)
              return;
            const inventory = player.getComponent("minecraft:inventory").container;
            const item = inventory.getItem(data.slot);
            if (!item || item.typeId !== data.itemTypeId)
              return;
            if (player.getGameMode() !== GameMode5.Creative) {
              player.addLevels(-data.cost);
            }
            this.applyEnchantment(item, data.enchantId, data.level);
            inventory.setItem(data.slot, item);
            player.dimension.spawnParticle("minecraft:enchanting_table_particle", player.location);
            player.playSound("random.levelup");
            const enchantName = this.registry.get(data.enchantId).name;
            player.sendMessage(`\xA7aSuccessfully enchanted with ${enchantName} ${data.level}!`);
          }
        } catch (e) {
        }
      }
    });
    world36.afterEvents.playerInteractWithBlock.subscribe((ev) => {
      const { player, block } = ev;
      if (!player.isSneaking)
        return;
      if (this.registry.size === 0)
        return;
      if (!block.typeId.includes("anvil"))
        return;
      const now = Date.now();
      if (this.uiCooldowns.has(player.id) && now - this.uiCooldowns.get(player.id) < 1e3)
        return;
      const equippable = player.getComponent("minecraft:equippable");
      const itemStack = equippable?.getEquipment(EquipmentSlot4.Mainhand);
      const enchantId = this.getEnchantFromBook(itemStack);
      if (enchantId) {
        this.uiCooldowns.set(player.id, now);
        player.dimension.spawnParticle("minecraft:villager_happy", {
          x: block.location.x + 0.5,
          y: block.location.y + 1,
          z: block.location.z + 0.5
        });
        player.playSound("random.anvil_use");
        this.openAnvilBookApplyUI(player, itemStack, enchantId);
      }
    });
    world36.afterEvents.playerPlaceBlock.subscribe((ev) => {
      const { block, player } = ev;
      if (block.typeId === "minecraft:enchanting_table") {
        player.sendMessage("\xA7d[Enchantment] \xA7eInteract with the table to access Custom Enchantments!");
      } else if (block.typeId.includes("anvil")) {
        player.sendMessage("\xA7d[Anvil] \xA7eSneak + Interact with a Custom Book to combine!");
      }
    });
    world36.afterEvents.entityHitEntity.subscribe((ev) => {
      const { damagingEntity, hitEntity } = ev;
      if (!damagingEntity || !damagingEntity.isValid || !damagingEntity.getComponent("minecraft:equippable"))
        return;
      const equippable = damagingEntity.getComponent("minecraft:equippable");
      const mainHand = equippable.getEquipment("Mainhand");
      if (mainHand) {
        this.triggerEnchants(mainHand, "entityHitEntity", ev);
      }
    });
    world36.afterEvents.playerBreakBlock.subscribe((ev) => {
      const { player, itemStack } = ev;
      if (itemStack) {
        this.triggerEnchants(itemStack, "playerBreakBlock", ev);
      }
    });
    world36.afterEvents.entityHurt.subscribe((ev) => {
      const { hurtEntity } = ev;
      if (!hurtEntity || !hurtEntity.isValid || !hurtEntity.getComponent("minecraft:equippable"))
        return;
      const equippable = hurtEntity.getComponent("minecraft:equippable");
      const armorSlots = ["Head", "Chest", "Legs", "Feet"];
      for (const slot of armorSlots) {
        const item = equippable.getEquipment(slot);
        if (item)
          this.triggerEnchants(item, "onHurt", ev);
      }
    });
    world36.afterEvents.projectileHitBlock.subscribe((ev) => {
      const { source } = ev;
      if (!source || !source.isValid || !source.getComponent("minecraft:equippable"))
        return;
      const equippable = source.getComponent("minecraft:equippable");
      const mainHand = equippable.getEquipment("Mainhand");
      if (mainHand)
        this.triggerEnchants(mainHand, "projectileHitBlock", ev);
    });
  }
  /**
   * Triggers registered callbacks for an item's enchants.
   */
  triggerEnchants(itemStack, triggerType, eventData) {
    const enchants = this.getEnchantments(itemStack);
    for (const [id, level] of Object.entries(enchants)) {
      const config = this.registry.get(id);
      if (config && config[triggerType]) {
        config[triggerType](eventData, level);
      }
    }
  }
  // --- Dummy Entity Management ---
  /**
   * For each player, checks if they're near an enchanting table.
   * Spawns/maintains a dummy entity on top of it for interaction.
   */
  manageDummies() {
    if (!this.namespace || this.registry.size === 0)
      return;
    const activePlayers = /* @__PURE__ */ new Set();
    for (const player of world36.getAllPlayers()) {
      if (!player.isValid)
        continue;
      activePlayers.add(player.id);
      this.updateHitboxDummy(player);
    }
    for (const [pid, entity] of this.hitboxEntities) {
      if (!activePlayers.has(pid)) {
        try {
          if (entity?.isValid)
            entity.remove();
        } catch {
        }
        this.hitboxEntities.delete(pid);
      }
    }
  }
  updateHitboxDummy(player) {
    const existing = this.hitboxEntities.get(player.id);
    if (!player.isSneaking) {
      if (existing?.isValid) {
        try {
          existing.remove();
        } catch {
        }
      }
      this.hitboxEntities.delete(player.id);
      return;
    }
    const loc = player.location;
    const dim = player.dimension;
    let tablePos = null;
    const R2 = 4;
    outer: for (let dx = -R2; dx <= R2; dx++) {
      for (let dz = -R2; dz <= R2; dz++) {
        for (let dy = -2; dy <= 2; dy++) {
          try {
            const block = dim.getBlock({
              x: Math.floor(loc.x) + dx,
              y: Math.floor(loc.y) + dy,
              z: Math.floor(loc.z) + dz
            });
            if (block?.typeId === "minecraft:enchanting_table") {
              tablePos = block.location;
              break outer;
            }
          } catch {
          }
        }
      }
    }
    if (tablePos) {
      if (existing?.isValid) {
        const ep = existing.location;
        if (Math.abs(ep.x - (tablePos.x + 0.5)) > 0.5 || Math.abs(ep.z - (tablePos.z + 0.5)) > 0.5 || Math.abs(ep.y - tablePos.y) > 0.5) {
          try {
            existing.teleport({
              x: tablePos.x + 0.5,
              y: tablePos.y,
              z: tablePos.z + 0.5
            });
          } catch {
          }
        }
      } else {
        try {
          const entity = dim.spawnEntity(this.dummyEntityType, {
            x: tablePos.x + 0.5,
            y: tablePos.y,
            z: tablePos.z + 0.5
          });
          this.hitboxEntities.set(player.id, entity);
        } catch (e) {
        }
      }
    } else {
      if (existing?.isValid) {
        try {
          existing.remove();
        } catch {
        }
      }
      this.hitboxEntities.delete(player.id);
    }
  }
  // --- Enchanting Table UI ---
  async openEnchantmentUI(player) {
    const inventory = player.getComponent("minecraft:inventory").container;
    let sharedRegistry = /* @__PURE__ */ new Map();
    try {
      const data = world36.getDynamicProperty("mirage:shared_registry");
      if (data) {
        const parsed = JSON.parse(data);
        for (const key in parsed) {
          sharedRegistry.set(key, parsed[key]);
        }
      }
    } catch (e) {
    }
    if (sharedRegistry.size === 0) {
      sharedRegistry = this.registry;
    }
    const candidates = [];
    for (let i3 = 0; i3 < inventory.size; i3++) {
      const item = inventory.getItem(i3);
      if (!item)
        continue;
      if (this.hasAnyApplicableEnchant(item, player, sharedRegistry)) {
        candidates.push({ slot: i3, item, source: "inv" });
      }
    }
    if (candidates.length === 0) {
      player.sendMessage("\xA7cNo enchantable items in your inventory. (" + sharedRegistry.size + " enchants registered)");
      return;
    }
    const itemForm = new ActionFormData3().title("Custom Enchanting").body(`\xA77Select an item to enchant
\xA77XP Level: ${player.level}`);
    candidates.forEach((c) => {
      const label = c.item.nameTag || c.item.typeId.split(":")[1];
      itemForm.button(`${label}
\xA78Slot ${c.slot}`);
    });
    system45.runTimeout(async () => {
      try {
        const itemResp = await itemForm.show(player);
        if (itemResp.canceled)
          return;
        const chosen = candidates[itemResp.selection];
        const validEnchants = [];
        const currentEnchants = this.getEnchantments(chosen.item);
        for (const [id, config] of sharedRegistry) {
          const isCompatible = config.appliesTo.some((type) => chosen.item.typeId.includes(type));
          if (!isCompatible)
            continue;
          const currentLevel = currentEnchants[id] || 0;
          if (currentLevel >= config.maxLevel && player.getGameMode() !== GameMode5.Creative)
            continue;
          const nextLevel = currentLevel + 1;
          const cost = config._costMultiplier ? nextLevel * config._costMultiplier : typeof config.costPerLevel === "function" ? config.costPerLevel(nextLevel) : config.costPerLevel;
          validEnchants.push({ config, nextLevel, cost });
        }
        if (validEnchants.length === 0) {
          player.sendMessage("\xA7cNo available enchantments for this item (or maxed out).");
          return;
        }
        const enchForm = new ActionFormData3().title("Select Enchantment").body(`\xA77Item: ${chosen.item.typeId.split(":")[1]}
\xA77Available Enchants:`);
        validEnchants.forEach(({ config, nextLevel, cost }) => {
          enchForm.button(`\xA7d${config.name} ${nextLevel}
\xA72Cost: ${cost} levels`);
        });
        const enchResp = await enchForm.show(player);
        if (enchResp.canceled)
          return;
        const selected = validEnchants[enchResp.selection];
        if (player.getGameMode() !== GameMode5.Creative && player.level < selected.cost) {
          player.sendMessage("\xA7cNot enough experience levels!");
          return;
        }
        const applyData = {
          enchantId: selected.config.id,
          level: selected.nextLevel,
          cost: selected.cost,
          slot: chosen.slot,
          itemTypeId: chosen.item.typeId
        };
        player.runCommand(`scriptevent mirage:apply_enchant ${JSON.stringify(applyData)}`);
      } catch (e) {
      }
    });
  }
  /**
   * Returns true if the item can receive at least one registered enchant.
   */
  hasAnyApplicableEnchant(item, player, customRegistry = null) {
    const currentEnchants = this.getEnchantments(item);
    const reg = customRegistry || this.registry;
    for (const [id, config] of reg) {
      const isCompatible = config.appliesTo.some((type) => item.typeId.includes(type));
      if (!isCompatible)
        continue;
      const currentLevel = currentEnchants[id] || 0;
      if (currentLevel < config.maxLevel || player?.getGameMode() === GameMode5.Creative)
        return true;
    }
    return false;
  }
  applyEnchantmentTransaction(player, itemStack, selection) {
    const { config, nextLevel, cost } = selection;
    if (player.level < cost && player.getGameMode() !== GameMode5.Creative) {
      player.sendMessage(`\xA7cNot enough XP! Need ${cost} levels.`);
      player.playSound("note.bass");
      return;
    }
    const newItem = this.applyEnchantment(itemStack, config.id, nextLevel);
    const equippable = player.getComponent("minecraft:equippable");
    equippable.setEquipment("Mainhand", newItem);
    if (player.getGameMode() !== GameMode5.Creative) {
      player.addLevels(-cost);
    }
    player.dimension.playSound("random.levelup", player.location);
    player.sendMessage(`\xA7aEnchanted with ${config.name} ${this.toRoman(nextLevel)}!`);
  }
  // --- Anvil UI ---
  async openAnvilBookApplyUI(player, bookStack, enchantId) {
    const config = this.registry.get(enchantId);
    if (!config)
      return;
    const inventory = player.getComponent("minecraft:inventory").container;
    const validTargets = [];
    for (let i3 = 0; i3 < inventory.size; i3++) {
      const item = inventory.getItem(i3);
      if (!item)
        continue;
      const isCompatible = config.appliesTo.some((type) => item.typeId.includes(type));
      const currentEnchants = this.getEnchantments(item);
      const currentLevel = currentEnchants[enchantId] || 0;
      if (isCompatible && (currentLevel < config.maxLevel || player.getGameMode() === GameMode5.Creative)) {
        validTargets.push({
          slot: i3,
          item,
          nextLevel: currentLevel + 1,
          cost: typeof config.costPerLevel === "function" ? config.costPerLevel(currentLevel + 1) : config.costPerLevel
        });
      }
    }
    if (validTargets.length === 0) {
      player.sendMessage(`\xA7cNo compatible items for ${config.name} found in your inventory.`);
      return;
    }
    const form = new ActionFormData3().title(`Combine: ${config.name}`).body(`\xA77Select an item to apply the enchantment to:`);
    validTargets.forEach((t) => {
      const color = player.level >= t.cost ? "\xA72" : "\xA7c";
      const itemName = t.item.nameTag || t.item.typeId.split(":")[1];
      form.button(`${itemName} (Slot ${t.slot})
${color}Cost: ${t.cost} Lvl`);
    });
    const response = await form.show(player);
    if (response.canceled)
      return;
    const selection = validTargets[response.selection];
    const currentInvItem = inventory.getItem(selection.slot);
    const currentHandItem = player.getComponent("minecraft:equippable").getEquipment("Mainhand");
    if (!currentHandItem || currentHandItem.typeId !== bookStack.typeId || !currentInvItem || currentInvItem.typeId !== selection.item.typeId) {
      player.sendMessage("\xA7cInventory changed. Transaction cancelled.");
      return;
    }
    if (player.level < selection.cost && player.getGameMode() !== GameMode5.Creative) {
      player.sendMessage(`\xA7cNot enough XP! Need ${selection.cost} levels.`);
      player.playSound("note.bass");
      return;
    }
    const newItem = this.applyEnchantment(currentInvItem, config.id, selection.nextLevel);
    inventory.setItem(selection.slot, newItem);
    if (currentHandItem.amount > 1) {
      currentHandItem.amount--;
      player.getComponent("minecraft:equippable").setEquipment("Mainhand", currentHandItem);
    } else {
      player.getComponent("minecraft:equippable").setEquipment("Mainhand");
    }
    if (player.getGameMode() !== GameMode5.Creative) {
      player.addLevels(-selection.cost);
    }
    player.playSound("random.anvil_use");
    player.dimension.spawnParticle("minecraft:villager_happy", player.location);
    player.sendMessage(`\xA7aSuccessfully combined ${config.name} with your item!`);
  }
  // --- Helper Methods ---
  applyEnchantment(itemStack, id, level) {
    const config = this.registry.get(id);
    if (!config)
      return itemStack;
    const enchants = this.getEnchantments(itemStack);
    enchants[id] = level;
    itemStack.setDynamicProperty("mirage:enchants", JSON.stringify(enchants));
    const currentLore = itemStack.getLore() || [];
    const newLoreLine = `\xA77${config.name} ${this.toRoman(level)}`;
    const cleanLore = currentLore.filter((line) => !line.includes(`\xA77${config.name}`));
    cleanLore.unshift(newLoreLine);
    itemStack.setLore(cleanLore);
    this.updateGlint(itemStack);
    return itemStack;
  }
  /**
   * Toggles the dummy glint based on context.
   */
  updateGlint(itemStack, shouldHaveGlint = true) {
    const enchantable = itemStack.getComponent("minecraft:enchantable");
    if (!enchantable)
      return;
    const hasDummy = itemStack.getDynamicProperty("mirage:dummy_glint");
    const currentVanillas = enchantable.getEnchantments();
    if (shouldHaveGlint) {
      if (currentVanillas.length === 0) {
        try {
          enchantable.addEnchantment({ type: "unbreaking", level: 0 });
          itemStack.setDynamicProperty("mirage:dummy_glint", true);
        } catch (e) {
          try {
            enchantable.addEnchantment({ type: "unbreaking", level: 1 });
            itemStack.setDynamicProperty("mirage:dummy_glint", true);
          } catch (e2) {
          }
        }
      }
    } else {
      if (hasDummy) {
        const unbreaking = enchantable.getEnchantment("unbreaking");
        if (unbreaking && currentVanillas.length === 1) {
          enchantable.removeAllEnchantments();
          itemStack.setDynamicProperty("mirage:dummy_glint", void 0);
        }
      }
    }
  }
  /**
   * Scans players to toggle glint state.
   */
  manageVisuals() {
    for (const player of world36.getAllPlayers()) {
      const cursorComp = player.getComponent("minecraft:cursor_inventory");
      if (cursorComp && cursorComp.item) {
        const item = cursorComp.item;
        if (this.hasCustomEnchants(item) && item.getDynamicProperty("mirage:dummy_glint")) {
          this.updateGlint(item, false);
          cursorComp.item = item;
        }
      }
      const invComp = player.getComponent("minecraft:inventory");
      if (invComp && invComp.container) {
        const container = invComp.container;
        for (let i3 = 0; i3 < container.size; i3++) {
          const item = container.getItem(i3);
          if (item && this.hasCustomEnchants(item) && !item.getDynamicProperty("mirage:dummy_glint")) {
            this.updateGlint(item, true);
            if (item.getDynamicProperty("mirage:dummy_glint")) {
              container.setItem(i3, item);
            }
          }
        }
      }
      const equipComp = player.getComponent("minecraft:equippable");
      if (equipComp) {
        const slots = ["Mainhand", "Offhand", "Head", "Chest", "Legs", "Feet"];
        for (const slot of slots) {
          const item = equipComp.getEquipment(slot);
          if (item && this.hasCustomEnchants(item) && !item.getDynamicProperty("mirage:dummy_glint")) {
            this.updateGlint(item, true);
            if (item.getDynamicProperty("mirage:dummy_glint")) {
              equipComp.setEquipment(slot, item);
            }
          }
        }
      }
    }
  }
  hasCustomEnchants(item) {
    return !!item.getDynamicProperty("mirage:enchants");
  }
  getEnchantments(itemStack) {
    if (!itemStack)
      return {};
    const data = itemStack.getDynamicProperty("mirage:enchants");
    if (!data)
      return {};
    try {
      return JSON.parse(data);
    } catch (e) {
      return {};
    }
  }
  toRoman(num4) {
    const roman = { M: 1e3, CM: 900, D: 500, CD: 400, C: 100, XC: 90, L: 50, XL: 40, X: 10, IX: 9, V: 5, IV: 4, I: 1 };
    let str = "";
    for (let i3 of Object.keys(roman)) {
      let q = Math.floor(num4 / roman[i3]);
      num4 -= q * roman[i3];
      str += i3.repeat(q);
    }
    return str;
  }
};
var enchantmentManager = new EnchantmentManager();

// src/systems/witherShotEnchantment.js
enchantmentManager.register("decayed:wither_shot", {
  name: "Wither Shot",
  appliesTo: ["bow"],
  maxLevel: 1
});
world37.afterEvents.entitySpawn.subscribe((ev) => {
  const { entity } = ev;
  if (entity.typeId === "minecraft:arrow") {
    const players = entity.dimension.getPlayers({ location: entity.location, maxDistance: 3 });
    if (players.length > 0) {
      const player = players[0];
      try {
        const equippable = player.getComponent("minecraft:equippable");
        const mainHand = equippable?.getEquipment("Mainhand");
        if (mainHand && mainHand.typeId.includes("bow")) {
          const enchants = enchantmentManager.getEnchantments(mainHand);
          if (enchants["decayed:wither_shot"]) {
            entity.addTag("wither_shot");
          }
        }
      } catch (e) {
      }
    }
  }
});
function handleWitherShotImpact(projectile, source) {
  if (!projectile.isValid) return;
  if (!projectile.hasTag("wither_shot")) return;
  const dim = projectile.dimension;
  const loc = projectile.location;
  try {
    dim.playSound("random.explode", loc);
    try {
      dim.spawnParticle("decayed:skull_smoke", loc);
    } catch (e) {
    }
    try {
      dim.spawnParticle("decayed:explosion_flash", loc);
    } catch (e) {
    }
    try {
      dim.spawnParticle("decayed:fire_fog", loc);
    } catch (e) {
    }
    try {
      dim.spawnParticle("decayed:explosion_sparks", loc);
    } catch (e) {
    }
    try {
      dim.spawnParticle("decayed:falling_sparks", loc);
    } catch (e) {
    }
    try {
      dim.spawnParticle("decayed:skull_explosion", loc);
    } catch (e) {
    }
    dim.createExplosion(loc, 1.5, {
      causesFire: true,
      breaksBlocks: true,
      source
    });
    const nearby = dim.getEntities({ location: loc, maxDistance: 3.5 });
    for (const entity of nearby) {
      if (entity.id !== source?.id) {
        try {
          entity.addEffect("wither", 60, { amplifier: 1 });
        } catch (e) {
        }
      }
    }
  } catch (e) {
  }
}
world37.afterEvents.projectileHitBlock.subscribe((ev) => {
  handleWitherShotImpact(ev.projectile, ev.source);
});
world37.afterEvents.projectileHitEntity.subscribe((ev) => {
  handleWitherShotImpact(ev.projectile, ev.source);
});

// src/respawn.ts
import { system as system47 } from "@minecraft/server";
async function fixStormDistance(player, dimension, shouldRespawn) {
  const stormSevereds = dimension.getEntities({ type: "minecraft:ender_dragon", families: ["wither_storm_body"] }).filter((e) => {
    const variant3 = e.getComponent("minecraft:variant")?.value ?? 0;
    return [14, 15].includes(variant3);
  });
  const storms2 = dimension.getEntities({ type: "minecraft:ender_dragon", families: ["main_wither_storm"] });
  const camera = player.camera;
  if (!storms2[0]) return;
  for (const entity of stormSevereds) {
    entity.kill();
    entity.remove();
  }
  const preLength = storms2.length;
  let length = 0;
  for (const entity of storms2) {
    const { location } = entity;
    length++;
    if (!!shouldRespawn) {
      const isProcActive = entity.hasComponent("minecraft:is_stunned");
      const procScaleX = entity.getProperty("decayed:proc_scale_x"), procScaleY = entity.getProperty("decayed:proc_scale_y"), procScaleZ = entity.getProperty("decayed:proc_scale_z");
      const skinId = entity.getComponent("minecraft:skin_id")?.value;
      const variant3 = entity.getComponent("minecraft:variant")?.value ?? 1;
      const markVariant = entity.getComponent("minecraft:mark_variant")?.value ?? 0;
      const newStorm = entity.dimension.spawnEntity("minecraft:ender_dragon", location);
      entity.kill();
      entity.remove();
      const eventId = skinId === 1 ? "wither_storm_entity_respawn" : skinId === 2 ? "play_dead" : "devour_phase1";
      newStorm.triggerEvent(`decayed:${eventId}`);
      let newEventId = "decayed:phase" + ((variant3 - 1) / 10 + 4 + (variant3 > 6 ? 0.4 : 0));
      if (variant3 !== 1 && variant3 < 13) {
        newStorm.triggerEvent(newEventId);
      }
      if (variant3 > 16) {
        newEventId = "decayed:respawn_devour_phase" + (variant3 - 15);
        newStorm.triggerEvent(newEventId);
      }
      newStorm.triggerEvent(`devour:debris_vortex_level${markVariant}`);
      if (isProcActive) {
        newStorm.triggerEvent("decayed:procedural_evolve_on");
        newStorm.setProperty("decayed:proc_scale_x", procScaleX);
        newStorm.setProperty("decayed:proc_scale_y", procScaleY);
        newStorm.setProperty("decayed:proc_scale_z", procScaleZ);
      }
      await system47.waitTicks(3);
    }
    camera.setCamera("minecraft:free", { location });
    if (preLength === length) {
      let i3 = 0;
      const tick3 = system47.runInterval(() => {
        camera.clear();
        if (i3 > 40) system47.clearRun(tick3);
        i3++;
      }, 1);
    } else {
      await system47.waitTicks(1);
      continue;
    }
  }
}

// src/main.js
import { system as system48, world as world38 } from "@minecraft/server";
var TICK_MS = 50;
var THRESHOLD_MS = 20;
var BAD_TICKS = 2;
var COOLDOWN_TICKS = 1120;
var CMD2 = "function lag";
var last2 = Date.now();
var streak = 0;
var cd = 0;
system48.runInterval(async () => {
  const now = Date.now();
  const drift = now - last2 - TICK_MS;
  last2 = now;
  if (cd) {
    cd--;
    return;
  }
  if (drift >= THRESHOLD_MS) {
    if (++streak < BAD_TICKS) return;
  } else {
    streak = 0;
    return;
  }
  streak = 0;
  cd = COOLDOWN_TICKS;
  try {
    await world38.getDimension("overworld").runCommand(CMD2);
  } catch {
  }
}, 1);
world38.afterEvents.playerSpawn.subscribe(({ player, initialSpawn }) => {
  if (!initialSpawn) return;
  fixStormDistance(player, player.dimension, true);
  system48.runTimeout(() => {
    console.info("Main.js systems loaded successfully");
  }, 60);
});
world38.afterEvents.playerDimensionChange.subscribe(
  ({ player, toDimension }) => fixStormDistance(player, toDimension)
);
system48.afterEvents.scriptEventReceive.subscribe(({ sourceEntity, id }) => {
  if (!sourceEntity || id !== "test:playerjoin") return;
  fixStormDistance(sourceEntity, sourceEntity.dimension, true);
});
function messagePlayers(msg) {
  for (const player of world38.getPlayers()) {
    player.sendMessage(`\xA75[Endertown]\xA7f ${msg}`);
  }
}
var overworld3;
system48.run(() => {
  overworld3 = world38.getDimension("overworld");
});
var BASE_POS = { x: 0, y: 45, z: 0 };
var TICK_RADIUS = 4;
var MAX_TICKING_AREAS = 6;
var TP_POS = { x: 238, y: 65, z: -290 };
var STEP_DELAY_TICKS = 20;
var RETRY_INTERVAL_TICKS = 20 * 30;
var POST_TICKING_DELAY = 40;
var STRUCTURE_POINTS = [
  [0, 0],
  [0, -64],
  [0, -128],
  [0, -192],
  [0, -256],
  [0, -294],
  [64, 0],
  [64, -64],
  [64, -128],
  [64, -192],
  [64, -256],
  [64, -294],
  [128, 0],
  [128, -64],
  [128, -128],
  [128, -192],
  [128, -256],
  [129, -294],
  [192, 0],
  [192, -64],
  [192, -128],
  [192, -192],
  [192, -256],
  [192, -294],
  [256, 0],
  [256, -64],
  [256, -128],
  [256, -192],
  [256, -256],
  [256, -294],
  [320, 0],
  [320, 64],
  [320, -128],
  [320, -192],
  [320, -256],
  [320, -294]
];
var activeTickingAreas = [];
var stepIndex = 0;
var setupRunning = false;
var retryHandle = null;
function debug(msg) {
  console.info(`[Endertown] ${msg}`);
}
function triggerExists() {
  return overworld3.getEntities({ type: "misc:endertown_trigger" }).length > 0;
}
function isEndertownGenerated() {
  return world38.getDynamicProperty("endertown_generated") === true;
}
function markEndertownGenerated() {
  world38.setDynamicProperty("endertown_generated", true);
}
function wasCleanupDone() {
  return world38.getDynamicProperty("endertown_cleanup_done") === true;
}
function markCleanupDone() {
  world38.setDynamicProperty("endertown_cleanup_done", true);
}
function isFullyLoaded() {
  return isEndertownGenerated() || triggerExists();
}
function hasPlayersTeleported() {
  return world38.getDynamicProperty("endertown_players_teleported") === true;
}
function teleportPlayers() {
  const players = world38.getPlayers();
  if (players.length === 0) return;
  for (const player of players) {
    player.teleport(TP_POS, { dimension: overworld3 });
  }
  world38.setDynamicProperty("endertown_players_teleported", true);
  debug("Players teleported to Endertown");
}
function addTickingArea(name, x, y, z) {
  overworld3.runCommand(
    `tickingarea add circle ${x} ${y} ${z} ${TICK_RADIUS} ${name}`
  );
  activeTickingAreas.push(name);
  debug(`Ticking area '${name}' created at ${x} ${y} ${z}`);
  if (activeTickingAreas.length > MAX_TICKING_AREAS) {
    const old = activeTickingAreas.shift();
    overworld3.runCommand(`tickingarea remove ${old}`);
    debug(`Old ticking area '${old}' removed`);
  }
}
function processNextPoint() {
  if (stepIndex >= STRUCTURE_POINTS.length) {
    debug("All ticking areas processed");
    return;
  }
  const [dx, dz] = STRUCTURE_POINTS[stepIndex];
  addTickingArea(
    `endertown_${stepIndex}`,
    BASE_POS.x + dx,
    BASE_POS.y,
    BASE_POS.z + dz
  );
  stepIndex++;
  system48.runTimeout(processNextPoint, STEP_DELAY_TICKS);
}
function trySetup() {
  if (setupRunning || isEndertownGenerated()) return;
  setupRunning = true;
  debug("Attempting Endertown setup...");
  messagePlayers("generating... Please wait.");
  overworld3.runCommand(
    `tickingarea add circle ${BASE_POS.x} ${BASE_POS.y} ${BASE_POS.z} ${TICK_RADIUS} endertown_init`
  );
  system48.runTimeout(() => {
    if (!triggerExists()) {
      overworld3.runCommand(
        `summon misc:endertown_trigger ${BASE_POS.x} ${BASE_POS.y} ${BASE_POS.z}`
      );
      debug("Endertown trigger summoned");
    }
    processNextPoint();
    markEndertownGenerated();
    setupRunning = false;
  }, POST_TICKING_DELAY);
}
retryHandle = system48.runInterval(() => {
  if (isFullyLoaded()) {
    if (!hasPlayersTeleported()) {
      messagePlayers("fully loaded! Teleporting to the entrance...");
      teleportPlayers();
    }
    if (!wasCleanupDone()) {
      overworld3.runCommand("tickingarea remove_all");
      markCleanupDone();
      debug("All ticking areas removed (one-time cleanup)");
    }
    system48.clearRun(retryHandle);
    debug("Endertown ready. Retry loop stopped.");
    return;
  }
  trySetup();
}, RETRY_INTERVAL_TICKS);
