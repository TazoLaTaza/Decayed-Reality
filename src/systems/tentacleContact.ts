import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { profileCallback } from "../core/RuntimePerformance.js";
import { stormA1CombatDisabled } from "./stormTentacleCondition.js";
import { queueStormContactExplosion,STORM_TERRAIN_EFFECTS } from "./stormTerrainExplosions.js";
import { FALLING_EXPLOSION_STATS } from "../falling_block/explosionDiagnostics.js";
import { BlockPermutation, system, world } from "@minecraft/server";
import type { Dimension, Entity, Vector3 } from "@minecraft/server";
import { cache } from "../clusters/cache.js";
import { registerTickTask } from "../ticking/TickBus.js";
import { Config } from "../customComponents/config.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { canStormDestroy, getStormBlockFilters } from "./stormBlockRules.js";
import { getTentacleActionValues, isTentacleManaged, TENTACLE_CHANNELS } from "./tentacleControl.js";
import type { TentacleChannel } from "./tentacleControl.js";
import {
  clearContactTuning,
  contactForm,
  contactPoint,
  contactProfiles,
  contactVolume,
  ownerIsAttacking,
  rotateContactVector,
} from "./tentacleContactProfiles.js";
import type { ContactProfile } from "./tentacleContactProfiles.js";

type OwnerState = { mode: number; start: number; sample: number; last: number };
type StormState = {
  owners: Map<string, OwnerState>;
  idleCursor: number;
  attackCursor: number;
  seen: number;
};
type Obstruction = {
  storm: Entity;
  owner?: TentacleChannel;
  start: Vector3;
  target: Vector3;
  expires: number;
  step: number;
};
type Frame = {
  storm: Entity;
  state: StormState;
  profiles: ContactProfile[];
  modes: number[];
};
type ContactConfig = ReturnType<typeof readConfig>;
export type ContactStats = {
  owners: number;
  attackOwners: number;
  idleOwners: number;
  probes: number;
  reads: number;
  removed: number;
  perStorm: Record<string, number>;
};
const states = new Map<string, StormState>(),
  obstructions = new Map<string, Obstruction>(),
  recent = new Map<string, number>();
type PoseContact={storm:Entity;owner:TentacleChannel;sweeps:readonly (readonly [Vector3,Vector3])[];impact?:Vector3;obstruction?:Vector3;onImpact:(point:Vector3)=>void;tick:number};
const poseContacts=new Map<string,PoseContact>();
export const clearTentaclePoseContact=(storm:Entity,owner:TentacleChannel)=>poseContacts.delete(`${storm.id}:${owner}`);
export const queueTentaclePoseContact=(storm:Entity,owner:TentacleChannel,sweeps:PoseContact["sweeps"],onImpact:PoseContact["onImpact"],impact?:Vector3,obstruction?:Vector3)=>{
 if(!storm.isValid||owner!==undefined&&/^destroyer_a[1-5]$/.test(owner)&&stormA1CombatDisabled(storm,Number(owner.slice(-1)))||!isTentacleManaged(storm,owner)||getTentacleActionValues(storm)[TENTACLE_CHANNELS.indexOf(owner)]!==1||sweeps.length>6||![...sweeps.flat(),...(impact?[impact]:[]),...(obstruction?[obstruction]:[])].every(p=>[p.x,p.y,p.z].every(Number.isFinite)))return false;
 const key=`${storm.id}:${owner}`,previous=poseContacts.get(key);if(!previous&&poseContacts.size>=8)return false;
 if(previous?.impact&&!impact&&system.currentTick-previous.tick<=2)return true;
 poseContacts.set(key,{storm,owner,sweeps,onImpact,impact,obstruction,tick:system.currentTick});return true;
};
type OwnerReport = {
  mode: string;
  offset: Vector3;
  scale: Vector3;
  samples: number;
  terrainHits: number;
  explosionsSpawned: number;
  explosionsRequested: number;
  nextDraw: number;
};
const debug = new Map<
    string,
    {
      owner?: TentacleChannel;
      until: number;
      reports: Map<TentacleChannel, OwnerReport>;
    }
  >(),
  contactExplosions = new Map<string, number>();
