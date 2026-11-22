import {BlockPermutation,system,world} from "@minecraft/server";
import type {Block,Entity,Player} from "@minecraft/server";
import {Config} from "../customComponents/config.js";
import {countRuntimeOperation,profileCallback} from "../core/RuntimePerformance.js";
import {gameplayTick} from "../core/GameplayClock.js";
import {scheduleInterval} from "../core/Scheduler.js";
import {reportCaughtError} from "../core/diagnostics.js";
import {convertWitheredMob} from "../biology/mobs.js";
import {convertWitheredHuman} from "../biology/humans.js";
import {canSickenMob,sicknessEnabled} from "../biology/sickness.js";
import {sicknessMobTypes} from "../biology/rules.js";
import {connectedBlocks} from "../content/connectedBlocks.js";
import {DecadenceFleshVeins,FLESH_VEINS,VEIN_OFFSETS,veinAdvance,veinMask,veinOffset,veinStates,veinSupport} from "./fleshVeins.js";
import type {VeinEnvironment} from "./fleshVeins.js";
import {emitDecadenceParticle} from "./surfaceHazards.js";
import {planDecadenceConversion} from "./conversion.js";
import {DECADENCE_CORRUPTED_IDS,DECADENCE_NATURAL_SOURCE_IDS} from "./palette.js";
import {distanceSquared} from "./network.js";
import type {Position} from "./network.js";
import {microOwnership} from "./microOwnership.js";
type Zone = {
  id: number;
  dimension: string;
  origin: Position;
  cells: Position[];
  cursor: number;
  next: number;
};
const KEY = "decayed:micro_colonies_v1",
  DOSE = "decayed:spore_exposure",
  zones = new Map<number, Zone>(),
  workers = new Map<number, DecadenceFleshVeins>(),
  mobs = new Map<string, { entity: Entity; last: number }>(),
  shedAt = new WeakMap<Player, number>(),
  matureZones = new Set<number>();
let loading = false,
  loaded = false,
  blocked = false,
  active = false,
  zoneCursor = 0,
  mobCursor = 0,
  saveAt = 0,
  dirty = false,
  reads = 0,
  writes = 0;
const metrics = {
  seeds: 0,
  rejectedSeeds: 0,
  veins: 0,
  terrain: 0,
  exposureSamples: 0,
  transformed: 0,
  reads: 0,
  writes: 0,
  unavailable: 0,
};
const setting = (key: string, fallback: number, min: number, max: number) => {
  const n = Config.get("sickness." + key, fallback);
  return typeof n === "number" && Number.isInteger(n) && n >= min && n <= max ? n : fallback;
};
const radius = () => setting("micro_radius", 6, 2, 8),
  area = () => setting("micro_max_cells", 32, 8, 64),
  maximum = () => setting("micro_max_colonies", 16, 1, 16),
  growth = () => setting("micro_growth_ticks", 200, 100, 2400),
  exposure = () => setting("spore_exposure_ticks", 3600, 1200, 24000);
const enabled = () => sicknessEnabled() && Config.get("sickness.micro_colonies", true) === true && !blocked;
const point = (p: unknown): p is Position =>
  !!p &&
  ["x", "y", "z"].every((k) => Number.isSafeInteger((p as Record<string, unknown>)[k])) &&
  Math.abs((p as Position).x) <= 30000000 &&
  Math.abs((p as Position).z) <= 30000000 &&
  (p as Position).y >= -2048 &&
  (p as Position).y < 2048;