export const toggleContactDebug = (storm: Entity, owner?: TentacleChannel) => {
  const previous = debug.get(storm.id);
  if (
    previous &&
    previous.until > system.currentTick &&
    previous.owner === owner
  ) {
    debug.delete(storm.id);
    return false;
  }
  debug.set(storm.id, {
    owner,
    until: system.currentTick + 1200,
    reports: new Map(),
  });
  while (debug.size > 8) debug.delete(debug.keys().next().value!);
  return true;
};
export const clearContactDebug = (storm: Entity, reset = false) => {
  debug.delete(storm.id);
  if (reset) clearContactTuning(storm.id);
};
export const contactDebugReport = (storm: Entity) => {
  const entry = debug.get(storm.id);
  return entry && entry.until > system.currentTick
    ? [...entry.reports]
        .map(
          ([owner, r]) =>
            `${owner}: mode=${r.mode} offset=${JSON.stringify(r.offset)} scale=${JSON.stringify(r.scale)} samples=${r.samples} terrainHits=${r.terrainHits} explosionsRequested=${r.explosionsRequested} explosionsSpawned=${r.explosionsSpawned}; sharedEffects=${JSON.stringify(STORM_TERRAIN_EFFECTS)}; fallingEffects=${JSON.stringify(FALLING_EXPLOSION_STATS)}`,
        )
        .join("\n")
    : "Contact debug is OFF.";
};
world.beforeEvents.explosion.subscribe(profileCallback("systems/tentacleContact/event:ExplosionBeforeEventSignal",(event) => {
  const id = event.source?.id;
  if (!id || !contactExplosions.has(id)) return;
  contactExplosions.delete(id);
  try {
    const blocks = event.getImpactedBlocks();
    event.setImpactedBlocks(
      blocks
        .slice(0, 256)
        .filter((block) => canStormDestroy(block, getStormBlockFilters())),
    );
  } catch (error) {
    event.cancel = true;
    reportCaughtError(
      "systems/tentacleContact",
      "filter contact explosion",
      error,
      { cooldownTicks: 100 },
    );
  }
}));
let stormCursor = 0,
  obstructionCursor = 0,
  lastTick = -1,
  air: BlockPermutation | undefined,
  nextConfig = -1,
  config: ContactConfig;
const number = (key: string, fallback: number, min: number, max: number) => {
  const value = Number(Config.get(`tentacles.contact.${key}`, fallback));
  return Number.isFinite(value)
    ? Math.max(min, Math.min(max, value))
    : fallback;
};
const readConfig = () => ({
  enabled: Config.get<boolean>("tentacles.contact.enabled", true) !== false,
  idle: Math.floor(number("idle_probes_per_tick", 2, 0, 4)),
  attack: Math.floor(number("attack_probes_per_tick", 4, 0, 8)),
  blocks: Math.floor(number("blocks_per_tick", 24, 0, 64)),
  perStorm: Math.floor(number("blocks_per_storm", 8, 0, 16)),
  idleRadius: number("idle_radius_scale", 1, 0.25, 2),
  attackRadius: number("attack_radius_scale", 2, 0.25, 2),
  pressureScale: number("pressure_scale", 0.5, 0.1, 0.75),
  distance: number("player_distance", 256, 0, 1024),
});
const settings = () => {
  if (!config || system.currentTick >= nextConfig) {
    config = readConfig();
    nextConfig = system.currentTick + 40;
  }
  return config;
};
const distance = (a: Vector3, b: Vector3) =>
  Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const loaded = (dimension: Dimension, p: Vector3) => {
  if (p.y < dimension.heightRange.min || p.y >= dimension.heightRange.max)
    return false;
  const key = `unloaded:${dimension.id}:${Math.floor(p.x / 16)}:${Math.floor(p.z / 16)}`;
  if ((recent.get(key) ?? -1) > system.currentTick) return false;
  if (dimension.isChunkLoaded(p)) return true;
  recent.set(key, system.currentTick + 20);
  return false;
};
const nearPlayer = (storm: Entity, cutoff: number) =>
  !cutoff ||
  (cache.players ?? []).some(
    (p) =>
      p.isValid &&
      p.dimension.id === storm.dimension.id &&
      distance(p.location, storm.location) <= cutoff,
  );