const save = () => {
  const text = JSON.stringify({ version: 1, zones: [...zones.values()] });
  if (text.length > 24000) throw Error("Micro-colony save limit exceeded");
  world.setDynamicProperty(KEY, text);
  dirty = false;
  saveAt = gameplayTick() + 200;
};
const block = (dimension: string, pos: Position): Block | undefined => {
  if (reads >= 96) return;
  reads++;
  metrics.reads++;
  const d = world.getDimension(dimension);
  if (pos.y < d.heightRange.min || pos.y >= d.heightRange.max || !d.isChunkLoaded(pos)) {
    metrics.unavailable++;
    return;
  }
  countRuntimeOperation("blockQueries");
  return d.getBlock(pos);
};
const removeCell = (zone: Zone, pos: Position) => {
  zone.cells = zone.cells.filter((p) => distanceSquared(p, pos) !== 0);
  microOwnership.release(zone.dimension, pos);
  matureZones.delete(zone.id);
  dirty = true;
};
const environment: VeinEnvironment = {
  valid: (id) => enabled() && zones.has(id),
  retain: () => true,
  read: (dimension, pos) => {
    const b = block(dimension, pos);
    if (!b) return "defer";
    const owner = microOwnership.get(dimension, pos);
    return {
      type: b.typeId,
      mask: b.typeId === FLESH_VEINS ? veinMask(b.permutation.getAllStates()) : 0,
      solid: veinSupport(b),
      corrupted: DECADENCE_CORRUPTED_IDS.has(b.typeId),
      terrain: DECADENCE_NATURAL_SOURCE_IDS.has(b.typeId),
      owner: owner?.owner,
    };
  },
  write: (dimension, pos, id, mask, type, style) => {
    const zone = zones.get(id);
    if (!zone || dimension !== zone.dimension || distanceSquared(pos, zone.origin) > radius() ** 2)
      return "blocked";
    if (writes >= 1 || !microOwnership.canClaim(dimension, pos)) return "defer";
    const b = block(dimension, pos);
    if (!b) return "defer";
    const previous = microOwnership.get(dimension, pos);
    if (
      (previous && previous.owner !== id) ||
      (!previous && !b.isAir) ||
      (previous && b.typeId !== FLESH_VEINS)
    )
      return "blocked";
    if (!mask) {
      if (previous) {
        b.setType("minecraft:air");
        removeCell(zone, pos);
        writes++;
        metrics.writes++;
        connectedBlocks.changed(dimension, pos);
      }
      return "placed";
    }
    if (type !== FLESH_VEINS || (!previous && zone.cells.length >= area())) return "blocked";
    const original = b.permutation;
    try {
      const permutation = BlockPermutation.resolve(FLESH_VEINS, {
        ...veinStates(mask),
        "minecraft:block_face": "up",
        "decayed:variant": id % 5,
        "decayed:style": style ?? 8,
      });
      if (!previous && !microOwnership.claim(dimension, pos, id, FLESH_VEINS, 3)) return "defer";
      b.setPermutation(permutation);
      if (!previous) zone.cells.push({ ...pos });
      writes++;
      metrics.writes++;
      metrics.veins++;
      dirty = true;
      connectedBlocks.changed(dimension, pos);
      return "placed";
    } catch (error) {
      if (!previous) microOwnership.release(dimension, pos);
      try {
        b.setPermutation(original);
      } catch (rollback) {
        blocked = true;
        reportCaughtError("microColonies", "restore failed vein placement", rollback);
      }
      throw error;
    }
  },
};
const worker = (zone: Zone) => {
  let current = workers.get(zone.id);
  if (!current) {
    current = new DecadenceFleshVeins();
    workers.set(zone.id, current);
    const roots = zone.cells.length ? zone.cells : [zone.origin];
    for (const p of roots) {
      const cell = environment.read(zone.dimension, p);
      if (typeof cell === "string") continue;
      for (let face = 0; face < 6; face++)
        if (cell.mask & (1 << face))
          current.seed(zone.dimension, veinOffset(p, face), zone.id, FLESH_VEINS, face, true, true);
    }
  }
  current.setTick(gameplayTick());
  return current;
};
const initialize = () => {
  if (!loading) {
    microOwnership.beginLoad();
    loading = true;
  }
  if (!microOwnership.loadStep()) return;
  const raw = world.getDynamicProperty(KEY);
  if (raw !== undefined) {
    if (typeof raw !== "string" || raw.length > 24000) throw Error("Malformed micro-colony storage");
    const saved = JSON.parse(raw);
    if (saved.version !== 1 || !Array.isArray(saved.zones) || saved.zones.length > 16)
      throw Error("Malformed micro-colony registry");
    for (const z of saved.zones) {
      if (
        !Number.isSafeInteger(z.id) ||
        z.id < 1 ||
        zones.has(z.id) ||
        typeof z.dimension !== "string" ||
        !point(z.origin) ||
        !Array.isArray(z.cells) ||
        z.cells.length > 64 ||
        !z.cells.every(point) ||
        !Number.isFinite(z.next) ||
        !Number.isSafeInteger(z.cursor) ||
        z.cursor < 0
      )
        throw Error("Malformed micro-colony record");
      const owner = microOwnership.registrations.get(z.id);
      if (!owner || owner.dimension !== z.dimension || distanceSquared(owner.origin, z.origin) !== 0)
        throw Error("Micro-colony ownership mismatch");
      zones.set(z.id, z);
    }
  }
  if (microOwnership.registrations.size > 16) throw Error("Micro-colony owner limit exceeded");
  for (const id of microOwnership.owners.keys())
    if (!microOwnership.registrations.has(id)) throw Error("Micro-colony cells have no registered owner");
  for (const [id, owner] of microOwnership.registrations) {
    if ((microOwnership.counts.get(id) ?? 0) > 64) throw Error("Micro-colony cell limit exceeded");
    const owned = microOwnership.cells(id);
    if (
      owned.some((cell) => cell.dimension !== owner.dimension || distanceSquared(cell.pos, owner.origin) > 64)
    )
      throw Error("Micro-colony cells exceed their registered bounds");
    const cells = owned.map((cell) => cell.pos),
      zone = zones.get(id);
    if (zone) zone.cells = cells;
    else if (cells.length) {
      zones.set(id, { ...owner, cells, cursor: 0, next: gameplayTick() + growth() });
      dirty = true;
    } else microOwnership.retireOwner(id);
  }
  loaded = true;
};
export const shedSicknessVein = (player: Player): boolean => {
  if (
    !loaded ||
    !enabled() ||
    !player.isValid ||
    (shedAt.get(player) ?? 0) > gameplayTick() ||
    zones.size >= maximum() ||
    !world.gameRules.mobGriefing
  )
    return false;
  shedAt.set(player, gameplayTick() + 1200);
  const location = player.location,
    dimension = player.dimension.id,
    origin = { x: Math.floor(location.x), y: Math.floor(location.y), z: Math.floor(location.z) };
  if (
    [...zones.values()].some(
      (z) => z.dimension === dimension && distanceSquared(z.origin, origin) < (radius() * 2 + 2) ** 2,
    )
  ) {
    metrics.rejectedSeeds++;
    return false;
  }
  reads = writes = 0;
  for (const offset of [
    { x: 0, y: 0, z: 0 },
    { x: 1, y: 0, z: 0 },
    { x: -1, y: 0, z: 0 },
    { x: 0, y: 0, z: 1 },
    { x: 0, y: 0, z: -1 },
    { x: 0, y: -1, z: 0 },
  ]) {
    const p = { x: origin.x + offset.x, y: origin.y + offset.y, z: origin.z + offset.z },
      air = block(dimension, p);
    if (!air?.isAir) continue;
    for (let face = 0; face < 6; face++) {
      const support = veinOffset(p, face),
        b = block(dimension, support);
      if (!b || !veinSupport(b) || !DECADENCE_NATURAL_SOURCE_IDS.has(b.typeId)) continue;
      const id = microOwnership.nextOwner,
        zone: Zone = { id, dimension, origin: p, cells: [], cursor: 0, next: gameplayTick() + growth() };
      microOwnership.registerOwner({ id, dimension, origin: p });
      zones.set(id, zone);
      save();
      const current = new DecadenceFleshVeins();
      workers.set(id, current);
      current.seed(dimension, support, id, FLESH_VEINS, face, true, true);
      current.step(environment, 1, "growth");
      if (zone.cells.length) {
        microOwnership.flush();
        save();
        metrics.seeds++;
        return true;
      }
      zones.delete(id);
      workers.delete(id);
      microOwnership.retireOwner(id);
      save();
      return false;
    }
  }
  metrics.rejectedSeeds++;
  return false;
};
const eligible = (e: Entity) =>
  e.isValid &&
  e.typeId !== "minecraft:player" &&
  (e.getComponent("minecraft:health")?.currentValue ?? 0) > 0 &&
  (sicknessMobTypes.has(e.typeId) || e.typeId === "decayed:endertown_human") &&
  canSickenMob(e) &&
  Number(e.getDynamicProperty("decayed:sickness_immunity") ?? 0) <= gameplayTick();
const enroll = (entity: Entity) => {
  if (!eligible(entity) || mobs.has(entity.id)) return;
  if (mobs.size >= 256) mobs.delete(mobs.keys().next().value!);
  mobs.set(entity.id, { entity, last: gameplayTick() });
};
const mature = (zone: Zone): boolean => {
  let count = 0;
  for (const p of zone.cells) {
    if (microOwnership.get(zone.dimension, p)?.kind !== 3) continue;
    const b = block(zone.dimension, p);
    if (!b || b.typeId !== FLESH_VEINS) continue;
    const mask = veinMask(b.permutation.getAllStates());
    for (let face = 0; face < 6; face++)
      if (mask & (1 << face)) {
        const support = block(zone.dimension, veinOffset(p, face));
        if (support && veinSupport(support)) {
          count++;
          break;
        }
      }
    if (count >= 5) return true;
  }
  return false;
};
world.afterEvents.playerBreakBlock.subscribe(
  profileCallback("microColonies/broken-surface", ({ block: b }) => {
    for (const zone of zones.values())
      if (
        zone.dimension === b.dimension.id &&
        distanceSquared(zone.origin, b.location) <= (radius() + 2) ** 2
      )
        matureZones.delete(zone.id);
  }),
);
for (const event of [world.afterEvents.entitySpawn, world.afterEvents.entityLoad])
  event.subscribe(
    profileCallback("microColonies/enroll", ({ entity }) => {
      try {
        if (loaded && zones.size) enroll(entity);
      } catch (error) {
        reportCaughtError("microColonies", "enroll eligible mob", error, { cooldownTicks: 100 });
      }
    }),
  );