export const selectContactOwner = (
  storm: Entity,
  target: Vector3,
): TentacleChannel | undefined => {
  const form = contactForm(storm);
  if (!form) return;
  const profiles = contactProfiles(form, storm.id).filter((p) => p.slot < 7&&!(/^destroyer_a[1-5]$/.test(p.owner)&&stormA1CombatDisabled(storm,Number(p.owner.slice(-1))))&&!isTentacleManaged(storm,p.owner)),
    yaw = storm.getRotation().y;
  return profiles.sort(
    (a, b) =>
      distance(
        contactPoint(storm.location, yaw, a, system.currentTick, 30, 0.65),
        target,
      ) -
      distance(
        contactPoint(storm.location, yaw, b, system.currentTick, 30, 0.65),
        target,
      ),
  )[0]?.owner;
};
export const queueTentacleObstruction = (
  storm: Entity,
  start: Vector3,
  target: Vector3,
  owner?: TentacleChannel,
): boolean => {
  if (
    ![start.x, start.y, start.z, target.x, target.y, target.z].every(
      Number.isFinite,
    )
  )
    return false;
  if (storm.typeId === "minecraft:ender_dragon" && !owner) return false;
  const key = `${storm.id}:${owner ?? "commanded"}`;
  if (obstructions.has(key) || obstructions.size >= 64) return false;
  obstructions.set(key, {
    storm,
    owner,
    start: { ...start },
    target: { ...target },
    expires: system.currentTick + 40,
    step: 0,
  });
  return true;
};
const emptyStats = (): ContactStats => ({
  owners: 0,
  attackOwners: 0,
  idleOwners: 0,
  probes: 0,
  reads: 0,
  removed: 0,
  perStorm: {},
});
export const runTentacleContact = (
  tick: number,
  pressure: number,
): ContactStats => {
  const stats = emptyStats(),
    cfg = settings();
  if (lastTick === tick) return stats;
  lastTick = tick;
  if (!cfg.enabled) {
    obstructions.clear();
    poseContacts.clear();
    return stats;
  }
  const level = Math.max(0, Math.min(3, pressure)),
    scale = level ? cfg.pressureScale ** level : 1;
  const blockLimit = Math.floor(cfg.blocks * scale),
    stormLimit = Math.min(cfg.perStorm, blockLimit),
    attackLimit = Math.max(cfg.attack ? 1 : 0, Math.floor(cfg.attack * scale));
  const idleLimit = level >= 2 ? 0 : Math.floor(cfg.idle * scale),
    probeLimit = 12,
    readLimit = 96,
    filters = getStormBlockFilters();
  if (!blockLimit || !stormLimit) return stats;
  const perStormProbes = new Map<string, number>();
  let effects = 0,
    particles = 0;
  const effectLimit = Math.max(1, Math.floor(4 * scale));
  const marker = (
    storm: Entity,
    owner: TentacleChannel | undefined,
    id: string,
    point: Vector3,
  ) => {
    const entry = debug.get(storm.id);
    if (
      !entry ||
      entry.until <= tick ||
      (entry.owner && entry.owner !== owner) ||
      particles >= 64 ||
      !loaded(storm.dimension, point)
    )
      return;
    particles++;
    try {
      storm.dimension.spawnParticle(id, point);
    } catch (error) {
      reportCaughtError(
        "systems/tentacleContact",
        "draw contact debug",
        error,
        { cooldownTicks: 100 },
      );
    }
  };
  const canProbe = (storm: Entity) =>
    stats.probes < probeLimit &&
    stats.reads < readLimit &&
    stats.removed < blockLimit &&
    (stats.perStorm[storm.id] ?? 0) < stormLimit &&
    (perStormProbes.get(storm.id) ?? 0) < 6;
  const removeContact = (
    storm: Entity,
    point: Vector3,
    radius: number,
    owner?: TentacleChannel,
    report?: OwnerReport,
    centered=false,
    normal?:Vector3,
    motion?:Vector3,
  ) => {
    const procedural=owner!==undefined&&isTentacleManaged(storm,owner);
    const effect = centered?point:{ x: point.x + 0.5, y: point.y + 0.5, z: point.z + 0.5 },
      key = `effect:${storm.id}`,
      surface = `surface:${storm.dimension.id}:${Math.floor(point.x / 4)}:${Math.floor(point.y / 4)}:${Math.floor(point.z / 4)}`;
    if (
      effects < effectLimit &&
      (recent.get(key) ?? -1) <= tick &&
      (recent.get(surface) ?? -1) <= tick
    ) {
      recent.set(key,tick+10);recent.set(surface,tick+40);effects++;
      try {
        if(procedural){const accepted=queueStormContactExplosion(storm.id,storm.dimension,effect,normal,motion);if(accepted&&report)report.explosionsRequested++;return accepted;}
        const entity = storm.dimension.spawnEntity(
          "decayed:storm_explosion",
          effect,
        );
        contactExplosions.set(entity.id, tick + 100);
        if (report) report.explosionsSpawned++;
        marker(storm, owner, "decayed_debug:node", effect);
        marker(storm, owner, "decayed_debug:target", effect);
      } catch (error) {
        reportCaughtError(
          "systems/tentacleContact",
          "spawn contact explosion",
          error,
          { cooldownTicks: 100 },
        );
      }
    }
    if(procedural)return false;
    const angle = (tick * 0.37 + (owner?.length ?? 0)) * 1.7,
      c = Math.cos(angle),
      s = Math.sin(angle);
    const offsets: Vector3[] = [
      { x: 0, y: 0, z: 0 },
      { x: radius * c, y: -radius * 0.2, z: radius * s },
      { x: -radius * 0.55 * s, y: radius * 0.35, z: radius * 0.55 * c },
      { x: radius * 0.4 * s, y: -radius * 0.7, z: -radius * 0.4 * c },
      { x: -radius * 0.8 * c, y: radius * 0.15, z: -radius * 0.8 * s },
      { x: radius * 0.25, y: radius * 0.6, z: radius * 0.3 },
      { x: -radius * 0.3, y: -radius * 0.45, z: radius * 0.65 },
    ];
    for (const offset of offsets) {
      if (
        stats.reads >= readLimit ||
        stats.removed >= blockLimit ||
        (stats.perStorm[storm.id] ?? 0) >= stormLimit
      )
        break;
      const p = {
          x: Math.floor(point.x + offset.x),
          y: Math.floor(point.y + offset.y),
          z: Math.floor(point.z + offset.z),
        },
        key = `${storm.dimension.id}:${p.x}:${p.y}:${p.z}`;
      if ((recent.get(key) ?? -1) > tick) continue;
      recent.set(key, tick + 10);
      if (!loaded(storm.dimension, p)) continue;
      stats.reads++;
      const block = (countRuntimeOperation("blockQueries"),storm.dimension.getBlock(p));
      if (!canStormDestroy(block, filters)) continue;
      air ??= BlockPermutation.resolve("minecraft:air");
      block!.setPermutation(air);
      stats.removed++;
      stats.perStorm[storm.id] = (stats.perStorm[storm.id] ?? 0) + 1;
    }
  };
  const probe = (
    storm: Entity,
    from: Vector3,
    to: Vector3,
    radius: number,
    owner?: TentacleChannel,
    report?: OwnerReport,
    obstruction?:Vector3,
  ) => {
    if (!canProbe(storm)) return;
    stats.probes++;
    perStormProbes.set(storm.id, (perStormProbes.get(storm.id) ?? 0) + 1);
    const length = distance(from, to);
    if (!Number.isFinite(length) || length > 8 || length < 0.01) return;
    const midpoint = {
      x: (from.x + to.x) / 2,
      y: (from.y + to.y) / 2,
      z: (from.z + to.z) / 2,
    };
    // Short segments plus three chunk guards avoid repeatedly probing unloaded terrain.
    if (
      !loaded(storm.dimension, from) ||
      !loaded(storm.dimension, midpoint) ||
      !loaded(storm.dimension, to)
    )
      return;
    const key = `ray:${storm.dimension.id}:${Math.floor(from.x)}:${Math.floor(from.y)}:${Math.floor(from.z)}:${Math.floor(to.x)}:${Math.floor(to.y)}:${Math.floor(to.z)}`;
    if ((recent.get(key) ?? -1) > tick) return;
    recent.set(key, tick + 4);
    const direction = {
      x: (to.x - from.x) / length,
      y: (to.y - from.y) / length,
      z: (to.z - from.z) / length,
    };
    const hit = (countRuntimeOperation("raycasts"),storm.dimension.getBlockFromRay(from, direction, {
      maxDistance: length,
      includeLiquidBlocks: false,
      includePassableBlocks: false,
    }));
    if (hit && (!obstruction||distance(hit.block.location,obstruction)<0.01) && canStormDestroy(hit.block, filters) && !hit.block.isLiquid) {
      if (report) report.terrainHits++;
      marker(storm, owner, "decayed_debug:target", hit.block.location);
      if(removeContact(storm,hit.block.location,radius,owner,report,false,({Up:{x:0,y:1,z:0},Down:{x:0,y:-1,z:0},East:{x:1,y:0,z:0},West:{x:-1,y:0,z:0},South:{x:0,y:0,z:1},North:{x:0,y:0,z:-1}} as Record<string,Vector3>)[hit.face],direction))return hit.block.location;
    }
  };
  for(const[key,contact]of poseContacts){
    if(/^destroyer_a[1-5]$/.test(contact.owner)&&stormA1CombatDisabled(contact.storm,Number(contact.owner.slice(-1)))||tick-contact.tick>2||!contact.storm.isValid||!isTentacleManaged(contact.storm,contact.owner)||getTentacleActionValues(contact.storm)[TENTACLE_CHANNELS.indexOf(contact.owner)]!==1||!contactForm(contact.storm)){poseContacts.delete(key);continue;}
    try{
      let impact:Vector3|undefined;
      if(!impact&&contact.impact&&loaded(contact.storm.dimension,contact.impact)&&(!contact.obstruction||loaded(contact.storm.dimension,contact.obstruction)&&canStormDestroy((countRuntimeOperation("blockQueries"),contact.storm.dimension.getBlock(contact.obstruction)),filters))&&canProbe(contact.storm)&&removeContact(contact.storm,contact.impact,1,contact.owner,undefined,true))impact=contact.impact;
      if(!impact)for(const[from,to]of contact.sweeps){impact=probe(contact.storm,from,to,1,contact.owner,undefined,contact.obstruction);if(impact)break;}
      if(impact){contact.onImpact(impact);poseContacts.delete(key);}
    }catch(error){poseContacts.delete(key);reportCaughtError("systems/tentacleContact","sample procedural owner",error,{cooldownTicks:100});}
  }
  const frames: Frame[] = [],
    dragons = cache.dragons ?? [];
  for (let i = 0; i < Math.min(dragons.length, 8); i++) {
    const storm = dragons[(stormCursor + i) % dragons.length];
    try {
      const form = contactForm(storm);
      if (!form || !nearPlayer(storm, cfg.distance)) continue;
      let state = states.get(storm.id);
      if (!state) {
        state = {
          owners: new Map(),
          idleCursor: 0,
          attackCursor: 0,
          seen: tick,
        };
        states.set(storm.id, state);
      }
      state.seen = tick;
      const profiles = contactProfiles(form, storm.id).filter(p=>!(/^destroyer_a[1-5]$/.test(p.owner)&&stormA1CombatDisabled(storm,Number(p.owner.slice(-1))))&&!isTentacleManaged(storm,p.owner)),
        modes = getTentacleActionValues(storm);
      for (const p of profiles) {
        const mode = modes[p.slot],
          old = state.owners.get(p.owner);
        if (!old || old.mode !== mode)
          state.owners.set(p.owner, {
            mode,
            start: tick,
            sample: 0,
            last: -1000,
          });
      }
      frames.push({ storm, state, profiles, modes });
    } catch (error) {
      reportCaughtError(
        "systems/tentacleContact",
        "read Storm contact state",
        error,
        { cooldownTicks: 100 },
      );
    }
  }
  if (dragons.length) stormCursor = (stormCursor + 1) % dragons.length;
  const sampleOwner = (frame: Frame, p: ContactProfile, attack: boolean) => {
    const { storm, state } = frame,
      owner = state.owners.get(p.owner)!;
    if (tick - owner.last < (attack ? 2 : 10) || !canProbe(storm)) return false;
    owner.last = tick;
    stats.owners++;
    if (attack) stats.attackOwners++;
    else stats.idleOwners++;
    const yaw = storm.getRotation().y,
      age = attack ? tick - owner.start : undefined;
    const entry = debug.get(storm.id),
      show =
        entry &&
        entry.until > tick &&
        (!entry.owner || entry.owner === p.owner);
    let report: OwnerReport | undefined;
    if (show) {
      report = entry.reports.get(p.owner);
      if (!report) {
        report = {
          mode: "idle",
          offset: p.offset,
          scale: p.scale,
          samples: 0,
          terrainHits: 0,
          explosionsSpawned: 0,
          explosionsRequested: 0,
          nextDraw: tick,
        };
        entry.reports.set(p.owner, report);
      }
      Object.assign(report, {
        mode: attack ? "attack" : "idle",
        offset: p.offset,
        scale: p.scale,
      });
    }
    const draw = !!report && tick >= report.nextDraw;
    if (draw) report!.nextDraw = tick + 10;
    const volume = contactVolume(
      p,
      yaw,
      attack ? cfg.attackRadius : cfg.idleRadius,
    );
    if (draw)
      marker(
        storm,
        p.owner,
        "decayed_debug:node",
        contactPoint(storm.location, yaw, p, tick, age, 0),
      );
    for (
      let i = 0;
      i < (attack ? 3 : p.large ? 2 : 1) && canProbe(storm);
      i++
    ) {
      const sample = owner.sample++,
        fraction = [0.4, 0.65, 0.9][sample % 3],
        center = contactPoint(storm.location, yaw, p, tick, age, fraction),
        offset = volume[Math.floor(sample / 3) % volume.length],
        point = {
          x: center.x + offset.x,
          y: center.y + offset.y,
          z: center.z + offset.z,
        };
      const half = rotateContactVector(
          {
            x: Math.cos((p.sector * Math.PI) / 180) * (attack ? 3 : 2),
            y: 0,
            z: Math.sin((p.sector * Math.PI) / 180) * (attack ? 3 : 2),
          },
          yaw,
        ),
        from = { x: point.x - half.x, y: point.y, z: point.z - half.z },
        to = { x: point.x + half.x, y: point.y, z: point.z + half.z };
      if (report) report.samples++;
      if (draw) {
        marker(storm, p.owner, "decayed_debug:path", center);
        for (const v of volume.slice(1))
          marker(storm, p.owner, "decayed_debug:path", {
            x: center.x + v.x,
            y: center.y + v.y,
            z: center.z + v.z,
          });
      }
      probe(
        storm,
        from,
        to,
        p.radius *
          Math.max(p.scale.x, p.scale.y, p.scale.z) *
          (attack ? cfg.attackRadius : cfg.idleRadius),
        p.owner,
        report,
      );
    }
    return true;
  };
  for (
    let round = 0;
    round < attackLimit && stats.attackOwners < attackLimit;
    round++
  )
    for (const frame of frames) {
      if (stats.attackOwners >= attackLimit) break;
      const attacks = frame.profiles.filter((p) =>
        ownerIsAttacking(p, frame.modes[p.slot]),
      );
      if (!attacks.length) continue;
      const p = attacks[frame.state.attackCursor++ % attacks.length];
      try {
        sampleOwner(frame, p, true);
      } catch (error) {
        reportCaughtError(
          "systems/tentacleContact",
          "sample attacking owner",
          error,
          { cooldownTicks: 100 },
        );
      }
    }
  const jobs = [...obstructions.entries()];
  for (
    let i = 0;
    i < Math.min(jobs.length, 4) && stats.probes < probeLimit;
    i++
  ) {
    const [key, job] = jobs[(obstructionCursor + i) % jobs.length],
      storm = job.storm;
    try {
      if (
        !storm.isValid ||
        (job.owner!==undefined&&/^destroyer_a[1-5]$/.test(job.owner)&&stormA1CombatDisabled(storm,Number(job.owner.slice(-1)))) ||
        (job.owner!==undefined&&isTentacleManaged(storm,job.owner)) ||
        tick >= job.expires ||
        !nearPlayer(storm, cfg.distance)
      ) {
        obstructions.delete(key);
        continue;
      }
      let profile: ContactProfile | undefined;
      if (job.owner) {
        const form = contactForm(storm);
        profile =
          form &&
          contactProfiles(form, storm.id).find((p) => p.owner === job.owner);
        if (
          !profile ||
          !ownerIsAttacking(
            profile,
            getTentacleActionValues(storm)[profile.slot],
          )
        ) {
          obstructions.delete(key);
          continue;
        }
      } else if (storm.typeId !== "decayed:commanded_wither") {
        obstructions.delete(key);
        continue;
      }
      if (!canProbe(storm)) continue;
      const length = distance(job.start, job.target),
        travel = Math.min(12, length),
        step = job.step++ * 1.5;
      if (step >= travel) {
        obstructions.delete(key);
        continue;
      }
      const fraction = step / Math.max(0.01, length),
        point = {
          x: job.start.x + (job.target.x - job.start.x) * fraction,
          y: job.start.y + (job.target.y - job.start.y) * fraction,
          z: job.start.z + (job.target.z - job.start.z) * fraction,
        };
      if (profile) {
        const local = rotateContactVector(
            {
              x: point.x - storm.location.x,
              y: point.y - storm.location.y,
              z: point.z - storm.location.z,
            },
            -storm.getRotation().y,
          ),
          angle = (profile.sector * Math.PI) / 180,
          dx = (local.x - profile.offset.x) / profile.scale.x,
          dz = (local.z - profile.offset.z) / profile.scale.z,
          forward = dx * Math.cos(angle) + dz * Math.sin(angle),
          side = Math.abs(-dx * Math.sin(angle) + dz * Math.cos(angle));
        if (
          forward < -profile.radius ||
          forward > profile.root + profile.reach + 4 ||
          side > Math.max(profile.root, forward) * 0.8 + profile.radius ||
          Math.abs(
            (local.y - profile.offset.y) / profile.scale.y - profile.height,
          ) >
            profile.drop + 4
        )
          continue;
      }
      probe(
        storm,
        { x: point.x, y: point.y + 1, z: point.z },
        { x: point.x, y: point.y - 1, z: point.z },
        (profile
          ? profile.radius *
            Math.max(profile.scale.x, profile.scale.y, profile.scale.z)
          : 1) * cfg.attackRadius,
        job.owner,
      );
    } catch (error) {
      obstructions.delete(key);
      reportCaughtError(
        "systems/tentacleContact",
        "clear attack obstruction",
        error,
        { cooldownTicks: 100 },
      );
    }
  }
  if (jobs.length) obstructionCursor = (obstructionCursor + 1) % jobs.length;
  for (const group of [0, 1, 2])
    for (const frame of frames) {
      if (stats.idleOwners >= idleLimit) break;
      const idle = frame.profiles.filter(
        (p) =>
          (p.large ? 0 : p.slot < 13 ? 1 : 2) === group &&
          !ownerIsAttacking(p, frame.modes[p.slot]),
      );
      for (let i = 0; i < idle.length && stats.idleOwners < idleLimit; i++) {
        const p = idle[frame.state.idleCursor++ % idle.length];
        try {
          if (sampleOwner(frame, p, false)) break;
        } catch (error) {
          reportCaughtError(
            "systems/tentacleContact",
            "sample idle owner",
            error,
            { cooldownTicks: 100 },
          );
        }
      }
    }
  if (tick % 20 === 0) {
    for (const [key, until] of recent) if (until <= tick) recent.delete(key);
    for (const [id, state] of states)
      if (tick - state.seen > 200) {
        states.delete(id);
        clearContactTuning(id);
      }
    for (const [id, entry] of debug) if (entry.until <= tick) debug.delete(id);
    for (const [id, until] of contactExplosions)
      if (until <= tick) contactExplosions.delete(id);
  }
  while (recent.size > 2048) recent.delete(recent.keys().next().value!);
  while (states.size > 128) states.delete(states.keys().next().value!);
  return stats;
};

registerTickTask({
  id: "tentacle-contact",
  scope: "TentacleContact",
  lane: "gameplay",
  priority: 75,
  interval: 1,
  run: ({ tick, pressure }) => {
    runTentacleContact(tick, pressure);
  },
});