const convertTerrain = (zone: Zone) => {
  if (writes || zone.cells.length < 5 || zone.cells.length >= area()) return;
  const layer = zone.cells[zone.cursor++ % zone.cells.length],
    cell = environment.read(zone.dimension, layer);
  if (typeof cell === "string" || cell.type !== FLESH_VEINS) return;
  for (let face = 0; face < 6; face++)
    if (cell.mask & (1 << face)) {
      const p = veinOffset(layer, face),
        b = block(zone.dimension, p);
      if (
        !b ||
        distanceSquared(p, zone.origin) > radius() ** 2 ||
        microOwnership.get(zone.dimension, p) ||
        !veinSupport(b) ||
        veinAdvance(p, zone.id, (q) => environment.read(zone.dimension, q)) !== true
      )
        continue;
      const plan = planDecadenceConversion(b.typeId, b.permutation.getAllStates(), b.isWaterlogged, {
        pos: p,
        seed: zone.id,
      });
      if (!plan) continue;
      const original = b.permutation;
      try {
        if (!microOwnership.claim(zone.dimension, p, zone.id, plan.type, 0)) return;
        b.setPermutation(BlockPermutation.resolve(plan.type, plan.states));
        zone.cells.push(p);
        writes++;
        metrics.writes++;
        metrics.terrain++;
        dirty = true;
        connectedBlocks.changed(zone.dimension, p);
        emitDecadenceParticle(
          world.getDimension(zone.dimension),
          { x: p.x + 0.5, y: p.y + 0.5, z: p.z + 0.5 },
          "decayed:block_decay",
        );
        return;
      } catch (error) {
        microOwnership.release(zone.dimension, p);
        try {
          b.setPermutation(original);
        } catch (rollback) {
          blocked = true;
          reportCaughtError("microColonies", "restore micro terrain", rollback);
        }
        throw error;
      }
    }
};
scheduleInterval(
  "biology/micro-colonies",
  "background",
  () => {
    try {
      if (blocked) return;
      if (!loaded) {
        initialize();
        return;
      }
      if (!enabled()) {
        active = false;
        return;
      }
      if (!active) {
        for (const entry of mobs.values()) entry.last = gameplayTick();
        active = true;
      }
      reads = writes = 0;
      const list = [...zones.values()];
      if (list.length) {
        const zone = list[zoneCursor++ % list.length],
          d = world.getDimension(zone.dimension);
        if (d.isChunkLoaded(zone.origin)) {
          if (mature(zone)) matureZones.add(zone.id);
          else matureZones.delete(zone.id);
          const p = zone.cells[zone.cursor++ % Math.max(1, zone.cells.length)];
          if (p) {
            const current = block(zone.dimension, p),
              owned = microOwnership.get(zone.dimension, p);
            if (current && owned && current.typeId !== owned.type) removeCell(zone, p);
          }
          if (!zone.cells.length) {
            zones.delete(zone.id);
            workers.delete(zone.id);
            matureZones.delete(zone.id);
            microOwnership.retireOwner(zone.id);
            dirty = true;
          } else {
            if (gameplayTick() >= zone.next && world.gameRules.mobGriefing) {
              zone.next = gameplayTick() + growth();
              if (zone.cells.length < area()) {
                worker(zone).step(environment, 1, "growth");
                convertTerrain(zone);
              } else workers.delete(zone.id);
              dirty = true;
            }
            if (matureZones.has(zone.id)) {
              countRuntimeOperation("entityQueries");
              for (const e of d.getEntities({
                location: zone.origin,
                maxDistance: radius() + 2,
                closest: 16,
                excludeTypes: ["minecraft:player"],
              }))
                enroll(e);
              if (system.currentTick % 100 === 0)
                d.spawnParticle("decayed:wither_sickness", { ...zone.origin, y: zone.origin.y + 0.5 });
            }
          }
        }
      }
      const emitting = [...zones.values()].filter(
          (z) => matureZones.has(z.id) && world.getDimension(z.dimension).isChunkLoaded(z.origin),
        ),
        tracked = [...mobs.values()];
      for (let n = 0; n < Math.min(16, tracked.length); n++) {
        const entry = tracked[mobCursor++ % tracked.length],
          e = entry.entity;
        if (!eligible(e)) {
          mobs.delete(e.id);
          continue;
        }
        const elapsed = Math.min(200, Math.max(0, gameplayTick() - entry.last));
        entry.last = gameplayTick();
        const location = e.location,
          dimension = e.dimension.id,
          inside = emitting.some(
            (z) => z.dimension === dimension && distanceSquared(z.origin, location) <= (radius() + 2) ** 2,
          ),
          raw = e.getDynamicProperty(DOSE),
          previous =
            typeof raw === "number" && Number.isFinite(raw) ? Math.max(0, Math.min(exposure(), raw)) : 0,
          dose = Math.max(0, Math.min(exposure(), previous + elapsed * (inside ? 1 : -0.5)));
        if (raw !== dose) e.setDynamicProperty(DOSE, dose);
        metrics.exposureSamples++;
        if (inside && dose >= exposure()) {
          if (e.typeId === "decayed:endertown_human") convertWitheredHuman(e, true);
          else convertWitheredMob(e, true);
          if (!e.isValid) {
            mobs.delete(e.id);
            metrics.transformed++;
          }
        }
      }
      microOwnership.flush();
      if (dirty && gameplayTick() >= saveAt) save();
    } catch (error) {
      if (!loaded) blocked = true;
      reportCaughtError("microColonies", "bounded growth and exposure", error, { cooldownTicks: 100 });
    }
  },
  20,
);
export const microColonyDiagnostics = () => ({
  loaded,
  blocked,
  zones: zones.size,
  trackedMobs: mobs.size,
  maximumColonies: maximum(),
  maximumCells: area(),
  radius: radius(),
  exposureTicks: exposure(),
  ...metrics,
  ownership: microOwnership.diagnostics(),
});
